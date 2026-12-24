"""WebSockets for live frames and for updates."""

import logging
from asyncio import Future

from tornado.websocket import WebSocketClosedError, WebSocketHandler

from watchdog_app.service import NotFoundError, WatchdogService

log = logging.getLogger(__name__)

CAMERA_GONE = 4404
TOO_FAR_BEHIND = 1008
MAX_UNSENT_UPDATES = 256
"""Updates a client may lag behind before it is disconnected."""


def _retrieve_error(future: "Future[None]") -> None:
    # A peer that went away fails its writes; on_close cleans up after it.
    if not future.cancelled():
        future.exception()


class FrameSocket(WebSocketHandler):
    """Streams one camera's analysed frames, skipping what a client misses."""

    def initialize(self, service: WatchdogService) -> None:
        """Receive the service."""
        self.service = service
        self.camera_id = ""
        self._sending = False

    def open(self, *path_args: str, **_path_kwargs: str) -> None:
        """Start sending the camera's frames."""
        self.camera_id = camera_id = path_args[0]
        try:
            self.service.add_viewer(camera_id, self)
        except NotFoundError:
            self.close(CAMERA_GONE, "Unknown camera")

    def on_message(self, message: str | bytes) -> None:
        """Ignore anything the client sends."""

    def on_close(self) -> None:
        """Stop sending frames."""
        self.service.remove_viewer(self.camera_id, self)

    @property
    def ready(self) -> bool:
        """Tell whether the previous frame has been sent."""
        return not self._sending

    def send_frame(self, message: bytes) -> None:
        """Send a frame; the next waits until this one is out."""
        try:
            future = self.write_message(message, binary=True)
        except WebSocketClosedError:
            return
        self._sending = True
        future.add_done_callback(self._frame_sent)

    def camera_deleted(self) -> None:
        """Close because the camera is gone."""
        self.close(CAMERA_GONE, "Camera deleted")

    def _frame_sent(self, future: "Future[None]") -> None:
        self._sending = False
        _retrieve_error(future)


class UpdatesSocket(WebSocketHandler):
    """Sends events and status changes as JSON text."""

    def initialize(self, service: WatchdogService) -> None:
        """Receive the service."""
        self.service = service
        self._unsent = 0

    def open(self, *_path_args: str, **_path_kwargs: str) -> None:
        """Start with the current state, then follow changes."""
        self.service.add_listener(self)

    def on_message(self, message: str | bytes) -> None:
        """Ignore anything the client sends."""

    def on_close(self) -> None:
        """Stop sending updates."""
        self.service.remove_listener(self)

    def send_update(self, message: str) -> None:
        """Send an update, or disconnect a client that cannot keep up."""
        if self._unsent >= MAX_UNSENT_UPDATES:
            log.warning("Disconnecting an updates client that fell behind")
            self.service.remove_listener(self)
            self.close(TOO_FAR_BEHIND, "Too far behind")
            return
        try:
            future = self.write_message(message)
        except WebSocketClosedError:
            return
        self._unsent += 1
        future.add_done_callback(self._update_sent)

    def _update_sent(self, future: "Future[None]") -> None:
        self._unsent -= 1
        _retrieve_error(future)
