"""Cameras, rules and events, and who hears about them.

Everything here runs on the event loop thread. Vision listeners only hand
their frames and statuses over to it.
"""

import logging
from collections import Counter
from collections.abc import Callable
from pathlib import Path
from typing import Any, Protocol
from urllib.parse import urlsplit
from uuid import uuid4

from pydantic import BaseModel, ValidationError
from tornado.ioloop import IOLoop

from watchdog_app.alerts import AlertEngine, Match
from watchdog_app.domain import (
    AlertRule,
    AlertRuleInput,
    AnalysedFrame,
    Camera,
    CameraInput,
    CameraState,
    CameraStatus,
    Event,
)
from watchdog_app.messages import (
    camera_update,
    event_update,
    frame_message,
    mqtt_update,
)
from watchdog_app.ports import (
    CameraRunner,
    FrameListener,
    ModelCatalog,
    StatusListener,
)
from watchdog_app.storage import (
    EventPage,
    EventQuery,
    InvalidCursorError,
    Storage,
)

log = logging.getLogger(__name__)

REDACTED = "***"


class NotFoundError(LookupError):
    """No camera, rule or event has the ID."""


class InvalidInputError(ValueError):
    """Input that fails validation, with a message per field."""

    def __init__(self, fields: dict[str, str], message: str = "") -> None:
        super().__init__(message or "Some fields are not valid.")
        self.fields = fields


class Publisher(Protocol):
    """Sends events to the outside world."""

    @property
    def connected(self) -> bool:
        """Tell whether events currently reach the broker."""

    def start(self) -> None:
        """Begin connecting."""

    def publish(self, event: Event) -> None:
        """Send a stored event, now or once connected."""

    def close(self) -> None:
        """Disconnect."""


class FrameViewer(Protocol):
    """A client watching one camera."""

    @property
    def ready(self) -> bool:
        """Tell whether the client has received the previous frame."""

    def send_frame(self, message: bytes) -> None:
        """Send an encoded frame."""

    def camera_deleted(self) -> None:
        """Say goodbye because the camera is gone."""


class UpdateListener(Protocol):
    """A client following events and statuses."""

    def send_update(self, message: str) -> None:
        """Send an encoded update."""


RunnerFactory = Callable[[FrameListener, StatusListener], CameraRunner]
PublisherFactory = Callable[[Callable[[bool], None]], Publisher]


def field_errors(error: ValidationError) -> dict[str, str]:
    """Describe what is wrong with each top-level field, without values."""
    fields: dict[str, str] = {}
    for item in error.errors(include_url=False, include_input=False):
        name = str(item["loc"][0]) if item["loc"] else "body"
        fields.setdefault(name, _readable(item["type"], item["msg"]))
    return fields


def _readable(error_type: str, message: str) -> str:
    if error_type == "missing":
        return "This field is required."
    if error_type == "extra_forbidden":
        return "Unknown field."
    message = message.removeprefix("Value error, ")
    return message[:1].upper() + message[1:] + "."


def _validated[M: BaseModel](model: type[M], data: object) -> M:
    if not isinstance(data, dict):
        raise InvalidInputError({}, "Send a JSON object.")
    try:
        return model.model_validate(data)
    except ValidationError as error:
        raise InvalidInputError(field_errors(error)) from None


def _merged(stored: BaseModel, patch: object) -> dict[str, Any]:
    if not isinstance(patch, dict):
        raise InvalidInputError({}, "Send a JSON object.")
    return stored.model_dump(exclude={"id"}) | patch


