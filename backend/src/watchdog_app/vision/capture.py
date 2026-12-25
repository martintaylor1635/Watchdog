"""Keep the newest frame of a camera, reconnecting when it fails."""

import ctypes
import logging
import os
import threading
from collections.abc import Callable
from dataclasses import dataclass
from datetime import UTC, datetime
from functools import cache
from pathlib import Path
from typing import Protocol

import cv2
import numpy as np
from numpy.typing import NDArray

from watchdog_app.domain import CameraState

log = logging.getLogger(__name__)

Image = NDArray[np.uint8]
StatusReport = Callable[[CameraState, str | None], None]

OPEN_TIMEOUT_MS = 5_000
READ_TIMEOUT_MS = 5_000
FIRST_RETRY_S = 1.0
LAST_RETRY_S = 30.0
MAX_PIXELS = 8192 * 8192
"""Twice what 8K cameras send; a decoded picture of it takes 200 MB."""
MAX_DECODER_BLOCK_BYTES = 3 * MAX_PIXELS + 4096
"""The most memory that FFmpeg may take at a time: such a picture, and some
bytes that it adds for alignment."""


class VideoSource(Protocol):
    """The part of `cv2.VideoCapture` that capture uses."""

    def read(self) -> tuple[bool, cv2.typing.MatLike | None]:
        """Return the next decoded frame, or False when the stream fails."""
        ...

    def release(self) -> None:
        """Close the stream."""
        ...


class SourceError(Exception):
    """A camera cannot be opened; the message tells people why.

    Everyone who may watch sees it, so it must not contain the address.
    """


StreamOpener = Callable[[str], VideoSource | None]
"""Returns None, or raises `SourceError` if it knows the reason."""


@cache
def limit_decoder_memory() -> None:
    """Keep FFmpeg from decoding pictures far larger than Watchdog accepts.

    It decodes some before OpenCV tells their size, and a stream can change to
    a larger one at any time. OpenCV passes no limit on, so this sets it in the
    copy of FFmpeg that comes with OpenCV.
    """
    packages = Path(cv2.__file__).parent.parent
    libraries = list(packages.glob("opencv_python*.libs/libavutil-*.so*"))
    if not libraries:
        log.warning("Cannot limit the memory that decoding video takes")
    for library in libraries:
        set_limit = ctypes.CDLL(str(library)).av_max_alloc
        set_limit.argtypes = [ctypes.c_size_t]
        set_limit.restype = None
        set_limit(MAX_DECODER_BLOCK_BYTES)


def open_stream(url: str) -> VideoSource | None:
    """Open an RTSP stream over TCP, or return None if it cannot be read."""
    limit_decoder_memory()
    # OpenCV takes FFmpeg options only from the environment. TCP avoids the
    # smeared frames that lost UDP packets cause.
    os.environ["OPENCV_FFMPEG_CAPTURE_OPTIONS"] = "rtsp_transport;tcp"
    capture = cv2.VideoCapture(
        url,
        cv2.CAP_FFMPEG,
        [
            cv2.CAP_PROP_OPEN_TIMEOUT_MSEC,
            OPEN_TIMEOUT_MS,
            cv2.CAP_PROP_READ_TIMEOUT_MSEC,
            READ_TIMEOUT_MS,
        ],
    )
    if not capture.isOpened():
        capture.release()
        return None
    try:
        # Reading would decode the first picture before anyone can check it.
        _require_acceptable_size(
            int(capture.get(cv2.CAP_PROP_FRAME_WIDTH)),
            int(capture.get(cv2.CAP_PROP_FRAME_HEIGHT)),
        )
    except SourceError:
        capture.release()
        raise
    return capture


def _require_acceptable_size(width: int, height: int) -> None:
    """Raise `SourceError` for pictures that would exhaust the memory."""
    if width * height > MAX_PIXELS:
        raise SourceError(
            f"The camera sends pictures of {width} x {height} pixels, which "
            "is more than Watchdog accepts. Choose a smaller stream."
        )


@dataclass(frozen=True, slots=True)
class Frame:
    """A decoded frame and when it arrived."""

    image: Image
    captured_at: datetime
    number: int


class LatestFrame:
    """Holds only the newest frame, so analysis never lags behind live."""

    def __init__(self) -> None:
        self._changed = threading.Condition()
        self._frame: Frame | None = None

    def put(self, image: Image) -> None:
        """Replace the held frame."""
        with self._changed:
            number = self._frame.number + 1 if self._frame else 1
            self._frame = Frame(image, datetime.now(UTC), number)
            self._changed.notify_all()

    def newer_than(self, number: int, timeout: float) -> Frame | None:
        """Wait for a frame later than `number`, or None on timeout."""
        with self._changed:
            self._changed.wait_for(lambda: self._is_newer(number), timeout)
            return self._frame if self._is_newer(number) else None

    def _is_newer(self, number: int) -> bool:
        return self._frame is not None and self._frame.number > number


def capture_frames(
    url: str,
    opener: StreamOpener,
    latest: LatestFrame,
    stopped: threading.Event,
    report: StatusReport,
) -> None:
    """Decode frames into `latest` until stopped, retrying with backoff."""
    delay = FIRST_RETRY_S
    while not stopped.is_set():
        try:
            source = _open(opener, url)
            try:
                received = _read_frames(source, latest, stopped, report)
            finally:
                source.release()
        except SourceError as error:
            problem = str(error)
        else:
            if received:
                delay = FIRST_RETRY_S
            problem = "Lost the stream from the camera."
        if stopped.is_set():
            return
        report(CameraState.ERROR, f"{problem} Retrying in {delay:g} s.")
        stopped.wait(delay)
        delay = min(delay * 2, LAST_RETRY_S)


def _open(opener: StreamOpener, url: str) -> VideoSource:
    source = opener(url)
    if source is None:
        raise SourceError(
            "Cannot connect to the camera. Check the address, user name and "
            "password, and that the camera is on the network."
        )
    return source


def _read_frames(
    source: VideoSource,
    latest: LatestFrame,
    stopped: threading.Event,
    report: StatusReport,
) -> bool:
    """Read until the stream fails; return whether any frame arrived.

    Raise `SourceError` if the pictures are or become too large.
    """
    received = False
    while not stopped.is_set():
        ok, image = source.read()
        if not ok or image is None:
            break
        height, width = image.shape[:2]
        _require_acceptable_size(width, height)
        latest.put(np.asarray(image, dtype=np.uint8))
        if not received:
            received = True
            report(CameraState.ONLINE, None)
    return received
