"""WebSockets for live frames and for updates."""

import logging
from asyncio import Future
from collections import Counter

from tornado.websocket import WebSocketClosedError, WebSocketHandler

from watchdog_app.auth.authenticator import Authenticator
from watchdog_app.service import NotFoundError, WatchdogService

log = logging.getLogger(__name__)

SIGN_IN_REQUIRED = 4401
NO_ACCESS = 4403
CAMERA_GONE = 4404
TOO_FAR_BEHIND = 1008
TRY_AGAIN_LATER = 1013
MAX_SOCKETS = 500
MAX_SOCKETS_PER_USER = 200
"""Each picture on a page has a socket, and people can open several pages."""
MAX_UNSENT_UPDATES = 256
"""Updates a client may lag behind before it is disconnected."""


class OpenSockets:
    """Counts the sockets, which the limit on connections leaves out."""

    def __init__(self) -> None:
        self._by_user: Counter[str] = Counter()

    def add(self, user_id: str) -> bool:
        """Count one more socket of a user, if there is room for it."""
        if (
            self._by_user.total() >= MAX_SOCKETS
            or self._by_user[user_id] >= MAX_SOCKETS_PER_USER
        ):
            return False
        self._by_user[user_id] += 1
        return True

    def remove(self, user_id: str) -> None:
        """Make room after a counted socket has closed."""
        self._by_user[user_id] -= 1
        if not self._by_user[user_id]:
            del self._by_user[user_id]


class SessionSocket(WebSocketHandler):
    """Base for sockets that serve everyone who has a role."""

    def initialize(
        self,
        service: WatchdogService,
        authenticator: Authenticator,
        open_sockets: OpenSockets,
    ) -> None:
        """Receive the application's collaborators."""
        self.service = service
        self.authenticator = authenticator
        self._open_sockets = open_sockets
        self._counted_for: str | None = None

    async def prepare(self) -> None:
        """Find the session, which may end while the socket is open."""
        self.session = await self.authenticator.session(self.request)

    def check_session(self) -> bool:
        """Tell whether to go on; close the socket otherwise."""
        # Browsers hide why a handshake fails, so accept it and then close
        # with a code that the front-end can recognise.
        if not self.session or not self.session.active:
            self.close(SIGN_IN_REQUIRED, "Sign in first")
            return False
        if self.session.role is None:
            self.close(NO_ACCESS, "No access")
            return False
        return True

    def admit(self) -> bool:
        """Tell whether to serve a new socket; close it otherwise."""
        if not self.check_session() or not self.session:
            return False
        user_id = self.session.user.id
        if not self._open_sockets.add(user_id):
            log.warning("Refused a socket of user %r: too many", user_id)
            self.close(TRY_AGAIN_LATER, "Too many connections")
            return False
        self._counted_for = user_id
        return True

    def on_close(self) -> None:
        """Make room for another socket."""
        # Also called for sockets that were refused.
        if self._counted_for is not None:
            self._open_sockets.remove(self._counted_for)
            self._counted_for = None

    def on_message(self, message: str | bytes) -> None:
        """Ignore anything the client sends."""

    def start_write(self, message: str | bytes) -> "Future[None] | None":
        """Start sending text or bytes; return None if the peer has gone.

        A peer that goes away later fails the write. That needs no handling
        either, because on_close cleans up.
        """
        try:
            future = self.write_message(
                message, binary=isinstance(message, bytes)
            )
        except WebSocketClosedError:
            return None
        future.add_done_callback(_retrieve_error)
        return future


def _retrieve_error(future: "Future[None]") -> None:
    # Asyncio logs errors that nobody retrieves.
    if not future.cancelled():
        future.exception()


class FrameSocket(SessionSocket):
    """Streams one camera's analysed frames, skipping what a client misses."""

    def initialize(
        self,
        service: WatchdogService,
        authenticator: Authenticator,
        open_sockets: OpenSockets,
    ) -> None:
        """Start without a camera."""
        super().initialize(service, authenticator, open_sockets)
        self.camera_id = ""
        self._sending = False

    def open(self, *path_args: str, **_path_kwargs: str) -> None:
        """Start sending the camera's frames."""
        if not self.admit():
            return
        self.camera_id = camera_id = path_args[0]
        try:
            self.service.add_viewer(camera_id, self)
        except NotFoundError:
            self.close(CAMERA_GONE, "Unknown camera")

    def on_close(self) -> None:
        """Stop sending frames."""
        super().on_close()
        self.service.remove_viewer(self.camera_id, self)

    @property
    def ready(self) -> bool:
        """Tell whether the previous frame has been sent."""
        return not self._sending

    def send_frame(self, message: bytes) -> None:
        """Send a frame; the next waits until this one is out."""
        if not self.check_session():
            return
        future = self.start_write(message)
        if future is not None:
            self._sending = True
            future.add_done_callback(self._frame_sent)

    def camera_deleted(self) -> None:
        """Close because the camera is gone."""
        self.close(CAMERA_GONE, "Camera deleted")

    def _frame_sent(self, _future: "Future[None]") -> None:
        self._sending = False


class UpdatesSocket(SessionSocket):
    """Sends events and status changes as JSON text."""

    def initialize(
        self,
        service: WatchdogService,
        authenticator: Authenticator,
        open_sockets: OpenSockets,
    ) -> None:
        """Start with nothing unsent."""
        super().initialize(service, authenticator, open_sockets)
        self._unsent = 0

    def open(self, *_path_args: str, **_path_kwargs: str) -> None:
        """Start with the current state, then follow changes."""
        if self.admit():
            self.service.add_listener(self)

    def on_close(self) -> None:
        """Stop sending updates."""
        super().on_close()
        self.service.remove_listener(self)

    def send_update(self, message: str) -> None:
        """Send an update, or disconnect a client that cannot keep up."""
        if not self.check_session():
            return
        if self._unsent >= MAX_UNSENT_UPDATES:
            log.warning("Disconnecting an updates client that fell behind")
            self.service.remove_listener(self)
            self.close(TOO_FAR_BEHIND, "Too far behind")
            return
        future = self.start_write(message)
        if future is not None:
            self._unsent += 1
            future.add_done_callback(self._update_sent)

    def _update_sent(self, _future: "Future[None]") -> None:
        self._unsent -= 1
