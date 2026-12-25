import asyncio
import json
import struct
from pathlib import Path
from typing import Any

import pytest
from tornado.httpclient import HTTPClientError
from tornado.websocket import WebSocketClientConnection

from app_harness import (
    JPEG,
    USER_HEADER,
    Harness,
    async_test,
    detection,
    frame,
    running_app,
    settle,
)
from watchdog_app.domain import CameraState, CameraStatus
from watchdog_app.web import sockets as web_sockets
from watchdog_app.web.app import MAX_SOCKET_MESSAGE_BYTES
from watchdog_app.web.sockets import MAX_UNSENT_UPDATES


async def next_json(socket: WebSocketClientConnection) -> Any:
    message = await socket.read_message()
    assert isinstance(message, str)
    return json.loads(message)


async def follow_updates(app: Harness) -> WebSocketClientConnection:
    """Connect to the updates and skip the initial state."""
    socket = await app.connect("/ws/updates")
    for _ in app.service.cameras():
        await socket.read_message()
    await socket.read_message()
    return socket


@async_test
async def test_frames_carry_header_and_picture(tmp_path: Path) -> None:
    async with running_app(tmp_path) as app:
        camera_id = (await app.add_camera())["id"]
        socket = await app.connect(f"/ws/cameras/{camera_id}")
        await settle()
        app.runner.emit_frame(frame(camera_id, detection(track_id=3)))
        message = await socket.read_message()

    assert isinstance(message, bytes)
    (length,) = struct.unpack(">I", message[:4])
    header = json.loads(message[4 : 4 + length])
    assert message[4 + length :] == JPEG
    assert header["width"] == 640
    assert header["fps"] == 12.5
    assert header["detections"][0]["track_id"] == 3
    assert header["captured_at"].endswith("Z")


@async_test
async def test_frame_sockets_close_for_unknown_and_deleted_cameras(
    tmp_path: Path,
) -> None:
    async with running_app(tmp_path) as app:
        unknown = await app.connect("/ws/cameras/nope")
        unknown_end = await unknown.read_message()
        camera_id = (await app.add_camera())["id"]
        watching = await app.connect(f"/ws/cameras/{camera_id}")
        await settle()
        await app.fetch(f"/api/cameras/{camera_id}", "DELETE")
        watching_end = await watching.read_message()

    assert unknown_end is None
    assert unknown.close_code == 4404
    assert watching_end is None
    assert watching.close_code == 4404


@async_test
async def test_updates_start_with_the_current_state(tmp_path: Path) -> None:
    async with running_app(tmp_path) as app:
        camera_id = (await app.add_camera(enabled=False))["id"]
        socket = await app.connect("/ws/updates")
        first = await next_json(socket)
        second = await next_json(socket)
        app.runner.emit_status(
            CameraStatus(camera_id=camera_id, state=CameraState.ONLINE)
        )
        await app.fetch(
            f"/api/cameras/{camera_id}", "PATCH", {"enabled": True}
        )
        app.runner.emit_status(
            CameraStatus(camera_id=camera_id, state=CameraState.ONLINE)
        )
        connecting = await next_json(socket)
        online = await next_json(socket)

    assert first == {
        "type": "camera",
        "status": {
            "camera_id": camera_id,
            "state": "disabled",
            "message": None,
        },
    }
    assert second == {"type": "mqtt", "connected": False}
    assert connecting["status"]["state"] == "connecting"
    assert online["status"]["state"] == "online"


@async_test
async def test_events_are_announced(tmp_path: Path) -> None:
    async with running_app(tmp_path) as app:
        camera_id = (await app.add_camera())["id"]
        await app.fetch("/api/rules", "POST", {"name": "Any"})
        socket = await follow_updates(app)
        app.runner.emit_frame(frame(camera_id, detection()))
        update = await next_json(socket)

    assert update["type"] == "event"
    assert update["event"]["camera_id"] == camera_id
    assert update["event"]["rule_name"] == "Any"


