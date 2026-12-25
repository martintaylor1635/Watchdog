"""SQLite storage for cameras, rules, accounts, events and snapshots."""

import logging
import sqlite3
import sys
from collections import Counter
from contextlib import closing
from dataclasses import dataclass
from datetime import UTC, datetime
from pathlib import Path

from watchdog_app.domain import Account, AlertRule, Camera, Event

log = logging.getLogger(__name__)

SCHEMA = """
CREATE TABLE IF NOT EXISTS cameras (
    id TEXT PRIMARY KEY,
    body TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS rules (
    id TEXT PRIMARY KEY,
    body TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS accounts (
    id TEXT PRIMARY KEY,
    body TEXT NOT NULL
);
-- When someone's account was last deleted, by the ID of the provider.
CREATE TABLE IF NOT EXISTS removals (
    user_id TEXT PRIMARY KEY,
    removed_us INTEGER NOT NULL
);
-- Events refer to cameras and rules by ID only, so that history outlives
-- them. `seq` orders events that share a time.
CREATE TABLE IF NOT EXISTS events (
    seq INTEGER PRIMARY KEY AUTOINCREMENT,
    id TEXT NOT NULL UNIQUE,
    occurred_us INTEGER NOT NULL,
    camera_id TEXT NOT NULL,
    label TEXT NOT NULL,
    plate TEXT,
    published INTEGER NOT NULL DEFAULT 0,
    body TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS events_by_time ON events (occurred_us, seq);
CREATE INDEX IF NOT EXISTS events_by_camera
    ON events (camera_id, occurred_us, seq);
CREATE INDEX IF NOT EXISTS events_by_label
    ON events (label, occurred_us, seq);
CREATE INDEX IF NOT EXISTS events_unpublished ON events (seq)
    WHERE published = 0;
"""
# Updating in place keeps the rowid, and so the listing order.
UPSERT_CAMERA = """
INSERT INTO cameras (id, body) VALUES (?, ?)
ON CONFLICT (id) DO UPDATE SET body = excluded.body
"""
UPSERT_RULE = """
INSERT INTO rules (id, body) VALUES (?, ?)
ON CONFLICT (id) DO UPDATE SET body = excluded.body
"""
UPSERT_ACCOUNT = """
INSERT INTO accounts (id, body) VALUES (?, ?)
ON CONFLICT (id) DO UPDATE SET body = excluded.body
"""

EPOCH = datetime(1970, 1, 1, tzinfo=UTC)
MAX_INTEGER = 2**63 - 1
"""The largest number that SQLite can compare with a column."""
DEFAULT_EVENTS_PER_PAGE = 50
SURPLUS_BATCH = 100
"""Events a camera may have above its limit before the oldest go, as deleting
them one at a time would search the events each time."""


class InvalidCursorError(ValueError):
    """A pagination cursor that this storage did not hand out."""


@dataclass(frozen=True, slots=True)
class EventQuery:
    """Filters and position for one page of events."""

    camera_id: str | None = None
    label: str | None = None
    plate: str | None = None
    """Substring of the plate, in its normalized form."""
    until: datetime | None = None
    """Latest time of an event, itself included."""
    limit: int = DEFAULT_EVENTS_PER_PAGE
    cursor: str | None = None


@dataclass(frozen=True, slots=True)
class EventPage:
    """Events newest first, and the cursor of the next page if any."""

    events: list[Event]
    next_cursor: str | None


def _microseconds(moment: datetime) -> int:
    return (moment - EPOCH) // datetime.resolution


