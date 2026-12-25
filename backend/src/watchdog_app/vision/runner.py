"""Background threads that capture and analyse each camera."""

import itertools
import logging
import threading
import time
from collections.abc import Callable, Iterator
from dataclasses import dataclass, replace
from functools import partial

from watchdog_app.config import Settings
from watchdog_app.domain import Camera, CameraState, CameraStatus
from watchdog_app.ports import FrameListener, StatusListener
from watchdog_app.vision import capture
from watchdog_app.vision.analogue import correct_analogue
from watchdog_app.vision.analyser import FrameAnalyser
from watchdog_app.vision.capture import LatestFrame
from watchdog_app.vision.detector import (
    ModelError,
    ModelLoader,
    TrackedDetector,
)
from watchdog_app.vision.plates import PlateEngine, PlateReader
from watchdog_app.vision.sources import open_source

log = logging.getLogger(__name__)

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
        open_stream: capture.StreamOpener | None = None,
    ) -> None:
        self._shared = _Shared(
            settings=settings,
            models=models,
            plates=PlateEngine(settings),
            open_stream=open_stream
            or partial(open_source, rtsps_ca_file=settings.rtsps_ca_file),
            track_ids=itertools.count(1),
            on_frame=on_frame,
            on_status=on_status,
        )
        self._runs: dict[str, _CameraRun] = {}
        self._lock = threading.Lock()

    def start(self, camera: Camera) -> None:
        """Start a camera, replacing any run with the same ID."""
        with self._lock:
            self._stop_run(camera.id)
            if not camera.enabled:
                self._shared.on_status(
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
        run = _CameraRun(camera, self._shared, self._restart_later)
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
                # Its other thread may still be analysing a frame.
                crashed.stop()
                self._start_run(crashed.camera)

    def _stop_run(self, camera_id: str) -> None:
        run = self._runs.pop(camera_id, None)
        if run:
            run.stop()


@dataclass(frozen=True, slots=True)
class _Shared:
    """What every camera run shares."""

    settings: Settings
    models: ModelLoader
    plates: PlateEngine
    open_stream: capture.StreamOpener
    track_ids: Iterator[int]
    """One counter for all runs, so no track ID is ever handed out twice."""
    on_frame: FrameListener
    on_status: StatusListener


class _CameraRun:
    """One camera's capture and analysis threads."""

    def __init__(
        self,
        camera: Camera,
        shared: _Shared,
        on_crash: "Callable[[_CameraRun], None]",
    ) -> None:
        self.camera = camera
        self._shared = shared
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
            self._shared.on_status,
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
                log.exception("Camera %s failed", self.camera.id)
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
            self._shared.open_stream,
            self._latest,
            self._stopped,
            self._report,
        )

    def _analyse(self) -> None:
        self._report(CameraState.CONNECTING, None)
        try:
            analyser = self._load_analyser()
        except ModelError as error:
            self._report(CameraState.ERROR, str(error))
            return
        self._capture.start()
        self._analyse_frames(analyser)

    def _analyse_frames(self, analyser: FrameAnalyser) -> None:
        """Analyse the newest frame, at most `max_fps` times a second."""
        interval = 1.0 / self.camera.max_fps
        last_number = 0
        next_due = time.monotonic()
        while not self._stopped.wait(max(next_due - time.monotonic(), 0)):
            frame = self._latest.newer_than(last_number, FRAME_WAIT_S)
            if frame is None:
                continue
            last_number = frame.number
            next_due = time.monotonic() + interval
            if self.camera.analogue:
                frame = replace(frame, image=correct_analogue(frame.image))
            self._emit(self._shared.on_frame, analyser.analyse(frame))

    def _load_analyser(self) -> FrameAnalyser:
        """Load the camera's models, or raise `ModelError`."""
        detectors = [
            TrackedDetector(
                self._shared.models.load(name),
                self.camera,
                self._shared.track_ids,
            )
            for name in self.camera.models
        ]
        return FrameAnalyser(
            self.camera,
            detectors,
            self._load_plate_reader() if self.camera.anpr else None,
            self._shared.settings.plate_detector,
        )

    def _load_plate_reader(self) -> PlateReader:
        try:
            self._shared.plates.load()
        except Exception as error:
            log.exception("Cannot load the number plate reader")
            raise ModelError(
                "The number plate reader cannot be loaded; turn off "
                "ANPR or see the server log."
            ) from error
        return PlateReader(
            self._shared.plates.find, self._shared.settings.vehicle_labels
        )
