import asyncio
import functools
import json
import time
from collections.abc import AsyncIterator, Callable
from contextlib import asynccontextmanager
from datetime import timedelta
from http.cookies import SimpleCookie
from pathlib import Path
from typing import Any
from urllib.parse import parse_qs, urlencode, urlsplit

import jwt
import pytest
from cryptography.hazmat.primitives.serialization import (
    Encoding,
    PublicFormat,
)
from tornado.httpclient import HTTPResponse

from app_harness import Harness, async_test, frame, running_app, settle
from fake_provider import (
    CLIENT_ID,
    CLIENT_SECRET,
    SUBJECT,
    Claims,
    FakeProvider,
    new_key,
    running_provider,
)
from watchdog_app.auth import login, oidc
from watchdog_app.auth.accounts import Accounts
from watchdog_app.auth.login import OidcAuthenticator
from watchdog_app.auth.oidc import OidcProvider
from watchdog_app.config import Settings
from watchdog_app.main import main
from watchdog_app.storage import Storage

PUBLIC_URL = "https://watchdog.example"


@asynccontextmanager
async def app_with_login(
    data_dir: Path,
    lifetime: timedelta = timedelta(hours=1),
    api_audience: str | None = None,
) -> AsyncIterator[tuple[Harness, FakeProvider]]:
    """Run the application together with a provider."""
    async with running_provider() as provider:
        storage = Storage(data_dir)
        authenticator = OidcAuthenticator(
            OidcProvider(
                provider.issuer, CLIENT_ID, CLIENT_SECRET, "openid profile"
            ),
            Accounts(storage, admin_emails=(), admin_ids=[SUBJECT]),
            PUBLIC_URL,
            lifetime,
            api_audience,
        )
        try:
            async with running_app(
                data_dir, authenticator=authenticator
            ) as app:
                yield app, provider
        finally:
            storage.close()


async def visit(
    app: Harness, path: str, cookies: str = "", method: str = "GET"
) -> HTTPResponse:
    """Request a page like a browser, but stay on it when redirected."""
    return await app.client.fetch(
        f"http://127.0.0.1:{app.port}{path}",
        method=method,
        headers={"Cookie": cookies},
        body=b"" if method == "POST" else None,
        follow_redirects=False,
        raise_error=False,
    )


def cookies_of(response: HTTPResponse) -> str:
    """Return the cookies a response sets, as a browser sends them back."""
    jar = SimpleCookie()
    for header in response.headers.get_list("Set-Cookie"):
        jar.load(header)
    return "; ".join(f"{m.key}={m.value}" for m in jar.values() if m.value)


async def sign_in(
    app: Harness, provider: FakeProvider, after: str = "/"
) -> HTTPResponse:
    """Go through a whole login; return the final redirect."""
    query = urlencode({"next": after})
    started = await visit(app, f"/auth/login?{query}")
    answer = provider.approve(started.headers["Location"])
    return await visit(app, f"/auth/callback?{answer}", cookies_of(started))


async def session_user(app: Harness, cookies: str) -> object:
    response = await visit(app, "/api/session", cookies)
    return json.loads(response.body)["user"]


@async_test
async def test_only_the_session_and_health_are_public(tmp_path: Path) -> None:
    async with app_with_login(tmp_path) as (app, _):
        health = await visit(app, "/api/health")
        session = await visit(app, "/api/session")
        refused = [
            await visit(app, path)
            for path in (
                "/api/cameras",
                "/api/models",
                "/api/onvif/devices",
                "/api/capture-devices",
                "/api/rules",
                "/api/events",
                "/api/events/any/snapshot",
                "/api/users",
            )
        ]
        added = await app.fetch(
            "/api/cameras", "POST", {"name": "Drive", "url": "rtsp://cam/1"}
        )
        sockets = [
            await app.connect("/ws/updates"),
            await app.connect("/ws/cameras/any"),
        ]
        messages = [await socket.read_message() for socket in sockets]
        cameras = app.service.cameras()

    assert health.code == 200
    assert json.loads(session.body) == {
        "user": None,
        "role": None,
        "login_url": f"{PUBLIC_URL}/auth/login",
        "logout_url": "/auth/logout",
    }
    assert [response.code for response in refused] == [401] * 8
    assert added.code == 401
    assert cameras == []
    assert messages == [None, None]
    assert [socket.close_code for socket in sockets] == [4401, 4401]


