"""Talks to an OpenID Connect provider and checks the tokens it issues."""

import asyncio
import base64
import hashlib
import json
import logging
import time
from collections.abc import Awaitable, Callable
from dataclasses import dataclass
from datetime import UTC, datetime
from typing import Any
from urllib.parse import quote_plus, urlencode

import jwt
from tornado.httpclient import AsyncHTTPClient, HTTPClientError

from watchdog_app.auth.authenticator import User
from watchdog_app.emails import normalize_email

log = logging.getLogger(__name__)

ALGORITHMS = frozenset(
    {
        "RS256",
        "RS384",
        "RS512",
        "PS256",
        "PS384",
        "PS512",
        "ES256",
        "ES384",
        "ES512",
        "EdDSA",
    }
)
"""Public-key signatures only; `none` and shared secrets are refused."""
CLOCK_SKEW_SECONDS = 60
METADATA_RETRY_SECONDS = 5
"""Least time between downloads of the metadata, however many log in."""
KEY_REFRESH_SECONDS = 30
"""Least time between downloads of the keys, whatever tokens ask for."""
KEY_LIFETIME_SECONDS = 60 * 60
"""How long a key is trusted without asking the provider again."""
MAX_NAME_LENGTH = 200
NAME_CLAIMS = ("name", "preferred_username", "username", "email")


class OidcError(Exception):
    """The provider cannot be used, or it sent something unacceptable."""


@dataclass(frozen=True)
class Login:
    """A completed login."""

    user: User
    id_token: str