@async_test
async def test_a_client_that_falls_behind_is_disconnected(
    tmp_path: Path,
) -> None:
    async with running_app(tmp_path) as app:
        socket = await follow_updates(app)
        # Without a pause, nothing is sent until all updates are waiting.
        for number in range(MAX_UNSENT_UPDATES + 1):
            app.publisher.on_change(number % 2 == 0)
        received = 0
        while await socket.read_message() is not None:
            received += 1

    assert received == MAX_UNSENT_UPDATES
    assert socket.close_code == 1008


@async_test
async def test_sockets_beyond_the_limits_are_refused(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(web_sockets, "MAX_SOCKETS", 3)
    monkeypatch.setattr(web_sockets, "MAX_SOCKETS_PER_USER", 2)

    async def is_served(socket: WebSocketClientConnection) -> bool:
        message = await socket.read_message()
        assert message is not None or socket.close_code == 1013
        return message is not None

    async with running_app(tmp_path) as app:

        async def open_as(user_id: str) -> WebSocketClientConnection:
            return await app.connect("/ws/updates", {USER_HEADER: user_id})

        first = await open_as("ada")
        served = [await is_served(first)]
        for user_id in ("ada", "ada", "bob", "eve"):
            served.append(await is_served(await open_as(user_id)))
        first.close()
        async with asyncio.timeout(5):
            while not await is_served(await open_as("eve")):
                await asyncio.sleep(0.01)

    assert served == [True, True, False, True, False]


@async_test
async def test_clients_cannot_send_long_messages(tmp_path: Path) -> None:
    async with running_app(tmp_path) as app:
        socket = await follow_updates(app)
        await socket.write_message(b"x" * (MAX_SOCKET_MESSAGE_BYTES + 1))
        async with asyncio.timeout(5):
            while await socket.read_message() is not None:
                pass

    assert socket.close_code is not None


@async_test
async def test_a_dropout_does_not_repeat_an_alert(tmp_path: Path) -> None:
    async with running_app(tmp_path) as app:
        camera_id = (await app.add_camera())["id"]
        rule = {"name": "Any", "cooldown_seconds": 0}
        await app.fetch("/api/rules", "POST", rule)
        app.runner.emit_frame(frame(camera_id, detection(track_id=1)))
        for state in (CameraState.ERROR, CameraState.ONLINE):
            app.runner.emit_status(
                CameraStatus(camera_id=camera_id, state=state)
            )
        app.runner.emit_frame(
            frame(camera_id, detection(track_id=1), detection(track_id=2))
        )
        await settle()

    tracks = [event.detection.track_id for event in app.publisher.published]
    assert tracks == [1, 2]


@async_test
async def test_callbacks_queued_before_a_change_are_ignored(
    tmp_path: Path,
) -> None:
    async with running_app(tmp_path) as app:
        await app.fetch("/api/rules", "POST", {"name": "Any"})
        kept_id = (await app.add_camera())["id"]
        deleted_id = (await app.add_camera())["id"]
        socket = await follow_updates(app)
        # Queue callbacks from the old runs, then change the cameras before
        # the loop gets to them.
        app.runner.emit_status(
            CameraStatus(camera_id=kept_id, state=CameraState.ONLINE)
        )
        app.runner.emit_frame(frame(kept_id, detection()))
        app.runner.emit_status(
            CameraStatus(camera_id=deleted_id, state=CameraState.ONLINE)
        )
        app.runner.emit_frame(frame(deleted_id, detection()))
        app.service.update_camera(kept_id, {"enabled": False})
        app.service.delete_camera(deleted_id)
        await settle()
        update = await next_json(socket)
        cameras = json.loads((await app.fetch("/api/cameras")).body)
        events = json.loads((await app.fetch("/api/events")).body)

    assert update["status"] == {
        "camera_id": kept_id,
        "state": "disabled",
        "message": None,
    }
    assert [(c["id"], c["status"]["state"]) for c in cameras] == [
        (kept_id, "disabled")
    ]
    assert events["events"] == []


@async_test
async def test_other_origins_cannot_open_sockets(tmp_path: Path) -> None:
    async with running_app(tmp_path) as app:
        with pytest.raises(HTTPClientError) as refused:
            await app.connect(
                "/ws/updates", {"Origin": "https://evil.example"}
            )

    assert refused.value.code == 403