@async_test
async def test_signing_in_opens_the_api(tmp_path: Path) -> None:
    async with app_with_login(tmp_path) as (app, provider):
        landed = await sign_in(app, provider, "/events?camera=1")
        cookies = cookies_of(landed)
        user = await session_user(app, cookies)
        cameras = await visit(app, "/api/cameras", cookies)

    assert landed.headers["Location"] == f"{PUBLIC_URL}/events?camera=1"
    assert user == {"id": SUBJECT, "name": "Ada Lovelace"}
    assert cameras.code == 200
    (session_cookie,) = [
        header
        for header in landed.headers.get_list("Set-Cookie")
        if header.startswith("watchdog_session=")
    ]
    flags = {part.strip().lower() for part in session_cookie.split(";")[1:]}
    assert {"httponly", "secure", "samesite=lax", "max-age=3600"} <= flags


@async_test
async def test_signing_out_ends_the_session_and_its_sockets(
    tmp_path: Path,
) -> None:
    async with app_with_login(tmp_path) as (app, provider):
        cookies = cookies_of(await sign_in(app, provider))
        other = cookies_of(await sign_in(app, provider))
        camera = app.service.create_camera(
            {"name": "Drive", "url": "rtsp://cam/1"}
        )
        path = f"/ws/cameras/{camera.id}"
        socket = await app.connect(path, {"Cookie": cookies})
        other_socket = await app.connect(path, {"Cookie": other})
        await settle()
        app.runner.emit_frame(frame(camera.id))
        before = await socket.read_message()
        await other_socket.read_message()

        left = await visit(app, "/auth/logout", cookies, "POST")
        app.runner.emit_frame(frame(camera.id))
        after = await socket.read_message()
        other_after = await other_socket.read_message()
        cameras = await visit(app, "/api/cameras", cookies)
        others_cameras = await visit(app, "/api/cameras", other)

    assert before is not None
    assert after is None
    assert socket.close_code == 4401
    assert other_after is not None
    assert cameras.code == 401
    assert others_cameras.code == 200
    assert left.code == 303
    target = urlsplit(left.headers["Location"])
    query = parse_qs(target.query)
    assert target._replace(query="").geturl() == f"{provider.issuer}/logout"
    assert query["post_logout_redirect_uri"] == [f"{PUBLIC_URL}/"]
    hint = jwt.decode(
        query["id_token_hint"][0], options={"verify_signature": False}
    )
    assert hint["sub"] == SUBJECT


@async_test
async def test_another_site_cannot_sign_people_out(tmp_path: Path) -> None:
    async with app_with_login(tmp_path) as (app, _):
        # Browsers keep the cookie to themselves on a cross-site POST.
        left = await visit(app, "/auth/logout", method="POST")

    assert left.headers.get_list("Set-Cookie") == []