class Storage:
    """Owns one SQLite connection; use it from the event loop thread only.

    Only `events` is safe in any thread, as it opens a connection of its own.
    """

    def __init__(
        self, data_dir: Path, max_events_per_camera: int = sys.maxsize
    ) -> None:
        _make_private(data_dir)
        self.snapshot_dir = data_dir / "snapshots"
        self.snapshot_dir.mkdir(exist_ok=True)
        self._path = data_dir / "watchdog.db"
        self._db = sqlite3.connect(self._path, autocommit=True)
        self._db.execute("PRAGMA journal_mode = WAL")
        self._db.execute("PRAGMA synchronous = NORMAL")
        self._db.executescript(SCHEMA)
        self._max_events_per_camera = max_events_per_camera
        self._event_counts = Counter(
            dict(
                self._db.execute(
                    "SELECT camera_id, COUNT(*) FROM events GROUP BY camera_id"
                ).fetchall()
            )
        )
        self._remove_orphan_snapshots()

    def close(self) -> None:
        """Close the database."""
        self._db.close()

    def cameras(self) -> list[Camera]:
        """Return the cameras in the order they were added."""
        rows = self._db.execute("SELECT body FROM cameras ORDER BY rowid")
        return [Camera.model_validate_json(body) for (body,) in rows]

    def save_camera(self, camera: Camera) -> None:
        """Add or replace a camera."""
        self._db.execute(UPSERT_CAMERA, (camera.id, camera.model_dump_json()))

    def delete_camera(self, camera_id: str) -> None:
        """Remove a camera; its events stay."""
        self._db.execute("DELETE FROM cameras WHERE id = ?", (camera_id,))

    def rules(self) -> list[AlertRule]:
        """Return the rules in the order they were added."""
        rows = self._db.execute("SELECT body FROM rules ORDER BY rowid")
        return [AlertRule.model_validate_json(body) for (body,) in rows]

    def save_rule(self, rule: AlertRule) -> None:
        """Add or replace a rule."""
        self._db.execute(UPSERT_RULE, (rule.id, rule.model_dump_json()))

    def delete_rule(self, rule_id: str) -> None:
        """Remove a rule; its events stay."""
        self._db.execute("DELETE FROM rules WHERE id = ?", (rule_id,))

    def accounts(self) -> list[Account]:
        """Return the accounts in the order they were added."""
        rows = self._db.execute("SELECT body FROM accounts ORDER BY rowid")
        return [Account.model_validate_json(body) for (body,) in rows]

    def save_account(self, account: Account) -> None:
        """Add or replace an account."""
        self._db.execute(
            UPSERT_ACCOUNT, (account.id, account.model_dump_json())
        )

    def delete_account(self, account_id: str) -> None:
        """Remove an account."""
        self._db.execute("DELETE FROM accounts WHERE id = ?", (account_id,))

    def removals(self) -> dict[str, datetime]:
        """Return when people's accounts were last deleted, by user ID."""
        rows = self._db.execute("SELECT user_id, removed_us FROM removals")
        return {
            user_id: EPOCH + removed_us * datetime.resolution
            for user_id, removed_us in rows
        }

    def save_removal(self, user_id: str, removed_at: datetime) -> None:
        """Remember when someone's account was deleted."""
        self._db.execute(
            "INSERT OR REPLACE INTO removals (user_id, removed_us)"
            " VALUES (?, ?)",
            (user_id, _microseconds(removed_at)),
        )

    def add_event(self, event: Event, snapshot: bytes) -> None:
        """Store an event as not yet published, with its JPEG snapshot.

        A camera that goes well over its limit loses its oldest events.
        """
        self.snapshot_path(event.id).write_bytes(snapshot)
        self._db.execute(
            "INSERT INTO events (id, occurred_us, camera_id, label, plate,"
            " body) VALUES (?, ?, ?, ?, ?, ?)",
            (
                event.id,
                _microseconds(event.occurred_at),
                event.camera_id,
                event.detection.label,
                event.detection.plate,
                event.model_dump_json(),
            ),
        )
        self._event_counts[event.camera_id] += 1
        surplus = (
            self._event_counts[event.camera_id] - self._max_events_per_camera
        )
        if surplus >= SURPLUS_BATCH:
            self._purge_camera(event.camera_id)

    def events(self, query: EventQuery) -> EventPage:
        """Return one page of events, newest first; safe in any thread.

        No index helps to find a part of a plate, so this can read every
        event. Keep it off the event loop.
        """
        # One row more than fits tells whether there is a next page.
        sql, params = self._select_events(query, query.limit + 1)
        read_only = f"{self._path.absolute().as_uri()}?mode=ro"
        with closing(sqlite3.connect(read_only, uri=True)) as db:
            rows = db.execute(sql, params).fetchall()
        page = rows[: query.limit]
        next_cursor = None
        if len(rows) > query.limit:
            seq, occurred_us, _ = page[-1]
            next_cursor = f"{occurred_us}.{seq}"
        events = [Event.model_validate_json(body) for _, _, body in page]
        return EventPage(events, next_cursor)

    def has_event(self, event_id: str) -> bool:
        """Tell whether an event is stored."""
        row = self._db.execute(
            "SELECT 1 FROM events WHERE id = ?", (event_id,)
        ).fetchone()
        return row is not None

    def snapshot_path(self, event_id: str) -> Path:
        """Return where an event's snapshot is kept."""
        return self.snapshot_dir / f"{event_id}.jpg"

    def unpublished(self, limit: int) -> list[Event]:
        """Return the oldest events that the broker has not acknowledged."""
        rows = self._db.execute(
            "SELECT body FROM events WHERE published = 0 ORDER BY seq LIMIT ?",
            (limit,),
        )
        return [Event.model_validate_json(body) for (body,) in rows]

    def mark_published(self, event_id: str) -> None:
        """Record that the broker acknowledged an event."""
        self._db.execute(
            "UPDATE events SET published = 1 WHERE id = ?", (event_id,)
        )

    def purge(self, before: datetime) -> int:
        """Delete events that occurred before a time, and their snapshots."""
        rows = self._db.execute(
            "DELETE FROM events WHERE occurred_us < ? RETURNING id, camera_id",
            (_microseconds(before),),
        ).fetchall()
        self._forget_events(rows)
        return len(rows)

    def purge_surplus(self) -> None:
        """Delete each camera's oldest events beyond its limit."""
        for camera_id, count in list(self._event_counts.items()):
            if count > self._max_events_per_camera:
                self._purge_camera(camera_id)

    def _purge_camera(self, camera_id: str) -> None:
        rows = self._db.execute(
            "DELETE FROM events WHERE camera_id = ?"
            " AND (occurred_us, seq) <= ("
            "SELECT occurred_us, seq FROM events WHERE camera_id = ?"
            " ORDER BY occurred_us DESC, seq DESC LIMIT 1 OFFSET ?)"
            " RETURNING id, camera_id",
            (camera_id, camera_id, self._max_events_per_camera),
        ).fetchall()
        self._forget_events(rows)
        log.warning(
            "Removed %d events of camera %s, as it had more than %d;"
            " WATCHDOG_MAX_EVENTS_PER_DAY changes this",
            len(rows),
            camera_id,
            self._max_events_per_camera,
        )

    def _forget_events(self, rows: list[tuple[str, str]]) -> None:
        """Delete the snapshots of deleted events, and count them out."""
        for event_id, camera_id in rows:
            self.snapshot_path(event_id).unlink(missing_ok=True)
            self._event_counts[camera_id] -= 1

    @staticmethod
    def _select_events(
        query: EventQuery, max_rows: int
    ) -> tuple[str, list[object]]:
        """Return the statement for a query, and its parameters."""
        conditions: list[str] = []
        params: list[object] = []
        if query.camera_id is not None:
            conditions.append("camera_id = ?")
            params.append(query.camera_id)
        if query.label is not None:
            conditions.append("label = ?")
            params.append(query.label)
        if query.plate:
            conditions.append("instr(plate, ?) > 0")
            params.append(query.plate)
        if query.until is not None:
            conditions.append("occurred_us <= ?")
            params.append(_microseconds(query.until))
        if query.cursor is not None:
            occurred_us, seq = _parse_cursor(query.cursor)
            conditions.append("(occurred_us, seq) < (?, ?)")
            params += [occurred_us, seq]
        sql = "SELECT seq, occurred_us, body FROM events"
        if conditions:
            sql += " WHERE " + " AND ".join(conditions)
        sql += " ORDER BY occurred_us DESC, seq DESC LIMIT ?"
        return sql, [*params, max_rows]

    def _remove_orphan_snapshots(self) -> None:
        # A crash between deleting a row and its file leaves the file behind.
        for path in self.snapshot_dir.glob("*.jpg"):
            if not self.has_event(path.stem):
                log.info("Removing snapshot without event: %s", path.name)
                path.unlink(missing_ok=True)


def _make_private(data_dir: Path) -> None:
    """Create the directory if needed, and keep other local users out of it.

    It holds camera passwords and pictures of people.
    """
    data_dir.mkdir(mode=0o700, parents=True, exist_ok=True)
    try:
        data_dir.chmod(0o700)
    except OSError as error:
        # A mounted directory can belong to somebody else.
        log.warning(
            "Other users of this machine may be able to read %s: %s",
            data_dir,
            error.strerror,
        )


def _parse_cursor(cursor: str) -> tuple[int, int]:
    first, _, second = cursor.partition(".")
    try:
        occurred_us, seq = int(first), int(second)
    except ValueError:
        raise InvalidCursorError(cursor) from None
    if max(abs(occurred_us), abs(seq)) > MAX_INTEGER:
        raise InvalidCursorError(cursor)
    return occurred_us, seq
