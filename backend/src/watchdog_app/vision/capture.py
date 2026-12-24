"""Keep the newest frame of an RTSP stream, reconnecting when it fails."""

import os
import threading
from collections.abc import Callable
from dataclasses import dataclass
from datetime import UTC, datetime
from typing import Protocol
from urllib.parse import urlsplit

import cv2
import numpy as np
from numpy.typing import NDArray

from watchdog_app.domain import CameraState

Image = NDArray[np.uint8]
StatusReport = Callable[[CameraState, str | None], None]

OPEN_TIMEOUT_MS = 5_000
READ_TIMEOUT_MS = 5_000
FIRST_RETRY_S = 1.0
LAST_RETRY_S = 30.0


class VideoSource(Protocol):
    """The part of `cv2.VideoCapture` that capture uses."""

    def read(self) -> tuple[bool, cv2.typing.MatLike | None]:
        """Return the next decoded frame, or False when the stream fails."""
        ...

    def release(self) -> None:
        """Close the stream."""
        ...


StreamOpener = Callable[[str], VideoSource | None]


def open_stream(url: str) -> VideoSource | None:
    """Open an RTSP stream over TCP, or return None if it cannot be read."""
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
    if capture.isOpened():
        return capture
    capture.release()
    return None


def describe_address(url: str) -> str:
    """Name the camera's host and port without credentials or path."""
    parts = urlsplit(url)
    host = parts.hostname or "unknown host"
    return f"{host}:{parts.port}" if parts.port else host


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
    address = describe_address(url)
    delay = FIRST_RETRY_S
    while not stopped.is_set():
        source = opener(url)
        if source is None:
            message = (
                f"Cannot connect to the camera at {address}. Check the "
                "address, user name and password, and that the camera is "
                f"on the network. Retrying in {delay:g} s."
            )
        else:
            try:
                received = _read_frames(source, latest, stopped, report)
            finally:
                source.release()
            if received:
                delay = FIRST_RETRY_S
            message = (
                f"Lost the stream from the camera at {address}. "
                f"Retrying in {delay:g} s."
            )
        if stopped.is_set():
            return
        report(CameraState.ERROR, message)
        stopped.wait(delay)
        delay = min(delay * 2, LAST_RETRY_S)


def _read_frames(
    source: VideoSource,
    latest: LatestFrame,
    stopped: threading.Event,
    report: StatusReport,
) -> bool:
    """Read until the stream fails; return whether any frame arrived."""
    received = False
    while not stopped.is_set():
        ok, image = source.read()
        if not ok or image is None:
            break
        latest.put(np.asarray(image, dtype=np.uint8))
        if not received:
            received = True
            report(CameraState.ONLINE, None)
    return received
