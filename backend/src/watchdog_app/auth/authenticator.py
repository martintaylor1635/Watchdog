"""What every authentication mechanism provides."""

from collections.abc import Callable
from dataclasses import dataclass
from datetime import UTC, datetime
from typing import TYPE_CHECKING, Protocol

from tornado.httputil import HTTPServerRequest

from watchdog_app.domain import Role

if TYPE_CHECKING:
    from watchdog_app.auth.accounts import Accounts

type Route = tuple[str, type, dict[str, object]]
"""A path pattern, its handler and the handler's arguments."""
LONG_AGO = datetime.min.replace(tzinfo=UTC)


@dataclass(frozen=True)
class User:
    """Someone, or some program, that signed in."""

    id: str
    name: str
    email: str | None = None
    """Normalized; None unless the provider vouches for it."""
    vouched_at: datetime = LONG_AGO
    """When the provider said so; the address may have a new owner since."""


@dataclass
class Session:
    """A login, until it ends or expires."""

    user: User
    find_role: Callable[[], Role | None]
    """Looks the role up each time, so that changes apply at once."""
    expires_at: datetime
    ended: bool = False

    @property
    def active(self) -> bool:
        """Tell whether the login is still valid."""
        return not self.ended and datetime.now(UTC) < self.expires_at

    @property
    def role(self) -> Role | None:
        """What the user may do now; None if they have no access."""
        return self.find_role()


class Authenticator(Protocol):
    """Decides who may use Watchdog."""

    @property
    def login_url(self) -> str:
        """Where a browser signs in."""

    @property
    def logout_url(self) -> str:
        """Where a browser posts to sign out."""

    @property
    def accounts(self) -> "Accounts":
        """Who has access."""

    async def session(self, request: HTTPServerRequest) -> Session | None:
        """Return the session a request belongs to, if any."""

    def routes(self) -> list[Route]:
        """Return the routes that signing in needs."""
