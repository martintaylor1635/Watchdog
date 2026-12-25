"""A real server with a fake camera runner, model catalog and publisher."""

import asyncio
import functools
import json
import threading
from collections.abc import AsyncIterator, Callable, Coroutine
from contextlib import asynccontextmanager
from dataclasses import dataclass, field
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

from tornado.httpclient import AsyncHTTPClient, HTTPRequest, HTTPResponse
from tornado.httputil import HTTPServerRequest
from tornado.netutil import bind_sockets
from tornado.websocket import WebSocketClientConnection, websocket_connect

from watchdog_app.auth.accounts import Accounts
from watchdog_app.auth.authenticator import (
    Authenticator,
    Route,
    Session,
    User,
)
from watchdog_app.domain import (
    AnalysedFrame,
    Box,
    Camera,
    CameraStatus,
    CaptureDevice,
    Detection,
    Event,
    FoundDevice,
    ModelInfo,
    Role,
)
from watchdog_app.onvif.device import describe_device
from watchdog_app.ports import FrameListener, StatusListener
from watchdog_app.service import WatchdogService
from watchdog_app.storage import Storage
from watchdog_app.web.app import make_app, make_server

JPEG = b"\xff\xd8 not really a picture \xff\xd9"
MODEL = "yolo26n.pt"
USER_HEADER = "X-Test-User"
"""Names the user who sends a request, if not the usual one."""
NOON = datetime(2026, 12, 24, 12, 0, tzinfo=UTC)


def async_test[**P](
    test: Callable[P, Coroutine[Any, Any, None]],
) -> Callable[P, None]:
    """Run an async test function in a fresh event loop."""

    @functools.wraps(test)
    def run(*args: P.args, **kwargs: P.kwargs) -> None:
        asyncio.run(test(*args, **kwargs))

    return run


def detection(
    label: str = "car",
    confidence: float = 0.9,
    track_id: int | None = None,
    plate: str | None = None,
) -> Detection:
    """Return a detection in the middle of the frame."""
    return Detection(
        label=label,
        confidence=confidence,
        box=Box(x1=0.25, y1=0.25, x2=0.75, y2=0.75),
        model=MODEL,
        track_id=track_id,
        plate=plate,
    )


def frame(
    camera_id: str,
    *detections: Detection,
    captured_at: datetime | None = None,
) -> AnalysedFrame:
    """Return an analysed frame."""
    return AnalysedFrame(
        camera_id=camera_id,
        captured_at=captured_at or datetime.now(UTC),
        width=640,
        height=480,
        jpeg=JPEG,
        detections=detections,
        fps=12.5,
        inference_ms=7.25,
    )


def event(
    event_id: str,
    occurred_at: datetime = NOON,
    camera_id: str = "cam1",
    label: str = "car",
    plate: str | None = None,
) -> Event:
    """Return an event that one detection raised."""
    return Event(
        id=event_id,
        occurred_at=occurred_at,
        rule_id="r1",
        rule_name="Cars",
        camera_id=camera_id,
        camera_name="Drive",
        detection=detection(label=label, plate=plate),
    )


class FakeRunner:
    """Records which cameras run and calls listeners from other threads."""

    def __init__(
        self, on_frame: FrameListener, on_status: StatusListener
    ) -> None:
        self.on_frame = on_frame
        self.on_status = on_status
        self.running: dict[str, Camera] = {}

    def start(self, camera: Camera) -> None:
        self.running[camera.id] = camera

    def stop(self, camera_id: str) -> None:
        self.running.pop(camera_id, None)

    def close(self) -> None:
        self.running.clear()

    def emit_frame(self, analysed: AnalysedFrame) -> None:
        self._from_thread(self.on_frame, analysed)

    def emit_status(self, status: CameraStatus) -> None:
        self._from_thread(self.on_status, status)

    @staticmethod
    def _from_thread(listener: Callable[[Any], None], value: object) -> None:
        thread = threading.Thread(target=listener, args=(value,))
        thread.start()
        thread.join()


class FakeCatalog:
    """Knows the models it was given; notes which threads describe them."""

    def __init__(self, names: frozenset[str] = frozenset({MODEL})) -> None:
        self._names = names
        self.describing_threads: list[threading.Thread] = []

    def names(self) -> frozenset[str]:
        return self._names

    def describe(self) -> list[ModelInfo]:
        self.describing_threads.append(threading.current_thread())
        return [
            ModelInfo(name=name, labels=("car", "person"), builtin=True)
            for name in sorted(self._names)
        ]


