"""Asks an ONVIF device for its video streams."""

from datetime import UTC, datetime
from urllib.parse import quote, urlsplit, urlunsplit
from xml.etree.ElementTree import Element
from xml.sax.saxutils import escape

from watchdog_app.addresses import OnvifAddress, bracketed
from watchdog_app.domain import OnvifDevice, OnvifStream
from watchdog_app.onvif.soap import OnvifError, SoapClient

DEVICE = "http://www.onvif.org/ver10/device/wsdl"
MEDIA = "http://www.onvif.org/ver10/media/wsdl"
SCHEMA = "http://www.onvif.org/ver10/schema"
MAX_DIGITS = 9
"""Longer numbers are no picture size, and Python refuses very long ones."""


def describe_device(address: OnvifAddress) -> OnvifDevice:
    """Return what the device is and which streams it offers."""
    session = _Session(address)
    information = session.device(
        "GetDeviceInformation", f'<GetDeviceInformation xmlns="{DEVICE}"/>'
    )
    return OnvifDevice(
        manufacturer=_text(information, "Manufacturer"),
        model=_text(information, "Model"),
        streams=session.streams(),
    )


def stream_url(address: OnvifAddress) -> str:
    """Return the RTSP address of the chosen stream, with the login.

    The device may give a different one after a restart, so ask again for
    every connection.
    """
    session = _Session(address)
    profile = address.profile
    if profile is None:
        profile = session.streams()[0].profile
    try:
        return _reachable_url(session.stream_uri(profile), address)
    except ValueError:
        raise OnvifError(
            "The device gave no usable address for the stream."
        ) from None


def _reachable_url(stream: str, address: OnvifAddress) -> str:
    """Return a stream's address with our host and login.

    Raise `ValueError` if it is not a valid RTSP address.
    """
    uri = urlsplit(stream)
    if uri.scheme not in {"rtsp", "rtsps"} or not uri.hostname:
        raise ValueError("not an RTSP address")
    # Behind address translation, devices name a host that only they know.
    # Keeping ours also means that the password goes nowhere else.
    netloc = bracketed(urlsplit(address.service_url).hostname or "")
    if uri.port:
        netloc = f"{netloc}:{uri.port}"
    if address.username:
        user = quote(address.username, safe="")
        netloc = f"{user}:{quote(address.password, safe='')}@{netloc}"
    return urlunsplit(uri._replace(netloc=netloc))


class _Session:
    """Finds the media service of a device and calls it."""

    def __init__(self, address: OnvifAddress) -> None:
        self._address = address
        self._client = SoapClient(
            address.host, address.username, address.password
        )
        self._synchronise_clock()
        self._media_url = self._find_media_service()

    def device(self, name: str, body: str, *, signed: bool = True) -> Element:
        return self._client.call(
            self._address.service_url, f"{DEVICE}/{name}", body, signed=signed
        )

    def streams(self) -> tuple[OnvifStream, ...]:
        """Return the device's media profiles that have video."""
        answer = self._media("GetProfiles", f'<GetProfiles xmlns="{MEDIA}"/>')
        streams = tuple(
            _stream(profile)
            for profile in answer.iterfind(".//{*}Profiles")
            if profile.get("token")
            and profile.find("{*}VideoSourceConfiguration") is not None
        )
        if not streams:
            raise OnvifError("The device offers no video streams.")
        return streams

    def stream_uri(self, profile: str) -> str:
        """Return the address of a stream over a single TCP connection."""
        answer = self._media(
            "GetStreamUri",
            f'<GetStreamUri xmlns="{MEDIA}"><StreamSetup>'
            f'<Stream xmlns="{SCHEMA}">RTP-Unicast</Stream>'
            f'<Transport xmlns="{SCHEMA}"><Protocol>RTSP</Protocol>'
            "</Transport></StreamSetup>"
            f"<ProfileToken>{escape(profile)}</ProfileToken></GetStreamUri>",
        )
        return _text(answer, "Uri")

    def _media(self, name: str, body: str) -> Element:
        return self._client.call(self._media_url, f"{MEDIA}/{name}", body)

    def _synchronise_clock(self) -> None:
        """Adopt the device's time, as cameras are often set wrongly."""
        answer = self.device(
            "GetSystemDateAndTime",
            f'<GetSystemDateAndTime xmlns="{DEVICE}"/>',
            signed=False,
        )
        moment = answer.find(".//{*}UTCDateTime")
        if moment is None:
            return
        fields = ("Year", "Month", "Day", "Hour", "Minute", "Second")
        try:
            year, month, day, hour, minute, second = (
                int(_text(moment, field)) for field in fields
            )
            # Devices may report a leap second.
            theirs = datetime(
                year, month, day, hour, minute, min(second, 59), tzinfo=UTC
            )
        except (ValueError, OverflowError):
            return
        self._client.clock_offset = theirs - datetime.now(UTC)

    def _find_media_service(self) -> str:
        answer = self.device(
            "GetCapabilities",
            f'<GetCapabilities xmlns="{DEVICE}">'
            "<Category>Media</Category></GetCapabilities>",
        )
        try:
            address = urlsplit(_text(answer, "Media/{*}XAddr"))
        except ValueError:
            raise OnvifError(
                "The device gave no usable address for its video service."
            ) from None
        if not address.path:
            raise OnvifError(
                "The device does not offer video the way ONVIF Profile S "
                "describes."
            )
        ours = urlsplit(self._address.service_url)
        return urlunsplit(
            ours._replace(path=address.path, query=address.query)
        )


def _stream(profile: Element) -> OnvifStream:
    encoder = profile.find("{*}VideoEncoderConfiguration")
    token = profile.get("token", "")
    return OnvifStream(
        profile=token,
        name=_text(profile, "Name") or token,
        source=_text(profile, "VideoSourceConfiguration/{*}SourceToken"),
        encoding=_text(encoder, "Encoding") or None,
        width=_number(encoder, "Resolution/{*}Width"),
        height=_number(encoder, "Resolution/{*}Height"),
    )


def _text(element: Element | None, path: str) -> str:
    """Return the text at a path in any namespace; empty if missing."""
    found = element.findtext(f".//{{*}}{path}") if element is not None else ""
    return (found or "").strip()


def _number(element: Element | None, path: str) -> int | None:
    text = _text(element, path)
    if not text.isdecimal() or len(text) > MAX_DIGITS:
        return None
    return int(text)
