"""Types shared by the vision pipeline, the alert engine and the web API."""

from dataclasses import dataclass
from datetime import datetime
from enum import StrEnum
from typing import Annotated
from urllib.parse import urlsplit

from pydantic import BaseModel, ConfigDict, Field, StringConstraints
from pydantic.functional_validators import AfterValidator

PLATE_LABEL = "license_plate"
"""Label of a plate that was read without a surrounding vehicle."""


def _require_rtsp(url: str) -> str:
    """Reject anything OpenCV would open as a local file or web address."""
    parts = urlsplit(url)
    if parts.scheme not in {"rtsp", "rtsps"} or not parts.hostname:
        raise ValueError("must be an rtsp:// or rtsps:// URL with a host")
    return url


Name = Annotated[
    str, StringConstraints(strip_whitespace=True, min_length=1, max_length=80)
]
Confidence = Annotated[float, Field(ge=0.0, le=1.0)]
RtspUrl = Annotated[str, AfterValidator(_require_rtsp)]


class Model(BaseModel):
    """Immutable base that rejects unknown fields."""

    model_config = ConfigDict(frozen=True, extra="forbid")


class Box(Model):
    """Corners as fractions of the frame size, with the origin top left."""

    x1: float
    y1: float
    x2: float
    y2: float


class Detection(Model):
    """One object found in one frame."""

    label: str
    confidence: float
    box: Box
    model: str
    track_id: int | None = None
    """Stable while the object stays in view; not reused until a restart."""
    plate: str | None = None
    """Upper-case letters and digits only, set once the read is stable."""
    plate_box: Box | None = None


class CameraInput(Model):
    """Settings a user chooses for a camera."""

    name: Name
    url: RtspUrl
    enabled: bool = True
    models: Annotated[tuple[str, ...], Field(min_length=1)] = ("yolo26n.pt",)
    labels: tuple[str, ...] = ()
    """Labels to keep; empty keeps every label the models know."""
    confidence: Confidence = 0.4
    anpr: bool = False
    max_fps: Annotated[float, Field(gt=0, le=60)] = 15.0


class Camera(CameraInput):
    """A stored camera."""

    id: str


class CameraState(StrEnum):
    """Lifecycle of a camera connection."""

    DISABLED = "disabled"
    CONNECTING = "connecting"
    ONLINE = "online"
    ERROR = "error"


class CameraStatus(Model):
    """Current connection state; `message` explains an error."""

    camera_id: str
    state: CameraState
    message: str | None = None


class AlertRuleInput(Model):
    """Conditions that turn a detection into an event."""

    name: Name
    enabled: bool = True
    camera_ids: tuple[str, ...] = ()
    """Cameras to watch; empty watches all of them."""
    labels: tuple[str, ...] = ()
    """Labels to match; empty matches any label."""
    plates: tuple[str, ...] = ()
    """Plate globs such as `AB12*`; empty does not require a plate."""
    min_confidence: Confidence = 0.5
    cooldown_seconds: Annotated[float, Field(ge=0, le=86_400)] = 30.0


class AlertRule(AlertRuleInput):
    """A stored alert rule."""

    id: str


class Event(Model):
    """A detection that matched an alert rule."""

    id: str
    occurred_at: datetime
    rule_id: str
    rule_name: str
    camera_id: str
    camera_name: str
    detection: Detection


class ModelInfo(Model):
    """A detection model that cameras can use."""

    name: str
    labels: tuple[str, ...]
    builtin: bool


@dataclass(frozen=True, slots=True)
class AnalysedFrame:
    """A frame as shown to viewers, with everything detected in it."""

    camera_id: str
    captured_at: datetime
    width: int
    height: int
    jpeg: bytes
    detections: tuple[Detection, ...]
    fps: float
    """Analysed frames per second, averaged over recent frames."""
    inference_ms: float
