"""Builds the Tornado application."""

import secrets
from pathlib import Path

from tornado.web import Application

from watchdog_app.auth.authenticator import Authenticator, Route
from watchdog_app.ports import CameraFinder, ModelCatalog
from watchdog_app.service import WatchdogService
from watchdog_app.web.api import (
    AccountHandler,
    AccountsHandler,
    CameraHandler,
    CamerasHandler,
    CaptureDevicesHandler,
    EventsHandler,
    HealthHandler,
    ModelsHandler,
    NotFoundHandler,
    OnvifDevicesHandler,
    OnvifStreamsHandler,
    RuleHandler,
    RulesHandler,
    SessionHandler,
    SnapshotHandler,
)
from watchdog_app.web.frontend import FrontendHandler
from watchdog_app.web.sockets import FrameSocket, UpdatesSocket

PING_INTERVAL_SECONDS = 15
"""Pings let dead peers time out instead of keeping their sockets."""


def make_app(
    service: WatchdogService,
    catalog: ModelCatalog,
    finder: CameraFinder,
    authenticator: Authenticator,
    static_dir: Path | None,
) -> Application:
    """Return the application serving the API, sockets and front-end."""
    sockets: dict[str, object] = {
        "service": service,
        "authenticator": authenticator,
    }
    api = {**sockets, "catalog": catalog}
    finding = {**api, "finder": finder}
    routes: list[Route] = [
        (r"/api/health", HealthHandler, api),
        (r"/api/session", SessionHandler, api),
        (r"/api/cameras", CamerasHandler, api),
        (r"/api/cameras/([^/]+)", CameraHandler, api),
        (r"/api/onvif/devices", OnvifDevicesHandler, finding),
        (r"/api/onvif/streams", OnvifStreamsHandler, finding),
        (r"/api/capture-devices", CaptureDevicesHandler, finding),
        (r"/api/models", ModelsHandler, api),
        (r"/api/rules", RulesHandler, api),
        (r"/api/rules/([^/]+)", RuleHandler, api),
        (r"/api/events", EventsHandler, api),
        (r"/api/events/([^/]+)/snapshot", SnapshotHandler, api),
        (r"/api/.*", NotFoundHandler, api),
        (r"/ws/cameras/([^/]+)", FrameSocket, sockets),
        (r"/ws/updates", UpdatesSocket, sockets),
        *authenticator.routes(),
    ]
    if authenticator.accounts is not None:
        managing = {**api, "accounts": authenticator.accounts}
        # Before the route that answers every other path of the API.
        routes[:0] = [
            (r"/api/users", AccountsHandler, managing),
            (r"/api/users/([^/]+)", AccountHandler, managing),
        ]
    if static_dir is not None:
        routes.append((r"/(.*)", FrontendHandler, {"path": str(static_dir)}))
    return Application(
        routes,
        default_handler_class=NotFoundHandler,
        default_handler_args=api,
        websocket_ping_interval=PING_INTERVAL_SECONDS,
        # Signs the cookies of logins in progress; a restart only
        # makes those people try again.
        cookie_secret=secrets.token_hex(32),
    )
