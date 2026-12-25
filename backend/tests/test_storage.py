import errno
import os
import sqlite3
from collections.abc import Iterator
from contextlib import closing
from dataclasses import replace
from datetime import timedelta
from pathlib import Path
from typing import Any

import pytest

from app_harness import NOON, event
from watchdog_app.storage import (
    SURPLUS_BATCH,
    EventQuery,
    InvalidCursorError,
    Storage,
)


@pytest.fixture
def storage(tmp_path: Path) -> Iterator[Storage]:
    opened = Storage(tmp_path)
    yield opened
    opened.close()


def all_pages(storage: Storage, query: EventQuery) -> list[str]:
    ids: list[str] = []
    cursor = None
    while True:
        page = storage.events(replace(query, cursor=cursor))
        ids += [e.id for e in page.events]
        if page.next_cursor is None:
            return ids
        cursor = page.next_cursor


def test_pages_neither_skip_nor_repeat_events_sharing_a_time(
    storage: Storage,
) -> None:
    second = timedelta(seconds=1)
    for event_id, moment in [
        ("b1", NOON),
        ("c", NOON + second),
        ("b2", NOON),
        ("b3", NOON),
        # Stored last but older than the rest.
        ("a", NOON - second),
    ]:
        storage.add_event(event(event_id, moment), b"jpeg")

    assert all_pages(storage, EventQuery(limit=2)) == [
        "c",
        "b3",
        "b2",
        "b1",
        "a",
    ]


def test_filters_by_camera_label_and_plate_substring(storage: Storage) -> None:
    storage.add_event(event("1", plate="AB12CD"), b"")
    storage.add_event(event("2", plate="XB12"), b"")
    storage.add_event(event("3", plate="AB12CD", camera_id="cam2"), b"")
    storage.add_event(event("4", label="person"), b"")

    def ids(query: EventQuery) -> list[str]:
        return all_pages(storage, replace(query, limit=1))

    assert ids(EventQuery(plate="B12")) == ["3", "2", "1"]
    assert ids(EventQuery(plate="AB12", camera_id="cam1")) == ["1"]
    assert ids(EventQuery(label="person")) == ["4"]


def test_events_until_a_time_include_all_that_share_it(
    storage: Storage,
) -> None:
    moments = {"before": -1, "first": 0, "second": 0, "after": 1}
    for event_id, microseconds in moments.items():
        moment = NOON + timedelta(microseconds=microseconds)
        storage.add_event(event(event_id, moment), b"")

    query = EventQuery(until=NOON, limit=1)
    assert all_pages(storage, query) == ["second", "first", "before"]


@pytest.mark.parametrize(
    ("query", "column"),
    [
        (EventQuery(camera_id="none"), "camera_id"),
        (EventQuery(label="none"), "label"),
    ],
)
def test_filters_without_a_match_do_not_read_every_event(
    storage: Storage,
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
    query: EventQuery,
    column: str,
) -> None:
    statements: list[str] = []
    connect = sqlite3.connect

    def traced(*args: Any, **options: Any) -> sqlite3.Connection:
        connection: sqlite3.Connection = connect(*args, **options)
        connection.set_trace_callback(statements.append)
        return connection

    monkeypatch.setattr(sqlite3, "connect", traced)
    storage.events(query)
    monkeypatch.undo()

    [sql] = [text for text in statements if text.startswith("SELECT")]
    with closing(sqlite3.connect(tmp_path / "watchdog.db")) as db:
        plan = db.execute(f"EXPLAIN QUERY PLAN {sql}").fetchall()

    assert [step[-1].partition(" (")[2] for step in plan] == [f"{column}=?)"]


@pytest.mark.parametrize("cursor", ["yesterday", f"{2**63}.1", f"1.{2**63}"])
def test_rejects_a_cursor_it_did_not_issue(
    storage: Storage, cursor: str
) -> None:
    with pytest.raises(InvalidCursorError):
        storage.events(EventQuery(cursor=cursor))


