from pathlib import Path

import cv2

INTERLACED = Path(__file__).with_name("interlaced.avi")


def test_opencv_decodes_interlaced_video() -> None:
    """Guard against OpenCV versions that return garbage for it."""
    capture = cv2.VideoCapture(str(INTERLACED), cv2.CAP_FFMPEG)
    ok, image = capture.read()
    capture.release()

    assert ok
    assert image is not None
    assert image.min() > 200  # the clip is white
