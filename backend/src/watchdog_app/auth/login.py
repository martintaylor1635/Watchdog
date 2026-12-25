"""Signs people in through an OpenID Connect provider."""

import asyncio
import json
import logging
import secrets
from collections import Counter
from collections.abc import Callable
from dataclasses import asdict, dataclass
from datetime import UTC, datetime, timedelta
from http import HTTPStatus
from ipaddress import IPv6Address, ip_address, ip_network
from typing import Any, Self

from tornado.httputil import HTTPServerRequest
from tornado.web import RequestHandler

from watchdog_app.auth.accounts import Accounts
from watchdog_app.auth.authenticator import Route, Session, User
from watchdog_app.auth.oidc import Login, OidcError, OidcProvider
from watchdog_app.domain import Role

log = logging.getLogger(__name__)

LOGIN_PATH = "/auth/login"
CALLBACK_PATH = "/auth/callback"
LOGOUT_PATH = "/auth/logout"
FAILED_PATH = "/?sign_in=failed"

SESSION_COOKIE = "watchdog_session"
ATTEMPT_COOKIE = "watchdog_login"
ATTEMPT_LIFETIME = timedelta(minutes=10)
MAX_SESSIONS_PER_USER = 20
MAX_LOGINS_FINISHING = 20
"""Logins that may wait for the provider's answer at the same time."""
LOGIN_QUEUE_SECONDS = 15
"""How long further logins wait for their turn."""
MAX_LOGINS_UNFINISHED = 120
"""Those that wait included; each can hold a request of 1 MiB."""
MAX_LOGINS_PER_CLIENT = 40
"""How many of them can come from one network address. More than one person may
share it, so it still allows twice as many as finish at the same time."""


@dataclass(kw_only=True)
class BrowserSession(Session):
    """The session of someone who signed in with a browser."""

    id_token: str
    """Tells the provider whom to sign out."""


@dataclass(frozen=True)
class LoginAttempt:
    """What the browser keeps, in a signed cookie, while it signs in."""

    state: str
    nonce: str
    verifier: str
    next: str
    """The path of Watchdog to open afterwards."""

    @classmethod
    def start(cls, after: str) -> Self:
        """Return an attempt with new secrets."""
        return cls(
            state=secrets.token_urlsafe(32),
            nonce=secrets.token_urlsafe(32),
            verifier=secrets.token_urlsafe(48),
            # Starting with a slash, it cannot name another host.
            next=after
            if after.startswith("/") and after.isprintable()
            else "/",
        )


