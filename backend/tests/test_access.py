import json
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager, closing
from datetime import UTC, datetime, timedelta
from pathlib import Path
from typing import Any

import pytest
from tornado.httpclient import HTTPResponse

from app_harness import Harness, async_test, frame, settle
from fake_provider import SUBJECT, FakeProvider
from test_auth import app_with_login, cookies_of, sign_in
from watchdog_app.auth.accounts import Accounts
from watchdog_app.auth.authenticator import User
from watchdog_app.config import OidcSettings
from watchdog_app.domain import Role
from watchdog_app.emails import normalize_email
from watchdog_app.storage import Storage


class Person:
    """A browser that is signed in."""

    def __init__(self, app: Harness, cookies: str) -> None:
        self.app = app
        self.headers = {"Cookie": cookies}

    async def fetch(
        self, path: str, method: str = "GET", body: object = None
    ) -> HTTPResponse:
        return await self.app.fetch(path, method, body, self.headers)

    async def status(self, path: str, method: str = "GET") -> int:
        body: object = {} if method in {"POST", "PATCH"} else None
        return (await self.fetch(path, method, body)).code

    async def role(self) -> object:
        response = await self.fetch("/api/session")
        return json.loads(response.body)["role"]

    async def add_user(self, **fields: object) -> dict[str, Any]:
        response = await self.fetch("/api/users", "POST", fields)
        assert response.code == 201, response.body
        account: dict[str, Any] = json.loads(response.body)
        return account


async def sign_in_as(
    app: Harness, provider: FakeProvider, user_id: str, **claims: object
) -> Person:
    """Sign in someone other than the configured administrator."""
    provider.profile = None
    provider.change_claims = lambda issued: issued.update(
        sub=user_id, **claims
    )
    return Person(app, cookies_of(await sign_in(app, provider)))


@asynccontextmanager
async def app_with_admin(
    data_dir: Path,
) -> AsyncIterator[tuple[Harness, FakeProvider, Person]]:
    async with app_with_login(data_dir) as (app, provider):
        admin = Person(app, cookies_of(await sign_in(app, provider)))
        yield app, provider, admin


@async_test
async def test_strangers_can_sign_in_but_see_nothing(tmp_path: Path) -> None:
    async with app_with_admin(tmp_path) as (app, provider, admin):
        stranger = await sign_in_as(
            app, provider, "stranger", email="s@b.c", email_verified=True
        )
        role = await stranger.role()
        codes = [
            await stranger.status(path)
            for path in ("/api/cameras", "/api/events", "/api/users")
        ]
        socket = await app.connect("/ws/updates", stranger.headers)
        message = await socket.read_message()
        admin_role = await admin.role()

    assert role is None
    assert codes == [403] * 3
    assert message is None
    assert socket.close_code == 4403
    assert admin_role == "admin"


@async_test
async def test_viewers_watch_but_change_nothing(tmp_path: Path) -> None:
    async with app_with_admin(tmp_path) as (app, provider, admin):
        await admin.add_user(user_id="viewer")
        app.service.create_camera(
            {"name": "Gate", "url": "rtsp://me:secret@cam/1"}
        )
        viewer = await sign_in_as(app, provider, "viewer")
        cameras = json.loads((await viewer.fetch("/api/cameras")).body)
        allowed = [
            await viewer.status(path)
            for path in ("/api/events", "/api/models")
        ]
        refused = {
            (method, path): await viewer.status(path, method)
            for method, path in (
                ("POST", "/api/cameras"),
                ("PATCH", "/api/cameras/any"),
                ("DELETE", "/api/cameras/any"),
                ("GET", "/api/onvif/devices"),
                ("POST", "/api/onvif/streams"),
                ("GET", "/api/capture-devices"),
                ("GET", "/api/rules"),
                ("POST", "/api/rules"),
                ("PATCH", "/api/rules/any"),
                ("DELETE", "/api/rules/any"),
                ("GET", "/api/users"),
                ("POST", "/api/users"),
                ("PATCH", "/api/users/any"),
                ("DELETE", "/api/users/any"),
            )
        }

    assert [(c["name"], c["url"]) for c in cameras] == [("Gate", None)]
    assert allowed == [200, 200]
    assert set(refused.values()) == {403}, refused


