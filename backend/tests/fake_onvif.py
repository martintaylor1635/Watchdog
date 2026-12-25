"""An ONVIF encoder with two analogue cameras, for tests."""

import base64
import hashlib
import re
import threading
from collections.abc import Iterator
from contextlib import contextmanager
from dataclasses import dataclass, field
from datetime import UTC, datetime, timedelta
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

USER = "viewer"
PASSWORD = "p@ss/<&>word"
LOGIN = "viewer:p%40ss%2F%3C%26%3Eword"
"""The user name and password as addresses write them."""
INNER_ADDRESS = "10.99.0.7"
"""What the device calls itself, unreachable from outside."""

ENVELOPE = (
    '<?xml version="1.0" encoding="UTF-8"?><SOAP-ENV:Envelope'
    ' xmlns:SOAP-ENV="http://www.w3.org/2003/05/soap-envelope"'
    ' xmlns:tt="http://www.onvif.org/ver10/schema"'
    ' xmlns:tds="http://www.onvif.org/ver10/device/wsdl"'
    ' xmlns:trt="http://www.onvif.org/ver10/media/wsdl"'
    ' xmlns:ter="http://www.onvif.org/ver10/error">'
    "<SOAP-ENV:Body>{}</SOAP-ENV:Body></SOAP-ENV:Envelope>"
)
NOT_AUTHORIZED = (
    "<SOAP-ENV:Fault><SOAP-ENV:Code><SOAP-ENV:Value>SOAP-ENV:Sender"
    "</SOAP-ENV:Value><SOAP-ENV:Subcode><SOAP-ENV:Value>ter:NotAuthorized"
    "</SOAP-ENV:Value></SOAP-ENV:Subcode></SOAP-ENV:Code><SOAP-ENV:Reason>"
    '<SOAP-ENV:Text xml:lang="en">Sender not Authorized</SOAP-ENV:Text>'
    "</SOAP-ENV:Reason></SOAP-ENV:Fault>"
)
INFORMATION = (
    "<tds:GetDeviceInformationResponse><tds:Manufacturer>Acme"
    "</tds:Manufacturer><tds:Model>Encoder 2</tds:Model>"
    "<tds:FirmwareVersion>1</tds:FirmwareVersion><tds:SerialNumber>2"
    "</tds:SerialNumber><tds:HardwareId>3</tds:HardwareId>"
    "</tds:GetDeviceInformationResponse>"
)
PROFILE = (
    '<trt:Profiles token="{token}" fixed="true"><tt:Name>{name}</tt:Name>'
    '<tt:VideoSourceConfiguration token="vsc{source}"><tt:Name>v</tt:Name>'
    "<tt:UseCount>1</tt:UseCount><tt:SourceToken>{source}</tt:SourceToken>"
    '<tt:Bounds x="0" y="0" width="720" height="576"/>'
    "</tt:VideoSourceConfiguration>"
    '<tt:VideoEncoderConfiguration token="vec{token}"><tt:Name>e</tt:Name>'
    "<tt:UseCount>1</tt:UseCount><tt:Encoding>H264</tt:Encoding>"
    "<tt:Resolution><tt:Width>{width}</tt:Width><tt:Height>{height}"
    "</tt:Height></tt:Resolution><tt:Quality>4</tt:Quality>"
    "<tt:Multicast><tt:Address><tt:Type>IPv4</tt:Type><tt:IPv4Address>"
    "224.1.0.0</tt:IPv4Address></tt:Address><tt:Port>0</tt:Port><tt:TTL>1"
    "</tt:TTL><tt:AutoStart>false</tt:AutoStart></tt:Multicast>"
    "<tt:SessionTimeout>PT60S</tt:SessionTimeout>"
    "</tt:VideoEncoderConfiguration></trt:Profiles>"
)
PROFILES = "".join(
    PROFILE.format(token=t, name=n, source=s, width=w, height=h)
    for t, n, s, w, h in [
        ("ch1_main", "Main 1", "ch1", 704, 576),
        ("ch1_sub", "Sub 1", "ch1", 352, 288),
        ("ch2_main", "Main 2", "ch2", 704, 576),
    ]
) + (
    '<trt:Profiles token="audio"><tt:Name>Sound only</tt:Name></trt:Profiles>'
)