class OidcAuthenticator:
    """Keeps the sessions of people who signed in at the provider.

    Sessions live in memory: after a restart people sign in again, which
    takes no password while they are still signed in at the provider.
    """

    logout_url = LOGOUT_PATH

    def __init__(
        self,
        provider: OidcProvider,
        accounts: Accounts,
        public_url: str,
        session_lifetime: timedelta,
        api_audience: str | None,
    ) -> None:
        self.provider = provider
        self.accounts = accounts
        self.public_url = public_url
        # Absolute, because the callback only sees the cookies of this host.
        self.login_url = public_url + LOGIN_PATH
        self.redirect_uri = public_url + CALLBACK_PATH
        self.session_lifetime = session_lifetime
        self._api_audience = api_audience
        self._sessions: dict[str, BrowserSession] = {}
        self._finishing = asyncio.Semaphore(MAX_LOGINS_FINISHING)
        self._unfinished: Counter[str] = Counter()

    async def session(self, request: HTTPServerRequest) -> Session | None:
        """Return the session of a bearer token or else of the cookie."""
        scheme, _, token = request.headers.get("Authorization", "").partition(
            " "
        )
        if self._api_audience and scheme.lower() == "bearer":
            return await self._token_session(token.strip(), self._api_audience)
        cookie = request.cookies.get(SESSION_COOKIE)
        session = self._sessions.get(cookie.value) if cookie else None
        return session if session and session.active else None

    def routes(self) -> list[Route]:
        """Return the routes that the browser visits to sign in and out."""
        args: dict[str, object] = {"authenticator": self}
        return [
            (LOGIN_PATH, LoginHandler, args),
            (CALLBACK_PATH, CallbackHandler, args),
            (LOGOUT_PATH, LogoutHandler, args),
        ]

    def start_session(self, login: Login) -> str:
        """Start a session and return the secret that identifies it."""
        self._sessions = {
            key: session
            for key, session in self._sessions.items()
            if session.active
        }
        self._make_room(login.user)
        self.accounts.record_login(login.user)
        key = secrets.token_urlsafe(32)
        self._sessions[key] = BrowserSession(
            user=login.user,
            find_role=self._role_finder(login.user),
            expires_at=datetime.now(UTC) + self.session_lifetime,
            id_token=login.id_token,
        )
        return key

    async def finish_login(
        self, code: str, attempt: LoginAttempt, client: str
    ) -> Login:
        """Let the provider say who signed in, a few people at a time.

        Anyone can send made-up codes, and each costs a request to the
        provider. Waiting in line lets real logins get through a burst of
        them, and no client can take all the places in it.
        """
        if (
            self._unfinished.total() >= MAX_LOGINS_UNFINISHED
            or self._unfinished[client] >= MAX_LOGINS_PER_CLIENT
        ):
            raise OidcError("Too many logins are waiting.")
        self._unfinished[client] += 1
        try:
            await self._wait_for_turn()
            try:
                return await self.provider.redeem(
                    code, self.redirect_uri, attempt.nonce, attempt.verifier
                )
            finally:
                self._finishing.release()
        finally:
            self._unfinished[client] -= 1
            if not self._unfinished[client]:
                del self._unfinished[client]

    async def _wait_for_turn(self) -> None:
        try:
            async with asyncio.timeout(LOGIN_QUEUE_SECONDS):
                await self._finishing.acquire()
        except TimeoutError:
            raise OidcError("Too many logins are finishing at once.") from None

    def _make_room(self, user: User) -> None:
        """End someone's oldest sessions, so that one more is allowed."""
        keys = [
            key
            for key, session in self._sessions.items()
            if session.user.id == user.id
        ]
        surplus = max(0, len(keys) + 1 - MAX_SESSIONS_PER_USER)
        for key in keys[:surplus]:
            self.end_session(key)

    def end_session(self, key: str) -> BrowserSession | None:
        """End a session, also for the sockets that it opened."""
        session = self._sessions.pop(key, None)
        if session:
            session.ended = True
        return session

    async def _token_session(
        self, token: str, audience: str
    ) -> Session | None:
        try:
            user, expires_at = await self.provider.access_token_user(
                token, audience
            )
        except OidcError as error:
            # The error can quote the token, which anyone can send.
            log.warning("Refused an access token: %r", str(error))
            return None
        return Session(user, self._role_finder(user), expires_at)

    def _role_finder(self, user: User) -> Callable[[], Role | None]:
        return lambda: self.accounts.role_of(user)


def client_network(request: HTTPServerRequest) -> str:
    """Return whom to count a request for.

    A reverse proxy adds the address of its client at the end of a header.
    Without a proxy anyone can invent that, so rely on it for limits only.
    """
    forwarded = ",".join(request.headers.get_list("X-Forwarded-For"))
    address = forwarded.rpartition(",")[2].strip() or request.remote_ip or ""
    try:
        ip = ip_address(address)
    except ValueError:
        return request.remote_ip or ""
    if isinstance(ip, IPv6Address):
        # One customer of a provider gets at least this many addresses.
        return str(ip_network((ip, 64), strict=False))
    return str(ip)


