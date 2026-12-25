"""Finds ONVIF devices on the local network with WS-Discovery."""

import socket
import struct
import time
from collections.abc import Iterator
from urllib.parse import unquote, urlsplit
from uuid import uuid4

from watchdog_app.addresses import DEFAULT_SERVICE_PATH
from watchdog_app.domain import FoundDevice
from watchdog_app.onvif.xml import InvalidXmlError, parse_xml

GROUP = ("239.255.255.250", 3702)
WAIT_S = 3.0
SCOPE = "onvif://www.onvif.org/"
MAX_DATAGRAM_BYTES = 65_535
MAX_DEVICES = 256
"""Where a search stops, as one host can pretend to be any number."""
MAX_NAME_LENGTH = 80
MAX_URL_LENGTH = 255
PROBE = (
    '<?xml version="1.0" encoding="utf-8"?>'
    '<s:Envelope xmlns:s="http://www.w3.org/2003/05/soap-envelope"'
    ' xmlns:a="http://schemas.xmlsoap.org/ws/2004/08/addressing"'
    ' xmlns:d="http://schemas.xmlsoap.org/ws/2005/04/discovery"'
    ' xmlns:n="http://www.onvif.org/ver10/network/wsdl"><s:Header>'
    '<a:Action s:mustUnderstand="1">'
    "http://schemas.xmlsoap.org/ws/2005/04/discovery/Probe</a:Action>"
    "<a:MessageID>uuid:{message_id}</a:MessageID>"
    '<a:To s:mustUnderstand="1">'
    "urn:schemas-xmlsoap-org:ws:2005:04:discovery</a:To></s:Header>"
    "<s:Body><d:Probe><d:Types>n:NetworkVideoTransmitter</d:Types>"
    "</d:Probe></s:Body></s:Envelope>"
)


def discover(
    group: tuple[str, int] = GROUP, wait: float = WAIT_S
) -> list[FoundDevice]:
    """Return the devices that answer within the waiting time."""
    probe = PROBE.format(message_id=uuid4()).encode()
    found: dict[str, FoundDevice] = {}
    with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as connection:
        for interface in _interfaces():
            _send(connection, probe, group, interface)
        devices = (
            device
            for answer, sender in _answers(connection, wait)
            for device in _devices(answer, sender)
        )
        for device in devices:
            found.setdefault(device.url, device)
            if len(found) == MAX_DEVICES:
                break
    return sorted(found.values(), key=lambda device: (device.name, device.url))


def _interfaces() -> list[int]:
    """Return the numbers of all network interfaces; 0 is the default."""
    try:
        return [0, *(number for number, _ in socket.if_nameindex())]
    except OSError:
        return [0]


def _send(
    connection: socket.socket,
    probe: bytes,
    group: tuple[str, int],
    interface: int,
) -> None:
    try:
        if interface:
            connection.setsockopt(
                socket.IPPROTO_IP,
                socket.IP_MULTICAST_IF,
                struct.pack("4s4si", b"", b"", interface),
            )
        connection.sendto(probe, group)
    except OSError:
        # Interfaces that are down or have no multicast find nothing.
        return


def _answers(
    connection: socket.socket, wait: float
) -> Iterator[tuple[bytes, str]]:
    deadline = time.monotonic() + wait
    while (left := deadline - time.monotonic()) > 0:
        connection.settimeout(left)
        try:
            answer, (sender, _) = connection.recvfrom(MAX_DATAGRAM_BYTES)
        except TimeoutError:
            return
        except OSError:
            continue
        yield answer, sender


def _devices(answer: bytes, sender: str) -> Iterator[FoundDevice]:
    try:
        envelope = parse_xml(answer)
    except InvalidXmlError:
        return
    for match in envelope.iterfind(".//{*}ProbeMatch"):
        url = _device_url(match.findtext("{*}XAddrs") or "", sender)
        if url and len(url) <= MAX_URL_LENGTH:
            scopes = (match.findtext("{*}Scopes") or "").split()
            name = _scope(scopes, "name") or _scope(scopes, "hardware")
            yield FoundDevice(name=name[:MAX_NAME_LENGTH], url=url)


def _device_url(service_urls: str, sender: str) -> str | None:
    """Return the address on which the device answered, if it has several."""
    try:
        addresses = [urlsplit(url) for url in service_urls.split()]
        usable = [a for a in addresses if a.scheme == "http" and a.hostname]
        usable.sort(key=lambda address: address.hostname != sender)
    except ValueError:
        return None
    if not usable:
        return None
    path = usable[0].path
    if path == DEFAULT_SERVICE_PATH:
        path = ""
    return f"onvif://{usable[0].netloc.rpartition('@')[2]}{path}"


def _scope(scopes: list[str], kind: str) -> str:
    prefix = f"{SCOPE}{kind}/"
    for scope in scopes:
        if scope.startswith(prefix):
            return unquote(scope.removeprefix(prefix)).replace("_", " ")
    return ""
