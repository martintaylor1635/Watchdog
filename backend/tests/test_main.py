from datetime import UTC, datetime, timedelta
from pathlib import Path

from app_harness import async_test, event
from watchdog_app.config import Settings
from watchdog_app.main import _start_purging
from watchdog_app.storage import EventQuery, Storage


@async_test
async def test_expired_and_surplus_events_go_at_the_start(
    tmp_path: Path,
) -> None:
    settings = Settings(event_retention_days=2, max_events_per_day=1)
    storage = Storage(tmp_path, settings.max_events_per_camera)
    now = datetime.now(UTC)
    ages = {"new": 0, "old": 1, "older": 30, "oldest": 40, "expired": 50}
    for event_id, hours in ages.items():
        moment = now - timedelta(hours=hours)
        storage.add_event(event(event_id, moment), b"")
    storage.add_event(event("elsewhere", now, camera_id="cam2"), b"")

    _start_purging(settings, storage).stop()
    kept = {kept.id for kept in storage.events(EventQuery()).events}
    storage.close()

    assert kept == {"new", "old", "elsewhere"}
