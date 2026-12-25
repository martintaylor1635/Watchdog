import socket
import threading
import time
from collections.abc import Iterator
from contextlib import suppress
from datetime import timedelta

import pytest

from fake_onvif import LOGIN, FakeOnvifDevice, onvif_device
from watchdog_app.addresses import OnvifAddress
from watchdog_app.domain import FoundDevice
from watchdog_app.onvif import soap
from watchdog_app.onvif.device import describe_device, stream_url
from watchdog_app.onvif.discovery import discover
from watchdog_app.onvif.soap import OnvifError, RefusedError
from watchdog_app.onvif.xml import InvalidXmlError, parse_xml
from watchdog_app.vision.capture import SourceError
from watchdog_app.vision.sources import open_source


@pytest.fixture
def device() -> Iterator[FakeOnvifDevice]:
    with onvif_device() as running:
        yield running


def test_streams_of_every_camera_are_listed(device: FakeOnvifDevice) -> None:
    found = describe_device(OnvifAddress.parse(device.url))

    assert (found.manufacturer, found.model) == ("Acme", "Encoder 2")
    assert [(s.profile, s.source, s.height) for s in found.streams] == [
        ("ch1_main", "ch1", 576),
        ("ch1_sub", "ch1", 288),
        ("ch2_main", "ch2", 576),
    ]


@pytest.mark.parametrize("http_digest", [False, True], ids=["token", "http"])
def test_stream_address_has_the_login_and_our_host(
    device: FakeOnvifDevice, http_digest: bool
) -> None:
    device.http_digest = http_digest

    chosen = stream_url(OnvifAddress.parse(f"{device.url}?profile=ch2_main"))
    first = stream_url(OnvifAddress.parse(device.url))

    server = f"rtsp://{LOGIN}@127.0.0.1:8554"
    assert chosen == f"{server}/ch2_main?line=1&x=2"
    assert first == f"{server}/ch1_main?line=1&x=2"


def test_wrong_clock_of_the_device_does_not_matter(
    device: FakeOnvifDevice,
) -> None:
    device.clock_ahead = timedelta(days=-4000)

    assert stream_url(OnvifAddress.parse(device.url))


@pytest.mark.parametrize("http_digest", [False, True], ids=["token", "http"])
def test_wrong_password_is_named_as_the_problem(
    device: FakeOnvifDevice, http_digest: bool
) -> None:
    device.http_digest = http_digest
    address = OnvifAddress.parse(f"onvif://viewer:no@127.0.0.1:{device.port}")

    with pytest.raises(RefusedError):
        describe_device(address)


def test_camera_that_refuses_the_login_says_so(
    device: FakeOnvifDevice,
) -> None:
    with pytest.raises(SourceError, match="refused the user name"):
        open_source(f"onvif://viewer:no@127.0.0.1:{device.port}")


@pytest.mark.parametrize(
    "uri",
    [
        "file:///etc/passwd",
        "http://cam.local/video",
        "",
        "rtsp:///x",
        "rtsp://[cam/x",
        "rtsp://cam:99999/x",
    ],
)
def test_only_rtsp_streams_are_opened(
    device: FakeOnvifDevice, uri: str
) -> None:
    device.stream_uri = uri

    with pytest.raises(OnvifError):
        stream_url(OnvifAddress.parse(device.url))


@pytest.mark.parametrize("url", ["", "http://[cam/media"])
def test_unusable_video_service_is_an_onvif_error(
    device: FakeOnvifDevice, url: str
) -> None:
    device.media_url = url

    with pytest.raises(OnvifError):
        describe_device(OnvifAddress.parse(device.url))


@pytest.mark.parametrize(
    "answer",
    [
        b"<html><p>Welcome</html>",
        b"",
        b'<!DOCTYPE a [<!ENTITY b "c">]><a>&b;</a>',
        b"<a/>",
    ],
    ids=["web page", "nothing", "entities", "other XML"],
)
def test_other_devices_are_refused(
    device: FakeOnvifDevice, answer: bytes
) -> None:
    device.answer = answer

    with pytest.raises(OnvifError) as caught:
        describe_device(OnvifAddress.parse(device.url))
    assert "127.0.0.1" not in str(caught.value)


def test_absurd_numbers_count_as_missing(device: FakeOnvifDevice) -> None:
    device.width = "9" * 5000
    device.year = "9" * 20

    found = describe_device(OnvifAddress.parse(device.url))

    assert found.streams[0].width is None
    assert found.streams[0].height == 576


