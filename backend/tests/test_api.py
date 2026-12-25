import asyncio
import json
import threading
from pathlib import Path
from typing import Any

import pytest

from app_harness import (
    JPEG,
    MODEL,
    USER_HEADER,
    FakeCatalog,
    async_test,
    detection,
    frame,
    running_app,
    settle,
)
from fake_onvif import onvif_device
from watchdog_app.domain import Camera
from watchdog_app.storage import EventPage, EventQuery, Storage
from watchdog_app.web import api as web_api
from watchdog_app.web import app as web_app
from watchdog_app.web.api import (
    MAX_WAITING_SEARCHES,
    MAX_WAITING_SEARCHES_PER_USER,
)
from watchdog_app.web.app import MAX_BODY_BYTES

SECRET_URL = "rtsp://admin:hunter2@cam.local:554/stream"


def body(response: Any) -> Any:
    return json.loads(response.body)


@async_test
async def test_camera_password_is_kept_but_never_shown(tmp_path: Path) -> None:
    async with running_app(tmp_path) as app:
        created = await app.add_camera(url=SECRET_URL)
        camera_id = created["id"]
        renamed = await app.fetch(
            f"/api/cameras/{camera_id}", "PATCH", {"name": "Gate"}
        )
        resent = await app.fetch(
            f"/api/cameras/{camera_id}", "PATCH", {"url": created["url"]}
        )
        listed = await app.fetch("/api/cameras")

        assert created["url"] == "rtsp://admin:***@cam.local:554/stream"
        assert created["status"]["state"] == "connecting"
        assert body(renamed)["name"] == "Gate"
        assert app.runner.running[camera_id].url == SECRET_URL
        assert app.runner.running[camera_id].name == "Gate"
        assert resent.code == 422
        assert set(body(resent)["error"]["fields"]) == {"url"}
        assert b"hunter2" not in listed.body + renamed.body


@pytest.mark.parametrize(
    ("payload", "content_type", "code", "fields"),
    [
        (
            {"name": "A", "url": SECRET_URL, "models": ["gone.pt"]},
            "application/json",
            422,
            {"models"},
        ),
        (
            {"name": "A", "url": SECRET_URL, "colour": "red"},
            "application/json",
            422,
            {"colour"},
        ),
        (
            {"name": " ", "url": "http://admin:hunter2@cam.local/"},
            "application/json",
            422,
            {"name", "url"},
        ),
        ([SECRET_URL], "application/json", 422, set()),
        (b"{not json", "application/json", 400, set()),
        ({"name": "A", "url": SECRET_URL}, "text/plain", 415, set()),
    ],
    ids=[
        "unknown model",
        "unknown field",
        "bad values",
        "array",
        "json",
        "type",
    ],
)
@async_test
async def test_invalid_camera_is_refused(
    tmp_path: Path,
    payload: object,
    content_type: str,
    code: int,
    fields: set[str],
) -> None:
    async with running_app(tmp_path) as app:
        response = await app.fetch(
            "/api/cameras", "POST", payload, {"Content-Type": content_type}
        )
        listed = await app.fetch("/api/cameras")

    error = body(response)["error"]
    assert response.code == code
    assert set(error["fields"]) == fields
    assert error["message"]
    assert all(m.endswith(".") for m in error["fields"].values())
    assert b"hunter2" not in response.body
    assert body(listed) == []


@async_test
async def test_patch_validates_the_merged_camera(tmp_path: Path) -> None:
    async with running_app(tmp_path) as app:
        camera_id = (await app.add_camera(anpr=True))["id"]
        too_confident = await app.fetch(
            f"/api/cameras/{camera_id}", "PATCH", {"confidence": 2}
        )
        disabled = await app.fetch(
            f"/api/cameras/{camera_id}", "PATCH", {"enabled": False}
        )
        missing = await app.fetch("/api/cameras/nope", "PATCH", {})

        assert set(body(too_confident)["error"]["fields"]) == {"confidence"}
        assert body(disabled)["anpr"] is True
        assert body(disabled)["status"]["state"] == "disabled"
        assert camera_id not in app.runner.running
        assert missing.code == 404


@async_test
async def test_camera_whose_model_vanished_still_starts(
    tmp_path: Path,
) -> None:
    storage = Storage(tmp_path)
    storage.save_camera(
        Camera(
            id="old", name="Old", url="rtsp://cam.local/", models=("gone.pt",)
        )
    )
    storage.close()

    async with running_app(tmp_path) as app:
        listed = await app.fetch("/api/cameras")

        assert [c["id"] for c in body(listed)] == ["old"]
        assert "old" in app.runner.running


