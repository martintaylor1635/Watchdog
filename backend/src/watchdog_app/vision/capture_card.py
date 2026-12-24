"""Reads analogue cameras through a video capture card on this machine."""

import errno
import logging
import os
import struct
import sys
from pathlib import Path

import cv2

from watchdog_app.addresses import CaptureAddress
from watchdog_app.domain import CaptureDevice
from watchdog_app.vision.capture import SourceError, VideoSource

if sys.platform == "linux":
    import fcntl

log = logging.getLogger(__name__)

# Requests and structures from <linux/videodev2.h>.
VIDIOC_QUERYCAP = 0x80685600
VIDIOC_S_STD = 0x40085618
VIDIOC_S_INPUT = 0xC0045627
CAPABILITY = struct.Struct("=16s32s32sIII12x")
CAN_CAPTURE = 0x1 | 0x1000
"""Video capture with one or with several planes."""
STANDARD_IDS = {"pal": 0xFF, "ntsc": 0xB000}
PICTURE_SIZES = {"pal": (720, 576), "ntsc": (720, 480)}


def capture_devices() -> list[CaptureDevice]:
    """Return the capture cards that this process may use."""
    paths = sorted(
        Path("/dev").glob("video*"), key=lambda path: (len(path.name), path)
    )
    return [
        CaptureDevice(name=name, url=f"v4l2://{path}")
        for path in paths
        if (name := _card_name(str(path))) is not None
    ]


def open_card(address: CaptureAddress) -> VideoSource:
    """Open a capture card, or raise `SourceError`."""
    _select_signal(address)
    capture = cv2.VideoCapture(address.device, cv2.CAP_V4L2)
    if not capture.isOpened():
        capture.release()
        raise SourceError(
            f"Cannot read from the capture card {address.device}. Another "
            "camera or program may be using it."
        )
    if address.standard:
        width, height = PICTURE_SIZES[address.standard]
        capture.set(cv2.CAP_PROP_FRAME_WIDTH, width)
        capture.set(cv2.CAP_PROP_FRAME_HEIGHT, height)
    return capture


def _open_device(device: str) -> int:
    return os.open(device, os.O_RDWR | getattr(os, "O_NONBLOCK", 0))


def _card_name(device: str) -> str | None:
    """Return the name of a card; None if it cannot capture video."""
    if sys.platform != "linux":
        return None
    try:
        handle = _open_device(device)
    except OSError:
        return None
    try:
        answer = fcntl.ioctl(handle, VIDIOC_QUERYCAP, bytes(CAPABILITY.size))
    except OSError:
        return None
    finally:
        os.close(handle)
    _, card, _, _, _, capabilities = CAPABILITY.unpack(answer)
    if not capabilities & CAN_CAPTURE:
        return None
    name: bytes = card.partition(b"\0")[0]
    return name.decode(errors="replace")


def _select_signal(address: CaptureAddress) -> None:
    """Set the card's connector and television standard.

    The card keeps them after closing. OpenCV can choose the connector but
    not the standard.
    """
    if sys.platform != "linux":
        raise SourceError("Capture cards work only on Linux.")
    try:
        handle = _open_device(address.device)
    except OSError as error:
        raise SourceError(_why_not_open(address.device, error)) from None
    try:
        if address.input is not None:
            _set(handle, VIDIOC_S_INPUT, struct.pack("=i", address.input))
        if address.standard is not None:
            standard = STANDARD_IDS[address.standard]
            _set(handle, VIDIOC_S_STD, struct.pack("=Q", standard))
    finally:
        os.close(handle)


def _set(handle: int, request: int, value: bytes) -> None:
    if sys.platform != "linux":
        return
    try:
        fcntl.ioctl(handle, request, value)
    except OSError as error:
        if error.errno == errno.EINVAL and request == VIDIOC_S_INPUT:
            raise SourceError(
                "The capture card does not have this input."
            ) from None
        # Simple USB adapters recognise the signal by themselves and refuse.
        log.info("The capture card kept its own setting: %s", error)


def _why_not_open(device: str, error: OSError) -> str:
    match error.errno:
        case errno.ENOENT | errno.ENODEV | errno.ENXIO:
            return (
                f"There is no capture card at {device}. Check that it is "
                "plugged in and passed on to the container."
            )
        case errno.EACCES | errno.EPERM:
            return (
                f"Watchdog may not use the capture card {device}. Check the "
                "video group of the container."
            )
        case _:
            return f"Cannot open the capture card {device}: {error.strerror}."