class OidcProvider:
    """An OpenID Connect provider, as seen by one registered client."""

    def __init__(
        self,
        issuer: str,
        client_id: str,
        client_secret: str,
        scopes: str,
        *,
        trust_emails: bool = False,
    ) -> None:
        self._issuer = issuer
        self._client_id = client_id
        self._client_secret = client_secret
        self._scopes = scopes
        self._trust_emails = trust_emails
        self._metadata: dict[str, Any] | None = None
        self._metadata_loading = asyncio.Lock()
        self._metadata_tried_at: float | None = None
        self._signing_keys = SigningKeys(self._download_keys)

    async def authorization_url(
        self, redirect_uri: str, state: str, nonce: str, verifier: str
    ) -> str:
        """Return the address where the user signs in."""
        challenge = hashlib.sha256(verifier.encode()).digest()
        return _with_query(
            await self._endpoint("authorization_endpoint"),
            {
                "response_type": "code",
                "client_id": self._client_id,
                "redirect_uri": redirect_uri,
                "scope": self._scopes,
                "state": state,
                "nonce": nonce,
                "code_challenge": base64.urlsafe_b64encode(challenge)
                .rstrip(b"=")
                .decode(),
                "code_challenge_method": "S256",
            },
        )

    async def redeem(
        self, code: str, redirect_uri: str, nonce: str, verifier: str
    ) -> Login:
        """Exchange an authorisation code for the user who signed in."""
        # Before the provider answers, so never later than what it says.
        asked_at = datetime.now(UTC)
        tokens = await self._request_tokens(
            {
                "grant_type": "authorization_code",
                "code": code,
                "redirect_uri": redirect_uri,
                "code_verifier": verifier,
            }
        )
        id_token = tokens.get("id_token")
        if not isinstance(id_token, str):
            raise OidcError("The provider sent no ID token.")
        claims = await self._id_token_claims(id_token, nonce)
        profile = await self._profile(tokens.get("access_token"))
        if profile.get("sub", claims["sub"]) != claims["sub"]:
            raise OidcError("The profile belongs to another user.")
        # The address and its verification must come from the same answer.
        email_source = claims if "email" in claims else profile
        user = User(
            id=claims["sub"],
            name=_name({**profile, **claims}),
            email=self._vouched_email(email_source),
            vouched_at=asked_at,
        )
        return Login(user, id_token)

    async def access_token_user(
        self, token: str, audience: str
    ) -> tuple[User, datetime]:
        """Check a JWT access token; return its user and expiry time."""
        claims = await self._claims(token, audience)
        # Every login asks for a nonce, so its ID token has one. That
        # token shows up in the sign-out address and must not open the
        # API, even if the provider uses one audience for both kinds.
        if "nonce" in claims:
            raise OidcError("This is an ID token, not an access token.")
        try:
            issued_at = datetime.fromtimestamp(float(claims["iat"]), UTC)
            expires_at = datetime.fromtimestamp(float(claims["exp"]), UTC)
        except (OSError, OverflowError, ValueError) as error:
            raise OidcError(f"A time is not a date: {error}") from error
        user = User(
            id=claims["sub"],
            name=_name(claims),
            email=self._vouched_email(claims),
            vouched_at=issued_at,
        )
        return user, expires_at

    async def logout_url(self, id_token: str, return_to: str) -> str | None:
        """Return where to end the provider's session, if it offers that."""
        endpoint = (await self._load_metadata()).get("end_session_endpoint")
        if not endpoint:
            return None
        return _with_query(
            endpoint,
            {
                "id_token_hint": id_token,
                "client_id": self._client_id,
                "post_logout_redirect_uri": return_to,
            },
        )

    def _vouched_email(self, claims: dict[str, Any]) -> str | None:
        """Return the address if it is safe to give access by it."""
        email = claims.get("email")
        # Some providers send the flag as text.
        verified = str(
            claims.get("email_verified", self._trust_emails)
        ).lower()
        if not isinstance(email, str) or verified != "true":
            return None
        return normalize_email(email)

    async def _load_metadata(self) -> dict[str, Any]:
        # Loaded on first use, so Watchdog starts while the provider is down.
        async with self._metadata_loading:
            if self._metadata is None:
                if not _is_older(
                    self._metadata_tried_at, METADATA_RETRY_SECONDS
                ):
                    raise OidcError("The provider failed a moment ago.")
                try:
                    self._metadata = await self._download_metadata()
                finally:
                    # Noted afterwards, or those who waited for an attempt
                    # that took long would each make another one.
                    self._metadata_tried_at = time.monotonic()
            return self._metadata

    async def _download_metadata(self) -> dict[str, Any]:
        metadata = await _fetch_json(
            self._issuer.rstrip("/") + "/.well-known/openid-configuration"
        )
        if metadata.get("issuer") != self._issuer:
            raise OidcError(
                f"The provider calls itself {metadata.get('issuer')!r},"
                f" not {self._issuer!r}."
            )
        return metadata

    async def _endpoint(self, name: str) -> str:
        endpoint = (await self._load_metadata()).get(name)
        if not isinstance(endpoint, str):
            raise OidcError(f"The provider has no {name}.")
        return endpoint

    async def _request_tokens(self, form: dict[str, str]) -> dict[str, Any]:
        url = await self._endpoint("token_endpoint")
        methods = (await self._load_metadata()).get(
            "token_endpoint_auth_methods_supported", ["client_secret_basic"]
        )
        headers = {"Content-Type": "application/x-www-form-urlencoded"}
        if "client_secret_basic" in methods:
            pair = ":".join(
                map(quote_plus, (self._client_id, self._client_secret))
            )
            credentials = base64.b64encode(pair.encode()).decode()
            headers["Authorization"] = f"Basic {credentials}"
        else:
            form = {
                **form,
                "client_id": self._client_id,
                "client_secret": self._client_secret,
            }
        return await _fetch_json(
            url, method="POST", headers=headers, body=urlencode(form)
        )

    async def _profile(self, access_token: object) -> dict[str, Any]:
        """Return the claims many providers leave out of the ID token."""
        endpoint = (await self._load_metadata()).get("userinfo_endpoint")
        if not endpoint or not access_token:
            return {}
        try:
            return await _fetch_json(
                endpoint, headers={"Authorization": f"Bearer {access_token}"}
            )
        except OidcError as error:
            # The ID token says who signed in; only the name may be missing,
            # or the email, which then gives no access.
            # WSO2 does this when one account signs in twice at once.
            log.warning("Signing in without a profile: %s", error)
            return {}

    async def _id_token_claims(
        self, id_token: str, nonce: str
    ) -> dict[str, Any]:
        """Return the claims of an ID token that was issued for this login."""
        claims = await self._claims(id_token, self._client_id)
        if claims.get("nonce") != nonce:
            raise OidcError("The ID token belongs to another login.")
        if claims.get("azp", self._client_id) != self._client_id:
            raise OidcError("The ID token was issued to another client.")
        return claims

    async def _claims(self, token: str, audience: str) -> dict[str, Any]:
        """Return a token's claims after checking all that vouches for them."""
        try:
            header = jwt.get_unverified_header(token)
            algorithm = header.get("alg")
            # Whoever made the token chose the header, so it can be any JSON.
            if not isinstance(algorithm, str) or algorithm not in ALGORITHMS:
                raise OidcError(f"Tokens signed with {algorithm} are refused.")
            jwk = await self._signing_keys.find(header.get("kid"))
            key = jwt.PyJWK(jwk, algorithm)
            claims: dict[str, Any] = jwt.decode(
                token,
                key,
                algorithms=[algorithm],
                audience=audience,
                issuer=self._issuer,
                leeway=CLOCK_SKEW_SECONDS,
                options={"require": ["exp", "iat", "sub"]},
            )
        except jwt.PyJWTError as error:
            raise OidcError(f"The token is not valid: {error}") from error
        return claims

    async def _download_keys(self) -> list[dict[str, Any]]:
        key_set = await _fetch_json(await self._endpoint("jwks_uri"))
        keys = key_set.get("keys")
        if not isinstance(keys, list) or not all(
            isinstance(key, dict) for key in keys
        ):
            raise OidcError("The provider sent no list of signing keys.")
        return keys


