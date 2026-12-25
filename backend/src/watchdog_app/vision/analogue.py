"""Corrects pictures that were made for a television."""

import cv2
import numpy as np

from watchdog_app.vision.capture import Image

MAX_HEIGHT = 576
"""Taller pictures come from digital cameras."""
MAX_WIDTH = 1920
"""Wider ones do too, and 4:3 would make them very high."""
MAX_FIELD_HEIGHT = 288
"""Up to this height a picture holds every other line already."""


def correct_analogue(image: Image) -> Image:
    """Remove interlacing and restore the 4:3 shape.

    Analogue video sends the odd lines a moment after the even ones, so
    moving objects get comb-like edges. Its pixels are not square either:
    720 x 576 is meant to be shown as 768 x 576.
    """
    height, width = image.shape[:2]
    if height > MAX_HEIGHT or width > MAX_WIDTH:
        return image
    if height > MAX_FIELD_HEIGHT:
        image = image[::2]
    shown_width = max(width, round(height * 4 / 3))
    size = (shown_width, round(shown_width * 3 / 4))
    corrected = cv2.resize(image, size, interpolation=cv2.INTER_LINEAR)
    return np.asarray(corrected, dtype=np.uint8)