@async_test
async def test_a_camera_that_cannot_start_shows_an_error(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    async with running_app(tmp_path) as app:

        def fail(_camera: Camera) -> None:
            raise RuntimeError

        with monkeypatch.context() as broken:
            broken.setattr(app.runner, "start", fail)
            failed = await app.add_camera()
        path = f"/api/cameras/{failed['id']}"
        repaired = await app.fetch(path, "PATCH", {"anpr": True})

    assert failed["status"]["state"] == "error"
    assert failed["status"]["message"]
    assert body(repaired)["status"]["state"] == "connecting"


@async_test
async def test_matching_frames_become_events(tmp_path: Path) -> None:
    async with running_app(tmp_path) as app:
        camera_id = (await app.add_camera())["id"]
        rule = await app.fetch(
            "/api/rules",
            "POST",
            {"name": "Plates", "plates": ["AB*"], "cooldown_seconds": 0},
        )
        rule_id = body(rule)["id"]
        for _ in range(2):
            app.runner.emit_frame(
                frame(camera_id, detection(track_id=1, plate="AB12CD"))
            )
        app.runner.emit_frame(frame(camera_id, detection(plate="ZZ1")))
        await settle()
        await app.fetch(f"/api/rules/{rule_id}", "DELETE")
        await app.fetch(f"/api/cameras/{camera_id}", "DELETE")

        found = body(await app.fetch("/api/events?plate=b1-2"))
        before_all = body(
            await app.fetch("/api/events?until=1970-01-01T00:00:00Z")
        )
        not_found = body(await app.fetch("/api/events?label=person"))
        event = found["events"][0]
        snapshot = await app.fetch(f"/api/events/{event['id']}/snapshot")
        no_snapshot = await app.fetch("/api/events/nope/snapshot")

        assert rule.code == 201
        assert len(found["events"]) == 1
        assert found["next_cursor"] is None
        assert event["rule_name"] == "Plates"
        assert event["camera_name"] == "Drive"
        assert event["detection"]["plate"] == "AB12CD"
        assert not_found["events"] == []
        assert before_all["events"] == []
        assert [e.id for e in app.publisher.published] == [event["id"]]
        assert snapshot.body == JPEG
        assert snapshot.headers["Content-Type"] == "image/jpeg"
        assert no_snapshot.code == 404


@async_test
async def test_rules_are_listed_changed_and_removed(tmp_path: Path) -> None:
    async with running_app(tmp_path) as app:
        rule = body(await app.fetch("/api/rules", "POST", {"name": "Any"}))
        path = f"/api/rules/{rule['id']}"
        changed = body(await app.fetch(path, "PATCH", {"labels": ["car"]}))
        invalid = await app.fetch(path, "PATCH", {"min_confidence": 2})
        listed = body(await app.fetch("/api/rules"))
        removed = await app.fetch(path, "DELETE")
        listed_after = body(await app.fetch("/api/rules"))
        missing = await app.fetch(path, "PATCH", {})

    assert changed == {**rule, "labels": ["car"]}
    assert set(body(invalid)["error"]["fields"]) == {"min_confidence"}
    assert listed == [changed]
    assert removed.code == 204
    assert listed_after == []
    assert missing.code == 404


@pytest.mark.parametrize(
    ("query", "field"),
    [
        ("limit=0", "limit"),
        ("limit=201", "limit"),
        ("limit=many", "limit"),
        ("cursor=x", "cursor"),
        ("until=yesterday", "until"),
        ("until=2026-12-24T12:00:00", "until"),
    ],
)
@async_test
async def test_bad_event_queries_name_the_field(
    tmp_path: Path, query: str, field: str
) -> None:
    async with running_app(tmp_path) as app:
        response = await app.fetch(f"/api/events?{query}")

    assert response.code == 422
    assert set(body(response)["error"]["fields"]) == {field}


@async_test
async def test_events_are_read_off_the_event_loop(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    threads: list[threading.Thread] = []
    async with running_app(tmp_path) as app:
        read_events = app.service.events

        def noting_the_thread(query: EventQuery) -> EventPage:
            threads.append(threading.current_thread())
            return read_events(query)

        monkeypatch.setattr(app.service, "events", noting_the_thread)
        response = await app.fetch("/api/events?plate=ab")

    assert response.code == 200
    assert len(threads) == 1
    assert threads[0] is not threading.main_thread()


@async_test
async def test_models_are_described_off_the_event_loop(
    tmp_path: Path,
) -> None:
    catalog = FakeCatalog(frozenset({MODEL, "custom.onnx"}))
    async with running_app(tmp_path, catalog) as app:
        response = await app.fetch("/api/models")

    assert [m["name"] for m in body(response)] == ["custom.onnx", MODEL]
    assert catalog.describing_threads[0] is not threading.main_thread()


@async_test
async def test_health_and_unknown_api_paths(tmp_path: Path) -> None:
    async with running_app(tmp_path) as app:
        health = await app.fetch("/api/health")
        unknown = await app.fetch("/api/nothing/here")
        wrong_method = await app.fetch("/api/health", "DELETE")

    assert body(health) == {"status": "ok", "mqtt_connected": False}
    assert unknown.code == 404
    assert body(unknown)["error"]["fields"] == {}
    assert wrong_method.code == 405
    assert "error" in body(wrong_method)


@async_test
async def test_front_end_routes_fall_back_to_index(tmp_path: Path) -> None:
    static = tmp_path / "static"
    (static / "assets").mkdir(parents=True)
    (static / "index.html").write_text("<p>app</p>")
    (static / "assets" / "app-1a2b.js").write_text("run()")
    async with running_app(tmp_path / "data", static_dir=static) as app:
        route = await app.fetch("/cameras/abc")
        asset = await app.fetch("/assets/app-1a2b.js")
        missing_asset = await app.fetch("/assets/app-old.js")
        api = await app.fetch("/api/nothing")

    assert route.body == b"<p>app</p>"
    assert route.headers["Cache-Control"] == "no-store"
    assert asset.body == b"run()"
    assert "immutable" in asset.headers["Cache-Control"]
    assert missing_asset.code == 404
    assert api.code == 404
    assert "error" in body(api)


@async_test
async def test_other_sites_cannot_show_the_app(tmp_path: Path) -> None:
    (tmp_path / "index.html").write_text("<p>app</p>")
    async with running_app(tmp_path / "data", static_dir=tmp_path) as app:
        page = await app.fetch("/")

    assert page.headers["X-Frame-Options"] == "DENY"
    assert "frame-ancestors 'none'" in page.headers["Content-Security-Policy"]


@async_test
async def test_files_beside_the_front_end_stay_unknown(tmp_path: Path) -> None:
    static = tmp_path / "static"
    static.mkdir()
    (static / "index.html").write_text("<p>app</p>")
    (tmp_path / "secret").write_text("secret")
    async with running_app(tmp_path / "data", static_dir=static) as app:
        answers = [
            await app.fetch(path)
            for path in ("/%2e%2e/secret", "/%2e%2e/nothing", "/%00")
        ]

    assert [answer.body for answer in answers] == [b"<p>app</p>"] * 3


@async_test
async def test_oversized_bodies_are_refused(tmp_path: Path) -> None:
    async with running_app(tmp_path) as app:
        reader, writer = await asyncio.open_connection("127.0.0.1", app.port)
        writer.write(
            b"POST /api/cameras HTTP/1.1\r\nHost: localhost\r\n"
            b"Content-Length: %d\r\n\r\n" % (MAX_BODY_BYTES + 1)
        )
        async with asyncio.timeout(5):
            answer = await reader.read()
        writer.close()

    assert b" 400 " in answer.splitlines()[0]


@async_test
async def test_cameras_to_add_are_found(tmp_path: Path) -> None:
    async with running_app(tmp_path) as app:
        network = await app.fetch("/api/onvif/devices")
        cards = await app.fetch("/api/capture-devices")

    assert body(network) == [{"name": "Gate", "url": "onvif://10.0.0.5"}]
    assert body(cards) == [{"name": "Card", "url": "v4l2:///dev/video0"}]


@async_test
async def test_password_in_an_unusual_place_is_not_shown(
    tmp_path: Path,
) -> None:
    async with running_app(tmp_path) as app:
        in_path = await app.add_camera(
            url="rtsp://cam.local/user=admin&password=hunter2"
        )
        not_encoded = await app.add_camera(
            url="rtsp://admin:hun/ter2@cam.local/stream"
        )
        resent = await app.fetch(
            f"/api/cameras/{in_path['id']}", "PATCH", {"url": in_path["url"]}
        )

    assert in_path["url"] == "rtsp://cam.local/user=admin&password=***"
    assert not_encoded["url"] == "rtsp://admin:***@cam.local/stream"
    assert resent.code == 422


@async_test
async def test_onvif_streams_are_listed_or_the_problem(tmp_path: Path) -> None:
    async with running_app(tmp_path) as app:
        with onvif_device() as device:
            path = "/api/onvif/streams"
            listed = await app.fetch(path, "POST", {"url": device.url})
            refused = [
                await app.fetch(path, "POST", {"url": url})
                for url in (
                    device.url.replace("viewer:", "viewer:hunter2"),
                    device.url.replace("onvif:", "http:"),
                    "onvif://viewer:***@10.0.0.5",
                    None,
                )
            ]
            created = await app.add_camera(url=device.url, analogue=True)

    assert body(listed)["streams"][0] == {
        "profile": "ch1_main",
        "name": "Main 1",
        "source": "ch1",
        "encoding": "H264",
        "width": 704,
        "height": 576,
    }
    assert [r.code for r in refused] == [422] * 4
    assert all(set(body(r)["error"]["fields"]) == {"url"} for r in refused)
    assert not any(b"hunter2" in r.body for r in refused)
    assert created["url"] == f"onvif://viewer:***@127.0.0.1:{device.port}"
    assert created["analogue"] is True


@async_test
async def test_connections_beyond_the_limit_are_closed(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(web_app, "MAX_CONNECTIONS", 3)
    async with running_app(tmp_path) as app:
        sockets = [await app.connect("/ws/updates") for _ in range(4)]
        idle = [
            await asyncio.open_connection("127.0.0.1", app.port)
            for _ in range(3)
        ]
        async with asyncio.timeout(5):
            reader, extra = await asyncio.open_connection(
                "127.0.0.1", app.port
            )
            assert await reader.read() == b""
            extra.close()
            for _, writer in idle:
                writer.close()
                await writer.wait_closed()
            while (await app.fetch("/api/health")).code != 200:
                await asyncio.sleep(0.01)

    assert len(sockets) == 4


@async_test
async def test_searches_beyond_the_limit_are_refused(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    release = threading.Event()

    def slow_search(_storage: Storage, _query: EventQuery) -> EventPage:
        release.wait(5)
        return EventPage([], None)

    monkeypatch.setattr(Storage, "events", slow_search)
    monkeypatch.setattr(web_api, "MAX_WAITING_SEARCHES_PER_USER", 100)
    async with running_app(tmp_path) as app:
        clients = [
            asyncio.create_task(get_status(app.port, "/api/events"))
            for _ in range(MAX_WAITING_SEARCHES + 1)
        ]
        async with asyncio.timeout(5):
            done, waiting = await asyncio.wait(
                clients, return_when=asyncio.FIRST_COMPLETED
            )
            release.set()
            answers = await asyncio.gather(*waiting)
            later = await get_status(app.port, "/api/events")

    assert [task.result() for task in done] == [503]
    assert set(answers) == {200}
    assert later == 200


@async_test
async def test_one_user_cannot_take_all_places_for_searches(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    release = threading.Event()

    def slow_search(_storage: Storage, _query: EventQuery) -> EventPage:
        release.wait(5)
        return EventPage([], None)

    monkeypatch.setattr(Storage, "events", slow_search)
    async with running_app(tmp_path) as app:
        greedy = [
            asyncio.create_task(get_status(app.port, "/api/events", "greedy"))
            for _ in range(MAX_WAITING_SEARCHES_PER_USER + 1)
        ]
        async with asyncio.timeout(5):
            done, waiting = await asyncio.wait(
                greedy, return_when=asyncio.FIRST_COMPLETED
            )
            other = asyncio.create_task(
                get_status(app.port, "/api/events", "other")
            )
            release.set()
            answers = await asyncio.gather(*waiting, other)
            later = await get_status(app.port, "/api/events", "greedy")

    assert [task.result() for task in done] == [429]
    assert set(answers) == {200}
    assert later == 200


async def get_status(port: int, path: str, user_id: str = "1") -> int:
    """Send a request of its own; the usual client allows ten at a time."""
    reader, writer = await asyncio.open_connection("127.0.0.1", port)
    writer.write(
        f"GET {path} HTTP/1.1\r\nHost: localhost\r\n"
        f"{USER_HEADER}: {user_id}\r\n\r\n".encode()
    )
    status_line = await reader.readline()
    writer.close()
    return int(status_line.split()[1])
