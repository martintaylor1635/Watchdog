"""Builds the Tornado application."""

import logging
import secrets
from http import HTTPStatus
from pathlib import Path
from typing import Any

from tornado.httpserver import HTTPServer
from tornado.httputil import HTTPServerRequest
from tornado.iostream import IOStream
from tornado.web import Application, RequestHandler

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
MAX_BODY_BYTES = 1024 * 1024
BODY_TIMEOUT_SECONDS = 30
IDLE_TIMEOUT_SECONDS = 120
"""Also how long a client may take to send its headers."""
MAX_CONNECTIONS = 500
"""Apart from WebSockets. Each may hold a whole body, so without a limit
anybody could use up the memory that the cameras need."""
MAX_SOCKET_MESSAGE_BYTES = 1024
"""Clients have nothing to say on the sockets."""

log = logging.getLogger(__name__)


class UnknownHostHandler(RequestHandler):
    """Refuses requests for a name that may belong to another website."""

    async def prepare(self) -> None:
        """Say how to allow the name, whatever the method."""
        host = self.request.host_name
        log.warning("Refused a request for the unknown host %r", host)
        self.set_status(HTTPStatus.MISDIRECTED_REQUEST)
        self.set_header("Content-Type", "text/plain; charset=UTF-8")
        self.set_header("X-Content-Type-Options", "nosniff")
        self.finish(
            f"Watchdog has no login and does not know the name {host}.\n"
            "If this is its address, set WATCHDOG_PUBLIC_URL to it.\n"
        )


class WatchdogApplication(Application):
    """Answers only requests for names that the authenticator accepts."""

    def __init__(
        self,
        routes: list[Route],
        authenticator: Authenticator,
        **settings: Any,
    ) -> None:
        super().__init__(routes, **settings)
        self._authenticator = authenticator

    def find_handler(self, request: HTTPServerRequest, **kwargs: Any) -> Any:
        """Choose the handler for a request."""
        if self._authenticator.serves(request.host_name):
            return super().find_handler(request, **kwargs)
        return self.get_handler_delegate(request, UnknownHostHandler)


class BoundedServer(HTTPServer):
    """Closes new connections while too many are open."""

    def initialize(self, *args: Any, **options: Any) -> None:
        """Set up the server with no connections."""
        super().initialize(*args, **options)
        self._open = 0

    def handle_stream(self, stream: IOStream, address: Any) -> None:
        """Serve a new connection if there is room for it."""
        if self._open >= MAX_CONNECTIONS:
            stream.close()
            return
        self._open += 1
        super().handle_stream(stream, address)

    def on_close(self, server_conn: object) -> None:
        """Make room; also called when a connection becomes a WebSocket."""
        self._open -= 1
        super().on_close(server_conn)


def make_server(app: Application) -> HTTPServer:
    """Return a server that bounds what a client can make it hold."""
    return BoundedServer(
        app,
        max_body_size=MAX_BODY_BYTES,
        body_timeout=BODY_TIMEOUT_SECONDS,
        idle_connection_timeout=IDLE_TIMEOUT_SECONDS,
    )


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
    return WatchdogApplication(
        routes,
        authenticator,
        default_handler_class=NotFoundHandler,
        default_handler_args=api,
        websocket_ping_interval=PING_INTERVAL_SECONDS,
        websocket_max_message_size=MAX_SOCKET_MESSAGE_BYTES,
        # Signs the cookies of logins in progress; a restart only
        # makes those people try again.
        cookie_secret=secrets.token_hex(32),
    )