@async_test
async def test_an_added_administrator_can_add_others(tmp_path: Path) -> None:
    async with app_with_admin(tmp_path) as (app, provider, admin):
        await admin.add_user(user_id="deputy", role="admin")
        deputy = await sign_in_as(app, provider, "deputy")
        await deputy.add_user(email="Guest@Example.com")
        listed = json.loads((await deputy.fetch("/api/users")).body)

    assert listed["configured_admins"] == [SUBJECT]
    assert [
        (user["user_id"], user["email"], user["role"])
        for user in listed["users"]
    ] == [
        ("deputy", None, "admin"),
        (None, "guest@example.com", "viewer"),
    ]


@async_test
async def test_an_email_admits_only_the_first_who_verified_it(
    tmp_path: Path,
) -> None:
    async with app_with_admin(tmp_path) as (app, provider, admin):
        await admin.add_user(email="ada@b.c")
        roles = []
        for user_id, claims in (
            ("liar", {"email_verified": False}),
            ("unverified", {}),
            ("ada", {"email_verified": True}),
            ("next-owner", {"email_verified": True}),
        ):
            person = await sign_in_as(
                app, provider, user_id, email="ADA@b.c", **claims
            )
            roles.append(await person.role())
        renamed = await sign_in_as(
            app, provider, "ada", email="new@b.c", email_verified=True
        )
        role_after_rename = await renamed.role()

    assert roles == [None, None, "viewer", None]
    assert role_after_rename == "viewer"


@async_test
async def test_changes_apply_to_open_sessions_and_sockets(
    tmp_path: Path,
) -> None:
    async with app_with_admin(tmp_path) as (app, provider, admin):
        guest = await sign_in_as(app, provider, "guest")
        roles = [await guest.role()]
        account = await admin.add_user(user_id="guest")
        roles.append(await guest.role())
        path = f"/api/users/{account['id']}"
        await admin.fetch(path, "PATCH", {"role": "admin"})
        roles.append(await guest.role())

        camera = app.service.create_camera(
            {"name": "Gate", "url": "rtsp://cam/1"}
        )
        socket = await app.connect(f"/ws/cameras/{camera.id}", guest.headers)
        await settle()
        app.runner.emit_frame(frame(camera.id))
        before = await socket.read_message()
        removed = await admin.status(path, "DELETE")
        app.runner.emit_frame(frame(camera.id))
        after = await socket.read_message()
        roles.append(await guest.role())

    assert roles == [None, "viewer", "admin", None]
    assert before is not None
    assert removed == 204
    assert after is None
    assert socket.close_code == 4403


@async_test
async def test_invalid_users_are_refused(tmp_path: Path) -> None:
    async with app_with_admin(tmp_path) as (_, _, admin):
        account = await admin.add_user(email="ada@b.c")
        await admin.add_user(user_id="bob")
        refused = [
            json.loads((await admin.fetch("/api/users", "POST", body)).body)
            for body in (
                {"email": "ADA@b.c"},
                {"user_id": "bob"},
                {"email": "nobody"},
                {"email": "x@b.c", "role": "owner"},
                {"email": "x@b.c", "user_id": "x"},
                {},
            )
        ]
        path = f"/api/users/{account['id']}"
        moved = await admin.fetch(path, "PATCH", {"email": "x@b.c"})
        unknown = await admin.status("/api/users/none", "DELETE")

    assert [list(answer["error"]["fields"]) for answer in refused] == [
        ["email"],
        ["user_id"],
        ["email"],
        ["role"],
        ["body"],
        ["body"],
    ]
    assert moved.code == 422
    assert unknown == 404


def test_accounts_survive_a_restart(tmp_path: Path) -> None:
    storage = Storage(tmp_path)
    accounts = Accounts(storage, ["boss@b.c"], [])
    accounts.create({"email": "ada@b.c"})
    kept = accounts.create({"user_id": "bob", "role": "admin"})
    accounts.delete(accounts.create({"user_id": "eve"}).id)
    accounts.record_login(User("ada", "Ada", "ada@b.c"))
    storage.close()

    storage = Storage(tmp_path)
    accounts = Accounts(storage, ["boss@b.c"], [])
    storage.close()

    assert kept in accounts.all()
    assert accounts.role_of(User("ada", "Ada")) is Role.VIEWER
    assert accounts.role_of(User("eve", "Eve")) is None
    assert accounts.role_of(User("any", "Boss", "boss@b.c")) is Role.ADMIN
    assert accounts.role_of(User("any", "Boss")) is None


