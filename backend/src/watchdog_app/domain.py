"""Types shared by the vision pipeline, the alert engine and the web API."""

from dataclasses import dataclass
from datetime import datetime
from enum import StrEnum
from typing import Annotated, Self

from pydantic import (
    BaseModel,
    ConfigDict,
    Field,
    StringConstraints,
    model_validator,
)
from pydantic.functional_validators import AfterValidator

from watchdog_app.addresses import require_camera_address
from watchdog_app.emails import require_email

PLATE_LABEL = "license_plate"
"""Label of a plate that was read without a surrounding vehicle."""


Name = Annotated[
    str, StringConstraints(strip_whitespace=True, min_length=1, max_length=80)
]
Confidence = Annotated[float, Field(ge=0.0, le=1.0)]
CameraUrl = Annotated[str, AfterValidator(require_camera_address)]
Email = Annotated[str, AfterValidator(require_email)]
UserId = Annotated[
    str, StringConstraints(strip_whitespace=True, min_length=1, max_length=255)
]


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
    url: CameraUrl
    enabled: bool = True
    models: Annotated[tuple[str, ...], Field(min_length=1)] = ("yolo26n.pt",)
    labels: tuple[str, ...] = ()
    """Labels to keep; empty keeps every label the models know."""
    confidence: Confidence = 0.4
    anpr: bool = False
    max_fps: Annotated[float, Field(gt=0, le=60)] = 15.0
    analogue: bool = False
    """Correct the interlacing and the shape of analogue video."""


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


class Role(StrEnum):
    """What someone may do."""

    VIEWER = "viewer"
    """Watch the cameras and look back at events."""
    ADMIN = "admin"
    """Everything, including giving others access."""


class AccountChanges(Model):
    """What can change about an account."""

    role: Role


class AccountInput(AccountChanges):
    """Someone to give access, by their email or their ID, not both."""

    role: Role = Role.VIEWER
    email: Email | None = None
    user_id: UserId | None = None
    """The `sub` claim that the provider sends for them."""

    @model_validator(mode="after")
    def _require_one_identity(self) -> Self:
        if (self.email is None) == (self.user_id is None):
            raise ValueError("give either an email or a user_id")
        return self


class Account(AccountChanges):
    """Someone who was given access."""

    id: str
    email: str | None
    user_id: str | None
    """None until the person who was added by email signs in."""
    name: str | None = None
    """None until the first login."""


class ModelInfo(Model):
    """A detection model that cameras can use."""

    name: str
    labels: tuple[str, ...]
    builtin: bool


class FoundDevice(Model):
    """An ONVIF device that answered on the network."""

    name: str
    url: str
    """Its `onvif://` address, without a login."""


class OnvifStream(Model):
    """A media profile: one picture size of one camera."""

    profile: str
    name: str
    source: str
    """The camera behind it; a recorder or encoder has several."""
    encoding: str | None
    width: int | None
    height: int | None


class OnvifDevice(Model):
    """What an ONVIF device says about itself."""

    manufacturer: str
    model: str
    streams: tuple[OnvifStream, ...]


class CaptureDevice(Model):
    """A video capture card of the machine that runs Watchdog."""

    name: str
    url: str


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