def test_outbox_keeps_unacknowledged_events_in_order_across_restarts(
    storage: Storage, tmp_path: Path
) -> None:
    storage.add_event(event("late", NOON + timedelta(hours=1)), b"")
    storage.add_event(event("early", NOON), b"")
    storage.add_event(event("third", NOON), b"")
    storage.mark_published("early")
    storage.close()

    with closing(Storage(tmp_path)) as reopened:
        unpublished = [e.id for e in reopened.unpublished(5)]
        oldest = [e.id for e in reopened.unpublished(1)]

    assert unpublished == ["late", "third"]
    assert oldest == ["late"]


def test_purge_removes_old_events_with_their_snapshots(
    storage: Storage,
) -> None:
    storage.add_event(event("old", NOON - timedelta(days=31)), b"old")
    storage.add_event(event("new", NOON), b"new")

    assert storage.purge(NOON - timedelta(days=30)) == 1

    assert [e.id for e in storage.events(EventQuery()).events] == ["new"]
    assert not storage.snapshot_path("old").exists()
    assert storage.snapshot_path("new").read_bytes() == b"new"


def test_a_busy_camera_loses_only_its_own_oldest_events(
    tmp_path: Path,
) -> None:
    with closing(Storage(tmp_path, max_events_per_camera=3)) as storage:
        storage.add_event(event("quiet", NOON, camera_id="cam2"), b"")
        for number in range(4):
            moment = NOON + timedelta(seconds=number // 2)
            storage.add_event(event(f"busy{number}", moment), b"")
        storage.purge_surplus()
        storage.purge_surplus()

        kept = [e.id for e in storage.events(EventQuery()).events]
        pictures = {p.stem for p in storage.snapshot_dir.iterdir()}

    assert kept == ["busy3", "busy2", "busy1", "quiet"]
    assert pictures == set(kept)


def test_a_flood_of_events_does_not_wait_for_the_next_purge(
    tmp_path: Path,
) -> None:
    def add(storage: Storage, first: int, count: int) -> int:
        """Store events; return the most pictures there were at a time."""
        most = 0
        for number in range(first, first + count):
            moment = NOON + timedelta(seconds=number)
            storage.add_event(event(f"e{number}", moment), b"")
            most = max(most, len(list(storage.snapshot_dir.iterdir())))
        return most

    with closing(Storage(tmp_path, max_events_per_camera=5)) as storage:
        most = add(storage, 0, SURPLUS_BATCH)
    # Events from before a restart count too.
    with closing(Storage(tmp_path, max_events_per_camera=5)) as storage:
        most = max(most, add(storage, SURPLUS_BATCH, 2 * SURPLUS_BATCH))
        newest = storage.events(EventQuery(limit=1)).events[0].id

    assert most == 5 + SURPLUS_BATCH - 1
    assert newest == f"e{3 * SURPLUS_BATCH - 1}"


@pytest.mark.skipif(os.name != "posix", reason="needs POSIX permissions")
@pytest.mark.parametrize("exists", [False, True])
def test_other_local_users_cannot_open_the_data(
    tmp_path: Path, exists: bool
) -> None:
    data_dir = tmp_path / "parent" / "data"
    if exists:
        data_dir.mkdir(parents=True)
        data_dir.chmod(0o755)

    Storage(data_dir).close()

    assert data_dir.stat().st_mode & 0o777 == 0o700


def test_a_directory_of_somebody_else_still_works(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
    caplog: pytest.LogCaptureFixture,
) -> None:
    def refuse(_path: Path, _mode: int) -> None:
        raise PermissionError(errno.EPERM, "Operation not permitted")

    monkeypatch.setattr(Path, "chmod", refuse)
    with closing(Storage(tmp_path)) as storage:
        storage.add_event(event("kept"), b"kept")

    assert "Operation not permitted" in caplog.text


def test_snapshots_without_events_are_removed_at_start(
    storage: Storage, tmp_path: Path
) -> None:
    storage.add_event(event("kept"), b"kept")
    storage.close()
    (tmp_path / "snapshots" / "orphan.jpg").write_bytes(b"orphan")

    with closing(Storage(tmp_path)):
        pass

    snapshots = tmp_path / "snapshots"
    assert [p.name for p in snapshots.iterdir()] == ["kept.jpg"]
