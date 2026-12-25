# Watchdog

Watchdog watches your cameras: network cameras through ONVIF or RTSP, and older
analogue CCTV through a recorder, encoder or capture card. It detects and tracks
people, vehicles and other objects with YOLO, reads number plates, shows the live
video with its detections in the browser, on phones as well as computers, and
publishes an MQTT event when a detection matches one of your alert rules.

![Live view with four cameras](docs/images/live.webp)

| Watch | Zoom in | Look back | Set up alerts |
| --- | --- | --- | --- |
| <img src="docs/images/camera-phone.webp" alt="A camera on a phone" width="200"> | <img src="docs/images/camera-zoomed-phone.webp" alt="A number plate, zoomed in" width="200"> | <img src="docs/images/events-phone.webp" alt="Events on a phone" width="200"> | <img src="docs/images/rules-phone.webp" alt="Alert rules on a phone" width="200"> |

The [user guide](docs/user-guide.md) shows every page.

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
| [Connect cameras](docs/cameras.md) | Connect ONVIF, RTSP and analogue cameras |
| [Detection and alerts](docs/detection-and-alerts.md) | Understand and tune detection, plates and rules |
| [Deployment](docs/deployment.md) | Install, configure, secure, back up and update |
| [Authentication](docs/authentication.md) | Connect your login provider, or try it with a local WSO2 server |
| [Troubleshooting](docs/troubleshooting.md) | Find out why something does not work |
| [MQTT events](docs/mqtt.md) | Receive alerts in other software |
| [HTTP and WebSocket API](docs/api.md) | Control Watchdog from other software |
| [Custom models](models/README.md) | Add your own detection models |
| [Architecture](docs/architecture.md) | Learn how it is built, and why |
| [Development](docs/development.md) | Run the parts and make common changes |
| [Changelog](CHANGELOG.md) | See what changed, and what to check before you update |
| [Contributing](CONTRIBUTING.md) | Set up, check and submit a change |

## Licences and privacy

Ultralytics YOLO is licensed under AGPL-3.0. If you offer Watchdog to others,
you must publish its source or buy an Ultralytics licence.

Video of people and number plates is personal data in many countries. Events
and snapshots are deleted after 30 days by default.
