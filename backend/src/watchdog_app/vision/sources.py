"""Opens a camera, whatever kind of address it has."""

from pathlib import Path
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
from watchdog_app.vision.tls_relay import verified_address


def open_source(
    url: str, rtsps_ca_file: Path | None = None
) -> VideoSource | None:
    """Open a camera; return None or raise `SourceError` if that fails.

    Certificates of `rtsps://` cameras are checked only if there is a file
    with those to trust.
    """
    match urlsplit(url).scheme:
        case "onvif":
            try:
                address = stream_url(OnvifAddress.parse(url))
            except OnvifError as error:
                raise SourceError(str(error)) from None
            return open_source(address, rtsps_ca_file)
        case "v4l2":
            return open_card(CaptureAddress.parse(url))
        case "rtsps" if rtsps_ca_file:
            return open_stream(verified_address(url, rtsps_ca_file))
        case _:
            return open_stream(url)
