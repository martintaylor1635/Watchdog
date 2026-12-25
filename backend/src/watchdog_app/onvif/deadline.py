"""HTTP requests that end in time, however slowly a device answers.

The timeout of a socket only limits each wait for more bytes, so a device
that sends one now and then could hold a thread for as long as it likes.
"""

import socket
import time
from functools import partial
from http.client import HTTPConnection, HTTPResponse
from typing import Any
from urllib.request import HTTPHandler, Request


class TimedRequest(Request):
    """A request whose answer has to be complete by its deadline."""

    def __init__(self, url: str, *, limit_s: float, **options: Any) -> None:
        super().__init__(url, **options)
        self.deadline = time.monotonic() + limit_s


class DeadlineHandler(HTTPHandler):
    """Opens a `TimedRequest`; further attempts share its deadline."""

    def http_open(self, req: Request) -> HTTPResponse:
        """Send the request and return the start of the answer."""
        if not isinstance(req, TimedRequest):
            raise TypeError("expected a TimedRequest")
        return self.do_open(partial(_Connection, deadline=req.deadline), req)


class _Connection(HTTPConnection):
    def __init__(self, host: str, *, deadline: float, **options: Any) -> None:
        super().__init__(host, **options)
        self._deadline = deadline

    def connect(self) -> None:
        super().connect()
        self.sock = _Socket(self.sock, self._deadline)


class _Socket(socket.socket):
    """Takes over a connection and stops reading at the deadline."""

    def __init__(self, connected: socket.socket, deadline: float) -> None:
        timeout = connected.gettimeout()
        super().__init__(fileno=connected.detach())
        self.settimeout(timeout)
        self._deadline = deadline

    def recv_into(self, *args: Any, **options: Any) -> int:
        """Wait for more, but not past the deadline."""
        left = self._deadline - time.monotonic()
        if left <= 0:
            raise TimeoutError("the answer took too long")
        self.settimeout(min(left, self.gettimeout() or left))
        return super().recv_into(*args, **options)
