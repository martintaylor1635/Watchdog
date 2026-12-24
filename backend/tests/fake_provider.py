"""An OpenID Connect provider that can be told to misbehave."""

import base64
import hashlib
import json
import time
from collections.abc import AsyncIterator, Callable
from contextlib import asynccontextmanager
from typing import Any
from urllib.parse import parse_qs, urlsplit

import jwt
from cryptography.hazmat.primitives.asymmetric import rsa
from tornado.httpserver import HTTPServer
from tornado.netutil import bind_sockets
from tornado.web import Application, RequestHandler

CLIENT_ID = "watchdog"
CLIENT_SECRET = "s3cret/with:specials"
SUBJECT = "user-1"

type Claims = dict[str, Any]


def new_key() -> rsa.RSAPrivateKey:
    return rsa.generate_private_key(public_exponent=65537, key_size=2048)


class FakeProvider:
    """Signs in one user; tests replace attributes to break the rules."""

    def __init__(self, port: int) -> None:
        self.issuer = f"http://127.0.0.1:{port}"
        self.key = new_key()
        self.key_id = "first"
        self.published: Claims | None = self.jwk()
        self.profile: Claims | None = {
            "sub": SUBJECT,
            "name": "Ada Lovelace",
        }
        self.change_claims: Callable[[Claims], object] = lambda _claims: None
        self.sign: Callable[[Claims], str] = self.signed
        self._logins: dict[str, dict[str, str]] = {}

    def jwk(self) -> Claims:
        """Return the public half of the current key."""
        public: Claims = jwt.algorithms.RSAAlgorithm.to_jwk(
            self.key.public_key(), as_dict=True
        )
        return {**public, "kid": self.key_id, "use": "sig"}

    def signed(self, claims: Claims) -> str:
        """Sign claims the way a provider should."""
        headers = {"kid": self.key_id}
        return jwt.encode(claims, self.key, "RS256", headers)

    def claims(self, **changes: object) -> Claims:
        """Return the claims of a valid token."""
        now = int(time.time())
        return {
            "iss": self.issuer,
            "sub": SUBJECT,
            "aud": CLIENT_ID,
            "iat": now,
            "exp": now + 300,
            **changes,
        }

    def approve(self, authorization_url: str) -> str:
        """Sign the user in; return the query the browser brings back."""
        query = {
            name: values[0]
            for name, values in parse_qs(
                urlsplit(authorization_url).query
            ).items()
        }
        assert query["response_type"] == "code"
        assert query["client_id"] == CLIENT_ID
        assert query["code_challenge_method"] == "S256"
        assert "openid" in query["scope"].split()
        code = f"code-{len(self._logins)}"
        self._logins[code] = query
        return f"code={code}&state={query['state']}"

    def redeem(self, handler: RequestHandler) -> Claims:
        """Answer a token request, checking it as the standards ask."""
        expected = base64.b64encode(
            f"{CLIENT_ID}:s3cret%2Fwith%3Aspecials".encode()
        ).decode()
        header = handler.request.headers["Authorization"]
        assert header == f"Basic {expected}"
        login = self._logins.pop(handler.get_body_argument("code"))
        verifier = handler.get_body_argument("code_verifier")
        digest = hashlib.sha256(verifier.encode()).digest()
        challenge = base64.urlsafe_b64encode(digest).decode().rstrip("=")
        assert challenge == login["code_challenge"]
        redirect_uri = handler.get_body_argument("redirect_uri")
        assert redirect_uri == login["redirect_uri"]
        claims = self.claims(nonce=login["nonce"])
        self.change_claims(claims)
        return {"access_token": "opaque", "id_token": self.sign(claims)}


class ProviderHandler(RequestHandler):
    """Serves the provider's endpoints."""

    def initialize(self, provider: FakeProvider) -> None:
        self.provider = provider

    def get(self, path: str) -> None:
        issuer = self.provider.issuer
        documents: dict[str, Claims | None] = {
            ".well-known/openid-configuration": {
                "issuer": issuer,
                "authorization_endpoint": f"{issuer}/authorize",
                "token_endpoint": f"{issuer}/token",
                "userinfo_endpoint": f"{issuer}/userinfo",
                "jwks_uri": f"{issuer}/jwks",
                "end_session_endpoint": f"{issuer}/logout",
            },
            "jwks": {"keys": [self.provider.published]},
            "userinfo": self.provider.profile,
        }
        self.finish(json.dumps(documents[path]))

    def post(self, _path: str) -> None:
        self.finish(json.dumps(self.provider.redeem(self)))


@asynccontextmanager
async def running_provider() -> AsyncIterator[FakeProvider]:
    """Serve a provider on a free port until the block ends."""
    sockets = bind_sockets(0, "127.0.0.1")
    provider = FakeProvider(sockets[0].getsockname()[1])
    routes = [(r"/(.*)", ProviderHandler, {"provider": provider})]
    server = HTTPServer(Application(routes))
    server.add_sockets(sockets)
    try:
        yield provider
    finally:
        server.stop()
        await server.close_all_connections()
