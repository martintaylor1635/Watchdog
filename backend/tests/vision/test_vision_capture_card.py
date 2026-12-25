import errno
import os
import struct
import sys
from pathlib import Path

import cv2
import pytest

if sys.platform != "linux":
    pytest.skip("capture cards need Linux", allow_module_level=True)

import fcntl

from watchdog_app.addresses import CaptureAddress
from watchdog_app.vision import capture_card
from watchdog_app.vision.capture import SourceError

PAL_CARD = CaptureAddress("/dev/video0", input=1, standard="pal")


class FakeCard:
    """Notes the settings that a card receives."""

    def __init__(self, *, refuses: int = 0, opened: bool = True) -> None:
        self.settings: dict[int, bytes] = {}
        self.properties: dict[int, float] = {}
        self._refuses = refuses
        self._opened = opened

    def ioctl(self, handle: int, request: int, value: bytes) -> bytes:
        del handle
        if self._refuses:
            raise OSError(self._refuses, "refused")
        self.settings[request] = value
        return value

    def isOpened(self) -> bool:  # noqa: N802
        return self._opened

    def set(self, name: int, value: float) -> bool:
        self.properties[name] = value
        return True

    def release(self) -> None:
        pass

    def install(self, monkeypatch: pytest.MonkeyPatch, tmp_path: Path) -> None:
        node = tmp_path / "video0"
        node.touch()
        opener = os.open
        monkeypatch.setattr(
            capture_card, "_open_device", lambda _: opener(node, 0)
        )
        monkeypatch.setattr(fcntl, "ioctl", self.ioctl)
        monkeypatch.setattr(cv2, "VideoCapture", lambda *_: self)


def test_input_and_standard_are_set(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path
) -> None:
    card = FakeCard()
    card.install(monkeypatch, tmp_path)

    capture_card.open_card(PAL_CARD)

    assert card.settings == {
        capture_card.VIDIOC_S_INPUT: struct.pack("=i", 1),
        capture_card.VIDIOC_S_STD: struct.pack("=Q", 0xFF),
    }
    assert card.properties == {
        cv2.CAP_PROP_FRAME_WIDTH: 720,
        cv2.CAP_PROP_FRAME_HEIGHT: 576,
    }


@pytest.mark.parametrize(
    ("card", "message"),
    [
        (FakeCard(refuses=errno.EINVAL), "does not have this input"),
        (FakeCard(opened=False), "may be using it"),
    ],
    ids=["no such input", "busy"],
)
def test_problems_are_explained(
    monkeypatch: pytest.MonkeyPatch,
    tmp_path: Path,
    card: FakeCard,
    message: str,
) -> None:
    card.install(monkeypatch, tmp_path)

    with pytest.raises(SourceError, match=message) as caught:
        capture_card.open_card(PAL_CARD)
    assert PAL_CARD.device not in str(caught.value)


def test_adapter_without_settings_still_works(
    monkeypatch: pytest.MonkeyPatch, tmp_path: Path
) -> None:
    card = FakeCard(refuses=errno.ENOTTY)
    card.install(monkeypatch, tmp_path)

    capture_card.open_card(PAL_CARD)

    assert card.properties


def test_missing_card_is_explained() -> None:
    with pytest.raises(SourceError, match="no capture card") as caught:
        capture_card.open_card(CaptureAddress("/dev/video987", None, None))
    assert "video987" not in str(caught.value)


@pytest.mark.parametrize(
    ("capabilities", "name"), [(0x1, "USB Video"), (0x800000, None)]
)
def test_only_video_devices_are_named(
    monkeypatch: pytest.MonkeyPatch,
    tmp_path: Path,
    capabilities: int,
    name: str | None,
) -> None:
    card = FakeCard()
    card.install(monkeypatch, tmp_path)
    answer = capture_card.CAPABILITY.pack(
        b"uvcvideo", b"USB Video", b"usb-1", 0, 0x84A00001, capabilities
    )
    monkeypatch.setattr(fcntl, "ioctl", lambda *_: answer)

    assert len(answer) == 104
    assert capture_card._card_name("/dev/video0") == name
