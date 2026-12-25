"""Stand-ins for models and streams, so tests run without them."""

from collections.abc import Mapping

import numpy as np

from watchdog_app.domain import Camera
from watchdog_app.vision.capture import Image
from watchdog_app.vision.detector import ModelError, Predictor, Rows, Tracker

LABELS = {0: "person", 2: "car"}


def camera(**changes: object) -> Camera:
    """Build a camera, valid unless the changes break it."""
    return Camera.model_validate(
        {"id": "cam", "name": "Gate", "url": "rtsp://host/stream"} | changes
    )


def rows(*detections: tuple[float, ...]) -> Rows:
    """Build rows of x1, y1, x2, y2, confidence, class."""
    return np.array(detections, dtype=np.float32).reshape(-1, 6)


class NumberingTracker:
    """Numbers detections in order, as a tracker with stable objects."""

    def update(self, detections: Rows, frame: Image) -> Rows:
        del frame
        count = len(detections)
        ids = np.arange(1, count + 1, dtype=np.float32)
        index = np.arange(count, dtype=np.float32)
        return np.column_stack(
            [detections[:, :4], ids, detections[:, 4:6], index]
        ).astype(np.float32)


class FakeModel:
    """Returns the same detections for every frame."""

    def __init__(self, name: str, detections: Rows) -> None:
        self._name = name
        self._detections = detections
        self.thresholds: list[float] = []

    @property
    def name(self) -> str:
        return self._name

    @property
    def labels(self) -> Mapping[int, str]:
        return LABELS

    def predict(self, frame: Image, confidence: float) -> Rows:
        del frame
        self.thresholds.append(confidence)
        return self._detections[self._detections[:, 4] >= confidence]

    def new_tracker(self, low: float, high: float) -> Tracker:
        del low, high
        return NumberingTracker()


class FakeLoader:
    """Knows only the models it was given."""

    def __init__(self, *models: FakeModel) -> None:
        self._models = {model.name: model for model in models}

    def load(self, name: str) -> Predictor:
        if name not in self._models:
            raise ModelError(f"Model {name} was not found.")
        return self._models[name]
