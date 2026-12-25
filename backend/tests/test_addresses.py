import pytest

from watchdog_app.addresses import (
    CaptureAddress,
    OnvifAddress,
    is_masked,
    masked_url,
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


@pytest.mark.parametrize(
    ("url", "shown"),
    [
        ("rtsp://admin:pw@cam:554/a?b=1", "rtsp://admin:***@cam:554/a?b=1"),
        ("rtsp://admin:p@ss/w#o?rd@cam/a", "rtsp://admin:***@cam/a"),
        ("rtsp://admin:1234/5@cam/a", "rtsp://admin:***@cam/a"),
        ("rtsp://ada@b.c:pw@cam/a", "rtsp://ada@b.c:***@cam/a"),
        ("rtsp://ada@b.c:1p@s:s/w@cam:554/a", "rtsp://ada@b.c:***@cam:554/a"),
        ("onvif://a@b@c:pw@[fe80::1]", "onvif://a@b@c:***@[fe80::1]"),
        (
            "rtsp://cam/user=admin&password=pw&channel=1",
            "rtsp://cam/user=admin&password=***&channel=1",
        ),
        (
            "rtsp://cam/user=a_password=p_w_channel=1_stream=0.sdp",
            "rtsp://cam/user=a_password=***_channel=1_stream=0.sdp",
        ),
        ("rtsp://cam/live?usr=a&PWD=p/w?", "rtsp://cam/live?usr=a&PWD=***"),
    ],
)
def test_passwords_are_masked_wherever_they_are(url: str, shown: str) -> None:
    assert masked_url(url) == shown
    assert is_masked(shown)
    assert not is_masked(url)


@pytest.mark.parametrize(
    "url",
    [
        "rtsp://cam:554/stream1",
        "rtsp://[fe80::1]:554/stream1",
        "rtsp://viewer@cam/a:b",
        "rtsp://viewer@cam:554/a@b",
        "rtsp://viewer@[fe80::1]:554/a@b",
        "v4l2:///dev/video0?input=1",
    ],
)
def test_addresses_without_a_password_are_shown_whole(url: str) -> None:
    assert masked_url(url) == url
    assert not is_masked(url)


def test_only_the_whole_mask_stands_for_a_password() -> None:
    assert not is_masked("rtsp://admin:a***b@cam/stream")
    assert is_masked("rtsp://admin:***@cam/stream?password=new")
