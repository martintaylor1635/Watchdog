# Watchdog: self-hosted camera monitoring with YOLO object detection and MQTT alerts

Watchdog is self-hosted video analytics for security cameras and CCTV. It detects
and tracks people, vehicles and other objects with YOLO, reads number plates
(ANPR, also called ALPR or licence plate recognition), shows the live video with
its detections in the browser, and publishes an MQTT event when a detection
matches one of your alert rules.

![Watchdog live view: four security cameras with YOLO object detection in the browser](docs/images/live.jpeg)

| Watch | Zoom in | Look back | Set up alerts |
| --- | --- | --- | --- |
| <img src="docs/images/camera-phone.jpeg" alt="Live camera with detected objects on a phone" width="200"> | <img src="docs/images/camera-zoomed-phone.jpeg" alt="Number plate recognition, zoomed in on a phone" width="200"> | <img src="docs/images/events-phone.jpeg" alt="List of detection events on a phone" width="200"> | <img src="docs/images/rules-phone.jpeg" alt="Object detection alert rules on a phone" width="200"> |

The [user guide](docs/user-guide.md) shows every page.

## Features

- **Works with the cameras you have:** [ONVIF and RTSP](docs/cameras.md) network
  cameras, and [analogue CCTV](docs/cameras.md#analogue-cameras) through a DVR,
  encoder or capture card.
- **Real-time object detection:** YOLO finds 80 kinds of objects, such as people,
  cars and dogs, and ByteTrack follows them. You can add
  [your own YOLO models](models/README.md).
- **Number plate recognition:** [reads plates](docs/detection-and-alerts.md#number-plate-recognition-anpr)
  and alerts on the ones that match a pattern.
- **MQTT alerts:** connect [Home Assistant](docs/mqtt.md#home-assistant), or
  [your own software](docs/mqtt.md#example-subscriber).
- **Live view in the browser:** on phones, tablets and computers.
- **Runs on your own hardware:** in Docker, on a CPU or an NVIDIA GPU. The video
  is analysed on your machine, not in a cloud service.
- **Single sign-on:** through [OpenID Connect](docs/authentication.md), with
  separate rights for viewers and administrators.

Watchdog keeps a picture of each event, but does not record video. If you need
continuous recording, run it next to a network video recorder (NVR).

## Use cases

- [Open a gate when a known number plate is read](docs/use-cases.md#open-a-gate-when-a-number-plate-is-read),
  through Home Assistant.
- [Spot guns and other weapons](docs/use-cases.md#detect-guns-and-other-weapons),
  with a YOLO model trained for them.
- [Hear about people out of hours](docs/use-cases.md#detect-people-out-of-hours) in
  a yard, shop or building site.
- [Log vehicles and their number plates](docs/use-cases.md#log-vehicles-and-number-plates).

[All use cases](docs/use-cases.md) explains how to set them up, and their limits.

## Quick start

You need Docker with Compose. To try it with two sample cameras and a local login
server:

```shell
docker compose -f compose.yaml -f compose.identity.yaml --profile demo up --build
```

Open <http://localhost:8080> and sign in as `demo`.
[Local development with WSO2](docs/authentication.md#local-development-with-wso2)
says where to find the password, and why the browser warns about a certificate.

To use it for real, [connect your login provider](docs/authentication.md#connect-your-provider)
in `.env`, start Watchdog, and add your cameras on the Cameras page:

```shell
docker compose up --build
```

With an NVIDIA GPU, begin either command with
`docker compose -f compose.yaml -f compose.gpu.yaml`.

To watch the alerts arrive:

```shell
docker compose exec mqtt mosquitto_sub -v -t "watchdog/#"
```

**Everyone has to sign in**, through an
[OpenID Connect provider](docs/authentication.md) of your choice. Administrators
decide who may watch and who may change things. The web app and the MQTT broker,
which has no login, listen only on this machine. Read
[Access from other devices](docs/deployment.md#access-from-other-devices) before
you open it to others.

## Documentation

| Page | Read it to |
| --- | --- |
| [User guide](docs/user-guide.md) | Add cameras, watch them, and set up alerts |
| [Use cases](docs/use-cases.md) | Open a gate by number plate, spot weapons, and more |
| [Connect cameras](docs/cameras.md) | Connect ONVIF and RTSP cameras, and analogue CCTV |
| [Detection and alerts](docs/detection-and-alerts.md) | Understand and tune object detection, number plates and rules |
| [Deployment](docs/deployment.md) | Install, configure, secure, back up and update |
| [Authentication](docs/authentication.md) | Connect your login provider, or try it with a local WSO2 server |
| [Troubleshooting](docs/troubleshooting.md) | Find out why something does not work |
| [MQTT events](docs/mqtt.md) | Receive alerts in Home Assistant and other software |
| [HTTP and WebSocket API](docs/api.md) | Control Watchdog from other software |
| [Custom models](models/README.md) | Add your own YOLO detection models |
| [Architecture](docs/architecture.md) | Learn how it is built, and why |
| [Development](docs/development.md) | Run the parts and make common changes |
| [Changelog](CHANGELOG.md) | See what changed, and what to check before you update |
| [Contributing](CONTRIBUTING.md) | Set up, check and submit a change |

## Licences and privacy

Ultralytics YOLO is licensed under AGPL-3.0. If you offer Watchdog to others,
you must publish its source or buy an Ultralytics licence.

Video of people and number plates is personal data in many countries. Events
and snapshots are deleted after 30 days by default.