def test_an_old_access_token_does_not_count_after_a_removal(
    tmp_path: Path,
) -> None:
    now = datetime.now(UTC)
    old, new = [
        User("ada", "Ada", "ada@b.c", vouched_at=now + timedelta(hours=hours))
        for hours in (-1, 1)
    ]
    with closing(Storage(tmp_path)) as storage:
        accounts = Accounts(storage, [], [])
        accounts.create({"email": "ada@b.c"})
        roles = [accounts.role_of(old)]
        (account,) = accounts.all()
        accounts.delete(account.id)
    # Tokens outlive a restart.
    with closing(Storage(tmp_path)) as storage:
        accounts = Accounts(storage, [], [])
        accounts.create({"email": "ada@b.c"})
        roles += [accounts.role_of(old), accounts.role_of(new)]

    assert roles == [Role.VIEWER, None, Role.VIEWER]


def test_lookalike_letters_do_not_make_emails_equal() -> None:
    kelvin_sign = "\N{KELVIN SIGN}"
    assert normalize_email(f"{kelvin_sign}im@b.c") != "kim@b.c"
    assert normalize_email(" Kim@B.C ") == "kim@b.c"


def test_a_login_needs_an_administrator(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    for name in ("ISSUER", "CLIENT_ID", "CLIENT_SECRET"):
        monkeypatch.setenv(f"WATCHDOG_OIDC_{name}", "x")
    monkeypatch.setenv("WATCHDOG_OIDC_ADMIN_EMAILS", "")
    with pytest.raises(ValueError, match="WATCHDOG_OIDC_ADMIN_EMAILS"):
        OidcSettings()

    monkeypatch.setenv("WATCHDOG_OIDC_ADMIN_EMAILS", "Ada@B.c, bob@b.c,")
    monkeypatch.setenv("WATCHDOG_OIDC_ADMIN_IDS", "client-1")
    settings = OidcSettings()

    assert settings.admin_emails == {"ada@b.c", "bob@b.c"}
    assert settings.admin_ids == {"client-1"}


@async_test
async def test_an_open_session_claims_an_invitation(tmp_path: Path) -> None:
    async with app_with_admin(tmp_path) as (app, provider, admin):
        first, second = [
            await sign_in_as(
                app, provider, name, email="ada@b.c", email_verified=True
            )
            for name in ("first", "second")
        ]
        await admin.add_user(email="ada@b.c")
        roles = [await first.role(), await second.role()]
        (account,) = json.loads((await admin.fetch("/api/users")).body)[
            "users"
        ]

    assert roles == ["viewer", None]
    assert account["user_id"] == "first"


@async_test
async def test_someone_added_twice_loses_all_access_at_once(
    tmp_path: Path,
) -> None:
    async with app_with_admin(tmp_path) as (app, provider, admin):
        by_id = await admin.add_user(user_id="ada")
        await admin.add_user(email="ada@b.c", role="admin")
        ada = await sign_in_as(
            app, provider, "ada", email="ada@b.c", email_verified=True
        )
        role = await ada.role()
        listed = json.loads((await admin.fetch("/api/users")).body)["users"]
        await admin.status(f"/api/users/{by_id['id']}", "DELETE")
        role_after = await ada.role()

    assert role == "viewer"
    assert [(user["id"], user["email"]) for user in listed] == [
        (by_id["id"], "ada@b.c")
    ]
    assert role_after is None


@async_test
async def test_a_removed_user_cannot_claim_the_address_of_the_next(
    tmp_path: Path,
) -> None:
    async with app_with_admin(tmp_path) as (app, provider, admin):
        claims = {"email": "desk@b.c", "email_verified": True}
        account = await admin.add_user(email="desk@b.c")
        former = await sign_in_as(app, provider, "former", **claims)
        await admin.status(f"/api/users/{account['id']}", "DELETE")
        await admin.add_user(email="desk@b.c", role="admin")
        roles = [await former.role()]
        successor = await sign_in_as(app, provider, "successor", **claims)
        roles += [await successor.role(), await former.role()]

    assert roles == [None, "admin", None]


@async_test
async def test_a_removed_user_who_is_added_again_signs_in_again(
    tmp_path: Path,
) -> None:
    async with app_with_admin(tmp_path) as (app, provider, admin):
        claims = {"email": "ada@b.c", "email_verified": True}
        account = await admin.add_user(email="ada@b.c")
        await sign_in_as(app, provider, "ada", **claims)
        await admin.status(f"/api/users/{account['id']}", "DELETE")
        await admin.add_user(email="ada@b.c")
        ada = await sign_in_as(app, provider, "ada", **claims)
        role = await ada.role()

    assert role == "viewer"
