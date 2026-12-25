import asyncio
import threading

import pytest

from app_harness import async_test
from watchdog_app import finder
from watchdog_app.domain import FoundDevice
from watchdog_app.finder import LocalCameraFinder


@async_test
async def test_requests_during_a_search_share_it(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    release = threading.Event()
    searches = []

    def discover() -> list[FoundDevice]:
        searches.append(1)
        release.wait(5)
        return [FoundDevice(name=str(len(searches)), url="onvif://cam")]

    monkeypatch.setattr(finder, "discover", discover)
    cameras = LocalCameraFinder()
    requests = [
        asyncio.create_task(cameras.network_devices()) for _ in range(3)
    ]
    await asyncio.sleep(0.05)
    release.set()

    together = await asyncio.gather(*requests)
    later = await cameras.network_devices()

    assert [found[0].name for found in together] == ["1", "1", "1"]
    assert later[0].name == "2"
