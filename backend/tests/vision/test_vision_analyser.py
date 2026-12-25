from datetime import UTC, datetime

import numpy as np
import pytest
from vision_fakes import camera

from watchdog_app.vision.analyser import FrameAnalyser
from watchdog_app.vision.capture import Frame
from watchdog_app.vision.plates import AGREEING_READS, PlateRead, PlateReader

IMAGE = np.zeros((100, 200, 3), dtype=np.uint8)
PLATE = PlateRead(
    text="AB12CD",
    confidence=0.9,
    box=(20, 10, 100, 50),
    detector_confidence=0.6,
)


@pytest.mark.parametrize(
    ("settings", "plates"),
    [
        ({"confidence": 0.5}, ["AB12CD"]),
        ({"confidence": 0.7}, []),
        ({"confidence": 0.5, "labels": ("license_plate",)}, ["AB12CD"]),
        ({"confidence": 0.5, "labels": ("person",)}, []),
    ],
    ids=["any label", "too uncertain", "wanted label", "other label"],
)
def test_plate_without_a_vehicle_follows_the_camera_settings(
    monkeypatch: pytest.MonkeyPatch,
    settings: dict[str, object],
    plates: list[str],
) -> None:
    clock = iter(range(0, 1000, 10))
    monkeypatch.setattr("time.monotonic", lambda: float(next(clock)))
    analyser = FrameAnalyser(
        camera(**settings),
        detectors=[],
        plates=PlateReader(lambda _image: [PLATE], frozenset()),
        plate_model="plates",
    )

    for number in range(AGREEING_READS):
        analysed = analyser.analyse(Frame(IMAGE, datetime.now(UTC), number))

    assert [found.plate for found in analysed.detections] == plates
    for found in analysed.detections:
        assert (found.box.x1, found.box.y1) == (0.1, 0.1)
        assert (found.box.x2, found.box.y2) == (0.5, 0.5)