@pytest.mark.parametrize("encoding", ["utf-8", "utf-16"])
def test_entities_are_refused_in_every_encoding(encoding: str) -> None:
    text = '<!DOCTYPE a [<!ENTITY b "c">]><a>&b;</a>'

    with pytest.raises(InvalidXmlError, match="not allowed"):
        parse_xml(text.encode(encoding))


@pytest.mark.parametrize(
    "start",
    [b"HTTP/1.1 200 OK\r\nX: ", b"HTTP/1.1 200 OK\r\n\r\n"],
    ids=["headers", "body"],
)
def test_device_that_answers_drop_by_drop_is_given_up(
    monkeypatch: pytest.MonkeyPatch, start: bytes
) -> None:
    monkeypatch.setattr(soap, "ANSWER_LIMIT_S", 0.3)
    given_up = threading.Event()

    def drip(server: socket.socket) -> None:
        connection, _ = server.accept()
        with connection, suppress(OSError):
            connection.sendall(start)
            for _ in range(60):
                if given_up.wait(0.05):
                    return
                connection.sendall(b"x")

    with socket.create_server(("127.0.0.1", 0)) as server:
        thread = threading.Thread(target=drip, args=(server,))
        thread.start()
        port = server.getsockname()[1]
        started = time.monotonic()
        with pytest.raises(OnvifError, match="Cannot connect"):
            describe_device(OnvifAddress.parse(f"onvif://127.0.0.1:{port}"))
        elapsed = time.monotonic() - started
        given_up.set()
        thread.join()

    assert elapsed < 1.5


def test_unreachable_device_is_an_onvif_error() -> None:
    with socket.socket() as unused:
        unused.bind(("127.0.0.1", 0))
        port = unused.getsockname()[1]
        with pytest.raises(OnvifError, match="Cannot connect") as caught:
            describe_device(OnvifAddress.parse(f"onvif://127.0.0.1:{port}"))
    assert "127.0.0.1" not in str(caught.value)


MATCH = """<e:Envelope xmlns:e="http://www.w3.org/2003/05/soap-envelope"
 xmlns:d="http://schemas.xmlsoap.org/ws/2005/04/discovery"><e:Body>
<d:ProbeMatches><d:ProbeMatch><d:Scopes>
 onvif://www.onvif.org/type/video_encoder
 onvif://www.onvif.org/name/Front%20Gate</d:Scopes>
<d:XAddrs>{}</d:XAddrs></d:ProbeMatch></d:ProbeMatches>
</e:Body></e:Envelope>"""


def found_from(answers: list[bytes]) -> tuple[list[FoundDevice], bytes]:
    """Return what a search makes of these answers, and its question."""
    with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as responder:
        responder.bind(("127.0.0.1", 0))
        responder.settimeout(5)
        probes = []

        def respond() -> None:
            probe, sender = responder.recvfrom(65_535)
            probes.append(probe)
            for answer in answers:
                responder.sendto(answer, sender)

        thread = threading.Thread(target=respond)
        thread.start()
        found = discover(responder.getsockname(), wait=0.5)
        thread.join()
    return found, probes[0]


def test_discovery_returns_each_device_once() -> None:
    addresses = (
        "http://169.254.1.1/onvif/device_service "
        "http://127.0.0.1:8000/onvif/device_service"
    )
    answers = [
        b"junk",
        MATCH.format(addresses).encode(),
        MATCH.format(addresses).encode(),
        MATCH.format("https://127.0.0.1/onvif/device_service").encode(),
    ]

    found, probe = found_from(answers)

    assert [(d.name, d.url) for d in found] == [
        ("Front Gate", "onvif://127.0.0.1:8000")
    ]
    assert b"NetworkVideoTransmitter" in probe


def test_discovery_bounds_what_one_host_can_announce() -> None:
    match = MATCH.partition("<d:ProbeMatch>")[2].partition("</d:ProbeM")[0]
    many = "".join(
        f"<d:ProbeMatch>{match.format(f'http://10.0.{i // 250}.{i % 250}')}"
        "</d:ProbeMatch>"
        for i in range(300)
    )
    long_name = MATCH.replace("Front%20Gate", "x" * 5000)
    long_url = MATCH.format(f"http://cam/{'x' * 5000}")

    few, _ = found_from(
        [long_name.format("http://cam").encode(), long_url.encode()]
    )
    flood, _ = found_from([MATCH.replace(match, many).encode()])

    assert [(len(d.name), d.url) for d in few] == [(80, "onvif://cam")]
    assert len(flood) == 256
