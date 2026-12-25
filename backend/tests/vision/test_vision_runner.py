import threading
import time
from collections.abc import Callable, Iterator
from contextlib import closing

import cv2
import numpy as np
import pytest
from vision_fakes import FakeLoader, FakeModel, rows

from watchdog_app.config import Settings
from watchdog_app.domain import (
    AnalysedFrame,
    Camera,
    CameraState,
    CameraStatus,
)
from watchdog_app.vision import runner
from watchdog_app.vision.capture import Image, VideoSource
from watchdog_app.vision.detector import Rows
from watchdog_app.vision.runner import CameraManager

URL = "rtsp://admin:s3cret@cam.local:554/stream"
IMAGE = np.zeros((720, 1920, 3), dtype=np.uint8)


class Source:
    """Delivers `frames` frames, then fails like a dropped stream."""

    def __init__(self, frames: int | None = None) -> None:
        self._left = frames

    def read(self) -> tuple[bool, np.typing.NDArray[np.uint8] | None]:
        time.sleep(0.005)
        if self._left is not None:
            if self._left == 0:
                return False, None
            self._left -= 1
        return True, IMAGE

    def release(self) -> None:
        pass


class Recorder:
    """Collects what listeners receive."""

    def __init__(self) -> None:
        self.frames: list[AnalysedFrame] = []
        self.statuses: list[CameraStatus] = []
        self.calls_after_stop = 0
        self.stopped = False
        self.in_frame_listener = threading.Event()

    def on_frame(self, frame: AnalysedFrame) -> None:
        self.in_frame_listener.set()
        time.sleep(0.05)  # a slow listener, still running during stop
        self._count_late()
        self.frames.append(frame)

    def on_status(self, status: CameraStatus) -> None:
        self._count_late()
        self.statuses.append(status)

    def states(self, camera_id: str = "cam") -> list[CameraState]:
        return [s.state for s in self.statuses if s.camera_id == camera_id]

    def _count_late(self) -> None:
        if self.stopped:
            self.calls_after_stop += 1


def camera(**changes: object) -> Camera:
    return Camera.model_validate(
        {"id": "cam", "name": "Gate", "url": URL, "max_fps": 30.0} | changes
    )


def wait_until(condition: Callable[[], bool], timeout: float = 5.0) -> None:
    deadline = time.monotonic() + timeout
    while not condition():
        assert time.monotonic() < deadline, "timed out"
        time.sleep(0.01)


@pytest.fixture
def recorder() -> Recorder:
    return Recorder()


@pytest.fixture
def make_manager(
    recorder: Recorder,
) -> Iterator[Callable[[Callable[[str], VideoSource | None]], CameraManager]]:
    managers: list[CameraManager] = []
    model = FakeModel("yolo26n.pt", rows((192, 72, 384, 144, 0.9, 2)))

    def make(opener: Callable[[str], VideoSource | None]) -> CameraManager:
        manager = CameraManager(
            Settings(),
            FakeLoader(model),
            recorder.on_frame,
            recorder.on_status,
            open_stream=opener,
        )
        managers.append(manager)
        return manager

    yield make
    for manager in managers:
        manager.close()


def test_analysed_frames_carry_scaled_jpeg_and_fractional_boxes(
    recorder: Recorder, make_manager: Callable[..., CameraManager]
) -> None:
    manager = make_manager(lambda _url: Source())

    manager.start(camera())
    wait_until(lambda: len(recorder.frames) >= 3)

    frame = recorder.frames[-1]
    image = cv2.imdecode(np.frombuffer(frame.jpeg, np.uint8), 1)
    assert image is not None
    assert image.shape == (480, 1280, 3)
    assert (frame.width, frame.height) == (1280, 480)
    assert frame.detections[0].label == "car"
    assert frame.detections[0].box.x1 == pytest.approx(0.1)
    assert frame.detections[0].box.y2 == pytest.approx(0.2)
    assert recorder.states()[:2] == [
        CameraState.CONNECTING,
        CameraState.ONLINE,
    ]


def test_reconnects_after_failures_and_reports_without_address(
    recorder: Recorder, make_manager: Callable[..., CameraManager]
) -> None:
    sources = iter([None, Source(frames=3), Source()])
    manager = make_manager(lambda _url: next(sources))

    manager.start(camera())
    wait_until(lambda: recorder.states().count(CameraState.ONLINE) == 2)

    assert recorder.states() == [
        CameraState.CONNECTING,
        CameraState.ERROR,
        CameraState.ONLINE,
        CameraState.ERROR,
        CameraState.ONLINE,
    ]
    messages = [s.message or "" for s in recorder.statuses[1::2]]
    assert ["Cannot connect" in message for message in messages] == [
        True,
        False,
    ]
    assert not any(
        secret in message
        for message in messages
        for secret in ("cam.local", "554", "s3cret")
    )


