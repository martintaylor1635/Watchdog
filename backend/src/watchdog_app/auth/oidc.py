"""Talks to an OpenID Connect provider and checks the tokens it issues."""

import asyncio
import base64
import hashlib
import json
import logging
import time
from dataclasses import dataclass
from typing import Any
from urllib.parse import quote_plus, urlencode

import jwt
from tornado.httpclient import AsyncHTTPClient, HTTPClientError

from watchdog_app.auth.authenticator import User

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
KEY_REFRESH_SECONDS = 30
"""Least time between downloads of the keys, whatever tokens ask for."""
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
        self, issuer: str, client_id: str, client_secret: str, scopes: str
    ) -> None:
        self._issuer = issuer
        self._client_id = client_id
        self._client_secret = client_secret
        self._scopes = scopes
        self._metadata: dict[str, Any] | None = None
        self._keys: list[dict[str, Any]] = []
        self._keys_loaded_at: float | None = None
        self._loading_keys = asyncio.Lock()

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
        claims = await self._claims(id_token, self._client_id)
        if claims.get("nonce") != nonce:
            raise OidcError("The ID token belongs to another login.")
        if claims.get("azp", self._client_id) != self._client_id:
            raise OidcError("The ID token was issued to another client.")
        profile = await self._profile(tokens.get("access_token"))
        if profile.get("sub", claims["sub"]) != claims["sub"]:
            raise OidcError("The profile belongs to another user.")
        return Login(_user({**profile, **claims}), id_token)

    async def access_token_user(
        self, token: str, audience: str
    ) -> tuple[User, float]:
        """Check a JWT access token; return its user and expiry time."""
        claims = await self._claims(token, audience)
        # Every login asks for a nonce, so its ID token has one. That
        # token shows up in the sign-out address and must not open the
        # API, even if the provider uses one audience for both kinds.
        if "nonce" in claims:
            raise OidcError("This is an ID token, not an access token.")
        return _user(claims), float(claims["exp"])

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

    async def _load_metadata(self) -> dict[str, Any]:
        # Loaded on first use, so Watchdog starts while the provider is down.
        if self._metadata is None:
            metadata = await _fetch_json(
                self._issuer.rstrip("/") + "/.well-known/openid-configuration"
            )
            if metadata.get("issuer") != self._issuer:
                raise OidcError(
                    f"The provider calls itself {metadata.get('issuer')!r},"
                    f" not {self._issuer!r}."
                )
            self._metadata = metadata
        return self._metadata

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
            # The ID token says who signed in; only the name may be missing.
            # WSO2 does this when one account signs in twice at once.
            log.warning("Signing in without a profile: %s", error)
            return {}

    async def _claims(self, token: str, audience: str) -> dict[str, Any]:
        """Return a token's claims after checking all that vouches for them."""
        try:
            header = jwt.get_unverified_header(token)
            algorithm = header.get("alg")
            if algorithm not in ALGORITHMS:
                raise OidcError(f"Tokens signed with {algorithm} are refused.")
            key = jwt.PyJWK(await self._key(header.get("kid")), algorithm)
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

    async def _key(self, key_id: str | None) -> dict[str, Any]:
        key = self._known_key(key_id)
        if key is None:
            # Requests that need the same download wait for its result.
            async with self._loading_keys:
                key = self._known_key(key_id)
                if key is None and self._may_refresh_keys():
                    await self._load_keys()
                    key = self._known_key(key_id)
        if key is None:
            raise OidcError("The token is signed with an unknown key.")
        return key

    async def _load_keys(self) -> None:
        self._keys_loaded_at = time.monotonic()
        key_set = await _fetch_json(await self._endpoint("jwks_uri"))
        self._keys = key_set.get("keys", [])

    def _known_key(self, key_id: str | None) -> dict[str, Any] | None:
        for key in self._keys:
            if key.get("use") != "enc" and key_id in (None, key.get("kid")):
                return key
        return None

    def _may_refresh_keys(self) -> bool:
        return (
            self._keys_loaded_at is None
            or time.monotonic() - self._keys_loaded_at > KEY_REFRESH_SECONDS
        )


def _user(claims: dict[str, Any]) -> User:
    names = (claims.get(claim) for claim in NAME_CLAIMS)
    name = next((name for name in names if name), claims["sub"])
    return User(id=claims["sub"], name=str(name))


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
