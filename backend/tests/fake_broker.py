"""An MQTT broker that can lose its client and withhold confirmations."""

import socket
import ssl
import threading
from collections.abc import Iterator
from contextlib import contextmanager
from dataclasses import dataclass
from queue import Queue
from socketserver import StreamRequestHandler, ThreadingTCPServer
from typing import cast

CONNECT = 1
PUBLISH = 3
DISCONNECT = 14


@dataclass(frozen=True)
class Message:
    topic: str
    payload: str
    retain: bool


class FakeBroker(ThreadingTCPServer):
    """Keeps what its client publishes; tests decide what it confirms."""

    def __init__(self, tls: ssl.SSLContext | None = None) -> None:
        super().__init__(("127.0.0.1", 0), ClientHandler)
        self._tls = tls
        self.port: int = self.server_address[1]
        self.received: Queue[Message] = Queue()
        self.confirms_events = True
        self.client: socket.socket | None = None

    def get_request(self) -> tuple[socket.socket, tuple[str, int]]:
        """Accept a client; refuse one that does not encrypt or trust."""
        connection, address = super().get_request()
        if self._tls:
            connection.settimeout(5)
            connection = self._tls.wrap_socket(connection, server_side=True)
        return connection, address

    def next_message(self) -> Message:
        """Wait for a message; call this off the event loop."""
        return self.received.get(timeout=5)

    def lose_client(self) -> None:
        """Break the connection without a goodbye."""
        assert self.client is not None
        self.client.shutdown(socket.SHUT_RDWR)


class ClientHandler(StreamRequestHandler):
    """Speaks as much of MQTT 3.1.1 as the publisher needs."""

    def handle(self) -> None:
        broker = cast(FakeBroker, self.server)
        broker.client = self.connection
        while first := self.rfile.read(1):
            kind, flags = first[0] >> 4, first[0] & 0x0F
            body = self.rfile.read(self._remaining_length())
            if kind == CONNECT:
                self.wfile.write(b"\x20\x02\x00\x00")
            elif kind == PUBLISH:
                self._receive(broker, body, retain=bool(flags & 1))
            elif kind == DISCONNECT:
                return

    def _remaining_length(self) -> int:
        """Read a length of seven bits per byte, the lowest first."""
        length = shift = 0
        while True:
            (byte,) = self.rfile.read(1)
            length |= (byte & 0x7F) << shift
            if byte < 0x80:
                return length
            shift += 7

    def _receive(self, broker: FakeBroker, body: bytes, retain: bool) -> None:
        """Keep a message; its ID is there because of QoS 1."""
        topic_end = 2 + int.from_bytes(body[:2])
        payload_start = topic_end + 2
        topic = body[2:topic_end].decode()
        if broker.confirms_events or "/events/" not in topic:
            self.wfile.write(b"\x40\x02" + body[topic_end:payload_start])
        broker.received.put(
            Message(topic, body[payload_start:].decode(), retain)
        )


@contextmanager
def running_broker(
    tls: ssl.SSLContext | None = None,
) -> Iterator[FakeBroker]:
    """Serve a broker on a free port until the block ends."""
    with FakeBroker(tls) as broker:
        thread = threading.Thread(target=broker.serve_forever, args=(0.01,))
        thread.start()
        try:
            yield broker
        finally:
            broker.shutdown()
            thread.join()
