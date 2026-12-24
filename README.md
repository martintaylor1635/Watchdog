# Watchdog

Watchdog watches RTSP cameras. It detects and tracks people, vehicles and other
objects with YOLO, reads number plates, shows the live video with overlays in
the browser, and publishes an MQTT event when a detection matches one of your
alert rules.

![Live view with two cameras](docs/images/live.png)

## Quick start

You need Docker with Compose. To try it with two sample cameras:

```shell
docker compose --profile demo up --build
```

Open <http://localhost:8080>. For your own cameras, leave out `--profile demo`
and add them on the Cameras page.

With an NVIDIA GPU, add the GPU file:

```shell
docker compose -f compose.yaml -f compose.gpu.yaml up --build
```

To watch the alerts arrive:

```shell
docker compose exec mqtt mosquitto_sub -v -t "watchdog/#"
```

**There is no login by default**, so the web app and the MQTT broker listen only
on this machine. Watchdog can require one through any
[OpenID Connect provider](docs/authentication.md). Read
[Access from other devices](docs/deployment.md#access-from-other-devices) before
you open it to others.

## Documentation

| Page | Read it to |
| --- | --- |
| [User guide](docs/user-guide.md) | Add cameras, watch them, and set up alerts |
| [Detection and alerts](docs/detection-and-alerts.md) | Understand and tune detection, plates and rules |
| [Deployment](docs/deployment.md) | Install, configure, secure, back up and update |
| [Authentication](docs/authentication.md) | Require a login, or try it with a local WSO2 server |
| [Troubleshooting](docs/troubleshooting.md) | Find out why something does not work |
| [MQTT events](docs/mqtt.md) | Receive alerts in other software |
| [HTTP and WebSocket API](docs/api.md) | Control Watchdog from other software |
| [Custom models](models/README.md) | Add your own detection models |
| [Architecture](docs/architecture.md) | Learn how it is built, and why |
| [Development](docs/development.md) | Run the parts and make common changes |
| [Contributing](CONTRIBUTING.md) | Set up, check and submit a change |

## Licences and privacy

Ultralytics YOLO is licensed under AGPL-3.0. If you offer Watchdog to others,
you must publish its source or buy an Ultralytics licence.

Video of people and number plates is personal data in many countries. Events
and snapshots are deleted after 30 days by default.
