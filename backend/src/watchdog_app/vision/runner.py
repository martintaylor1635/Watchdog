"""Background threads that capture and analyse each camera."""

import itertools
import logging
import threading
import time
from collections import deque
from collections.abc import Callable, Iterator
from dataclasses import dataclass

import cv2
import numpy as np

from watchdog_app.config import Settings
from watchdog_app.domain import (
    PLATE_LABEL,
    AnalysedFrame,
    Box,
    Camera,
    CameraState,
    CameraStatus,
    Detection,
)
from watchdog_app.ports import FrameListener, StatusListener
from watchdog_app.vision import capture
from watchdog_app.vision.capture import Frame, Image, LatestFrame
from watchdog_app.vision.detector import (
    ModelError,
    ModelLoader,
    Tracked,
    TrackedDetector,
)
from watchdog_app.vision.plates import (
    PixelBox,
    PlateEngine,
    PlateFindings,
    PlateReader,
)

logger = logging.getLogger(__name__)

JPEG_QUALITY = 80
JPEG_MAX_WIDTH = 1280
FPS_WINDOW = 30
FRAME_WAIT_S = 0.5
CLOSE_TIMEOUT_S = 5.0
RESTART_DELAY_S = 10.0


class CameraManager:
    """Runs every started camera in its own threads."""

    def __init__(
        self,
        settings: Settings,
        models: ModelLoader,
        on_frame: FrameListener,
        on_status: StatusListener,
        *,
        open_stream: capture.StreamOpener = capture.open_stream,
    ) -> None:
        self._settings = settings
        self._models = models
        self._on_frame = on_frame
        self._on_status = on_status
        self._open_stream = open_stream
        self._plates = PlateEngine(settings)
        # Shared by all runs, so no track ID is ever handed out twice.
        self._track_ids = itertools.count(1)
        self._runs: dict[str, _CameraRun] = {}
        self._lock = threading.Lock()

    def start(self, camera: Camera) -> None:
        """Start a camera, replacing any run with the same ID."""
        with self._lock:
            self._stop_run(camera.id)
            if not camera.enabled:
                self._on_status(
                    CameraStatus(
                        camera_id=camera.id, state=CameraState.DISABLED
                    )
                )
                return
            self._start_run(camera)

    def stop(self, camera_id: str) -> None:
        """Stop a camera without waiting for its connection to close."""
        with self._lock:
            self._stop_run(camera_id)

    def close(self) -> None:
        """Stop every camera and wait briefly for the threads to end."""
        with self._lock:
            runs = list(self._runs.values())
            self._runs.clear()
        for run in runs:
            run.stop()
        deadline = time.monotonic() + CLOSE_TIMEOUT_S
        for run in runs:
            run.join(max(deadline - time.monotonic(), 0.0))

    def _start_run(self, camera: Camera) -> None:
        run = _CameraRun(
            camera,
            _RunServices(
                self._settings,
                self._models,
                self._plates,
                self._open_stream,
                self._track_ids,
            ),
            self._on_frame,
            self._on_status,
            self._restart_later,
        )
        self._runs[camera.id] = run
        run.start()

    def _restart_later(self, crashed: "_CameraRun") -> None:
        timer = threading.Timer(RESTART_DELAY_S, self._restart, [crashed])
        timer.daemon = True
        timer.start()

    def _restart(self, crashed: "_CameraRun") -> None:
        with self._lock:
            # The camera may have been stopped or changed in the meantime.
            if self._runs.get(crashed.camera.id) is crashed:
                self._start_run(crashed.camera)

    def _stop_run(self, camera_id: str) -> None:
        run = self._runs.pop(camera_id, None)
        if run:
            run.stop()


@dataclass(frozen=True, slots=True)
class _RunServices:
    """What every camera run shares."""

    settings: Settings
    models: ModelLoader
    plates: PlateEngine
    open_stream: capture.StreamOpener
    track_ids: Iterator[int]


