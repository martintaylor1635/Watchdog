"""Object detection with shared YOLO models and a tracker per camera."""

import os
import threading
from collections.abc import Iterator, Mapping
from dataclasses import dataclass
from pathlib import Path
from types import SimpleNamespace
from typing import Any, Protocol

import numpy as np
from numpy.typing import NDArray

from watchdog_app.domain import Camera
from watchdog_app.vision.capture import Image

Rows = NDArray[np.float32]
"""Detections as rows of x1, y1, x2, y2, confidence, class in pixels."""

PixelBox = tuple[float, float, float, float]
"""Corners as x1, y1, x2, y2 in pixels."""

TRACK_HIGH = 0.25
TRACK_LOW = 0.1
TRACK_BUFFER = 30
"""Frames a lost track is remembered, as in Ultralytics' defaults."""


class ModelError(Exception):
    """A model is missing or cannot be used."""


class Tracker(Protocol):
    """Gives detections identities that persist across frames."""

    def update(self, detections: Rows, frame: Image) -> Rows:
        """Return rows of x1, y1, x2, y2, track ID, score, class, index."""
        ...


class Predictor(Protocol):
    """A loaded model that cameras share."""

    @property
    def name(self) -> str:
        """Return the file name the model was loaded from."""
        ...

    @property
    def labels(self) -> Mapping[int, str]:
        """Return the label of each class ID."""
        ...

    def predict(self, frame: Image, confidence: float) -> Rows:
        """Detect objects of at least `confidence` in a BGR frame."""
        ...

    def new_tracker(self, low: float, high: float) -> Tracker:
        """Create a tracker that keeps tracks alive with scores above `low`.

        Tracks start and match first at `high`.
        """
        ...


class ModelLoader(Protocol):
    """Finds models by name."""

    def load(self, name: str) -> Predictor:
        """Return the shared instance of a model, or raise `ModelError`."""
        ...


@dataclass(frozen=True, slots=True)
class Tracked:
    """A tracked object in pixel coordinates."""

    label: str
    confidence: float
    box: PixelBox
    track_id: int
    model: str


class YoloModel:
    """An Ultralytics model that is safe to share between threads."""

    def __init__(self, path: Path, device: str) -> None:
        # Never fetch anything: a missing name must fail, not download.
        os.environ.setdefault("YOLO_OFFLINE", "true")
        os.environ.setdefault("YOLO_AUTOINSTALL", "false")
        from ultralytics import YOLO  # noqa: PLC0415 - optional and heavy

        self._yolo: Any = YOLO(str(path))
        if self._yolo.task != "detect":
            raise ModelError(
                f"{path.name} is a {self._yolo.task} model; cameras need "
                "a detection model."
            )
        self._name = path.name
        self._labels: dict[int, str] = dict(self._yolo.names)
        self._device = device
        # Ultralytics predictors keep per-call state and are not
        # thread-safe.
        self._lock = threading.Lock()

    @property
    def name(self) -> str:
        """Return the file name the model was loaded from."""
        return self._name

    @property
    def labels(self) -> Mapping[int, str]:
        """Return the label of each class ID."""
        return self._labels

    def predict(self, frame: Image, confidence: float) -> Rows:
        """Detect objects of at least `confidence` in a BGR frame."""
        with self._lock:
            # Half precision gives NaN on GTX 16xx cards.
            result = self._yolo.predict(
                frame,
                conf=confidence,
                device=self._device,
                quantize=32,
                verbose=False,
            )[0]
        rows: Rows = result.boxes.data.cpu().numpy().astype(np.float32)
        return rows

    def new_tracker(self, low: float, high: float) -> Tracker:
        """Create a ByteTrack tracker for one camera."""
        return ByteTrack(low, high)


class ByteTrack:
    """Ultralytics' ByteTrack fed with plain detection rows."""

    def __init__(self, low: float, high: float) -> None:
        from ultralytics.engine.results import Boxes  # noqa: PLC0415
        from ultralytics.trackers.byte_tracker import (  # noqa: PLC0415
            BYTETracker,
        )

        self._boxes = Boxes
        self._tracker = BYTETracker(
            SimpleNamespace(
                track_high_thresh=high,
                track_low_thresh=low,
                new_track_thresh=high,
                track_buffer=TRACK_BUFFER,
                match_thresh=0.8,
                fuse_score=True,
            )
        )

    def update(self, detections: Rows, frame: Image) -> Rows:
        """Return rows of x1, y1, x2, y2, track ID, score, class, index."""
        boxes = self._boxes(detections, frame.shape[:2])
        rows: Rows = np.asarray(
            self._tracker.update(boxes, frame), dtype=np.float32
        ).reshape(-1, 8)
        return rows


class TrackedDetector:
    """Detects and tracks one model's objects on one camera."""

    def __init__(
        self, model: Predictor, camera: Camera, track_ids: Iterator[int]
    ) -> None:
        self._model = model
        self._confidence = camera.confidence
        # ByteTrack keeps tracks alive with weak detections, so detect
        # below the camera's threshold and apply that to the tracks.
        self._low = min(TRACK_LOW, camera.confidence)
        self._tracker = model.new_tracker(
            self._low, min(TRACK_HIGH, camera.confidence)
        )
        self._classes = _class_ids(model.labels, camera.labels)
        self._ids = _PublicIds(track_ids)

    def detect(self, frame: Image) -> list[Tracked]:
        """Return the tracked objects in a frame that the camera keeps."""
        rows = self._model.predict(frame, self._low)
        if self._classes is not None:
            rows = rows[np.isin(rows[:, 5], self._classes)]
        tracked = self._tracker.update(rows, frame)
        found = [
            Tracked(
                label=self._model.labels[int(class_id)],
                confidence=float(score),
                box=(float(x1), float(y1), float(x2), float(y2)),
                track_id=self._ids.public(int(track_id)),
                model=self._model.name,
            )
            for x1, y1, x2, y2, track_id, score, class_id, _ in tracked
        ]
        self._ids.end_frame()
        return [item for item in found if item.confidence >= self._confidence]


def _class_ids(
    labels: Mapping[int, str], wanted: tuple[str, ...]
) -> NDArray[np.float32] | None:
    """Return the class IDs to keep, or None to keep every class."""
    if not wanted:
        return None
    return np.array(
        [class_id for class_id, label in labels.items() if label in wanted],
        dtype=np.float32,
    )


@dataclass(frozen=True, slots=True)
class _PublicId:
    value: int
    last_frame: int


class _PublicIds:
    """Maps a tracker's own IDs to IDs unique across every tracker.

    Ultralytics numbers each tracker's tracks from 1, so two models on one
    camera, or a restarted camera, would otherwise reuse IDs.
    """

    def __init__(self, source: Iterator[int]) -> None:
        self._source = source
        self._frame = 0
        self._ids: dict[int, _PublicId] = {}

    def public(self, raw: int) -> int:
        known = self._ids.get(raw)
        value = known.value if known else next(self._source)
        self._ids[raw] = _PublicId(value, self._frame)
        return value

    def end_frame(self) -> None:
        self._frame += 1
        # The tracker forgets a lost track after TRACK_BUFFER frames.
        self._ids = {
            raw: public
            for raw, public in self._ids.items()
            if self._frame - public.last_frame <= TRACK_BUFFER + 1
        }
