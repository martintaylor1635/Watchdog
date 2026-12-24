import pytest

from watchdog_app.addresses import (
    CaptureAddress,
    OnvifAddress,
    require_camera_address,
)


@pytest.mark.parametrize(
    "url",
    [
        "rtsp://cam.local/stream",
        "rtsps://admin:x@10.0.0.5:322/stream",
        "onvif://10.0.0.5",
        "onvif://admin:x@[fe80::1]:8000/onvif/device_service?profile=a%26b",
        "v4l2:///dev/video0",
        "v4l2:///dev/video12?input=1&standard=pal",
    ],
)
def test_camera_addresses_are_accepted(url: str) -> None:
    assert require_camera_address(url) == url


@pytest.mark.parametrize(
    "url",
    [
        "/etc/passwd",
        "http://cam.local/",
        "rtsp:///stream",
        "onvif://",
        "onvif://cam.local:99999",
        "onvif://cam.local?stream=1",
        "v4l2:///etc/passwd",
        "v4l2:///dev/video0/../../etc/passwd",
        "v4l2://host/dev/video0",
        "v4l2:///dev/video0?input=-1",
        "v4l2:///dev/video0?standard=secam",
        "v4l2:///dev/video0?colour=1",
    ],
)
def test_other_addresses_are_refused(url: str) -> None:
    with pytest.raises(ValueError, match="must"):
        require_camera_address(url)


def test_onvif_address_is_taken_apart() -> None:
    address = OnvifAddress.parse(
        "onvif://a%40b:c%2Fd@[::1]:80/x?profile=p%26q"
    )

    assert address.service_url == "http://[::1]:80/x"
    assert (address.username, address.password) == ("a@b", "c/d")
    assert address.profile == "p&q"
    assert OnvifAddress.parse("onvif://cam").service_url == (
        "http://cam/onvif/device_service"
    )


def test_capture_address_is_taken_apart() -> None:
    assert CaptureAddress.parse(
        "v4l2:///dev/video2?input=1&standard=ntsc"
    ) == CaptureAddress("/dev/video2", 1, "ntsc")
