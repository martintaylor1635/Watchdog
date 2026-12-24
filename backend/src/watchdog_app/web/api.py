"""JSON API handlers."""

import json
from http import HTTPStatus
from types import TracebackType
from typing import Any
from urllib.parse import urlsplit, urlunsplit

from pydantic_core import to_jsonable_python
from tornado.ioloop import IOLoop
from tornado.web import HTTPError, RequestHandler

from watchdog_app.alerts import normalize_plate
from watchdog_app.auth.authenticator import Authenticator
from watchdog_app.domain import Camera, CameraStatus
from watchdog_app.inputs import (
    REDACTED,
    InvalidInputError,
    parse_onvif_address,
)
from watchdog_app.onvif.soap import OnvifError
from watchdog_app.ports import CameraFinder, ModelCatalog
from watchdog_app.service import NotFoundError, WatchdogService
from watchdog_app.storage import EventQuery

MAX_EVENTS_PER_PAGE = 200
DEFAULT_EVENTS_PER_PAGE = 50


class RequestError(Exception):
    """A request the API refuses, with the status that says why."""

    def __init__(
        self,
        status: HTTPStatus,
        message: str,
        fields: dict[str, str] | None = None,
    ) -> None:
        super().__init__(message)
        self.status = status
        self.fields = fields or {}


def as_request_error(error: object) -> RequestError | None:
    """Return the answer to a client's mistake; None for other errors."""
    match error:
        case RequestError():
            return error
        case NotFoundError():
            return RequestError(HTTPStatus.NOT_FOUND, str(error))
        case InvalidInputError():
            return RequestError(
                HTTPStatus.UNPROCESSABLE_ENTITY, str(error), error.fields
            )
        case _:
            return None


def masked_url(url: str) -> str:
    """Return the URL with any password replaced by the mask."""
    parts = urlsplit(url)
    if parts.password is None:
        return url
    user_info, _, host = parts.netloc.rpartition("@")
    user = user_info.partition(":")[0]
    netloc = f"{user}:{REDACTED}@{host}"
    return urlunsplit(parts._replace(netloc=netloc))


def camera_view(camera: Camera, status: CameraStatus) -> dict[str, Any]:
    """Return a camera as clients see it."""
    view = camera.model_dump(mode="json")
    view["url"] = masked_url(camera.url)
    view["status"] = status.model_dump(mode="json")
    return view


class ApiHandler(RequestHandler):
    """Base for handlers that speak JSON, errors included."""

    needs_session = True
    """Whether to refuse requests of people who have not signed in."""

    def initialize(
        self,
        service: WatchdogService,
        catalog: ModelCatalog,
        authenticator: Authenticator,
    ) -> None:
        """Receive the application's collaborators."""
        self.service = service
        self.catalog = catalog
        self.authenticator = authenticator

    async def prepare(self) -> None:
        """Refuse requests without a session."""
        if self.needs_session and not await self.authenticator.session(
            self.request
        ):
            raise RequestError(HTTPStatus.UNAUTHORIZED, "Sign in first.")

    def send_json(self, data: object, status: int = HTTPStatus.OK) -> None:
        """Finish with a JSON body."""
        self.set_status(status)
        self.set_header("Content-Type", "application/json; charset=UTF-8")
        self.finish(json.dumps(to_jsonable_python(data)))

    def json_body(self) -> object:
        """Return the parsed request body."""
        content_type = self.request.headers.get("Content-Type", "")
        if content_type.partition(";")[0].strip().lower() != (
            "application/json"
        ):
            raise RequestError(
                HTTPStatus.UNSUPPORTED_MEDIA_TYPE,
                "Send the body as application/json.",
            )
        try:
            return json.loads(self.request.body)
        except ValueError:
            raise RequestError(
                HTTPStatus.BAD_REQUEST, "The body is not valid JSON."
            ) from None

    def write_error(self, status_code: int, **kwargs: Any) -> None:
        """Describe the error as JSON."""
        message = self._reason
        fields: dict[str, str] = {}
        _, error, _ = kwargs.get("exc_info", (None, None, None))
        refusal = as_request_error(error)
        if refusal is not None:
            status_code = refusal.status
            message = str(refusal)
            fields = refusal.fields
        self.send_json(
            {"error": {"message": message, "fields": fields}}, status_code
        )

    def log_exception(
        self,
        typ: type[BaseException] | None,
        value: BaseException | None,
        tb: TracebackType | None,
    ) -> None:
        """Log only errors that are not the client's."""
        if as_request_error(value) is None:
            super().log_exception(typ, value, tb)


class NotFoundHandler(ApiHandler):
    """Answers paths that the API does not have."""

    async def prepare(self) -> None:
        """Refuse every method."""
        raise HTTPError(HTTPStatus.NOT_FOUND)


class HealthHandler(ApiHandler):
    """Reports that the server runs and whether MQTT is connected."""

    needs_session = False

    def get(self) -> None:
        """Return the health."""
        self.send_json(
            {"status": "ok", "mqtt_connected": self.service.mqtt_connected}
        )


