"""Add the demo cameras and alert rules to a Watchdog that has none."""

import json
import os
import sys
from base64 import b64encode
from urllib.request import Request, urlopen

CAMERAS = [
    {"name": "Demo street", "url": "rtsp://demo-cameras:8554/street"},
    {
        "name": "Demo gate",
        "url": "rtsp://demo-cameras:8554/gate",
        "anpr": True,
    },
]
RULES = [
    {"name": "Person seen", "labels": ["person"]},
    {"name": "Any number plate", "plates": ["*"]},
]


def sign_in() -> dict[str, str]:
    """Return the headers of a signed-in program, or none without login."""
    if "TOKEN_URL" not in os.environ:
        return {}
    client = f"{os.environ['CLIENT_ID']}:{os.environ['CLIENT_SECRET']}"
    request = Request(  # noqa: S310
        os.environ["TOKEN_URL"],
        b"grant_type=client_credentials",
        {"Authorization": f"Basic {b64encode(client.encode()).decode()}"},
    )
    with urlopen(request, timeout=30) as response:  # noqa: S310
        token = json.load(response)["access_token"]
    return {"Authorization": f"Bearer {token}"}


def call(
    url: str,
    credentials: dict[str, str],
    body: dict[str, object] | None = None,
) -> object:
    """Send a GET, or a POST when there is a body, and decode the reply."""
    data = None if body is None else json.dumps(body).encode()
    headers = {
        "Content-Type": "application/json",
        # Without a login, Watchdog does not answer to names like "app".
        "Host": "localhost",
        **credentials,
    }
    # The address is fixed in compose.yaml, so it cannot be a file: URL.
    request = Request(url, data, headers)  # noqa: S310
    with urlopen(request, timeout=10) as response:  # noqa: S310
        return json.load(response)


def main() -> None:
    """Fill each empty collection; leave existing settings alone."""
    base_url = sys.argv[1]
    credentials = sign_in()
    for collection, items in (("cameras", CAMERAS), ("rules", RULES)):
        url = f"{base_url}/api/{collection}"
        if call(url, credentials):
            print(f"Keeping the existing {collection}")
            continue
        for item in items:
            call(url, credentials, item)
            print(f"Added {item['name']}")


if __name__ == "__main__":
    main()
