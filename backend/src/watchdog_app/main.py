"""Starts Watchdog and stops it cleanly on SIGINT or SIGTERM."""

import asyncio
import logging
import signal
from datetime import UTC, datetime, timedelta

from tornado.ioloop import PeriodicCallback

from watchdog_app.auth import make_authenticator
from watchdog_app.config import OidcSettings, Settings, load_settings
from watchdog_app.finder import LocalCameraFinder
from watchdog_app.mqtt import MqttPublisher
from watchdog_app.service import WatchdogService
from watchdog_app.storage import Storage
from watchdog_app.vision.models import ModelRegistry
from watchdog_app.vision.runner import CameraManager
from watchdog_app.web.app import make_app, make_server

log = logging.getLogger(__name__)

PURGE_INTERVAL_MS = 60 * 60 * 1000


def main() -> None:
    """Run the application until it is told to stop."""
    logging.basicConfig(
        level=logging.INFO,
        format="%(asctime)s %(levelname)s %(name)s: %(message)s",
    )
    # Before anything opens the database, which updates its structure.
    settings = load_settings(Settings)
    oidc = load_settings(OidcSettings)
    asyncio.run(serve(settings, oidc))


async def serve(settings: Settings, oidc: OidcSettings) -> None:
    """Serve until SIGINT or SIGTERM, then shut everything down."""
    stopping = asyncio.Event()
    _stop_on_signals(stopping)
    settings.data_dir.mkdir(parents=True, exist_ok=True)
    storage = Storage(settings.data_dir)
    authenticator = make_authenticator(settings, oidc, storage)
    models = ModelRegistry(settings)
    service = _make_service(settings, storage, models)
    purger = _start_purging(settings, storage)
    service.start()
    app = make_app(
        service,
        models,
        LocalCameraFinder(),
        authenticator,
        settings.static_dir,
    )
    server = make_server(app)
    server.listen(settings.port, settings.listen)
    log.info(
        "Serving on %s port %d, authentication: %s",
        settings.listen,
        settings.port,
        settings.auth,
    )
    await stopping.wait()
    log.info("Shutting down")
    server.stop()
    purger.stop()
    service.close()
    # Acknowledgements that arrived while closing are queued on the loop;
    # record them before the database goes.
    await asyncio.sleep(0)
    storage.close()


def _make_service(
    settings: Settings, storage: Storage, models: ModelRegistry
) -> WatchdogService:
    """Connect the service to the real cameras and MQTT broker."""
    return WatchdogService(
        storage,
        models,
        make_runner=lambda on_frame, on_status: CameraManager(
            settings, models, on_frame, on_status
        ),
        make_publisher=lambda on_change: MqttPublisher(
            settings, storage, on_change
        ),
    )


def _start_purging(settings: Settings, storage: Storage) -> PeriodicCallback:
    """Remove expired and surplus events now, and regularly from then on."""

    def purge() -> None:
        retention = timedelta(days=settings.event_retention_days)
        removed = storage.purge(datetime.now(UTC) - retention)
        if removed:
            log.info("Removed %d events past the retention period", removed)
        limit = settings.max_events_per_day * settings.event_retention_days
        surplus = storage.purge_surplus(limit)
        if surplus:
            log.warning(
                "Removed %d events, as a camera had more than %d;"
                " WATCHDOG_MAX_EVENTS_PER_DAY changes this",
                surplus,
                limit,
            )

    purge()
    purger = PeriodicCallback(purge, PURGE_INTERVAL_MS)
    purger.start()
    return purger


def _stop_on_signals(stopping: asyncio.Event) -> None:
    loop = asyncio.get_running_loop()
    for signum in (signal.SIGINT, signal.SIGTERM):
        try:
            loop.add_signal_handler(signum, stopping.set)
        except NotImplementedError:
            # Windows event loops have no signal handlers of their own.
            signal.signal(
                signum, lambda *_: loop.call_soon_threadsafe(stopping.set)
            )