class SessionHandler(ApiHandler):
    """Tells who is signed in and where to sign in or out."""

    needs_session = False

    async def get(self) -> None:
        """Return the user, if any."""
        session = await self.authenticator.session(self.request)
        self.send_json(
            {
                "user": session.user if session else None,
                "login_url": self.authenticator.login_url,
                "logout_url": self.authenticator.logout_url,
            }
        )


class CamerasHandler(ApiHandler):
    """Lists and adds cameras."""

    def get(self) -> None:
        """Return every camera."""
        self.send_json([camera_view(*pair) for pair in self.service.cameras()])

    def post(self) -> None:
        """Add a camera."""
        camera = self.service.create_camera(self.json_body())
        self.send_json(
            camera_view(*self.service.camera(camera.id)), HTTPStatus.CREATED
        )


class CameraHandler(ApiHandler):
    """Changes and removes one camera."""

    def patch(self, camera_id: str) -> None:
        """Change some of a camera's settings."""
        self.service.update_camera(camera_id, self.json_body())
        self.send_json(camera_view(*self.service.camera(camera_id)))

    def delete(self, camera_id: str) -> None:
        """Remove a camera."""
        self.service.delete_camera(camera_id)
        self.set_status(HTTPStatus.NO_CONTENT)
        self.finish()


class FinderHandler(ApiHandler):
    """Base for handlers that look for cameras to add."""

    def initialize(  # type: ignore[override]
        self,
        service: WatchdogService,
        catalog: ModelCatalog,
        authenticator: Authenticator,
        finder: CameraFinder,
    ) -> None:
        """Receive the application's collaborators."""
        super().initialize(service, catalog, authenticator)
        self.finder = finder


class OnvifDevicesHandler(FinderHandler):
    """Lists the ONVIF devices on the network."""

    async def get(self) -> None:
        """Return every device that answers within a few seconds."""
        self.send_json(
            await IOLoop.current().run_in_executor(
                None, self.finder.network_devices
            )
        )


class OnvifStreamsHandler(FinderHandler):
    """Lists the streams of one ONVIF device."""

    async def post(self) -> None:
        """Return the device; a POST keeps the password out of logs."""
        address = parse_onvif_address(self.json_body())
        try:
            device = await IOLoop.current().run_in_executor(
                None, self.finder.describe, address
            )
        except OnvifError as error:
            raise InvalidInputError({"url": str(error)}) from None
        self.send_json(device)


class CaptureDevicesHandler(FinderHandler):
    """Lists the capture cards of this machine."""

    async def get(self) -> None:
        """Return every card that Watchdog may use."""
        self.send_json(
            await IOLoop.current().run_in_executor(
                None, self.finder.capture_devices
            )
        )


class ModelsHandler(ApiHandler):
    """Lists the detection models."""

    async def get(self) -> None:
        """Return every usable model."""
        # Describing loads the models, which takes a while the first time.
        models = await IOLoop.current().run_in_executor(
            None, self.catalog.describe
        )
        self.send_json(models)


class RulesHandler(ApiHandler):
    """Lists and adds alert rules."""

    def get(self) -> None:
        """Return every rule."""
        self.send_json(self.service.rules())

    def post(self) -> None:
        """Add a rule."""
        rule = self.service.create_rule(self.json_body())
        self.send_json(rule, HTTPStatus.CREATED)


class RuleHandler(ApiHandler):
    """Changes and removes one alert rule."""

    def patch(self, rule_id: str) -> None:
        """Change some of a rule's settings."""
        self.send_json(self.service.update_rule(rule_id, self.json_body()))

    def delete(self, rule_id: str) -> None:
        """Remove a rule."""
        self.service.delete_rule(rule_id)
        self.set_status(HTTPStatus.NO_CONTENT)
        self.finish()


class EventsHandler(ApiHandler):
    """Lists events, newest first."""

    def get(self) -> None:
        """Return one page of events."""
        plate = self._argument("plate")
        query = EventQuery(
            camera_id=self._argument("camera_id"),
            label=self._argument("label"),
            plate=normalize_plate(plate) if plate else None,
            limit=self._limit(),
            cursor=self._argument("cursor"),
        )
        page = self.service.events(query)
        self.send_json(
            {"events": page.events, "next_cursor": page.next_cursor}
        )

    def _argument(self, name: str) -> str | None:
        return self.get_query_argument(name, None) or None

    def _limit(self) -> int:
        text = self._argument("limit")
        if text is None:
            return DEFAULT_EVENTS_PER_PAGE
        try:
            limit = int(text)
        except ValueError:
            limit = 0
        if not 1 <= limit <= MAX_EVENTS_PER_PAGE:
            message = (
                f"Must be a whole number from 1 to {MAX_EVENTS_PER_PAGE}."
            )
            raise InvalidInputError({"limit": message})
        return limit


class SnapshotHandler(ApiHandler):
    """Serves the picture taken when an event occurred."""

    def get(self, event_id: str) -> None:
        """Return the JPEG."""
        path = self.service.snapshot_path(event_id)
        self.set_header("Content-Type", "image/jpeg")
        # Browsers ask every time, so signing out hides the pictures; the
        # ETag saves sending them again.
        self.set_header("Cache-Control", "private, no-cache")
        self.finish(path.read_bytes())
