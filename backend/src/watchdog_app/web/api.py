"""JSON API handlers."""

import json
import logging
from collections import Counter
from collections.abc import Callable
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime
from http import HTTPStatus
from types import TracebackType
from typing import Any

from pydantic_core import to_jsonable_python
from tornado.ioloop import IOLoop
from tornado.web import HTTPError, RequestHandler

from watchdog_app.addresses import masked_url
from watchdog_app.alerts import normalize_plate
from watchdog_app.auth.accounts import Accounts
from watchdog_app.auth.authenticator import Authenticator, Session
from watchdog_app.domain import Camera, CameraStatus, Role
from watchdog_app.inputs import InvalidInputError, parse_onvif_address
from watchdog_app.onvif.soap import OnvifError
from watchdog_app.ports import CameraFinder, ModelCatalog
from watchdog_app.service import NotFoundError, WatchdogService
from watchdog_app.storage import DEFAULT_EVENTS_PER_PAGE, EventPage, EventQuery

log = logging.getLogger(__name__)

MAX_EVENTS_PER_PAGE = 200
MAX_WAITING_SEARCHES = 50
MAX_WAITING_SEARCHES_PER_USER = 10
"""Enough to type a number plate, as every letter starts a search."""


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


class EventReader:
    """Reads events one query at a time and lets only a few wait.

    Many requests for a slow search can then neither take the threads that
    other work needs nor make everyone else wait for long. Nobody can take all
    the places.
    """

    def __init__(self) -> None:
        self._thread = ThreadPoolExecutor(1, thread_name_prefix="event-reader")
        self._waiting: Counter[str] = Counter()

    async def read(
        self,
        search: Callable[[EventQuery], EventPage],
        query: EventQuery,
        user_id: str,
    ) -> EventPage:
        """Return what the search finds, or refuse if too many wait."""
        if self._waiting[user_id] >= MAX_WAITING_SEARCHES_PER_USER:
            raise RequestError(
                HTTPStatus.TOO_MANY_REQUESTS,
                "Your earlier searches are still running."
                " Try again in a moment.",
            )
        if self._waiting.total() >= MAX_WAITING_SEARCHES:
            raise RequestError(
                HTTPStatus.SERVICE_UNAVAILABLE,
                "Too many people search events now. Try again in a moment.",
            )
        self._waiting[user_id] += 1
        try:
            return await IOLoop.current().run_in_executor(
                self._thread, search, query
            )
        finally:
            self._waiting[user_id] -= 1
            if not self._waiting[user_id]:
                del self._waiting[user_id]


EVENT_READER = EventReader()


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
    viewer_methods: frozenset[str] = frozenset()
    """Methods that viewers may use; all others are for administrators."""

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
        """Refuse requests without a session or without the right role."""
        self.session = await self.authenticator.session(self.request)
        if self.needs_session:
            self._require_role(self.session)

    def _require_role(self, session: Session | None) -> None:
        if session is None:
            raise RequestError(HTTPStatus.UNAUTHORIZED, "Sign in first.")
        self.user = session.user
        self.role = session.role
        if self.role is None:
            raise RequestError(
                HTTPStatus.FORBIDDEN, "You have no access to Watchdog."
            )
        if (
            self.role is not Role.ADMIN
            and self.request.method not in self.viewer_methods
        ):
            raise RequestError(
                HTTPStatus.FORBIDDEN, "Only administrators can do this."
            )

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

    def get(self) -> None:
        """Return the user, if any, and what they may do."""
        user = self.session.user if self.session else None
        self.send_json(
            {
                "user": {"id": user.id, "name": user.name} if user else None,
                "role": self.session.role if self.session else None,
                "login_url": self.authenticator.login_url,
                "logout_url": self.authenticator.logout_url,
            }
        )


class CamerasHandler(ApiHandler):
    """Lists and adds cameras."""

    viewer_methods = frozenset({"GET"})

    def get(self) -> None:
        """Return every camera, to viewers without its address."""
        views = [camera_view(*pair) for pair in self.service.cameras()]
        if self.role is not Role.ADMIN:
            # Addresses reveal the network and can contain credentials.
            views = [{**view, "url": None} for view in views]
        self.send_json(views)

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
        self.send_json(await self.finder.network_devices())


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

    viewer_methods = frozenset({"GET"})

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

    viewer_methods = frozenset({"GET"})

    async def get(self) -> None:
        """Return one page of events."""
        plate = self._argument("plate")
        query = EventQuery(
            camera_id=self._argument("camera_id"),
            label=self._argument("label"),
            plate=normalize_plate(plate) if plate else None,
            until=self._until(),
            limit=self._limit(),
            cursor=self._argument("cursor"),
        )
        page = await EVENT_READER.read(
            self.service.events, query, self.user.id
        )
        self.send_json(
            {"events": page.events, "next_cursor": page.next_cursor}
        )

    def _argument(self, name: str) -> str | None:
        return self.get_query_argument(name, None) or None

    def _until(self) -> datetime | None:
        text = self._argument("until")
        if text is None:
            return None
        try:
            until = datetime.fromisoformat(text)
        except ValueError:
            until = None
        if until is None or until.tzinfo is None:
            message = "Must be an ISO 8601 time with a time zone."
            raise InvalidInputError({"until": message})
        return until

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

    viewer_methods = frozenset({"GET"})

    def get(self, event_id: str) -> None:
        """Return the JPEG."""
        path = self.service.snapshot_path(event_id)
        self.set_header("Content-Type", "image/jpeg")
        # Browsers ask every time, so signing out hides the pictures; the
        # ETag saves sending them again.
        self.set_header("Cache-Control", "private, no-cache")
        self.finish(path.read_bytes())


class ManagingHandler(ApiHandler):
    """Base for handlers with which administrators give others access."""

    def initialize(  # type: ignore[override]
        self,
        service: WatchdogService,
        catalog: ModelCatalog,
        authenticator: Authenticator,
        accounts: Accounts,
    ) -> None:
        """Receive the application's collaborators."""
        super().initialize(service, catalog, authenticator)
        self.accounts = accounts

    def log_change(self, change: str, account_id: str) -> None:
        """Note who changed whose access."""
        log.info("User %r %s account %s", self.user.id, change, account_id)


class AccountsHandler(ManagingHandler):
    """Lists and adds the people who have access."""

    def get(self) -> None:
        """Return the added accounts and the configured administrators."""
        self.send_json(
            {
                "users": self.accounts.all(),
                "configured_admins": [
                    *sorted(self.accounts.admin_emails),
                    *sorted(self.accounts.admin_ids),
                ],
            }
        )

    def post(self) -> None:
        """Give someone access."""
        account = self.accounts.create(self.json_body())
        self.log_change(f"added {account.role}", account.id)
        self.send_json(account, HTTPStatus.CREATED)


class AccountHandler(ManagingHandler):
    """Changes and takes away one person's access."""

    def patch(self, account_id: str) -> None:
        """Change the role."""
        account = self.accounts.update(account_id, self.json_body())
        self.log_change(f"gave role {account.role} to", account_id)
        self.send_json(account)

    def delete(self, account_id: str) -> None:
        """Take the access away."""
        self.accounts.delete(account_id)
        self.log_change("removed", account_id)
        self.set_status(HTTPStatus.NO_CONTENT)
        self.finish()