class WatchdogService:
    """Runs the cameras and turns their frames into events and updates."""

    def __init__(
        self,
        storage: Storage,
        catalog: ModelCatalog,
        make_runner: RunnerFactory,
        make_publisher: PublisherFactory,
    ) -> None:
        self._loop = IOLoop.current()
        self._storage = storage
        self._catalog = catalog
        self._cameras = {c.id: c for c in storage.cameras()}
        self._statuses: dict[str, CameraStatus] = {}
        # Cameras whose stopped runs may still have callbacks queued.
        self._fences: Counter[str] = Counter()
        self._rules = {r.id: r for r in storage.rules()}
        self._engine = AlertEngine(self._rules.values())
        self._viewers: dict[str, set[FrameViewer]] = {}
        self._listeners: set[UpdateListener] = set()
        self._closed = False
        self._runner = make_runner(self._receive_frame, self._receive_status)
        self._publisher = make_publisher(self._mqtt_changed)

    def start(self) -> None:
        """Start publishing and every enabled camera."""
        self._publisher.start()
        for camera in self._cameras.values():
            self._start_camera(camera)

    def close(self) -> None:
        """Stop the cameras, then the publisher."""
        self._closed = True
        self._runner.close()
        self._publisher.close()

    @property
    def mqtt_connected(self) -> bool:
        """Tell whether events currently reach the broker."""
        return self._publisher.connected

    # Cameras

    def cameras(self) -> list[tuple[Camera, CameraStatus]]:
        """Return every camera with its status."""
        return [(c, self._statuses[c.id]) for c in self._cameras.values()]

    def camera(self, camera_id: str) -> tuple[Camera, CameraStatus]:
        """Return a camera with its status."""
        return self._camera(camera_id), self._statuses[camera_id]

    def create_camera(self, data: object) -> Camera:
        """Add a camera and start it if enabled."""
        camera_input = self._camera_input(data)
        camera = Camera(id=uuid4().hex, **camera_input.model_dump())
        self._storage.save_camera(camera)
        self._cameras[camera.id] = camera
        self._start_camera(camera)
        return camera

    def update_camera(self, camera_id: str, patch: object) -> Camera:
        """Change some of a camera's settings and restart it."""
        stored = self._camera(camera_id)
        camera_input = self._camera_input(_merged(stored, patch))
        camera = Camera(id=camera_id, **camera_input.model_dump())
        if camera != stored:
            self._storage.save_camera(camera)
            self._cameras[camera_id] = camera
            self._stop_camera(camera_id)
            self._start_camera(camera)
        return camera

    def delete_camera(self, camera_id: str) -> None:
        """Remove a camera and disconnect its viewers; its events stay."""
        self._camera(camera_id)
        self._stop_camera(camera_id)
        self._storage.delete_camera(camera_id)
        del self._cameras[camera_id]
        del self._statuses[camera_id]
        for viewer in self._viewers.pop(camera_id, set()):
            viewer.camera_deleted()

    # Rules

    def rules(self) -> list[AlertRule]:
        """Return every rule."""
        return list(self._rules.values())

    def create_rule(self, data: object) -> AlertRule:
        """Add a rule, which applies from the next frame."""
        rule_input = _validated(AlertRuleInput, data)
        rule = AlertRule(id=uuid4().hex, **rule_input.model_dump())
        self._save_rule(rule)
        return rule

    def update_rule(self, rule_id: str, patch: object) -> AlertRule:
        """Change some of a rule's settings."""
        rule_input = _validated(
            AlertRuleInput, _merged(self._rule(rule_id), patch)
        )
        rule = AlertRule(id=rule_id, **rule_input.model_dump())
        self._save_rule(rule)
        return rule

    def delete_rule(self, rule_id: str) -> None:
        """Remove a rule; its events stay."""
        self._rule(rule_id)
        self._storage.delete_rule(rule_id)
        del self._rules[rule_id]
        self._engine.set_rules(self._rules.values())

    # Events

    def events(self, query: EventQuery) -> EventPage:
        """Return one page of events, newest first."""
        try:
            return self._storage.events(query)
        except InvalidCursorError:
            raise InvalidInputError({"cursor": "Unknown cursor."}) from None

    def snapshot_path(self, event_id: str) -> Path:
        """Return the file holding an event's snapshot."""
        path = self._storage.snapshot_path(event_id)
        if not self._storage.has_event(event_id) or not path.is_file():
            raise NotFoundError(f"No snapshot for event {event_id}.")
        return path

    # Clients

    def add_viewer(self, camera_id: str, viewer: FrameViewer) -> None:
        """Send a camera's frames to a viewer."""
        self._camera(camera_id)
        self._viewers.setdefault(camera_id, set()).add(viewer)

    def remove_viewer(self, camera_id: str, viewer: FrameViewer) -> None:
        """Stop sending frames to a viewer."""
        viewers = self._viewers.get(camera_id, set())
        viewers.discard(viewer)
        if not viewers:
            self._viewers.pop(camera_id, None)

    def add_listener(self, listener: UpdateListener) -> None:
        """Send updates to a listener, starting with the current state."""
        self._listeners.add(listener)
        for status in self._statuses.values():
            listener.send_update(camera_update(status))
        listener.send_update(mqtt_update(self.mqtt_connected))

    def remove_listener(self, listener: UpdateListener) -> None:
        """Stop sending updates to a listener."""
        self._listeners.discard(listener)

    # Internals

    def _camera(self, camera_id: str) -> Camera:
        try:
            return self._cameras[camera_id]
        except KeyError:
            raise NotFoundError(f"No camera {camera_id}.") from None

    def _rule(self, rule_id: str) -> AlertRule:
        try:
            return self._rules[rule_id]
        except KeyError:
            raise NotFoundError(f"No rule {rule_id}.") from None

    def _camera_input(self, data: object) -> CameraInput:
        camera_input = _validated(CameraInput, data)
        problems = {}
        if urlsplit(camera_input.url).password == REDACTED:
            problems["url"] = "Give the real password, or leave out the URL."
        unknown = sorted(set(camera_input.models) - self._catalog.names())
        if unknown:
            problems["models"] = f"Unknown models: {', '.join(unknown)}."
        if problems:
            raise InvalidInputError(problems)
        return camera_input

    def _save_rule(self, rule: AlertRule) -> None:
        self._storage.save_rule(rule)
        self._rules[rule.id] = rule
        self._engine.set_rules(self._rules.values())

    def _start_camera(self, camera: Camera) -> None:
        if not camera.enabled:
            self._set_status(
                CameraStatus(camera_id=camera.id, state=CameraState.DISABLED)
            )
            return
        self._set_status(
            CameraStatus(camera_id=camera.id, state=CameraState.CONNECTING)
        )
        try:
            self._runner.start(camera)
        except Exception:
            # A camera whose model has gone must not stop the others.
            log.exception("Could not start camera %s", camera.id)
            self._set_status(
                CameraStatus(
                    camera_id=camera.id,
                    state=CameraState.ERROR,
                    message="Could not start the analysis.",
                )
            )

    def _stop_camera(self, camera_id: str) -> None:
        self._runner.stop(camera_id)
        # The stopped run's callbacks are queued by now; ours comes after them.
        self._fences[camera_id] += 1
        self._loop.add_callback(self._lift_fence, camera_id)

    def _lift_fence(self, camera_id: str) -> None:
        self._fences[camera_id] -= 1
        if not self._fences[camera_id]:
            del self._fences[camera_id]

    def _current_camera(self, camera_id: str) -> Camera | None:
        """Return the camera if a callback about it is not stale."""
        camera = self._cameras.get(camera_id)
        stale = self._closed or self._fences[camera_id]
        if camera is None or not camera.enabled or stale:
            return None
        return camera

    def _receive_frame(self, frame: AnalysedFrame) -> None:
        self._loop.add_callback(self._handle_frame, frame)

    def _receive_status(self, status: CameraStatus) -> None:
        self._loop.add_callback(self._handle_status, status)

    def _handle_frame(self, frame: AnalysedFrame) -> None:
        camera = self._current_camera(frame.camera_id)
        if camera is None:
            return
        for match in self._engine.evaluate(frame):
            self._raise_event(camera, frame, match)
        self._show(frame)

    def _handle_status(self, status: CameraStatus) -> None:
        if self._current_camera(status.camera_id) is not None:
            self._set_status(status)

    def _raise_event(
        self, camera: Camera, frame: AnalysedFrame, match: Match
    ) -> None:
        event = Event(
            id=uuid4().hex,
            occurred_at=frame.captured_at,
            rule_id=match.rule.id,
            rule_name=match.rule.name,
            camera_id=camera.id,
            camera_name=camera.name,
            detection=match.detection,
        )
        self._storage.add_event(event, frame.jpeg)
        self._broadcast(event_update(event))
        self._publisher.publish(event)

    def _show(self, frame: AnalysedFrame) -> None:
        ready = [v for v in self._viewers.get(frame.camera_id, ()) if v.ready]
        if ready:
            message = frame_message(frame)
            for viewer in ready:
                viewer.send_frame(message)

    def _set_status(self, status: CameraStatus) -> None:
        if self._statuses.get(status.camera_id) != status:
            self._statuses[status.camera_id] = status
            self._broadcast(camera_update(status))

    def _mqtt_changed(self, connected: bool) -> None:
        self._broadcast(mqtt_update(connected))

    def _broadcast(self, message: str) -> None:
        # A listener that falls behind removes itself while we iterate.
        for listener in list(self._listeners):
            listener.send_update(message)
