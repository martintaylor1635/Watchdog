"""Application settings, read from `WATCHDOG_*` environment variables."""

from pathlib import Path

from pydantic import Field, SecretStr
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """Settings that apply to the whole installation."""

    # Compose passes unset optional variables as empty strings.
    model_config = SettingsConfigDict(
        env_prefix="WATCHDOG_", env_ignore_empty=True, frozen=True
    )

    port: int = 8080
    data_dir: Path = Path("data")
    """Holds the database and event snapshots."""
    static_dir: Path | None = None
    """Built front-end; when unset only the API is served."""
    event_retention_days: int = Field(default=30, ge=1)

    models_dir: Path = Path("models")
    """User-supplied `.pt` and `.onnx` models."""
    builtin_models_dir: Path = Path("builtin-models")
    """Stock models shipped with the image."""
    device: str = "cpu"
    """Torch device for detection, such as `cpu` or `cuda:0`."""
    vehicle_labels: frozenset[str] = frozenset(
        {"car", "truck", "bus", "motorcycle", "van", "vehicle"}
    )
    """Labels whose detections are searched for number plates."""
    plate_detector: str = "yolo-v9-t-384-license-plate-end2end"
    plate_ocr: str = "cct-xs-v2-global-model"

    mqtt_host: str = "localhost"
    mqtt_port: int = 1883
    mqtt_username: str | None = None
    mqtt_password: SecretStr | None = None
    mqtt_topic_prefix: str = "watchdog"