def test_pictures_that_become_huge_end_the_stream(
    recorder: Recorder, make_manager: Callable[..., CameraManager]
) -> None:
    class GrowingSource(Source):
        def read(self) -> tuple[bool, np.typing.NDArray[np.uint8] | None]:
            ok, image = super().read()
            if ok:
                return ok, image
            # Looks its size without taking the memory.
            return True, np.broadcast_to(np.uint8(0), (16384, 8192, 3))

    manager = make_manager(lambda _url: GrowingSource(frames=1))

    manager.start(camera())
    wait_until(lambda: CameraState.ERROR in recorder.states())

    assert "8192 x 16384 pixels" in (recorder.statuses[-1].message or "")


def test_no_listener_is_called_after_stop_returns(
    recorder: Recorder, make_manager: Callable[..., CameraManager]
) -> None:
    manager = make_manager(lambda _url: Source())
    manager.start(camera())
    wait_until(lambda: len(recorder.frames) >= 2)
    recorder.in_frame_listener.clear()
    recorder.in_frame_listener.wait(5)

    manager.stop("cam")
    recorder.stopped = True
    time.sleep(0.3)

    assert recorder.calls_after_stop == 0


def test_stop_returns_at_once_while_connecting(
    recorder: Recorder, make_manager: Callable[..., CameraManager]
) -> None:
    release = threading.Event()

    def slow_open(_url: str) -> VideoSource:
        release.wait(5)
        return Source()

    manager = make_manager(slow_open)
    manager.start(camera())
    wait_until(lambda: recorder.states() == [CameraState.CONNECTING])

    started = time.monotonic()
    manager.stop("cam")
    recorder.stopped = True
    assert time.monotonic() - started < 0.5

    release.set()
    time.sleep(0.3)
    assert recorder.calls_after_stop == 0


def test_missing_model_fails_only_its_camera(
    recorder: Recorder, make_manager: Callable[..., CameraManager]
) -> None:
    manager = make_manager(lambda _url: Source())

    manager.start(camera(id="bad", models=("missing.pt",)))
    manager.start(camera(id="good"))
    wait_until(lambda: CameraState.ONLINE in recorder.states("good"))
    wait_until(lambda: CameraState.ERROR in recorder.states("bad"))

    error = [s for s in recorder.statuses if s.camera_id == "bad"][-1]
    assert "missing.pt" in (error.message or "")
    assert recorder.states("bad") == [
        CameraState.CONNECTING,
        CameraState.ERROR,
    ]


def test_unexpected_error_is_reported_and_the_camera_recovers(
    recorder: Recorder,
    make_manager: Callable[..., CameraManager],
    caplog: pytest.LogCaptureFixture,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setattr(runner, "RESTART_DELAY_S", 0.05)
    crashes = iter([True, False])

    def open_after_crash(_url: str) -> VideoSource:
        if next(crashes):
            raise ValueError("boom")
        return Source()

    manager = make_manager(open_after_crash)

    manager.start(camera())
    wait_until(lambda: len(recorder.frames) > 0)

    assert recorder.states() == [
        CameraState.CONNECTING,
        CameraState.ERROR,
        CameraState.CONNECTING,
        CameraState.ONLINE,
    ]
    assert "ValueError" in (recorder.statuses[1].message or "")
    assert "boom" in caplog.text


def test_stopped_camera_is_not_restarted_after_a_crash(
    recorder: Recorder,
    make_manager: Callable[..., CameraManager],
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setattr(runner, "RESTART_DELAY_S", 0.2)

    def broken_open(_url: str) -> VideoSource:
        raise ValueError("boom")

    manager = make_manager(broken_open)
    manager.start(camera())
    wait_until(lambda: CameraState.ERROR in recorder.states())

    manager.stop("cam")
    recorder.stopped = True
    time.sleep(0.5)

    assert recorder.calls_after_stop == 0


class BusyModel(FakeModel):
    """Takes until `release` is set to analyse its first frame."""

    def __init__(self) -> None:
        super().__init__("yolo26n.pt", rows())
        self.busy = threading.Event()
        self.release = threading.Event()

    def predict(self, frame: Image, confidence: float) -> Rows:
        if not self.busy.is_set():
            self.busy.set()
            self.release.wait(5)
        return super().predict(frame, confidence)


def test_a_replaced_run_calls_no_listener_after_stop(
    recorder: Recorder, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(runner, "RESTART_DELAY_S", 0.05)
    model = BusyModel()

    class CrashingSource(Source):
        def read(self) -> tuple[bool, np.typing.NDArray[np.uint8] | None]:
            if model.busy.is_set():
                raise ValueError("boom")
            return super().read()

    sources = iter([CrashingSource(), Source()])
    manager = CameraManager(
        Settings(),
        FakeLoader(model),
        recorder.on_frame,
        recorder.on_status,
        open_stream=lambda _url: next(sources),
    )
    with closing(manager):
        manager.start(camera())
        wait_until(lambda: recorder.states().count(CameraState.ONLINE) == 2)

        manager.stop("cam")
        recorder.stopped = True
        model.release.set()
        time.sleep(0.3)

    assert recorder.calls_after_stop == 0
