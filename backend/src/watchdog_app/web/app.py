"""Builds the Tornado application."""

from pathlib import Path

from tornado.web import Application

from watchdog_app.ports import ModelCatalog
from watchdog_app.service import WatchdogService
from watchdog_app.web.api import (
    CameraHandler,
    CamerasHandler,
    EventsHandler,
    HealthHandler,
    ModelsHandler,
    NotFoundHandler,
    RuleHandler,
    RulesHandler,
    SnapshotHandler,
)
from watchdog_app.web.frontend import FrontendHandler
from watchdog_app.web.sockets import FrameSocket, UpdatesSocket

PING_INTERVAL_SECONDS = 15
"""Pings let dead peers time out instead of keeping their sockets."""


def make_app(
    service: WatchdogService,
    catalog: ModelCatalog,
    static_dir: Path | None,
) -> Application:
    """Return the application serving the API, sockets and front-end."""
    api: dict[str, object] = {"service": service, "catalog": catalog}
    sockets: dict[str, object] = {"service": service}
    routes: list[tuple[str, type, dict[str, object]]] = [
        (r"/api/health", HealthHandler, api),
        (r"/api/cameras", CamerasHandler, api),
        (r"/api/cameras/([^/]+)", CameraHandler, api),
        (r"/api/models", ModelsHandler, api),
        (r"/api/rules", RulesHandler, api),
        (r"/api/rules/([^/]+)", RuleHandler, api),
        (r"/api/events", EventsHandler, api),
        (r"/api/events/([^/]+)/snapshot", SnapshotHandler, api),
        (r"/api/.*", NotFoundHandler, api),
        (r"/ws/cameras/([^/]+)", FrameSocket, sockets),
        (r"/ws/updates", UpdatesSocket, sockets),
    ]
    if static_dir is not None:
        routes.append((r"/(.*)", FrontendHandler, {"path": str(static_dir)}))
    return Application(
        routes,
        default_handler_class=NotFoundHandler,
        default_handler_args=api,
        websocket_ping_interval=PING_INTERVAL_SECONDS,
    )