@async_test
async def test_only_the_newest_sessions_of_a_user_stay(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(login, "MAX_SESSIONS_PER_USER", 4)
    async with app_with_login(tmp_path) as (app, provider):
        browsers = [cookies_of(await sign_in(app, provider)) for _ in range(5)]
        codes = [
            (await visit(app, "/api/cameras", cookies)).code
            for cookies in browsers
        ]

    assert codes == [401, 200, 200, 200, 200]


@async_test
async def test_logins_that_wait_for_the_provider_are_limited(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(login, "MAX_LOGINS_FINISHING", 1)
    started, release = asyncio.Event(), asyncio.Event()
    redeem = OidcProvider.redeem

    async def slow_redeem(*args: Any) -> oidc.Login:
        started.set()
        await release.wait()
        return await redeem(*args)

    monkeypatch.setattr(OidcProvider, "redeem", slow_redeem)
    async with app_with_login(tmp_path) as (app, provider):
        monkeypatch.setattr(login, "LOGIN_QUEUE_SECONDS", 0.1)
        first = asyncio.create_task(sign_in(app, provider))
        await started.wait()
        await assert_refused(app, await sign_in(app, provider))

        monkeypatch.setattr(login, "LOGIN_QUEUE_SECONDS", 5)
        monkeypatch.setattr(login, "MAX_LOGINS_UNFINISHED", 1)
        async with asyncio.timeout(3):
            await assert_refused(app, await sign_in(app, provider))
        monkeypatch.setattr(login, "MAX_LOGINS_UNFINISHED", 2)
        patient = asyncio.create_task(sign_in(app, provider))
        await asyncio.sleep(0.1)
        release.set()
        for finished in await asyncio.gather(first, patient):
            cookies = cookies_of(finished)
            assert await session_user(app, cookies) is not None


@async_test
async def test_sessions_expire(tmp_path: Path) -> None:
    async with app_with_login(tmp_path, timedelta(seconds=0.5)) as (
        app,
        provider,
    ):
        cookies = cookies_of(await sign_in(app, provider))
        early = await visit(app, "/api/cameras", cookies)
        await asyncio.sleep(0.6)
        late = await visit(app, "/api/cameras", cookies)

    assert (early.code, late.code) == (200, 401)


@pytest.mark.parametrize(
    "after",
    [
        "https://evil.example/",
        "//evil.example/",
        "evil.example",
        "/\n/evil.example",
    ],
)
@async_test
async def test_a_login_never_leads_to_another_site(
    tmp_path: Path, after: str
) -> None:
    async with app_with_login(tmp_path) as (app, provider):
        landed = await sign_in(app, provider, after)
    assert landed.headers["Location"].startswith(f"{PUBLIC_URL}/")


def _unsigned(_provider: FakeProvider, claims: Claims) -> str:
    return jwt.encode(claims, "", "none")


def _signed_with_the_public_key(provider: FakeProvider, claims: Claims) -> str:
    """Pass the public key off as a shared secret."""
    pem = provider.key.public_key().public_bytes(
        Encoding.PEM, PublicFormat.SubjectPublicKeyInfo
    )
    hmac = jwt.algorithms.HMACAlgorithm(jwt.algorithms.HMACAlgorithm.SHA256)
    unsigned = jwt.encode(claims, "x" * 32, "HS256", {"kid": "first"})
    message = unsigned.rpartition(".")[0]
    signature = jwt.utils.base64url_encode(hmac.sign(message.encode(), pem))
    return f"{message}.{signature.decode()}"


def _signed_with_another_key(_provider: FakeProvider, claims: Claims) -> str:
    return jwt.encode(claims, new_key(), "RS256", {"kid": "first"})


@pytest.mark.parametrize(
    "forge",
    [_unsigned, _signed_with_the_public_key, _signed_with_another_key],
)
@async_test
async def test_forged_id_tokens_are_refused(
    tmp_path: Path, forge: Callable[[FakeProvider, Claims], str]
) -> None:
    async with app_with_login(tmp_path) as (app, provider):
        provider.sign = functools.partial(forge, provider)
        await assert_refused(app, await sign_in(app, provider))


@pytest.mark.parametrize(
    "changes",
    [
        {"iss": "https://evil.example"},
        {"aud": "another-client"},
        {"aud": [CLIENT_ID, "other"], "azp": "other"},
        {"nonce": "of another login"},
        {"exp": int(time.time()) - 120},
    ],
    ids="+".join,
)
@async_test
async def test_id_tokens_for_something_else_are_refused(
    tmp_path: Path, changes: Claims
) -> None:
    async with app_with_login(tmp_path) as (app, provider):
        provider.change_claims = lambda claims: claims.update(changes)
        await assert_refused(app, await sign_in(app, provider))


@async_test
async def test_a_profile_of_another_user_is_refused(tmp_path: Path) -> None:
    async with app_with_login(tmp_path) as (app, provider):
        provider.profile = {"sub": "user-2", "name": "Mallory"}
        await assert_refused(app, await sign_in(app, provider))


@async_test
async def test_a_login_works_without_a_profile(tmp_path: Path) -> None:
    async with app_with_login(tmp_path) as (app, provider):
        provider.profile = None
        provider.change_claims = lambda claims: claims.update(email="a@b.c")
        cookies = cookies_of(await sign_in(app, provider))
        user = await session_user(app, cookies)

    assert user == {"id": SUBJECT, "name": "a@b.c"}


async def assert_refused(app: Harness, landed: HTTPResponse) -> None:
    assert landed.headers["Location"] == f"{PUBLIC_URL}/?sign_in=failed"
    assert await session_user(app, cookies_of(landed)) is None


@async_test
async def test_a_browser_only_finishes_the_login_it_started(
    tmp_path: Path,
) -> None:
    async with app_with_login(tmp_path) as (app, provider):
        mine = await visit(app, "/auth/login")
        theirs = await visit(app, "/auth/login")
        answer = provider.approve(theirs.headers["Location"])
        callback = f"/auth/callback?{answer}"
        for cookies in ("", cookies_of(mine), "watchdog_login=forged"):
            await assert_refused(app, await visit(app, callback, cookies))


@async_test
async def test_a_login_refused_by_the_provider_fails(tmp_path: Path) -> None:
    async with app_with_login(tmp_path) as (app, _):
        started = await visit(app, "/auth/login")
        query = parse_qs(urlsplit(started.headers["Location"]).query)
        answer = urlencode(
            {"error": "access_denied", "state": query["state"][0]}
        )
        callback = f"/auth/callback?{answer}"
        await assert_refused(
            app, await visit(app, callback, cookies_of(started))
        )


@async_test
async def test_signing_out_without_a_session_returns_home(
    tmp_path: Path,
) -> None:
    async with app_with_login(tmp_path) as (app, _):
        left = await visit(app, "/auth/logout", method="POST")

    assert left.code == 303
    assert left.headers["Location"] == f"{PUBLIC_URL}/"


@async_test
async def test_a_missing_provider_does_not_break_the_app(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    async with app_with_login(tmp_path) as (app, provider):
        provider.issuer += "/renamed"
        await assert_refused(app, await visit(app, "/auth/login"))
        provider.issuer = provider.issuer.removesuffix("/renamed")
        # Not every visitor makes Watchdog ask the provider again, not even
        # those who waited for an answer that took long.
        await assert_refused(app, await visit(app, "/auth/login"))
        monkeypatch.setattr(oidc, "METADATA_RETRY_SECONDS", 0)
        recovered = await sign_in(app, provider)
        user = await session_user(app, cookies_of(recovered))

    assert user is not None


@async_test
async def test_access_tokens_need_the_configured_audience(
    tmp_path: Path,
) -> None:
    async with app_with_login(tmp_path, api_audience="api") as (app, provider):

        async def status(token: str) -> int:
            headers = {"Authorization": f"Bearer {token}"}
            return (await app.fetch("/api/cameras", headers=headers)).code

        good = provider.signed(provider.claims(aud="api"))
        wrong_audience = provider.signed(provider.claims())
        expired = provider.signed(
            provider.claims(aud="api", exp=int(time.time()) - 120)
        )
        endless = provider.signed(provider.claims(aud="api", exp=10**15))
        header = jwt.utils.base64url_encode(b'{"alg": ["RS256"]}').decode()
        codes = [
            await status(token)
            for token in (
                good,
                wrong_audience,
                expired,
                endless,
                f"{header}.e30.e30",
                "nonsense",
            )
        ]
        socket = await app.connect(
            "/ws/updates", {"Authorization": f"Bearer {good}"}
        )
        update = await socket.read_message()

    assert codes == [200, 401, 401, 401, 401, 401]
    assert update is not None


@async_test
async def test_access_tokens_are_refused_by_default(tmp_path: Path) -> None:
    async with app_with_login(tmp_path) as (app, provider):
        token = provider.signed(provider.claims())
        response = await app.fetch(
            "/api/cameras", headers={"Authorization": f"Bearer {token}"}
        )

    assert response.code == 401


@async_test
async def test_an_id_token_is_not_an_access_token(tmp_path: Path) -> None:
    async with app_with_login(tmp_path, api_audience=CLIENT_ID) as (
        app,
        provider,
    ):
        cookies = cookies_of(await sign_in(app, provider))
        left = await visit(app, "/auth/logout", cookies, "POST")
        query = parse_qs(urlsplit(left.headers["Location"]).query)
        codes = [
            (
                await app.fetch(
                    "/api/cameras",
                    headers={"Authorization": f"Bearer {token}"},
                )
            ).code
            for token in (
                query["id_token_hint"][0],
                provider.signed(provider.claims()),
            )
        ]

    assert codes == [401, 200]


@async_test
async def test_refused_tokens_cannot_forge_log_lines(
    tmp_path: Path, caplog: pytest.LogCaptureFixture
) -> None:
    headers: list[Claims] = [
        {"alg": "x\nforged"},
        {"alg": "RS256", "crit": ["x\nforged"], "x\nforged": 1},
    ]
    async with app_with_login(tmp_path, api_audience="api") as (app, _):
        for header in headers:
            encoded = jwt.utils.base64url_encode(json.dumps(header).encode())
            token = f"{encoded.decode()}.e30.e30"
            response = await app.fetch(
                "/api/cameras", headers={"Authorization": f"Bearer {token}"}
            )
            assert response.code == 401

    refusals = [text for text in caplog.messages if "forged" in text]
    assert len(refusals) == len(headers)
    assert not any("\n" in text for text in refusals)


@async_test
async def test_people_can_sign_in_at_the_same_time(tmp_path: Path) -> None:
    async with app_with_login(tmp_path) as (app, provider):
        landed = await asyncio.gather(
            *(sign_in(app, provider) for _ in range(5))
        )

    assert {response.headers["Location"] for response in landed} == {
        f"{PUBLIC_URL}/"
    }


@async_test
async def test_new_signing_keys_are_picked_up(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(oidc, "KEY_REFRESH_SECONDS", 0)
    async with app_with_login(tmp_path) as (app, provider):
        await sign_in(app, provider)
        provider.key, provider.key_id = new_key(), "second"
        provider.published = provider.jwk()
        cookies = cookies_of(await sign_in(app, provider))
        assert await session_user(app, cookies) is not None


@async_test
async def test_withdrawn_signing_keys_are_forgotten(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(oidc, "KEY_REFRESH_SECONDS", 0)
    async with app_with_login(tmp_path) as (app, provider):
        await sign_in(app, provider)
        provider.published = {**provider.jwk(), "kid": "second"}
        monkeypatch.setattr(oidc, "KEY_LIFETIME_SECONDS", 0.05)
        await asyncio.sleep(0.1)
        await assert_refused(app, await sign_in(app, provider))


@async_test
async def test_old_signing_keys_stay_expired_when_the_download_fails(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    async with app_with_login(tmp_path) as (app, provider):
        await sign_in(app, provider)
        monkeypatch.setattr(oidc, "KEY_LIFETIME_SECONDS", 0.3)
        monkeypatch.setattr(oidc, "KEY_REFRESH_SECONDS", 0.2)
        await asyncio.sleep(0.4)
        provider.published = None
        for _ in range(2):
            await assert_refused(app, await sign_in(app, provider))


@async_test
async def test_unusable_signing_keys_do_not_stick(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(oidc, "KEY_REFRESH_SECONDS", 0)
    async with app_with_login(tmp_path) as (app, provider):
        provider.published = None
        await assert_refused(app, await sign_in(app, provider))
        provider.published = provider.jwk()
        cookies = cookies_of(await sign_in(app, provider))
        assert await session_user(app, cookies) is not None


@pytest.mark.parametrize(
    "url", ["watchdog.example", "ftp://host", "https://host/watchdog"]
)
def test_the_public_url_is_a_bare_web_address(url: str) -> None:
    with pytest.raises(ValueError, match="must"):
        Settings(public_url=url)


@pytest.mark.parametrize(
    ("variables", "problems"),
    [
        ({"WATCHDOG_AUTH": "none"}, ["- WATCHDOG_AUTH: ", "'oidc'"]),
        (
            {"WATCHDOG_OIDC_CLIENT_SECRET": "hunter2"},
            ["- WATCHDOG_OIDC_ISSUER: ", "- WATCHDOG_OIDC_CLIENT_ID: "],
        ),
        (
            {
                "WATCHDOG_OIDC_ISSUER": "https://login.example",
                "WATCHDOG_OIDC_CLIENT_ID": "watchdog",
                "WATCHDOG_OIDC_CLIENT_SECRET": "hunter2",
            },
            ["set WATCHDOG_OIDC_ADMIN_EMAILS or"],
        ),
    ],
    ids=["switched off", "no provider", "no administrator"],
)
def test_watchdog_does_not_start_without_a_login(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
    variables: dict[str, str],
    problems: list[str],
) -> None:
    monkeypatch.setenv("WATCHDOG_DATA_DIR", str(tmp_path))
    for name, value in variables.items():
        monkeypatch.setenv(name, value)

    with pytest.raises(SystemExit) as stopped:
        main()

    message = str(stopped.value)
    assert all(problem in message for problem in problems)
    assert "hunter2" not in message
    assert not list(tmp_path.iterdir())


@async_test
async def test_visitors_share_one_long_wait_for_the_provider(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    attempts = 0

    async def time_out(_url: str) -> Claims:
        nonlocal attempts
        attempts += 1
        await asyncio.sleep(0.2)
        raise oidc.OidcError("timeout")

    monkeypatch.setattr(oidc, "_fetch_json", time_out)
    monkeypatch.setattr(oidc, "METADATA_RETRY_SECONDS", 0.1)
    provider = OidcProvider("https://id.example", "id", "secret", "openid")

    results = await asyncio.gather(
        *(provider.logout_url("token", PUBLIC_URL) for _ in range(5)),
        return_exceptions=True,
    )

    assert all(isinstance(result, oidc.OidcError) for result in results)
    assert attempts == 1


@async_test
async def test_one_client_cannot_take_all_places_for_logins(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(login, "MAX_LOGINS_PER_CLIENT", 1)
    started, release = asyncio.Event(), asyncio.Event()
    redeem = OidcProvider.redeem

    async def slow_redeem(*args: Any) -> oidc.Login:
        started.set()
        await release.wait()
        return await redeem(*args)

    monkeypatch.setattr(OidcProvider, "redeem", slow_redeem)
    async with app_with_login(tmp_path) as (app, provider):

        async def sign_in_from(forwarded_for: str) -> HTTPResponse:
            begun = await visit(app, "/auth/login")
            answer = provider.approve(begun.headers["Location"])
            return await app.client.fetch(
                f"http://127.0.0.1:{app.port}/auth/callback?{answer}",
                headers={
                    "Cookie": cookies_of(begun),
                    "X-Forwarded-For": forwarded_for,
                },
                follow_redirects=False,
                raise_error=False,
            )

        first = asyncio.create_task(sign_in_from("2001:db8::1"))
        async with asyncio.timeout(5):
            await started.wait()
            same = await sign_in_from("198.51.100.1, 2001:db8::2")
            other = asyncio.create_task(sign_in_from("2001:db8:0:1::1"))
            await asyncio.sleep(0.1)
            release.set()
            finished = [await first, await other]

        await assert_refused(app, same)
        for response in finished:
            cookies = cookies_of(response)
            assert await session_user(app, cookies) is not None
