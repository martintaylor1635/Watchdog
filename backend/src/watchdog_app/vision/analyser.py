"""Turns one camera's frames into detections and pictures for viewers."""

import time
from collections import deque
from collections.abc import Mapping

import cv2
import numpy as np

from watchdog_app.domain import (
    PLATE_LABEL,
    AnalysedFrame,
    Box,
    Camera,
    Detection,
)
from watchdog_app.vision.capture import Frame, Image
from watchdog_app.vision.detector import PixelBox, Tracked, TrackedDetector
from watchdog_app.vision.plates import (
    PlateFindings,
    PlateRead,
    PlateReader,
    TrackPlate,
)

JPEG_QUALITY = 80
JPEG_MAX_WIDTH = 1280
JPEG_MAX_HEIGHT = 2560
"""Room for upright pictures; without it a camera could fill the disk with
very high ones."""
FPS_WINDOW = 30


class FrameAnalyser:
    """Turns frames into analysed frames for one camera."""

    def __init__(
        self,
        camera: Camera,
        detectors: list[TrackedDetector],
        plates: PlateReader | None,
        plate_model: str,
    ) -> None:
        self._camera = camera
        self._detectors = detectors
        self._plates = plates
        self._plate_model = plate_model
        self._times: deque[float] = deque(maxlen=FPS_WINDOW)

    def analyse(self, frame: Frame) -> AnalysedFrame:
        """Detect, track and read plates in a frame, and encode it."""
        started = time.perf_counter()
        objects = [
            found
            for detector in self._detectors
            for found in detector.detect(frame.image)
        ]
        findings = (
            self._plates.read(frame.image, objects, time.monotonic())
            if self._plates
            else PlateFindings({}, [])
        )
        inference_ms = (time.perf_counter() - started) * 1000
        height, width = frame.image.shape[:2]
        detections = (
            *_object_detections(objects, findings.tracks, width, height),
            *self._plate_detections(findings.standalone, width, height),
        )
        jpeg, jpeg_width, jpeg_height = _encode_jpeg(frame.image)
        self._times.append(time.monotonic())
        return AnalysedFrame(
            camera_id=self._camera.id,
            captured_at=frame.captured_at,
            width=jpeg_width,
            height=jpeg_height,
            jpeg=jpeg,
            detections=detections,
            fps=self._fps(),
            inference_ms=inference_ms,
        )

    def _plate_detections(
        self, reads: list[PlateRead], width: int, height: int
    ) -> list[Detection]:
        """Describe the plates found without a vehicle."""
        return [
            Detection(
                label=PLATE_LABEL,
                confidence=read.detector_confidence,
                box=_fractional(read.box, width, height),
                model=self._plate_model,
                plate=read.text,
                plate_box=_fractional(read.box, width, height),
            )
            for read in reads
            if self._keeps_plates(read.detector_confidence)
        ]

    def _keeps_plates(self, confidence: float) -> bool:
        labels = self._camera.labels
        return confidence >= self._camera.confidence and (
            not labels or PLATE_LABEL in labels
        )

    def _fps(self) -> float:
        span = self._times[-1] - self._times[0]
        return (len(self._times) - 1) / span if span > 0 else 0.0


def _object_detections(
    objects: list[Tracked],
    plates: Mapping[int, TrackPlate],
    width: int,
    height: int,
) -> list[Detection]:
    """Describe the tracked objects, with the plates of the vehicles."""
    detections = []
    for found in objects:
        plate = plates.get(found.track_id)
        detections.append(
            Detection(
                label=found.label,
                confidence=found.confidence,
                box=_fractional(found.box, width, height),
                model=found.model,
                track_id=found.track_id,
                plate=plate.text if plate else None,
                plate_box=_fractional(plate.box, width, height)
                if plate and plate.box
                else None,
            )
        )
    return detections


def _fractional(box: PixelBox, width: int, height: int) -> Box:
    x1, y1, x2, y2 = box
    return Box(
        x1=_clamp(x1 / width),
        y1=_clamp(y1 / height),
        x2=_clamp(x2 / width),
        y2=_clamp(y2 / height),
    )


def _clamp(value: float) -> float:
    return min(max(value, 0.0), 1.0)


def _encode_jpeg(image: Image) -> tuple[bytes, int, int]:
    """Encode for viewers, scaled down to the greatest size they get."""
    height, width = image.shape[:2]
    scale = min(JPEG_MAX_WIDTH / width, JPEG_MAX_HEIGHT / height)
    if scale < 1:
        width = max(1, round(width * scale))
        height = max(1, round(height * scale))
        image = np.asarray(
            cv2.resize(image, (width, height), interpolation=cv2.INTER_AREA),
            dtype=np.uint8,
        )
    ok, encoded = cv2.imencode(
        ".jpg", image, [cv2.IMWRITE_JPEG_QUALITY, JPEG_QUALITY]
    )
    if not ok:
        raise RuntimeError("OpenCV could not encode a JPEG")
    return encoded.tobytes(), width, height
