"""Messages sent to browsers over WebSockets."""

import json
import struct

from pydantic_core import to_jsonable_python

from watchdog_app.domain import AnalysedFrame, CameraStatus, Event

HEADER_LENGTH = struct.Struct(">I")


def frame_message(frame: AnalysedFrame) -> bytes:
    """Pack a frame's header and JPEG into one binary message."""
    header = json.dumps(
        {
            "captured_at": to_jsonable_python(frame.captured_at),
            "width": frame.width,
            "height": frame.height,
            "fps": frame.fps,
            "inference_ms": frame.inference_ms,
            "detections": to_jsonable_python(frame.detections),
        },
        separators=(",", ":"),
    ).encode()
    return HEADER_LENGTH.pack(len(header)) + header + frame.jpeg


def event_update(event: Event) -> str:
    """Announce a new event."""
    return _update({"type": "event", "event": event})


def camera_update(status: CameraStatus) -> str:
    """Announce a camera's status."""
    return _update({"type": "camera", "status": status})


def mqtt_update(connected: bool) -> str:
    """Announce whether the MQTT broker is connected."""
    return _update({"type": "mqtt", "connected": connected})


def _update(message: dict[str, object]) -> str:
    return json.dumps(to_jsonable_python(message), separators=(",", ":"))
