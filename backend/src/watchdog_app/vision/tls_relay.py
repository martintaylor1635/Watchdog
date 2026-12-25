"""Checks a camera's certificate, which FFmpeg cannot do for `rtsps://`.

A relay on this machine makes the encrypted connection and checks who
answers. FFmpeg then talks to the relay without encryption.
"""

import asyncio
import logging
import socket
import ssl
import threading
from concurrent.futures import Future
from pathlib import Path
from urllib.parse import urlsplit

from watchdog_app.vision.capture import SourceError

log = logging.getLogger(__name__)

RTSPS_PORT = 322
CONNECT_TIMEOUT_S = 5.0
CLOSING_S = 0.05
"""Connections close in the background, which needs the event loop."""
CHUNK_BYTES = 64 * 1024
OTHER_NAME_CODES = (62, 64)
"""What OpenSSL reports if the host name or the IP address does not match."""


def verified_address(url: str, ca_file: Path) -> str:
    """Connect to an `rtsps://` camera; return where to read its stream.

    Raise `SourceError` if the certificate is not signed by one in the file,
    or does not name the host in the address. The address that is returned
    works for one connection, and the relay ends with it.
    """
    parts = urlsplit(url)
    ready: Future[int] = Future()
    threading.Thread(
        target=_run,
        args=(parts.hostname, parts.port or RTSPS_PORT, ca_file, ready),
        name="rtsps-relay",
        daemon=True,
    ).start()
    port = ready.result()
    login, at, _ = parts.netloc.rpartition("@")
    return parts._replace(
        scheme="rtsp", netloc=f"{login}{at}127.0.0.1:{port}"
    ).geturl()


def _run(host: str, port: int, ca_file: Path, ready: "Future[int]") -> None:
    try:
        asyncio.run(_relay(host, port, ca_file, ready))
    except ssl.SSLCertVerificationError as error:
        log.warning("Refused a camera's certificate: %s", error.verify_message)
        _fail(ready, _refusal(error))
    except (OSError, ssl.SSLError) as error:
        log.info("An rtsps connection ended: %r", error)
        _fail(ready, "Cannot make an encrypted connection to the camera.")
    except Exception as error:
        log.exception("The relay for an rtsps camera failed")
        if not ready.done():
            ready.set_exception(error)


def _refusal(error: ssl.SSLCertVerificationError) -> str:
    if error.verify_code in OTHER_NAME_CODES:
        # OpenSSL's own message contains the camera's address.
        return "Its certificate is for another address."
    return f"Its certificate is not accepted: {error.verify_message}."


def _fail(ready: "Future[int]", problem: str) -> None:
    if not ready.done():
        ready.set_exception(SourceError(problem))


async def _relay(
    host: str, port: int, ca_file: Path, ready: "Future[int]"
) -> None:
    trusted = ssl.create_default_context(cafile=str(ca_file))
    # Certificates that people or cameras make often lack formalities that
    # Python insists on by default. The signature and name are still checked.
    trusted.verify_flags &= ~ssl.VERIFY_X509_STRICT
    connections: list[_Connection] = []
    try:
        async with asyncio.timeout(CONNECT_TIMEOUT_S):
            camera = await asyncio.open_connection(host, port, ssl=trusted)
        connections.append(camera)
        player = await _accept_one(ready)
        connections.append(player)
        await _exchange(player, camera)
    finally:
        for _, writer in connections:
            # Not politely, as the other side may no longer answer.
            writer.transport.abort()
        await asyncio.sleep(CLOSING_S)


type _Connection = tuple[asyncio.StreamReader, asyncio.StreamWriter]


async def _accept_one(ready: "Future[int]") -> _Connection:
    """Tell the port, and return the first connection to it."""
    with socket.create_server(("127.0.0.1", 0)) as listener:
        listener.setblocking(False)
        ready.set_result(listener.getsockname()[1])
        async with asyncio.timeout(CONNECT_TIMEOUT_S):
            loop = asyncio.get_running_loop()
            accepted, _ = await loop.sock_accept(listener)
    return await asyncio.open_connection(sock=accepted)


async def _exchange(player: _Connection, camera: _Connection) -> None:
    """Pass everything on until either side ends."""
    copies = [
        asyncio.create_task(_copy(player[0], camera[1])),
        asyncio.create_task(_copy(camera[0], player[1])),
    ]
    done, waiting = await asyncio.wait(
        copies, return_when=asyncio.FIRST_COMPLETED
    )
    for copy in waiting:
        copy.cancel()
    await asyncio.gather(*waiting, return_exceptions=True)
    for copy in done:
        copy.result()


async def _copy(
    source: asyncio.StreamReader, target: asyncio.StreamWriter
) -> None:
    while data := await source.read(CHUNK_BYTES):
        target.write(data)
        await target.drain()
