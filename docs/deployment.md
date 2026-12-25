# Deploy Watchdog with Docker

Watchdog runs on your own hardware with Docker Compose, on a CPU or an NVIDIA GPU.
It consists of two containers: the app, which also serves the web pages, and a
Mosquitto MQTT broker. Run every command here in the project folder.

## Requirements

- Docker with Compose 2.30 or later.
- About 10 GB of disk space for the GPU image, or 2 GB for the CPU image.
  Building takes more, and downloads several gigabytes the first time.
- For the GPU image: an NVIDIA card with a current driver. On Linux, also the
  [NVIDIA Container Toolkit](https://docs.nvidia.com/datacenter/cloud-native/container-toolkit/latest/install-guide.html).
  Docker Desktop on Windows includes it.
- A network connection from the Docker host to each network camera: its RTSP port,
  usually 554, and for ONVIF also its web port, usually 80.
- For analogue cameras on a [capture card](cameras.md#capture-card): Linux.

After the images are built, Watchdog needs no internet connection, except to
reach your login provider if that is on the internet.

## Start and stop

[Connect your login provider](authentication.md#connect-your-provider) first;
Watchdog does not start without one.

| Task | Command |
| --- | --- |
| Start on the CPU | `docker compose up --build -d` |
| Start on the GPU | `docker compose -f compose.yaml -f compose.gpu.yaml up --build -d` |
| Add a [capture card](cameras.md#capture-card) | Add `-f compose.capture.yaml` after the other files |
| [Search for cameras](cameras.md#search-from-docker) | Add `-f compose.discovery.yaml` after the other files |
| Follow the log | `docker compose logs -f app` |
| Stop, keeping all data | `docker compose down` |
| **Delete all data** | `docker compose down --volumes` |

The app and the broker start again when Docker does, unless you stopped them.

### Make the GPU the default

Copy `.env.example` to `.env` and uncomment these lines. Plain `docker compose`
commands then include the GPU file.

```dotenv
COMPOSE_PATH_SEPARATOR=:
COMPOSE_FILE=compose.yaml:compose.gpu.yaml
```

Without this, plain `docker compose up` replaces a running GPU app with the CPU
version.

### Demo cameras

With the [local login server](authentication.md#local-development-with-wso2),
`--profile demo` adds two looping sample cameras and, if there are none yet,
creates cameras and rules for them:

```shell
docker compose -f compose.yaml -f compose.identity.yaml --profile demo up --build -d
```

The demo cameras do not restart with Docker; run the command again. To remove
them, run the command with `down` in place of `up --build -d`, start without the
profile, and delete the two cameras in the app.

With your own provider, `docker compose --profile demo up --build -d` starts the
sample cameras too, but you add them yourself. Their addresses are
`rtsp://demo-cameras:8554/street` and `rtsp://demo-cameras:8554/gate`.

## Settings

Put these in `.env`, then run `docker compose up -d`.

| Variable | Default | Purpose |
| --- | --- | --- |
| `WATCHDOG_BIND` | `127.0.0.1` | Address the app listens on |
| `WATCHDOG_HTTP_PORT` | `8080` | Port of the web app |
| `WATCHDOG_PUBLIC_URL` | `http://localhost:` and the port above | [Where browsers open Watchdog](#access-from-other-devices); no path |
| `WATCHDOG_MQTT_HOST` | `mqtt` | Broker to publish to |
| `WATCHDOG_MQTT_PORT` | `1883` | Broker port |
| `WATCHDOG_MQTT_USERNAME` | none | Broker user |
| `WATCHDOG_MQTT_PASSWORD` | none | Broker password |
| `WATCHDOG_MQTT_TLS` | `false` | `true` [encrypts](#use-your-own-broker) the connection to the broker |
| `WATCHDOG_MQTT_BIND` | `127.0.0.1` | Address the [bundled broker](#open-the-bundled-broker) listens on |
| `WATCHDOG_EVENT_RETENTION_DAYS` | `30` | Days to keep events and pictures |
| `WATCHDOG_MAX_EVENTS_PER_DAY` | `5000` | Events that a camera can have [for each of those days](#disk-space-for-events) |
| `WATCHDOG_CAPTURE_DEVICE` | `/dev/video0` | [Capture card](cameras.md#capture-card), with its Compose file |
| `WATCHDOG_VIDEO_GROUP` | `44` | Number of the group that may use the card |

[Authentication](authentication.md#settings) lists the variables for the login.

Cameras and rules are not in `.env`. They are stored in the database and changed
in the app or through the [API](api.md).

### Disk space for events

Each event keeps a whole picture, often 0.2 to 0.5 MB for full HD. For each day of
`WATCHDOG_EVENT_RETENTION_DAYS`, a camera can have `WATCHDOG_MAX_EVENTS_PER_DAY`
events: 5,000, so 150,000 with the default of 30 days. Watchdog deletes the oldest
events of a camera that has more, and logs a warning. It checks this at start and
every hour, and at once when a camera is 100 events over.

Few cameras come near that. To keep more, raise the number in `.env`. If you
have to be sure that the disk cannot fill up, lower it, or raise the cooldown of
rules that fire often.

### Less common settings

The app also reads the variables below, but `compose.yaml` does not pass them on
from `.env`. Set them in a file named `compose.override.yaml`:

```yaml
services:
  app:
    environment:
      WATCHDOG_VEHICLE_LABELS: car, truck, bus, forklift
```

Compose reads that file by itself only when you use neither `-f` nor
`COMPOSE_FILE`. Otherwise add it to the list, as in
`COMPOSE_FILE=compose.yaml:compose.gpu.yaml:compose.override.yaml`.

| Variable | Default | Purpose |
| --- | --- | --- |
| `WATCHDOG_MQTT_TOPIC_PREFIX` | `watchdog` | First part of every topic |
| `WATCHDOG_MQTT_CA_FILE` | public authorities | File with the certificate that [your broker's](#use-your-own-broker) is signed with |
| `WATCHDOG_RTSPS_CA_FILE` | not checked | File with the certificates that [`rtsps://` cameras](cameras.md#rtsp) must have or be signed with |
| `WATCHDOG_VEHICLE_LABELS` | car, truck, bus, motorcycle, van, vehicle | Labels searched for plates, separated by commas |
| `WATCHDOG_DEVICE` | `cpu`; `cuda:0` with the GPU file | Where YOLO runs |
| `WATCHDOG_PLATE_DETECTOR` | `yolo-v9-t-384-license-plate-end2end` | Model that finds plates |
| `WATCHDOG_PLATE_OCR` | `cct-xs-v2-global-model` | Model that reads plates |

The image contains only the default plate models. Another one is downloaded each
time the container is recreated.

A few more variables matter only when you run Watchdog
[without Docker](development.md#run-the-back-end-without-docker).

## Access from other devices

Watchdog itself does not encrypt its connections. That is why it listens only on
its own machine.

To reach it from elsewhere, keep `WATCHDOG_BIND` as it is and run a reverse
proxy with HTTPS on the same machine. HTTPS also lets phones keep their screen on
while somebody watches. Set `WATCHDOG_PUBLIC_URL` to the address in the browser,
such as `https://watchdog.example.com`, because people return there after they
sign in. The proxy must:

- pass WebSocket connections through, for `/ws/`;
- keep the original `Host` header, because Watchdog refuses WebSockets whose
  `Origin` does not match it.

This is a [Caddy](https://caddyserver.com/) example. Caddy meets both points by
default.

```caddyfile
watchdog.example.com {
    reverse_proxy 127.0.0.1:8080
}
```

Other websites cannot show Watchdog in a frame.

Watchdog keeps at most 500 connections open, so that a flood of them does not
stop the cameras. Live pictures and updates have another 500, of which one user
can have 200. One user can also have 10 of the 50
[event searches](api.md#errors) that may wait at a time.

One address can finish 40 logins at a time, a third of all; an IPv6 network of
size /64 counts as one address. For this Watchdog uses the last address in the
header `X-Forwarded-For` of your proxy. Without that header everyone behind the
proxy counts as one address. The other connections are not divided among
visitors: if Watchdog is on the internet, limit the connections and requests of
each address in the proxy.

A VPN to the machine's network does not help by itself while Watchdog listens
only on `127.0.0.1`; it still needs the proxy or a different `WATCHDOG_BIND`.

`WATCHDOG_BIND` does not open the [bundled broker](#open-the-bundled-broker).

## Use your own broker

Set `WATCHDOG_MQTT_HOST` and, if needed, the port, user name and password. The
bundled broker keeps running but receives nothing.

**Set `WATCHDOG_MQTT_TLS=true` unless you trust everyone on the way to the
broker.** Otherwise the password and the events travel in clear text. Encrypted
connections usually have a port of their own, `WATCHDOG_MQTT_PORT=8883`. Watchdog
connects only if the broker's certificate is valid for `WATCHDOG_MQTT_HOST`. If
you signed it yourself, give Watchdog your own authority's certificate in
`compose.override.yaml`:

```yaml
services:
  app:
    environment:
      WATCHDOG_MQTT_CA_FILE: /mqtt-ca.pem
    volumes:
      - ./mqtt-ca.pem:/mqtt-ca.pem:ro
```

If the broker runs on the Docker host itself, use `host.docker.internal` as its
name. That works in Docker Desktop, but not in plain Docker on Linux.

## Open the bundled broker

The bundled broker accepts everyone, so it listens only on this machine. If other
devices need it, give it a password first, and then set `WATCHDOG_MQTT_BIND` to
`0.0.0.0` or an address of this machine.

For the password, change
[`mosquitto.conf`](../deploy/mosquitto/mosquitto.conf) as described in
[Mosquitto's documentation](https://mosquitto.org/documentation/authentication-methods/):
set `allow_anonymous false`, add a `password_file`, and mount that file in
`compose.yaml`. Then give Watchdog the user name and password in `.env`.

## Data and backup

| Where | What |
| --- | --- |
| Volume `watchdog_data` | Cameras, rules, users, events and event pictures |
| Volume `watchdog_mqtt-data` | Messages the broker holds for its subscribers |
| Folder `models` | Your own detection models |

Back up the first one while the app is stopped, so that the database and the
pictures match:

```shell
docker compose stop app
docker run --rm -v watchdog_data:/data -v "${PWD}:/backup" alpine tar czf /backup/watchdog-data.tgz -C /data .
docker compose start app
```

To restore, stop the app, unpack the archive into the volume, and start it:

```shell
docker compose stop app
docker run --rm -v watchdog_data:/data -v "${PWD}:/backup" alpine sh -c "rm -rf /data/* && tar xzf /backup/watchdog-data.tgz -C /data"
docker compose start app
```

**A backup contains camera passwords as plain text**, as does the volume. Store
it accordingly, and do not commit it.

## Update

```shell
git pull
docker compose up --build -d
```

Include the GPU file as usual. Data stays in the volumes. Make a backup first:
there are no automatic database migrations or downgrades.

The changelog lists what has changed, and
[what to check before you update](../CHANGELOG.md#before-you-update).

`docker system prune --all` deletes the images of a stopped Watchdog, and the
next start has to build them again. Without `--volumes` it keeps volumes.

## Capacity

Every analysed frame of every camera goes through one shared copy of the model,
so cameras compete for the same processor. If a camera asks for more frames than
the hardware can deliver, its frame rate drops. The delay does not grow, because
Watchdog always takes the newest picture.

As a reference, two demo cameras with `yolo26n.pt` ran at 8 to 10 frames per
second each on a GTX 1660 SUPER **while a game was using the same card**. The
picture reached the browser about 150 ms after capture.

To make room, in order of effect:

1. Lower **Max frames per second**; 5 is enough for most alerts.
2. Use the camera's lower-resolution stream. Every frame of the stream has to be
   decoded on the CPU, also those that are not analysed.
3. Run one model per camera, and prefer a small one.

Each open live picture used 1.3 to 7.3 Mbit/s in the same test. Every viewer
gets a separate copy, so four browsers use four times as much. Tiles that are
scrolled out of view, and hidden browser tabs, use nothing.

## Security and privacy checklist

- [ ] The app is reachable only locally, or through HTTPS.
- [ ] The Users page lists only people who may see every camera, and few
      administrators.
- [ ] The broker needs a password if other machines can reach it.
- [ ] Cameras have their own read-only account for Watchdog.
- [ ] Every `.pt` file in `models` comes from a source you trust. Loading one can
      run code hidden in it.
- [ ] Retention is no longer than you need. Video of people and number plates is
      personal data in many countries.
- [ ] Backups are protected like the camera passwords they contain.