class _CameraRun:
    """One camera's capture and analysis threads."""

    def __init__(
        self,
        camera: Camera,
        services: _RunServices,
        on_frame: FrameListener,
        on_status: StatusListener,
        on_crash: "Callable[[_CameraRun], None]",
    ) -> None:
        self.camera = camera
        self._services = services
        self._on_frame = on_frame
        self._on_status = on_status
        self._on_crash = on_crash
        self._latest = LatestFrame()
        self._stopped = threading.Event()
        # Held while calling a listener, so that `stop` waits for a call
        # in progress. Re-entrant so a listener may stop its own camera.
        self._gate = threading.RLock()
        self._closed = False
        name = f"camera-{camera.id}"
        self._analysis = threading.Thread(
            target=self._guarded(self._analyse),
            name=f"{name}-analysis",
            daemon=True,
        )
        self._capture = threading.Thread(
            target=self._guarded(self._capture_frames),
            name=f"{name}-capture",
            daemon=True,
        )

    def start(self) -> None:
        self._analysis.start()

    def stop(self) -> None:
        self._stopped.set()
        with self._gate:
            self._closed = True

    def join(self, timeout: float) -> None:
        deadline = time.monotonic() + timeout
        for thread in (self._analysis, self._capture):
            if thread.is_alive():
                thread.join(max(deadline - time.monotonic(), 0.0))

    def _emit[T](self, listener: Callable[[T], None], value: T) -> None:
        with self._gate:
            if not self._closed:
                listener(value)

    def _report(self, state: CameraState, message: str | None) -> None:
        self._emit(
            self._on_status,
            CameraStatus(
                camera_id=self.camera.id, state=state, message=message
            ),
        )

    def _guarded(self, target: Callable[[], None]) -> Callable[[], None]:
        """Report an unexpected error, end the run and ask for a new one."""

        def run() -> None:
            try:
                target()
            except Exception as error:
                logger.exception("Camera %s failed", self.camera.id)
                self._report(
                    CameraState.ERROR,
                    f"Unexpected {type(error).__name__} while processing "
                    "video; see the server log. Retrying in "
                    f"{RESTART_DELAY_S:g} s.",
                )
                self._stopped.set()
                self._on_crash(self)

        return run

    def _capture_frames(self) -> None:
        capture.capture_frames(
            self.camera.url,
            self._services.open_stream,
            self._latest,
            self._stopped,
            self._report,
        )

    def _analyse(self) -> None:
        self._report(CameraState.CONNECTING, None)
        analyser = self._prepare()
        if analyser is None:
            return
        self._capture.start()
        interval = 1.0 / self.camera.max_fps
        last_number = 0
        next_due = time.monotonic()
        while not self._stopped.wait(max(next_due - time.monotonic(), 0)):
            frame = self._latest.newer_than(last_number, FRAME_WAIT_S)
            if frame is None:
                continue
            last_number = frame.number
            next_due = time.monotonic() + interval
            self._emit(self._on_frame, analyser.analyse(frame))

    def _prepare(self) -> "_Analyser | None":
        """Load the camera's models, or report why they cannot be used."""
        try:
            detectors = [
                TrackedDetector(
                    self._services.models.load(name),
                    self.camera,
                    self._services.track_ids,
                )
                for name in self.camera.models
            ]
        except ModelError as error:
            self._report(CameraState.ERROR, str(error))
            return None
        plates = None
        if self.camera.anpr:
            try:
                self._services.plates.load()
            except Exception:
                logger.exception("Cannot load the number plate reader")
                self._report(
                    CameraState.ERROR,
                    "The number plate reader cannot be loaded; turn off "
                    "ANPR or see the server log.",
                )
                return None
            plates = PlateReader(
                self._services.plates.find,
                self._services.settings.vehicle_labels,
            )
        return _Analyser(
            self.camera,
            detectors,
            plates,
            self._services.settings.plate_detector,
        )


class _Analyser:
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
        detections = self._detections(objects, findings, width, height)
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

    def _detections(
        self,
        objects: list[Tracked],
        findings: PlateFindings,
        width: int,
        height: int,
    ) -> tuple[Detection, ...]:
        def fraction(box: PixelBox) -> Box:
            return Box(
                x1=_clamp(box[0] / width),
                y1=_clamp(box[1] / height),
                x2=_clamp(box[2] / width),
                y2=_clamp(box[3] / height),
            )

        tracked = []
        for found in objects:
            plate = findings.tracks.get(found.track_id)
            tracked.append(
                Detection(
                    label=found.label,
                    confidence=found.confidence,
                    box=fraction(found.box),
                    model=found.model,
                    track_id=found.track_id,
                    plate=plate.text if plate else None,
                    plate_box=fraction(plate.box)
                    if plate and plate.box
                    else None,
                )
            )
        standalone = [
            Detection(
                label=PLATE_LABEL,
                confidence=read.detector_confidence,
                box=fraction(read.box),
                model=self._plate_model,
                plate=read.text,
                plate_box=fraction(read.box),
            )
            for read in findings.standalone
            if self._keeps_plates(read.detector_confidence)
        ]
        return (*tracked, *standalone)

    def _keeps_plates(self, confidence: float) -> bool:
        labels = self._camera.labels
        return confidence >= self._camera.confidence and (
            not labels or PLATE_LABEL in labels
        )

    def _fps(self) -> float:
        span = self._times[-1] - self._times[0]
        return (len(self._times) - 1) / span if span > 0 else 0.0


def _clamp(value: float) -> float:
    return min(max(value, 0.0), 1.0)


def _encode_jpeg(image: Image) -> tuple[bytes, int, int]:
    """Encode for viewers, scaled down to at most JPEG_MAX_WIDTH."""
    height, width = image.shape[:2]
    if width > JPEG_MAX_WIDTH:
        height = round(height * JPEG_MAX_WIDTH / width)
        width = JPEG_MAX_WIDTH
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
