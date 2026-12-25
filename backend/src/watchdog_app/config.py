"""Application settings, read from `WATCHDOG_*` environment variables."""

import json
from pathlib import Path
from typing import Annotated, Literal, Self
from urllib.parse import urlsplit

from pydantic import (
    AfterValidator,
    BeforeValidator,
    Field,
    FilePath,
    SecretStr,
    ValidationError,
    model_validator,
)
from pydantic_settings import BaseSettings, NoDecode, SettingsConfigDict

from watchdog_app.domain import Email, UserId


def _origin(url: str) -> str:
    """Return a web address without its final slash."""
    parts = urlsplit(url)
    if parts.scheme not in {"http", "https"} or not parts.hostname:
        raise ValueError("must start with http:// or https://")
    if parts.path not in {"", "/"} or parts.query or parts.fragment:
        raise ValueError("must not have a path")
    return url.rstrip("/")


def _read_list(text: object) -> object:
    """Split a list at its commas, or read it as JSON if it looks like it."""
    if not isinstance(text, str):
        return text
    if text.lstrip().startswith("["):
        try:
            return json.loads(text)
        except json.JSONDecodeError:
            raise ValueError("is not a valid JSON list") from None
    return [item for part in text.split(",") if (item := part.strip())]


type ListOf[T] = Annotated[frozenset[T], NoDecode, BeforeValidator(_read_list)]


class Settings(BaseSettings):
    """Settings that apply to the whole installation."""

    # Compose passes unset optional variables as empty strings.
    model_config = SettingsConfigDict(
        env_prefix="WATCHDOG_", env_ignore_empty=True, frozen=True
    )

    listen: str = "127.0.0.1"
    """Address to listen on; `0.0.0.0` means every network interface."""
    port: int = 8080
    data_dir: Path = Path("data")
    """Holds the database and event snapshots."""
    static_dir: Path | None = None
    """Built front-end; when unset only the API is served."""
    event_retention_days: int = Field(default=30, ge=1)
    max_events_per_day: int = Field(default=5_000, ge=1)
    """How many events a camera may have for each day of the retention, or
    one camera could fill the disk.

    A rule for one label with the default cooldown raises at most 2,880 a day.
    """

    auth: Literal["oidc"] = "oidc"
    """How people sign in; `oidc` needs the `OidcSettings`."""
    public_url: Annotated[str, AfterValidator(_origin)] = (
        "http://localhost:8080"
    )
    """Where browsers reach Watchdog; they return here after signing in."""
    session_hours: float = Field(default=12, gt=0)
    """How long people stay signed in."""

    models_dir: Path = Path("models")
    """User-supplied `.pt` and `.onnx` models."""
    builtin_models_dir: Path = Path("builtin-models")
    """Stock models shipped with the image."""
    device: str = "cpu"
    """Torch device for detection, such as `cpu` or `cuda:0`."""
    vehicle_labels: ListOf[str] = frozenset(
        {"car", "truck", "bus", "motorcycle", "van", "vehicle"}
    )
    """Labels whose detections are searched for number plates."""
    plate_detector: str = "yolo-v9-t-384-license-plate-end2end"
    plate_ocr: str = "cct-xs-v2-global-model"

    rtsps_ca_file: FilePath | None = None
    """Certificates that `rtsps://` cameras must have or be signed with;
    without it nobody checks them."""

    mqtt_host: str = "localhost"
    mqtt_port: int = 1883
    mqtt_username: str | None = None
    mqtt_password: SecretStr | None = None
    mqtt_tls: bool = False
    """Whether to encrypt the connection and check the broker's certificate."""
    mqtt_ca_file: FilePath | None = None
    """Certificates to trust instead of those of public authorities."""
    mqtt_topic_prefix: str = "watchdog"

    @property
    def max_events_per_camera(self) -> int:
        """How many events a camera may have in all."""
        return self.max_events_per_day * self.event_retention_days


class OidcSettings(BaseSettings):
    """The OpenID Connect provider and Watchdog's registration there."""

    model_config = SettingsConfigDict(
        env_prefix="WATCHDOG_OIDC_",
        env_ignore_empty=True,
        frozen=True,
        # A failed validation would otherwise print the client secret.
        hide_input_in_errors=True,
    )

    issuer: str
    """Exactly as the provider spells it, final slash included."""
    client_id: str
    client_secret: SecretStr
    scopes: str = "openid profile email"
    admin_emails: ListOf[Email] = frozenset()
    """People who are always administrators."""
    admin_ids: ListOf[UserId] = frozenset()
    """The same, by the `sub` claim that the provider sends for them."""
    trust_emails: bool = False
    """Accept addresses that the provider does not say it has verified."""
    api_audience: str | None = None
    """Audience of the access tokens that programs may call the API with;
    when unset every access token is refused."""

    @model_validator(mode="after")
    def _require_an_administrator(self) -> Self:
        if not self.admin_emails and not self.admin_ids:
            raise ValueError(
                "set WATCHDOG_OIDC_ADMIN_EMAILS or WATCHDOG_OIDC_ADMIN_IDS,"
                " or nobody can give others access"
            )
        return self


def load_settings[T: BaseSettings](kind: type[T]) -> T:
    """Read settings, or exit and name the variables that need attention."""
    try:
        return kind()
    except ValidationError as error:
        lines = [
            "Watchdog cannot start until these settings are right:",
            *_problems(error, kind.model_config.get("env_prefix", "")),
            "docs/authentication.md and docs/deployment.md explain them.",
        ]
        raise SystemExit("\n".join(lines)) from None


def _problems(error: ValidationError, env_prefix: str) -> list[str]:
    """Describe what is wrong with each variable, without its value."""
    return [
        f"- {env_prefix}{str(problem['loc'][0]).upper()}: {problem['msg']}"
        if problem["loc"]
        else f"- {problem['msg']}"
        for problem in error.errors(include_input=False)
    ]
