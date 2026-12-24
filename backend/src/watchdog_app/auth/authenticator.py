"""What every authentication mechanism provides."""

from dataclasses import dataclass
from datetime import UTC, datetime
from typing import Protocol

from tornado.httputil import HTTPServerRequest

type Route = tuple[str, type, dict[str, object]]
"""A path pattern, its handler and the handler's arguments."""


@dataclass(frozen=True)
class User:
    """Someone, or some program, that signed in."""

    id: str
    name: str


@dataclass
class Session:
    """Permission to use Watchdog, until it ends or expires."""

    user: User | None
    """None when the mechanism does not identify people."""
    expires_at: datetime | None = None
    ended: bool = False

    @property
    def active(self) -> bool:
        """Tell whether the session still grants access."""
        return not self.ended and (
            self.expires_at is None or datetime.now(UTC) < self.expires_at
        )


class Authenticator(Protocol):
    """Decides who may use Watchdog."""

    @property
    def login_url(self) -> str | None:
        """Where a browser signs in; None when it does not have to."""

    @property
    def logout_url(self) -> str | None:
        """Where a browser posts to sign out."""

    async def session(self, request: HTTPServerRequest) -> Session | None:
        """Return the session a request belongs to, if any."""

    def routes(self) -> list[Route]:
        """Return the routes that signing in needs."""


class NoAuthentication:
    """Lets everyone in."""

    login_url = None
    logout_url = None

    async def session(self, _request: HTTPServerRequest) -> Session | None:
        """Return a session without a user."""
        return Session(user=None)

    def routes(self) -> list[Route]:
        """Return nothing, since nobody signs in."""
        return []