@dataclass
class FakeOnvifDevice:
    """Settings of a running device, and the nonces it has seen."""

    port: int = 0
    http_digest: bool = False
    """Ask for HTTP digest instead of a WS-UsernameToken."""
    clock_ahead: timedelta = timedelta()
    stream_uri: str = f"rtsp://{INNER_ADDRESS}:8554/{{profile}}?line=1&amp;x=2"
    media_url: str = f"http://{INNER_ADDRESS}/onvif/media"
    width: str = "704"
    """Of the first stream, as the device writes it."""
    year: str | None = None
    """Sent as the device's year when set."""
    answer: bytes | None = None
    """Sent for everything when set."""
    nonces: set[str] = field(default_factory=set)

    @property
    def url(self) -> str:
        return f"onvif://{LOGIN}@127.0.0.1:{self.port}"

    def respond(self, path: str, request: str) -> str | None:
        """Return the answer to a request; None if it is not authorized."""
        if "GetSystemDateAndTime" in request:
            return self._time()
        if not self.http_digest and not self._token_is_valid(request):
            return None
        if path == "/onvif/device_service":
            if "GetDeviceInformation" in request:
                return INFORMATION
            if "GetCapabilities" in request:
                return (
                    "<tds:GetCapabilitiesResponse><tds:Capabilities>"
                    f"<tt:Media><tt:XAddr>{self.media_url}</tt:XAddr>"
                    "<tt:StreamingCapabilities/></tt:Media>"
                    "</tds:Capabilities></tds:GetCapabilitiesResponse>"
                )
        if path == "/onvif/media":
            if "GetProfiles" in request:
                profiles = PROFILES.replace("704", self.width, 1)
                return (
                    f"<trt:GetProfilesResponse>{profiles}"
                    "</trt:GetProfilesResponse>"
                )
            profile = _between(request, "ProfileToken")
            return (
                "<trt:GetStreamUriResponse><trt:MediaUri><tt:Uri>"
                f"{self.stream_uri.format(profile=profile)}</tt:Uri>"
                "<tt:InvalidAfterConnect>false</tt:InvalidAfterConnect>"
                "<tt:InvalidAfterReboot>true</tt:InvalidAfterReboot>"
                "<tt:Timeout>PT0S</tt:Timeout></trt:MediaUri>"
                "</trt:GetStreamUriResponse>"
            )
        raise AssertionError(f"unexpected request to {path}")

    def _now(self) -> datetime:
        return datetime.now(UTC) + self.clock_ahead

    def _time(self) -> str:
        now = self._now()
        return (
            "<tds:GetSystemDateAndTimeResponse><tds:SystemDateAndTime>"
            "<tt:DateTimeType>Manual</tt:DateTimeType>"
            "<tt:DaylightSavings>false</tt:DaylightSavings>"
            f"<tt:UTCDateTime><tt:Time><tt:Hour>{now.hour}</tt:Hour>"
            f"<tt:Minute>{now.minute}</tt:Minute><tt:Second>{now.second}"
            f"</tt:Second></tt:Time><tt:Date><tt:Year>{self.year or now.year}"
            "</tt:Year>"
            f"<tt:Month>{now.month}</tt:Month><tt:Day>{now.day}</tt:Day>"
            "</tt:Date></tt:UTCDateTime></tds:SystemDateAndTime>"
            "</tds:GetSystemDateAndTimeResponse>"
        )

    def _token_is_valid(self, request: str) -> bool:
        nonce = _between(request, "Nonce")
        created = _between(request, "Created")
        if not nonce or nonce in self.nonces:
            return False
        self.nonces.add(nonce)
        age = self._now() - datetime.fromisoformat(created)
        expected = hashlib.sha1(
            base64.b64decode(nonce) + created.encode() + PASSWORD.encode(),
            usedforsecurity=False,
        ).digest()
        return (
            abs(age) < timedelta(seconds=5)
            and _between(request, "Username") == USER
            and base64.b64decode(_between(request, "Password")) == expected
        )


def _between(text: str, tag: str) -> str:
    found = re.search(rf"<(?:\w+:)?{tag}\b[^>]*>([^<]*)<", text)
    return found[1] if found else ""


def _digest_is_valid(header: str) -> bool:
    values = dict(re.findall(r'(\w+)="?([^",]+)"?', header))

    def md5(text: str) -> str:
        return hashlib.md5(text.encode(), usedforsecurity=False).hexdigest()

    secret = md5(f"{USER}:cam:{PASSWORD}")
    request = md5(f"POST:{values.get('uri')}")
    middle = f"{values.get('nonce')}:{values.get('nc')}:{values.get('cnonce')}"
    return values.get("response") == md5(f"{secret}:{middle}:auth:{request}")


@contextmanager
def onvif_device() -> Iterator[FakeOnvifDevice]:
    """Serve a device on a free port until the block ends."""
    device = FakeOnvifDevice()

    class Handler(BaseHTTPRequestHandler):
        def do_POST(self) -> None:
            length = int(self.headers["Content-Length"])
            request = self.rfile.read(length).decode()
            if device.answer is not None:
                self._send(200, device.answer)
                return
            if (
                device.http_digest
                and "GetSystemDateAndTime" not in request
                and not _digest_is_valid(self.headers.get("Authorization", ""))
            ):
                challenge = 'Digest realm="cam", qop="auth", nonce="abc"'
                self._send(401, b"", {"WWW-Authenticate": challenge})
                return
            answer = device.respond(self.path, request)
            text = ENVELOPE.format(answer or NOT_AUTHORIZED)
            self._send(200 if answer else 400, text.encode())

        def _send(
            self,
            status: int,
            body: bytes,
            headers: dict[str, str] | None = None,
        ) -> None:
            self.send_response(status)
            for name, value in (headers or {}).items():
                self.send_header(name, value)
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)

        def log_message(self, *args: object) -> None:
            pass

    server = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
    device.port = server.server_address[1]
    thread = threading.Thread(
        target=lambda: server.serve_forever(0.01), daemon=True
    )
    thread.start()
    try:
        yield device
    finally:
        server.shutdown()
        server.server_close()
        thread.join()