class OidcHandler(RequestHandler):
    """Base for the pages a browser passes through."""

    def initialize(self, authenticator: OidcAuthenticator) -> None:
        """Receive the authenticator."""
        self.authenticator = authenticator

    def set_default_headers(self) -> None:
        """Keep the answers, which are personal, out of every cache."""
        self.set_header("Cache-Control", "no-store")

    def go(self, path: str) -> None:
        """Send the browser to a path of Watchdog itself."""
        self.redirect(
            self.authenticator.public_url + path, status=HTTPStatus.SEE_OTHER
        )

    @property
    def cookie_flags(self) -> dict[str, Any]:
        """Return the protection that every cookie gets."""
        # Lax also keeps the cookie off other sites' POST requests.
        return {
            "httponly": True,
            "samesite": "Lax",
            "secure": self.authenticator.public_url.startswith("https:"),
        }


class LoginHandler(OidcHandler):
    """Sends the browser to the provider."""

    async def get(self) -> None:
        """Remember this attempt in a cookie and redirect."""
        attempt = LoginAttempt.start(self.get_query_argument("next", "/"))
        try:
            url = await self.authenticator.provider.authorization_url(
                self.authenticator.redirect_uri,
                attempt.state,
                attempt.nonce,
                attempt.verifier,
            )
        except OidcError as error:
            log.warning("Cannot start a login: %s", error)
            self.go(FAILED_PATH)
            return
        self.set_signed_cookie(
            ATTEMPT_COOKIE,
            json.dumps(asdict(attempt)),
            expires_days=None,
            path=CALLBACK_PATH,
            **self.cookie_flags,
        )
        self.redirect(url)


class CallbackHandler(OidcHandler):
    """Receives the browser back from the provider."""

    async def get(self) -> None:
        """Start a session if this browser asked for this login."""
        try:
            attempt = self._take_attempt()
            login = await self.authenticator.finish_login(
                self._code(), attempt, client_network(self.request)
            )
        except OidcError as error:
            log.warning("A login failed: %s", error)
            self.go(FAILED_PATH)
            return
        self.set_cookie(
            SESSION_COOKIE,
            self.authenticator.start_session(login),
            max_age=int(self.authenticator.session_lifetime.total_seconds()),
            **self.cookie_flags,
        )
        self.go(attempt.next)

    def _take_attempt(self) -> LoginAttempt:
        """Remove the attempt from the browser; return it if it matches."""
        cookie = self.get_signed_cookie(
            ATTEMPT_COOKIE, max_age_days=ATTEMPT_LIFETIME / timedelta(days=1)
        )
        self.clear_cookie(ATTEMPT_COOKIE, path=CALLBACK_PATH)
        attempt = LoginAttempt(**json.loads(cookie)) if cookie else None
        state = self.get_query_argument("state", "")
        if attempt is None or not secrets.compare_digest(
            attempt.state.encode(), state.encode()
        ):
            raise OidcError("The answer does not match a login in progress.")
        return attempt

    def _code(self) -> str:
        code = self.get_query_argument("code", None)
        if code is None:
            reason = self.get_query_argument("error", "no code")
            raise OidcError(f"The provider answered {reason!r}.")
        return code


class LogoutHandler(OidcHandler):
    """Signs out of Watchdog and of the provider."""

    async def post(self) -> None:
        """End the session, then let the provider end its own."""
        session = self.authenticator.end_session(
            self.get_cookie(SESSION_COOKIE, "")
        )
        if session is None:
            # Browsers send no cookie along when another site posts here.
            # Clearing it would let that site sign people out.
            self.go("/")
            return
        self.clear_cookie(SESSION_COOKIE)
        url = await self._provider_logout_url(session)
        if url:
            self.redirect(url, status=HTTPStatus.SEE_OTHER)
        else:
            self.go("/")

    async def _provider_logout_url(
        self, session: BrowserSession
    ) -> str | None:
        try:
            return await self.authenticator.provider.logout_url(
                session.id_token, self.authenticator.public_url + "/"
            )
        except OidcError as error:
            log.warning("Cannot sign out at the provider: %s", error)
            return None
