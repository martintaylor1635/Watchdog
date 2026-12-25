"""Sends signed SOAP requests to an ONVIF device."""

import base64
import hashlib
import secrets
from datetime import UTC, datetime, timedelta
from http import HTTPStatus
from http.client import HTTPException, HTTPMessage
from typing import IO
from urllib.error import HTTPError, URLError
from urllib.request import (
    HTTPDigestAuthHandler,
    HTTPPasswordMgrWithDefaultRealm,
    HTTPRedirectHandler,
    ProxyHandler,
    Request,
    build_opener,
)
from xml.etree.ElementTree import Element
from xml.sax.saxutils import escape

from watchdog_app.onvif.deadline import DeadlineHandler, TimedRequest
from watchdog_app.onvif.xml import InvalidXmlError, parse_xml

TIMEOUT_S = 5.0
"""Longest wait for a sign of life."""
ANSWER_LIMIT_S = 15.0
"""Longest time for a whole answer, further login attempts included."""
MAX_ANSWER_BYTES = 4 * 1024 * 1024
WSS = "http://docs.oasis-open.org/wss/2004/01/oasis-200401-wss"

ENVELOPE = (
    '<?xml version="1.0" encoding="utf-8"?>'
    '<s:Envelope xmlns:s="http://www.w3.org/2003/05/soap-envelope">'
    "<s:Header>{header}</s:Header><s:Body>{body}</s:Body></s:Envelope>"
)
SECURITY = (
    f'<w:Security s:mustUnderstand="1"'
    f' xmlns:w="{WSS}-wssecurity-secext-1.0.xsd"'
    f' xmlns:u="{WSS}-wssecurity-utility-1.0.xsd"><w:UsernameToken>'
    "<w:Username>{username}</w:Username>"
    f'<w:Password Type="{WSS}-username-token-profile-1.0#PasswordDigest">'
    "{digest}</w:Password>"
    f'<w:Nonce EncodingType="{WSS}-soap-message-security-1.0#Base64Binary">'
    "{nonce}</w:Nonce><u:Created>{created}</u:Created>"
    "</w:UsernameToken></w:Security>"
)


class OnvifError(Exception):
    """An ONVIF device cannot be used; the message is meant for people.

    It becomes the camera's status, which viewers see, so it must not
    contain the address.
    """


class RefusedError(OnvifError):
    """The device does not accept the user name and password."""

    def __init__(self) -> None:
        super().__init__(
            "The device refused the user name and password. Many cameras "
            "need a separate ONVIF user, set up on their own web page."
        )


class SoapClient:
    """Calls the services of one device on behalf of one user."""

    def __init__(self, host: str, username: str, password: str) -> None:
        self._username = username
        self._password = password
        self.clock_offset = timedelta()
        """How far the device's clock is ahead; it refuses old requests."""
        passwords = HTTPPasswordMgrWithDefaultRealm()
        passwords.add_password(None, f"http://{host}/", username, password)
        # Cameras are on the local network, so a proxy is never right, and
        # a redirect could lead the request away from the device.
        self._opener = build_opener(
            ProxyHandler({}),
            DeadlineHandler(),
            _NoRedirects(),
            HTTPDigestAuthHandler(passwords),
        )

    def call(
        self, service_url: str, action: str, body: str, *, signed: bool = True
    ) -> Element:
        """Return the device's answer to a request, or raise `OnvifError`."""
        header = self._security() if signed and self._username else ""
        request = TimedRequest(
            service_url,
            limit_s=ANSWER_LIMIT_S,
            data=ENVELOPE.format(header=header, body=body).encode(),
            headers={
                "Content-Type": (
                    f'application/soap+xml; charset=utf-8; action="{action}"'
                )
            },
        )
        try:
            with self._opener.open(request, timeout=TIMEOUT_S) as response:
                return self._parse(response.read(MAX_ANSWER_BYTES))
        except HTTPError as error:
            raise self._refusal(error) from None
        except (URLError, OSError, HTTPException):
            raise OnvifError(
                "Cannot connect to the device. Check the address, and that "
                "ONVIF is switched on in the device."
            ) from None
        except ValueError:
            # The device wants a kind of login that urllib does not know.
            raise RefusedError from None

    def _security(self) -> str:
        """Return a header that proves knowledge of the password."""
        nonce = secrets.token_bytes(16)
        now = datetime.now(UTC) + self.clock_offset
        created = now.strftime("%Y-%m-%dT%H:%M:%SZ")
        # SHA-1 is what the WS-UsernameToken standard prescribes.
        digest = hashlib.sha1(
            nonce + created.encode() + self._password.encode(),
            usedforsecurity=False,
        ).digest()
        return SECURITY.format(
            username=escape(self._username),
            digest=base64.b64encode(digest).decode(),
            nonce=base64.b64encode(nonce).decode(),
            created=created,
        )

    def _parse(self, answer: bytes) -> Element:
        try:
            return parse_xml(answer)
        except InvalidXmlError:
            raise OnvifError(
                "The device does not answer like an ONVIF device."
            ) from None

    def _refusal(self, error: HTTPError) -> OnvifError:
        """Explain an answer with an error status."""
        with error:
            if error.code == HTTPStatus.UNAUTHORIZED:
                return RefusedError()
            try:
                answer = error.read(MAX_ANSWER_BYTES)
            except (OSError, HTTPException):
                answer = b""
        fault = self._parse(answer).find(".//{*}Fault")
        codes = (
            [code.text or "" for code in fault.iterfind(".//{*}Value")]
            if fault is not None
            else []
        )
        if any(code.endswith("NotAuthorized") for code in codes):
            return RefusedError()
        return OnvifError(
            "The device could not answer an ONVIF request "
            f"(status {error.code})."
        )


class _NoRedirects(HTTPRedirectHandler):
    """Turns redirects into errors."""

    def redirect_request(  # noqa: PLR0913, PLR0917 - set by urllib
        self,
        req: Request,
        fp: IO[bytes],
        code: int,
        msg: str,
        headers: HTTPMessage,
        newurl: str,
    ) -> None:
        """Follow nothing."""
        del req, fp, code, msg, headers, newurl