@dataclass
class FakePublisher:
    """Collects published events."""

    on_change: Callable[[bool], None]
    connected: bool = False
    published: list[Event] = field(default_factory=list)

    def start(self) -> None:
        pass

    def publish(self, event: Event) -> None:
        self.published.append(event)

    def close(self) -> None:
        pass


class FakeFinder:
    """Finds a camera and a card; asks real addresses for streams."""

    describe = staticmethod(describe_device)

    async def network_devices(self) -> list[FoundDevice]:
        return [FoundDevice(name="Gate", url="onvif://10.0.0.5")]

    def capture_devices(self) -> list[CaptureDevice]:
        return [CaptureDevice(name="Card", url="v4l2:///dev/video0")]


class SignedInAdministrator:
    """Takes every request for one of an administrator."""

    login_url = "http://localhost:8080/auth/login"
    logout_url = "/auth/logout"

    def __init__(self, storage: Storage) -> None:
        self.accounts = Accounts(storage, admin_emails=(), admin_ids=["1"])

    async def session(self, request: HTTPServerRequest) -> Session:
        return Session(
            User(request.headers.get(USER_HEADER, "1"), "Ada"),
            find_role=lambda: Role.ADMIN,
            expires_at=datetime.max.replace(tzinfo=UTC),
        )

    def routes(self) -> list[Route]:
        return []


@dataclass
class Harness:
    """A running server and its fakes."""

    port: int
    service: WatchdogService
    runner: FakeRunner
    catalog: FakeCatalog
    publisher: FakePublisher
    client: AsyncHTTPClient
    sockets: list[WebSocketClientConnection] = field(default_factory=list)

    async def fetch(
        self,
        path: str,
        method: str = "GET",
        body: object = None,
        headers: dict[str, str] | None = None,
    ) -> HTTPResponse:
        """Send a request; a body other than bytes is sent as JSON."""
        if body is not None and not isinstance(body, bytes):
            body = json.dumps(body).encode()
            headers = {"Content-Type": "application/json", **(headers or {})}
        return await self.client.fetch(
            f"http://127.0.0.1:{self.port}{path}",
            method=method,
            body=body,
            headers=headers,
            raise_error=False,
            allow_nonstandard_methods=True,
        )

    async def connect(
        self, path: str, headers: dict[str, str] | None = None
    ) -> WebSocketClientConnection:
        """Open a WebSocket that closes when the app stops."""
        request = HTTPRequest(
            f"ws://127.0.0.1:{self.port}{path}", headers=headers
        )
        socket = await websocket_connect(request)
        self.sockets.append(socket)
        return socket

    async def add_camera(self, **fields: object) -> dict[str, Any]:
        """Add a camera through the API and return its view."""
        body = {"name": "Drive", "url": "rtsp://cam.local/stream", **fields}
        response = await self.fetch("/api/cameras", "POST", body)
        assert response.code == 201, response.body
        view: dict[str, Any] = json.loads(response.body)
        return view


async def settle() -> None:
    """Let the loop run callbacks that other threads queued."""
    await asyncio.sleep(0)
    await asyncio.sleep(0)


@asynccontextmanager
async def running_app(
    data_dir: Path,
    catalog: FakeCatalog | None = None,
    static_dir: Path | None = None,
    authenticator: Authenticator | None = None,
) -> AsyncIterator[Harness]:
    """Serve the application on a free port until the block ends."""
    storage = Storage(data_dir)
    catalog = catalog or FakeCatalog()
    runners: list[FakeRunner] = []
    publishers: list[FakePublisher] = []

    def make_runner(
        on_frame: FrameListener, on_status: StatusListener
    ) -> FakeRunner:
        runners.append(FakeRunner(on_frame, on_status))
        return runners[0]

    def make_publisher(on_change: Callable[[bool], None]) -> FakePublisher:
        publishers.append(FakePublisher(on_change))
        return publishers[0]

    service = WatchdogService(storage, catalog, make_runner, make_publisher)
    service.start()
    sockets = bind_sockets(0, "127.0.0.1")
    server = make_server(
        make_app(
            service,
            catalog,
            FakeFinder(),
            authenticator or SignedInAdministrator(storage),
            static_dir,
        )
    )
    server.add_sockets(sockets)
    harness = Harness(
        port=sockets[0].getsockname()[1],
        service=service,
        runner=runners[0],
        catalog=catalog,
        publisher=publishers[0],
        client=AsyncHTTPClient(force_instance=True),
    )
    try:
        yield harness
    finally:
        for socket in harness.sockets:
            socket.close()
        harness.client.close()
        server.stop()
        await server.close_all_connections()
        service.close()
        storage.close()
