"""The addresses a camera can have, and what they contain."""

import re
from dataclasses import dataclass
from typing import Self
from urllib.parse import SplitResult, parse_qsl, unquote, urlsplit

DEFAULT_SERVICE_PATH = "/onvif/device_service"
CAPTURE_PATH = re.compile(r"/dev/video\d{1,3}")
CAPTURE_INPUT = re.compile(r"\d{1,2}")
STANDARDS = frozenset({"pal", "ntsc"})

REDACTED = "***"
"""What clients see instead of a camera's password."""
LOGIN = re.compile(
    r"(://(?:[^:@]*|[^:@/?#]*@[^:/?#\[]*(?!:\d+[/?#])):)(.*)@", re.DOTALL
)
"""A user name and password, up to the last `@`: people forget to encode
characters in the password that normally end the host. The user name can be an
email address, but what follows an `@` can also be the host and its port."""
PASSWORD_OPTION = re.compile(
    r"((?:pass(?:word|wd)?|pwd?|psw)=)(.*?)(?=&|_(?:channel|stream)=|$)",
    re.IGNORECASE | re.DOTALL,
)
"""Some cameras take the password as a part of the path or query, and some
recorders join these parts with underscores."""


def require_camera_address(url: str) -> str:
    """Reject anything OpenCV would open as a local file or web address."""
    parts = urlsplit(url)
    match parts.scheme:
        case "rtsp" | "rtsps" if parts.hostname:
            return url
        case "onvif" if parts.hostname:
            OnvifAddress.parse(url)
            return url
        case "v4l2":
            CaptureAddress.parse(url)
            return url
        case _:
            raise ValueError(
                "must be an rtsp://, rtsps:// or onvif:// URL with a host, "
                "or a capture card such as v4l2:///dev/video0"
            )


def masked_url(url: str) -> str:
    """Return an address with every password in it replaced by the mask."""
    return PASSWORD_OPTION.sub(
        rf"\g<1>{REDACTED}", LOGIN.sub(rf"\g<1>{REDACTED}@", url)
    )


def is_masked(url: str) -> bool:
    """Tell whether an address has the mask in place of a password."""
    return any(
        found[2] == REDACTED
        for pattern in (LOGIN, PASSWORD_OPTION)
        for found in pattern.finditer(url)
    )


@dataclass(frozen=True, slots=True)
class OnvifAddress:
    """An ONVIF device and one of its media profiles.

    Written as `onvif://user:password@host:port/path?profile=token`.
    """

    host: str
    """Host and port as they appear in a web address."""
    path: str
    username: str
    password: str
    profile: str | None
    """Media profile to show; the device's first one when unset."""

    @classmethod
    def parse(cls, url: str) -> Self:
        """Return the parts of an `onvif://` URL."""
        parts = urlsplit(url)
        if parts.scheme != "onvif" or not parts.hostname:
            raise ValueError("must be an onvif:// URL with a host")
        options = _options(parts, {"profile"})
        return cls(
            host=_host_and_port(parts),
            path=parts.path if parts.path != "/" else "",
            username=unquote(parts.username or ""),
            password=unquote(parts.password or ""),
            profile=options.get("profile"),
        )

    @property
    def service_url(self) -> str:
        """Return the web address of the device service."""
        return f"http://{self.host}{self.path or DEFAULT_SERVICE_PATH}"


@dataclass(frozen=True, slots=True)
class CaptureAddress:
    """A video capture card on this machine.

    Written as `v4l2:///dev/video0?input=1&standard=pal`.
    """

    device: str
    input: int | None
    """Connector on the card, counted from 0; unset keeps the current one."""
    standard: str | None
    """`pal` or `ntsc`; unset keeps what the card is set to."""

    @classmethod
    def parse(cls, url: str) -> Self:
        """Return the parts of a `v4l2://` URL."""
        parts = urlsplit(url)
        if (
            parts.scheme != "v4l2"
            or parts.netloc
            or not CAPTURE_PATH.fullmatch(parts.path)
        ):
            raise ValueError(
                "must name a capture card such as v4l2:///dev/video0"
            )
        options = _options(parts, {"input", "standard"})
        number = options.get("input")
        standard = options.get("standard")
        if number is not None and not CAPTURE_INPUT.fullmatch(number):
            raise ValueError("must have an input from 0 to 99")
        if standard is not None and standard not in STANDARDS:
            raise ValueError("must have pal or ntsc as its standard")
        return cls(
            device=parts.path,
            input=int(number) if number is not None else None,
            standard=standard,
        )


def _options(parts: SplitResult, known: set[str]) -> dict[str, str]:
    options = dict(parse_qsl(parts.query))
    if options.keys() - known or parts.fragment:
        expected = " and ".join(sorted(known))
        raise ValueError(f"must have no options other than {expected}")
    return options


def _host_and_port(parts: SplitResult) -> str:
    try:
        port = parts.port
    except ValueError:
        raise ValueError("must have a port from 0 to 65535") from None
    host = bracketed(parts.hostname or "")
    return host if port is None else f"{host}:{port}"


def bracketed(host: str) -> str:
    """Return a host name as URLs write it, with IPv6 in brackets."""
    return f"[{host}]" if ":" in host else host
