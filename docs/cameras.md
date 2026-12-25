# Connect ONVIF, RTSP and analogue CCTV cameras

Watchdog reaches security cameras in three ways: ONVIF, RTSP or a capture card. Choose one under **Connect through** when
you add a camera.

| You have | Connect through |
| --- | --- |
| A network camera with ONVIF | [ONVIF](#onvif) |
| Analogue cameras on a recorder (DVR) or encoder with a network port | [ONVIF](#onvif), or [RTSP](#rtsp) if it has no ONVIF |
| Analogue cameras without a recorder, or one without a network port | A [capture card](#capture-card) |
| Any other device with a video stream | [RTSP](#rtsp) |

Pictures may have up to 67 megapixels (8192 × 8192), twice as many as 8K cameras
send. Watchdog refuses larger ones, because they could use up the memory that all
cameras share.

## ONVIF

ONVIF is a common language of cameras, recorders and encoders. Watchdog uses the
part called **Profile S**, which nearly all of them speak.

| On a computer | On a phone |
| --- | --- |
| <img src="images/camera-onvif.jpeg" alt="Adding a camera of an analogue recorder through ONVIF" width="560"> | <img src="images/camera-onvif-phone.jpeg" alt="Adding an ONVIF camera on a phone" width="240"> |

1. Switch ONVIF on in the device. Many makes have it off, and want a **separate
   ONVIF user** on the same page. That user only needs to view video.
2. In Watchdog, choose **Search the network** and pick the device, or enter its
   address. Searching in Docker needs [an extra file](#search-from-docker).
3. Enter the user name and password.
4. Choose **Connect and list streams**, then the stream. Without this step you
   get the first one.

**A recorder or encoder lists the streams of all its cameras.** Add each camera
separately, with the same address and login.

Most cameras offer a large and a small stream. Take the large one for number
plates and distant objects, and the small one if the processor is busy.

Watchdog asks the device for the stream's address at every connection, so
changes in the device do not break the camera. A device that is silent for 5
seconds, or takes longer than 15 seconds for one answer, counts as unreachable.

### What is supported

Watchdog finds devices, logs in, and lists and plays their streams over RTSP and
TCP. It does not move cameras (PTZ), play sound, receive the events that cameras
detect themselves, or change their settings. It has not been certified by ONVIF.

Devices that offer ONVIF only over HTTPS, or only Profile T, do not work. Use
their RTSP address. The form refuses an `https://` address for ONVIF, because
Watchdog would connect without encryption.

### Protect the password

ONVIF and RTSP do not prove that a device is the one you think it is. Names in
the search come from the devices themselves, and any computer on the network can
answer. Watchdog hands the ONVIF password over only in scrambled form, but the
video login goes in clear text to a device that asks for it that way (RTSP
Basic), as some real cameras do. Therefore:

- check the address before you enter a password;
- add only devices that you trust: a camera can also send Watchdog on to another
  address in your network, although it does not see the answer;
- give the camera a **separate user** that can only view video, with a password
  that you use nowhere else;
- keep cameras in a network of their own if you can.

### Search from Docker

The search does not pass Docker's own network. On Linux, add
`compose.discovery.yaml` to use the network of the machine:

```shell
docker compose -f compose.yaml -f compose.discovery.yaml up --build -d
```

The app still listens only on `WATCHDOG_BIND`. The demo cameras do not work with
this file. With Docker Desktop on Windows or macOS, enter addresses yourself.

The search reaches only the network that the machine is in, and a firewall on the
machine can block the answers.

## RTSP

Enter the address of the stream, such as
`rtsp://user:password@192.168.1.20:554/stream1`. The path after the port depends
on the make; the manual or web page of the device shows it. Recorders usually
have the number of the camera in it.

If the user name or password contains a character such as `@`, `/`, `:` or `#`,
write it in percent-encoded form. For example, `p@ss` becomes `p%40ss`.

**`rtsps://` encrypts, but checks the camera's certificate only if you say which
to trust.** Most cameras make their own certificate, which nobody can check
otherwise. Without the check you are protected against somebody who only listens.
Somebody who can redirect the traffic in your network can still pose as the
camera, see or replace the video, and learn the password.

To check it, put the certificates of all your `rtsps://` cameras, or of the
authority that signed them, one after the other in a file in PEM format. Then
mount the file and name it in `compose.override.yaml`, which Compose
[does not always read by itself](deployment.md#less-common-settings):

```yaml
services:
  app:
    environment:
      WATCHDOG_RTSPS_CA_FILE: /camera-certificates.pem
    volumes:
      - ./camera-certificates.pem:/camera-certificates.pem:ro
```

Watchdog then refuses every `rtsps://` camera whose certificate is not in the file
or signed by one in it, has expired, or does not name the IP address or host name
that you entered for the camera.

## Analogue cameras

Older CCTV cameras send a television signal through a coaxial cable. Something
has to turn it into digital video:

- a **recorder (DVR)** or **encoder** with a network port. Connect it through
  [ONVIF](#onvif) or [RTSP](#rtsp), then switch on **Analogue picture**;
- a **capture card** or USB adapter in the machine that runs Watchdog.

**Analogue picture** corrects two things. Analogue video sends every other line
a moment later, so moving objects get edges like a comb. Its pixels are also not
square, so everything looks too wide or too narrow. Both make detection worse.
Leave the setting off for digital cameras. It does nothing to pictures higher
than 576 lines, such as those of HD analogue cameras, or wider than 1920 pixels.

Expect less than from a network camera: at most 576 lines, of which **Analogue
picture** keeps half. People and vehicles are detected well at a normal distance,
but number plates only when they fill a good part of the picture.

### Capture card

<img src="images/camera-capture.jpeg" alt="Adding an analogue camera on a capture card" width="560">

This needs Linux, and a card or adapter with a Video4Linux driver. Docker Desktop
on Windows and macOS does not pass cards on.

1. Plug the card in and find it. The `v4l2-ctl` command is in the package
   `v4l-utils`:

   ```shell
   v4l2-ctl --list-devices
   stat -c %g /dev/video0
   ```

2. Put the device in `.env`, with the number that `stat` printed:

   ```dotenv
   WATCHDOG_CAPTURE_DEVICE=/dev/video0
   WATCHDOG_VIDEO_GROUP=44
   ```

3. Start Watchdog with the file for capture cards:

   ```shell
   docker compose -f compose.yaml -f compose.capture.yaml up --build -d
   ```

4. Add a camera and choose **Capture card**.

| Setting | What to choose |
| --- | --- |
| Capture card | The device. A card for several cameras is listed once for each |
| Television standard | PAL for most of the world, NTSC for North America and Japan |
| Input | The connector on the card, counted from 0 |

Each entry can serve only one camera at a time. For several cards, list them
under `devices` in your own `compose.override.yaml`, as in
[Less common settings](deployment.md#less-common-settings).

HD analogue cameras (AHD, HD-TVI, HD-CVI) need a recorder or adapter made for
that signal. An ordinary adapter shows nothing.
