import ctypes
import sys
from pathlib import Path

import cv2
import pytest

from watchdog_app.vision.capture import (
    MAX_DECODER_BLOCK_BYTES,
    SourceError,
    limit_decoder_memory,
    open_stream,
)

INTERLACED = Path(__file__).with_name("interlaced.avi")


def test_opencv_decodes_interlaced_video() -> None:
    """Guard against OpenCV versions that return garbage for it."""
    capture = cv2.VideoCapture(str(INTERLACED), cv2.CAP_FFMPEG)
    ok, image = capture.read()
    capture.release()

    assert ok
    assert image is not None
    assert image.min() > 200  # the clip is white


def test_stream_of_huge_pictures_is_refused_before_reading(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    class HugeStream:
        """Has no `read`, as that would already decode a picture."""

        released = False

        def isOpened(self) -> bool:  # noqa: N802
            return True

        def get(self, _property: int) -> float:
            return 16384.0

        def release(self) -> None:
            self.released = True

    stream = HugeStream()
    monkeypatch.setattr(cv2, "VideoCapture", lambda *_: stream)

    with pytest.raises(SourceError, match="16384 x 16384"):
        open_stream("rtsp://cam.local/stream")
    assert stream.released


@pytest.mark.skipif(sys.platform != "linux", reason="as in the image")
def test_the_decoder_cannot_take_memory_for_huge_pictures() -> None:
    limit_decoder_memory()

    packages = Path(cv2.__file__).parent.parent
    (library,) = packages.glob("opencv_python*.libs/libavutil-*.so*")
    ffmpeg = ctypes.CDLL(str(library))
    ffmpeg.av_malloc.argtypes = [ctypes.c_size_t]
    ffmpeg.av_malloc.restype = ctypes.c_void_p
    ffmpeg.av_free.argtypes = [ctypes.c_void_p]
    accepted = ffmpeg.av_malloc(MAX_DECODER_BLOCK_BYTES - 1024)
    refused = ffmpeg.av_malloc(MAX_DECODER_BLOCK_BYTES + 1024)
    ffmpeg.av_free(accepted)

    assert accepted
    assert not refused


def test_ordinary_stream_is_opened() -> None:
    capture = open_stream(str(INTERLACED))

    assert capture is not None
    assert capture.read()[0]
    capture.release()
