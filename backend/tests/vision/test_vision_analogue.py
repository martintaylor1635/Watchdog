import numpy as np
import pytest

from watchdog_app.vision.analogue import correct_analogue


@pytest.mark.parametrize(
    ("size", "shown"),
    [
        ((720, 576), (768, 576)),
        ((704, 480), (704, 528)),
        ((960, 576), (960, 720)),
        ((352, 288), (384, 288)),
        ((704, 288), (704, 528)),
        ((640, 480), (640, 480)),
        ((1280, 720), (1280, 720)),
        ((4000, 16), (4000, 16)),
    ],
)
def test_analogue_picture_gets_its_shape_back(
    size: tuple[int, int], shown: tuple[int, int]
) -> None:
    width, height = size

    corrected = correct_analogue(np.zeros((height, width, 3), dtype=np.uint8))

    assert corrected.shape == (shown[1], shown[0], 3)


def test_comb_lines_disappear() -> None:
    combed = np.zeros((576, 720, 3), dtype=np.uint8)
    combed[1::2] = 255

    assert correct_analogue(combed).max() == 0
