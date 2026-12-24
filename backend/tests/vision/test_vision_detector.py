import itertools

import numpy as np
import pytest
from vision_fakes import FakeModel, rows

from watchdog_app.domain import Camera
from watchdog_app.vision.detector import TrackedDetector

FRAME = np.zeros((100, 200, 3), dtype=np.uint8)


def camera(**changes: object) -> Camera:
    return Camera.model_validate(
        {"id": "cam", "name": "Gate", "url": "rtsp://host/stream"} | changes
    )


def test_keeps_only_wanted_labels_at_the_camera_confidence() -> None:
    model = FakeModel(
        "m.pt",
        rows(
            (0, 0, 10, 10, 0.9, 0),  # person
            (0, 0, 20, 20, 0.8, 2),  # car
            (0, 0, 30, 30, 0.3, 2),  # car below the camera's confidence
        ),
    )
    detector = TrackedDetector(
        model,
        camera(labels=("car",), confidence=0.5),
        itertools.count(1),
    )

    found = detector.detect(FRAME)

    assert [item.label for item in found] == ["car"]
    assert found[0].confidence == pytest.approx(0.8)
    assert found[0].box == (0, 0, 20, 20)


def test_detects_below_the_camera_confidence_to_keep_tracks_alive() -> None:
    model = FakeModel("m.pt", rows((0, 0, 10, 10, 0.9, 0)))
    detector = TrackedDetector(
        model, camera(confidence=0.6), itertools.count(1)
    )

    detector.detect(FRAME)

    assert model.thresholds[0] < 0.6


def test_track_ids_are_unique_across_models_and_stable() -> None:
    ids = itertools.count(1)
    person = FakeModel("a.pt", rows((0, 0, 10, 10, 0.9, 0)))
    car = FakeModel("b.pt", rows((0, 0, 20, 20, 0.9, 2)))
    first = TrackedDetector(person, camera(), ids)
    second = TrackedDetector(car, camera(), ids)

    frames = [
        [item.track_id for d in (first, second) for item in d.detect(FRAME)]
        for _ in range(3)
    ]

    assert frames[0] == frames[1] == frames[2]
    assert len(set(frames[0])) == 2