class SigningKeys:
    """The provider's public keys, downloaded when a token needs a new one."""

    def __init__(
        self, download: Callable[[], Awaitable[list[dict[str, Any]]]]
    ) -> None:
        self._download = download
        self._keys: list[dict[str, Any]] = []
        self._tried_at: float | None = None
        # Apart from the attempts, or a failed one would renew old keys.
        self._loaded_at: float | None = None
        self._refreshing = asyncio.Lock()

    async def find(self, key_id: str | None) -> dict[str, Any]:
        """Return the key with this ID, or any key if a token names none."""
        key = self._known(key_id)
        if key is None:
            # Requests that need the same download wait for its result.
            async with self._refreshing:
                key = self._known(key_id)
                if key is None and _is_older(
                    self._tried_at, KEY_REFRESH_SECONDS
                ):
                    await self._refresh()
                    key = self._known(key_id)
        if key is None:
            raise OidcError("The token is signed with an unknown key.")
        return key

    def _known(self, key_id: str | None) -> dict[str, Any] | None:
        if _is_older(self._loaded_at, KEY_LIFETIME_SECONDS):
            return None
        for key in self._keys:
            if key.get("use") != "enc" and key_id in (None, key.get("kid")):
                return key
        return None

    async def _refresh(self) -> None:
        # Noted before the download, so that a failed one counts as well.
        self._tried_at = time.monotonic()
        self._keys = await self._download()
        self._loaded_at = self._tried_at


def _is_older(moment: float | None, seconds: float) -> bool:
    return moment is None or time.monotonic() - moment > seconds


def _name(claims: dict[str, Any]) -> str:
    names = (claims.get(claim) for claim in NAME_CLAIMS)
    name = str(next((name for name in names if name), claims["sub"]))
    return name[:MAX_NAME_LENGTH]


def _with_query(url: str, query: dict[str, str]) -> str:
    return f"{url}{'&' if '?' in url else '?'}{urlencode(query)}"


async def _fetch_json(url: str, **options: Any) -> dict[str, Any]:
    try:
        response = await AsyncHTTPClient().fetch(url, **options)
        data = json.loads(response.body)
    except HTTPClientError as error:
        detail = error.response.body[:500] if error.response else b""
        raise OidcError(f"{url} failed: {error} {detail!r}") from error
    except (OSError, ValueError) as error:
        raise OidcError(f"{url} failed: {error}") from error
    if not isinstance(data, dict):
        raise OidcError(f"{url} did not answer with a JSON object.")
    return data
