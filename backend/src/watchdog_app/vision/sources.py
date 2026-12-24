"""Opens a camera, whatever kind of address it has."""

from urllib.parse import urlsplit

from watchdog_app.addresses import CaptureAddress, OnvifAddress
from watchdog_app.onvif.device import stream_url
from watchdog_app.onvif.soap import OnvifError
from watchdog_app.vision.capture import (
    SourceError,
    VideoSource,
    open_stream,
)
from watchdog_app.vision.capture_card import open_card


def open_source(url: str) -> VideoSource | None:
    """Open a camera; return None or raise `SourceError` if that fails."""
    match urlsplit(url).scheme:
        case "onvif":
            try:
                address = stream_url(OnvifAddress.parse(url))
            except OnvifError as error:
                raise SourceError(str(error)) from None
            return open_stream(address)
        case "v4l2":
            return open_card(CaptureAddress.parse(url))
        case _:
            return open_stream(url)
