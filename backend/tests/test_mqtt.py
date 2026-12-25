import asyncio
import gc
import ssl
import threading
from datetime import UTC, datetime, timedelta
from ipaddress import ip_address
from pathlib import Path

import pytest
from cryptography import x509
from cryptography.hazmat.primitives import hashes
from cryptography.hazmat.primitives.asymmetric import ec
from cryptography.hazmat.primitives.serialization import (
    Encoding,
    NoEncryption,
    PrivateFormat,
)
from tornado.ioloop import IOLoop

from app_harness import async_test, event
from fake_broker import FakeBroker, Message, running_broker
from watchdog_app import mqtt
from watchdog_app.config import Settings
from watchdog_app.domain import Event
from watchdog_app.mqtt import MqttPublisher

ONLINE = Message("home/status", "online", retain=True)
OFFLINE = Message("home/status", "offline", retain=True)


class FakeOutbox:
    """Holds events in memory and tells which were confirmed."""

    def __init__(self, *events: Event) -> None:
        self.waiting = {e.id: e for e in events}
        self.confirmed: asyncio.Queue[str] = asyncio.Queue()

    def unpublished(self, limit: int) -> list[Event]:
        return list(self.waiting.values())[:limit]

    def mark_published(self, event_id: str) -> None:
        del self.waiting[event_id]
        self.confirmed.put_nowait(event_id)


async def connected_publisher(
    broker: FakeBroker, outbox: FakeOutbox
) -> MqttPublisher:
    """Return a publisher once it knows that it is connected."""
    changes: asyncio.Queue[bool] = asyncio.Queue()
    settings = Settings(
        mqtt_host="127.0.0.1", mqtt_port=broker.port, mqtt_topic_prefix="home"
    )
    publisher = MqttPublisher(settings, outbox, changes.put_nowait)
    publisher.start()
    async with asyncio.timeout(5):
        assert await changes.get() is True
    return publisher


async def received(broker: FakeBroker, count: int) -> list[Message]:
    return [await asyncio.to_thread(broker.next_message) for _ in range(count)]


@async_test
async def test_events_are_published_between_online_and_offline() -> None:
    crossing = event("e1", label="traffic light/#")
    with running_broker() as broker:
        outbox = FakeOutbox()
        publisher = await connected_publisher(broker, outbox)
        outbox.waiting[crossing.id] = crossing
        publisher.publish(crossing)
        async with asyncio.timeout(5):
            confirmed = await outbox.confirmed.get()
        publisher.close()
        messages = await received(broker, 3)

    topic = "home/events/cam1/traffic_light__"
    assert messages == [
        ONLINE,
        Message(topic, crossing.model_dump_json(), retain=False),
        OFFLINE,
    ]
    assert confirmed == "e1"
    assert not publisher.connected


@async_test
async def test_unconfirmed_events_are_sent_again_after_a_restart() -> None:
    outbox = FakeOutbox(event("e1"), event("e2"))
    with running_broker() as broker:
        broker.confirms_events = False
        publisher = await connected_publisher(broker, outbox)
        first = await received(broker, 3)
        publisher.close()
        await received(broker, 1)

        broker.confirms_events = True
        publisher = await connected_publisher(broker, outbox)
        second = await received(broker, 3)
        async with asyncio.timeout(5):
            confirmed = [await outbox.confirmed.get() for _ in range(2)]
        publisher.close()

    assert first == second
    assert confirmed == ["e1", "e2"]
    assert outbox.waiting == {}


@async_test
async def test_only_so_many_events_wait_for_confirmation(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setattr(mqtt, "MAX_IN_FLIGHT", 2)
    events = [event(f"e{number}") for number in range(5)]
    outbox = FakeOutbox(*events)
    with running_broker() as broker:
        broker.confirms_events = False
        publisher = await connected_publisher(broker, outbox)
        late = event("late")
        outbox.waiting[late.id] = late
        publisher.publish(late)
        publisher.close()
        withheld = await received(broker, 4)

        broker.confirms_events = True
        publisher = await connected_publisher(broker, outbox)
        async with asyncio.timeout(5):
            confirmed = [await outbox.confirmed.get() for _ in range(6)]
        publisher.close()

    assert withheld[0] == ONLINE
    assert withheld[3] == OFFLINE
    assert confirmed == ["e0", "e1", "e2", "e3", "e4", "late"]


@async_test
async def test_closing_survives_a_connection_lost_moments_ago(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    with running_broker() as broker:
        publisher = await connected_publisher(broker, FakeOutbox())
        # Nothing runs on the loop from here to the close, so the publisher
        # does not yet know what paho's thread is about to report.
        reported = threading.Event()
        monkeypatch.setattr(
            IOLoop.current(), "add_callback", lambda *_: reported.set()
        )
        broker.lose_client()
        assert reported.wait(5)
        publisher.close()

    assert not publisher.connected


def self_signed(path: Path, address: str) -> ssl.SSLContext:
    """Write a certificate for an address; return what a server needs."""
    key = ec.generate_private_key(ec.SECP256R1())
    name = x509.Name([x509.NameAttribute(x509.NameOID.COMMON_NAME, "broker")])
    now = datetime.now(UTC)
    names = x509.SubjectAlternativeName([x509.IPAddress(ip_address(address))])
    certificate = (
        x509.CertificateBuilder()
        .subject_name(name)
        .issuer_name(name)
        .public_key(key.public_key())
        .serial_number(1)
        .not_valid_before(now - timedelta(days=1))
        .not_valid_after(now + timedelta(days=1))
        .add_extension(names, critical=False)
        .sign(key, hashes.SHA256())
    )
    path.write_bytes(certificate.public_bytes(Encoding.PEM))
    key_path = path.with_suffix(".key")
    key_path.write_bytes(
        key.private_bytes(Encoding.PEM, PrivateFormat.PKCS8, NoEncryption())
    )
    context = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
    context.load_cert_chain(path, key_path)
    return context


@pytest.mark.parametrize(
    ("address", "trusted", "problem"),
    [
        ("127.0.0.1", True, None),
        ("127.0.0.1", False, "certificate not accepted: self-signed"),
        ("127.0.0.2", True, "certificate not accepted: IP address mismatch"),
    ],
    ids=["good", "unknown authority", "other name"],
)
# Paho leaves a socket whose certificate it refused to the garbage collector,
# which must not come across it during another test.
@pytest.mark.filterwarnings("ignore:unclosed <ssl.SSLSocket:ResourceWarning")
@async_test
async def test_encrypted_connection_needs_a_valid_certificate(
    tmp_path: Path,
    caplog: pytest.LogCaptureFixture,
    address: str,
    trusted: bool,
    problem: str | None,
) -> None:
    certificate = tmp_path / "broker.pem"
    changes: asyncio.Queue[bool] = asyncio.Queue()
    with running_broker(self_signed(certificate, address)) as broker:
        settings = Settings(
            mqtt_host="127.0.0.1",
            mqtt_port=broker.port,
            mqtt_tls=True,
            mqtt_ca_file=certificate if trusted else None,
        )
        publisher = MqttPublisher(settings, FakeOutbox(), changes.put_nowait)
        publisher.start()
        async with asyncio.timeout(5):
            while not publisher.connected and "retrying" not in caplog.text:
                await asyncio.sleep(0.01)
        connected = publisher.connected
        publisher.close()
        gc.collect()

    assert connected == (problem is None)
    assert (problem or "") in caplog.text
    assert broker.received.empty() == (problem is not None)
