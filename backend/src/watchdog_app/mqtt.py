"""Publishes events to an MQTT broker, using storage as the outbox."""

import logging
import re
import ssl
import sys
from collections.abc import Callable
from typing import Protocol

from paho.mqtt.client import Client, ConnectFlags, DisconnectFlags
from paho.mqtt.enums import CallbackAPIVersion
from paho.mqtt.properties import Properties
from paho.mqtt.reasoncodes import ReasonCode
from tornado.ioloop import IOLoop

from watchdog_app.config import Settings
from watchdog_app.domain import Event

log = logging.getLogger(__name__)

KEEPALIVE_SECONDS = 30
CLOSE_TIMEOUT_SECONDS = 2.0
MAX_IN_FLIGHT = 10_000
"""Unconfirmed events given to paho. Message IDs repeat after 65,535, and an
event with a used ID would count as confirmed without having been sent."""
UNSAFE_TOPIC_CHARACTERS = re.compile(r"[^A-Za-z0-9_-]")


class Outbox(Protocol):
    """Events waiting for the broker's acknowledgement."""

    def unpublished(self, limit: int) -> list[Event]:
        """Return the oldest events not yet acknowledged."""

    def mark_published(self, event_id: str) -> None:
        """Record that the broker acknowledged an event."""


def event_topic(prefix: str, event: Event) -> str:
    """Return the topic an event is published on."""
    label = UNSAFE_TOPIC_CHARACTERS.sub("_", event.detection.label)
    return f"{prefix}/events/{event.camera_id}/{label}"


class MqttPublisher:
    """Sends events at least once, also across reconnects and restarts.

    Paho's network thread only hands its callbacks over to the event loop;
    everything else runs on the loop. Events go to paho only while the loop
    knows it is connected, and paho itself resends what it was given before a
    reconnect, so each (re)connect sends the remaining unpublished events.
    """

    def __init__(
        self,
        settings: Settings,
        outbox: Outbox,
        on_connection_change: Callable[[bool], None],
    ) -> None:
        self.connected = False
        self._settings = settings
        self._outbox = outbox
        self._on_connection_change = on_connection_change
        self._loop = IOLoop.current()
        self._status_topic = f"{settings.mqtt_topic_prefix}/status"
        # Event IDs by message ID, from hand-over to acknowledgement.
        self._in_flight: dict[int, str] = {}
        # Whether events wait in the outbox until the others are confirmed.
        self._behind = False
        self._last_problem: str | None = None
        self._client = self._make_client()

    def start(self) -> None:
        """Connect in the background, retrying until the broker answers."""
        self._client.connect_async(
            self._settings.mqtt_host,
            self._settings.mqtt_port,
            keepalive=KEEPALIVE_SECONDS,
        )
        self._client.loop_start()

    def publish(self, event: Event) -> None:
        """Send an event now if possible, else once the broker is ready."""
        if len(self._in_flight) >= MAX_IN_FLIGHT:
            self._behind = True
        if self.connected and not self._behind:
            self._send(event)

    def close(self) -> None:
        """Announce going offline, then disconnect."""
        if self.connected:
            info = self._client.publish(
                self._status_topic, "offline", qos=1, retain=True
            )
            try:
                info.wait_for_publish(CLOSE_TIMEOUT_SECONDS)
            except RuntimeError as error:
                # The connection broke and the loop has yet to hear of it.
                # The broker then announces it, with the will it was given.
                log.warning("Could not announce going offline: %s", error)
        self._client.disconnect()
        self._client.loop_stop()
        self._set_connected(False)

    def _make_client(self) -> Client:
        client = Client(CallbackAPIVersion.VERSION2)
        if self._settings.mqtt_username is not None:
            password = self._settings.mqtt_password
            client.username_pw_set(
                self._settings.mqtt_username,
                password.get_secret_value() if password else None,
            )
        if self._settings.mqtt_tls:
            ca_file = self._settings.mqtt_ca_file
            client.tls_set(str(ca_file) if ca_file else None)
        client.will_set(self._status_topic, "offline", qos=1, retain=True)
        client.reconnect_delay_set(min_delay=1, max_delay=30)
        client.on_connect = self._on_connect
        client.on_connect_fail = self._on_connect_fail
        client.on_disconnect = self._on_disconnect
        client.on_publish = self._on_publish
        return client

    def _send(self, event: Event) -> None:
        info = self._client.publish(
            event_topic(self._settings.mqtt_topic_prefix, event),
            event.model_dump_json(),
            qos=1,
        )
        self._in_flight[info.mid] = event.id

    # Paho calls the following four on its network thread.

    def _on_connect(
        self,
        _client: Client,
        _userdata: object,
        _flags: ConnectFlags,
        reason: ReasonCode,
        _properties: Properties | None,
    ) -> None:
        if reason.is_failure:
            self._loop.add_callback(
                self._report_problem, f"broker refused connection: {reason}"
            )
        else:
            self._loop.add_callback(self._handle_connected)

    def _on_connect_fail(
        self,
        _client: Client,
        _userdata: object,
    ) -> None:
        # Paho calls this while it handles the error, but does not pass it on.
        match sys.exception():
            case ssl.SSLCertVerificationError() as error:
                problem = f"certificate not accepted: {error.verify_message}"
            case ssl.SSLError() as error:
                problem = f"no encrypted connection: {error.reason}"
            case _:
                problem = "broker unreachable"
        self._loop.add_callback(self._report_problem, problem)

    def _on_disconnect(
        self,
        _client: Client,
        _userdata: object,
        _flags: DisconnectFlags,
        reason: ReasonCode,
        _properties: Properties | None,
    ) -> None:
        self._loop.add_callback(self._handle_disconnected, str(reason))

    def _on_publish(
        self,
        _client: Client,
        _userdata: object,
        mid: int,
        _reason: ReasonCode,
        _properties: Properties | None,
    ) -> None:
        self._loop.add_callback(self._handle_acknowledged, mid)

    def _handle_connected(self) -> None:
        log.info(
            "Connected to MQTT broker %s:%d",
            self._settings.mqtt_host,
            self._settings.mqtt_port,
        )
        self._last_problem = None
        self._client.publish(self._status_topic, "online", qos=1, retain=True)
        self._send_waiting()
        self._set_connected(True)

    def _send_waiting(self) -> None:
        """Send unpublished events, as many as may be in flight."""
        in_flight = set(self._in_flight.values())
        # Those in flight are the oldest, so they are among these.
        oldest = self._outbox.unpublished(MAX_IN_FLIGHT)
        for event in oldest:
            if event.id not in in_flight:
                self._send(event)
        self._behind = len(oldest) == MAX_IN_FLIGHT

    def _handle_disconnected(self, reason: str) -> None:
        if self.connected:
            log.warning("Lost connection to MQTT broker: %s", reason)
        self._set_connected(False)

    def _handle_acknowledged(self, mid: int) -> None:
        event_id = self._in_flight.pop(mid, None)
        if event_id is not None:
            self._outbox.mark_published(event_id)
        if self.connected and self._behind and not self._in_flight:
            self._send_waiting()

    def _report_problem(self, problem: str) -> None:
        # Paho retries every few seconds; say each new problem once.
        if problem != self._last_problem:
            self._last_problem = problem
            log.error(
                "MQTT broker %s:%d: %s; retrying",
                self._settings.mqtt_host,
                self._settings.mqtt_port,
                problem,
            )
        self._set_connected(False)

    def _set_connected(self, connected: bool) -> None:
        if connected != self.connected:
            self.connected = connected
            self._on_connection_change(connected)
