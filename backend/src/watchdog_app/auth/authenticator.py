"""What every authentication mechanism provides."""

from collections.abc import Callable
from dataclasses import dataclass
from datetime import UTC, datetime
from typing import TYPE_CHECKING, Protocol
from urllib.parse import urlsplit

from tornado.httputil import HTTPServerRequest

from watchdog_app.auth.hosts import is_local_name
from watchdog_app.domain import Role

if TYPE_CHECKING:
    from watchdog_app.auth.accounts import Accounts

type Route = tuple[str, type, dict[str, object]]
"""A path pattern, its handler and the handler's arguments."""


@dataclass(frozen=True)
class User:
    """Someone, or some program, that signed in."""

    id: str
    name: str
    email: str | None = None
    """Normalized; None unless the provider vouches for it."""


@dataclass
class Session:
    """A login, until it ends or expires."""

    user: User | None
    """None when the mechanism does not identify people."""
    find_role: Callable[[], Role | None]
    """Looks the role up each time, so that changes apply at once."""
    expires_at: datetime | None = None
    ended: bool = False

    @property
    def active(self) -> bool:
        """Tell whether the login is still valid."""
        return not self.ended and (
            self.expires_at is None or datetime.now(UTC) < self.expires_at
        )

    @property
    def role(self) -> Role | None:
        """What the user may do now; None if they have no access."""
        return self.find_role()


class Authenticator(Protocol):
    """Decides who may use Watchdog."""

    @property
    def login_url(self) -> str | None:
        """Where a browser signs in; None when it does not have to."""

    @property
    def logout_url(self) -> str | None:
        """Where a browser posts to sign out."""

    @property
    def accounts(self) -> "Accounts | None":
        """Who has access; None when administrators cannot choose."""

    async def session(self, request: HTTPServerRequest) -> Session | None:
        """Return the session a request belongs to, if any."""

    def serves(self, host: str) -> bool:
        """Tell whether to answer requests for this host name."""

    def routes(self) -> list[Route]:
        """Return the routes that signing in needs."""


class NoAuthentication:
    """Lets everyone in who can reach Watchdog.

    Their browsers can, whatever website they show. Such a site gets past
    the same-origin policy by pointing its own name at Watchdog's address
    (DNS rebinding), so only names that no website can have are served.
    """

    login_url = None
    logout_url = None
    accounts = None

    def __init__(self, public_url: str) -> None:
        self._public_host = urlsplit(public_url).hostname

    async def session(self, _request: HTTPServerRequest) -> Session | None:
        """Return an administrator's session without a user."""
        return Session(user=None, find_role=lambda: Role.ADMIN)

    def serves(self, host: str) -> bool:
        """Accept the public name, addresses and names of local networks."""
        host = host.lower().removesuffix(".")
        return host == self._public_host or is_local_name(host)

    def routes(self) -> list[Route]:
        """Return nothing, since nobody signs in."""
        return []
