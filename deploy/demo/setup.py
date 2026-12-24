"""Add the demo cameras and alert rules to a Watchdog that has none."""

import json
import sys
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


def call(url: str, body: dict[str, object] | None = None) -> object:
    """Send a GET, or a POST when there is a body, and decode the reply."""
    data = None if body is None else json.dumps(body).encode()
    headers = {"Content-Type": "application/json"}
    # The address is fixed in compose.yaml, so it cannot be a file: URL.
    request = Request(url, data, headers)  # noqa: S310
    with urlopen(request, timeout=10) as response:  # noqa: S310
        return json.load(response)


def main() -> None:
    """Fill each empty collection; leave existing settings alone."""
    base_url = sys.argv[1]
    for collection, items in (("cameras", CAMERAS), ("rules", RULES)):
        url = f"{base_url}/api/{collection}"
        if call(url):
            print(f"Keeping the existing {collection}")
            continue
        for item in items:
            call(url, item)
            print(f"Added {item['name']}")


if __name__ == "__main__":
    main()
