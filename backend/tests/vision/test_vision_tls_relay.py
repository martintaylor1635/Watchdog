import socket
import ssl
import threading
from collections.abc import Iterator
from contextlib import contextmanager
from datetime import UTC, datetime, timedelta
from ipaddress import ip_address
from pathlib import Path
from urllib.parse import urlsplit

import pytest
from cryptography import x509
from cryptography.hazmat.primitives.asymmetric import ec
from cryptography.hazmat.primitives.hashes import SHA256
from cryptography.hazmat.primitives.serialization import (
    Encoding,
    NoEncryption,
    PrivateFormat,
)
from cryptography.x509.oid import NameOID

from watchdog_app.vision.capture import SourceError
from watchdog_app.vision.tls_relay import verified_address


def write_certificate(path: Path, address: str) -> Path:
    """Write a certificate that a camera made for itself, and its key."""
    key = ec.generate_private_key(ec.SECP256R1())
    name = x509.Name([x509.NameAttribute(NameOID.COMMON_NAME, "camera")])
    now = datetime.now(UTC)
    certificate = (
        x509.CertificateBuilder()
        .subject_name(name)
        .issuer_name(name)
        .public_key(key.public_key())
        .serial_number(x509.random_serial_number())
        .not_valid_before(now - timedelta(days=1))
        .not_valid_after(now + timedelta(days=1))
        .add_extension(
            x509.SubjectAlternativeName([x509.IPAddress(ip_address(address))]),
            critical=False,
        )
        .sign(key, SHA256())
    )
    path.write_bytes(
        certificate.public_bytes(Encoding.PEM)
        + key.private_bytes(Encoding.PEM, PrivateFormat.PKCS8, NoEncryption())
    )
    return path


@contextmanager
def camera(certificate: Path) -> Iterator[int]:
    """Serve one encrypted connection that answers in capitals."""
    context = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
    context.load_cert_chain(certificate)

    def serve(listener: socket.socket) -> None:
        try:
            raw, _ = listener.accept()
            with context.wrap_socket(raw, server_side=True) as connection:
                while data := connection.recv(1024):
                    connection.sendall(data.upper())
        except OSError:
            pass  # The relay refused the certificate.

    with socket.create_server(("127.0.0.1", 0)) as listener:
        listener.settimeout(5)
        thread = threading.Thread(target=serve, args=(listener,))
        thread.start()
        yield listener.getsockname()[1]
        thread.join(5)


def test_a_trusted_camera_is_reached_through_the_relay(
    tmp_path: Path,
) -> None:
    trusted = write_certificate(tmp_path / "camera.pem", "127.0.0.1")
    with camera(trusted) as port:
        address = verified_address(
            f"rtsps://me:p%40ss@127.0.0.1:{port}/live?a=1", trusted
        )
        parts = urlsplit(address)
        with socket.create_connection(
            ("127.0.0.1", parts.port or 0), 5
        ) as player:
            player.sendall(b"play")
            answer = player.recv(1024)

    assert answer == b"PLAY"
    assert address == f"rtsp://me:p%40ss@127.0.0.1:{parts.port}/live?a=1"
    assert parts.port != port


@pytest.mark.parametrize("problem", ["impostor", "other address"])
def test_a_camera_with_the_wrong_certificate_is_refused(
    tmp_path: Path, problem: str
) -> None:
    address = "127.0.0.1" if problem == "impostor" else "10.0.0.5"
    shown = write_certificate(tmp_path / "shown.pem", address)
    trusted = shown
    if problem == "impostor":
        trusted = write_certificate(tmp_path / "trusted.pem", address)

    with (
        camera(shown) as port,
        pytest.raises(SourceError, match="certificate is") as refusal,
    ):
        verified_address(f"rtsps://me:secret@127.0.0.1:{port}/", trusted)

    # Viewers see this message, but may not see addresses.
    assert "127.0.0.1" not in str(refusal.value)


def test_a_camera_signed_by_a_simple_authority_is_accepted(
    tmp_path: Path,
) -> None:
    # It lacks what RFC 5280 asks for, as many that are made by hand do.
    now = datetime.now(UTC)
    authority_key = ec.generate_private_key(ec.SECP256R1())
    authority_name = x509.Name(
        [x509.NameAttribute(NameOID.COMMON_NAME, "authority")]
    )
    key = ec.generate_private_key(ec.SECP256R1())

    def unsigned(
        name: x509.Name, public_key: ec.EllipticCurvePublicKey
    ) -> x509.CertificateBuilder:
        return (
            x509.CertificateBuilder()
            .subject_name(name)
            .issuer_name(authority_name)
            .public_key(public_key)
            .serial_number(x509.random_serial_number())
            .not_valid_before(now - timedelta(days=1))
            .not_valid_after(now + timedelta(days=1))
        )

    authority = (
        unsigned(authority_name, authority_key.public_key())
        .add_extension(x509.BasicConstraints(True, None), critical=True)
        .sign(authority_key, SHA256())
    )
    names = x509.SubjectAlternativeName(
        [x509.IPAddress(ip_address("127.0.0.1"))]
    )
    signed = (
        unsigned(x509.Name([]), key.public_key())
        .add_extension(names, critical=False)
        .sign(authority_key, SHA256())
    )
    trusted = tmp_path / "authority.pem"
    trusted.write_bytes(authority.public_bytes(Encoding.PEM))
    shown = tmp_path / "camera.pem"
    shown.write_bytes(
        signed.public_bytes(Encoding.PEM)
        + key.private_bytes(Encoding.PEM, PrivateFormat.PKCS8, NoEncryption())
    )

    with camera(shown) as port:
        address = verified_address(f"rtsps://127.0.0.1:{port}/", trusted)
        with socket.create_connection(
            ("127.0.0.1", urlsplit(address).port or 0), 5
        ) as player:
            player.sendall(b"play")
            assert player.recv(1024) == b"PLAY"


def test_an_unreachable_camera_is_reported(tmp_path: Path) -> None:
    trusted = write_certificate(tmp_path / "camera.pem", "127.0.0.1")
    with socket.create_server(("127.0.0.1", 0)) as listener:
        port = listener.getsockname()[1]

    with pytest.raises(SourceError, match="Cannot make an encrypted"):
        verified_address(f"rtsps://127.0.0.1:{port}/", trusted)
