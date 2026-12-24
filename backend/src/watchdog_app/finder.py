"""Finds cameras that can be added."""

from watchdog_app.addresses import OnvifAddress
from watchdog_app.domain import CaptureDevice, FoundDevice, OnvifDevice
from watchdog_app.onvif.device import describe_device
from watchdog_app.onvif.discovery import discover
from watchdog_app.vision.capture_card import capture_devices


class LocalCameraFinder:
    """Looks on the local network and on this machine."""

    def network_devices(self) -> list[FoundDevice]:
        """Return the ONVIF devices that answer a call to all."""
        return discover()

    def describe(self, address: OnvifAddress) -> OnvifDevice:
        """Return a device's streams, or raise `OnvifError`."""
        return describe_device(address)

    def capture_devices(self) -> list[CaptureDevice]:
        """Return the capture cards of this machine."""
        return capture_devices()
