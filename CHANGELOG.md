# Changelog

This file lists the notable changes to Watchdog.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and version numbers follow
[Semantic Versioning](https://semver.org/spec/v2.0.0.html). Numbers in brackets
are pull requests.

## [Unreleased]

### Before you update

Make a [backup](docs/deployment.md#data-and-backup), then check these points:

- **Watchdog no longer runs without a login.** It does not start until you
  [connect an OpenID Connect provider](docs/authentication.md#connect-your-provider)
  and name an administrator. Remove `WATCHDOG_AUTH=none` from `.env`. Programs
  that use the API need an
  [access token](docs/authentication.md#programs-that-use-the-api). Your cameras,
  rules and events stay.
- **The first start deletes the oldest events of a camera that has more than the
  [new limit](docs/deployment.md#disk-space-for-events)**, 150,000 with the
  default settings. To keep more, raise `WATCHDOG_MAX_EVENTS_PER_DAY` first.
- Unless you open Watchdog at `http://localhost:8080`, set `WATCHDOG_PUBLIC_URL`
  to the address in the browser. People return there after they sign in.
- If other devices use the
  [bundled MQTT broker](docs/deployment.md#open-the-bundled-broker), set
  `WATCHDOG_MQTT_BIND`. `WATCHDOG_BIND` no longer opens it.
- If you run Watchdog without Docker and open it from other devices, set
  `WATCHDOG_LISTEN=0.0.0.0`.
- **If you run Watchdog without Docker on Linux or macOS, only the user that runs
  it can open its data directory from now on**, also one that exists already. Let a backup or
  another program that reads the directory run as that user or as root.

### Added

#### Login and roles

- A login through an OpenID Connect provider. ([#1], [#3])
- Two roles: viewers watch cameras and look back at events, and administrators
  can change everything. ([#9])
- A Users page where administrators give people access, by email address or user
  ID. Changes apply at once. The settings name the first administrators. ([#9])
- Access to the API with the provider's access tokens. ([#1])
- `compose.identity.yaml`, which starts a WSO2 Identity Server to try Watchdog
  with. ([#1])

#### Cameras

- ONVIF Profile S devices: search the network or enter an address, then pick a
  stream. Recorders list the streams of all their cameras. ([#8])
- Analogue cameras on a capture card, on Linux, with `compose.capture.yaml`.
  ([#8])
- A camera setting that corrects analogue video: it removes interlacing and
  restores the 4:3 shape. ([#8])
- `compose.discovery.yaml`, which lets the network search work from Docker on
  Linux. ([#8])

#### Web app

- Full screen, zoom, and swiping between cameras. ([#6])
- A switch in the camera list that turns a camera on or off. ([#6])

#### Settings and API

- `WATCHDOG_MAX_EVENTS_PER_DAY`, which limits how many events each camera keeps:
  5,000 for each day of the retention period by default. ([#14], [#16])
- `WATCHDOG_MQTT_TLS` and `WATCHDOG_MQTT_CA_FILE`, which encrypt the connection
  to your own broker and check its certificate. ([#18])
- `WATCHDOG_RTSPS_CA_FILE`, the certificates that `rtsps://` cameras must have or
  be signed with. ([#19])
- `WATCHDOG_MQTT_BIND`, the address the bundled broker listens on. ([#18])
- The parameter `until` of `GET /api/events`. ([#14])
- API paths for the session, users, ONVIF devices and capture cards. ([#1],
  [#8], [#9])

#### Documentation and development

- Guides to [cameras](docs/cameras.md) and [the login](docs/authentication.md),
  and pictures of every feature in the user guide. ([#1], [#7], [#8])
- Examples of [use cases](docs/use-cases.md), such as opening a gate for known
  number plates.
- A guide to receiving alerts in [Home Assistant](docs/mqtt.md#home-assistant).
- Skills for coding agents: a security audit and clean code checklists. ([#2],
  [#4], [#5])
- This changelog.

### Changed

- The web app is redesigned for phones first, in a light theme. Navigation is at
  the bottom on phones and on the left elsewhere, events are grouped by day, and
  rules read as sentences. ([#6])
- Live pictures that are scrolled out of view stop streaming, to save data and
  battery. ([#6])
- The demo cameras are set up only together with `compose.identity.yaml`. With
  your own login provider you add them yourself.
- If settings are missing or wrong, the log names them in plain words instead of
  showing a Python error.
- `WATCHDOG_VEHICLE_LABELS` takes labels separated by commas. A JSON list still
  works.
- `WATCHDOG_BIND` opens only the web app, no longer the bundled broker. ([#18])
- Without Docker, the app listens only on `127.0.0.1` unless `WATCHDOG_LISTEN`
  says otherwise. ([#13])
- Camera error messages no longer contain the camera's address. This changes
  `status.message` in the API. ([#15])
- Browsers check event pictures with the server each time instead of keeping them
  for a day, so that signing out hides them. ([#1])
- An events page that stays open keeps the newest 500 events and loads older ones
  on request. ([#14])
- A snapshot that does not load says why. ([#14])
- The log says why an encrypted connection to the broker failed. ([#18])
- OpenCV is held below 4.13, because newer versions return black or garbled
  pictures for interlaced video. ([#8])
- The code is tidied throughout, with more tests, among them the first for MQTT
  delivery. ([#6], [#10], [#11], [#12])

### Removed

- Running without a login.

### Fixed

- Searching events no longer holds up live video and alerts. ([#14])
- Events that arrive while the event list loads or connects are no longer missed.
  After a lost connection, missed events can always be loaded. ([#12], [#14],
  [#17])
- Older events of a previous filter no longer appear in the list. ([#6])
- Reading further down the events page no longer loses entries at the bottom, and
  events stay in order of time. ([#17])
- Watchdog shuts down cleanly when the MQTT broker went away moments before.
  ([#11])
- With more than 65,535 unconfirmed events, an MQTT event no longer counts as
  sent although it was not. ([#15])
- After a long broker outage, Watchdog no longer reads every waiting event at
  once. ([#17])
- A camera that is restarted after a crash no longer shows a late picture from
  before. ([#6])
- A broken model file is not loaded again until it changes or a camera starts, so
  it no longer delays other cameras. ([#15], [#17])
- Plate reading forgets old texts while a plate stays in view, instead of
  collecting them for good. ([#15])
- A camera's page no longer says that nothing is detected before the first
  picture arrives. ([#11])
- Typing a space after a label no longer adds it twice. ([#12])
- Going back works after closing the linked "Add camera" form. ([#12])
- A very large event cursor and the path `/%00` no longer cause an internal
  error. ([#6], [#17])

### Security

These changes follow a security audit of the whole app.

- Everyone has to sign in. Before, anyone who could reach Watchdog could watch
  every camera and change every setting, and so could a website through the
  browser of somebody who visited it (DNS rebinding).
- Other websites can no longer show Watchdog in a frame. ([#13])
- The web server no longer reveals which files exist outside its folder. ([#13])
- Requests are limited to 1 MiB, slow clients are cut off, and at most 500
  connections stay open. ([#13], [#17])
- One camera can no longer fill the disk with events. It never has 100 events or
  more above its limit, also between the hourly checks. ([#14], [#19])
- At most 500 WebSockets stay open besides these connections, 200 of the same
  user. Further ones close with code 1013. ([#19])
- At most 50 searches for events wait at once. Further ones get status 503.
  ([#17])
- At most 10 of them can be of the same person, whose further ones get status
  429, so that nobody can keep the others from searching. ([#19])
- One network address can finish at most 40 of the 120 logins that wait at a time,
  so that it cannot keep everyone else from signing in. ([#19])
- Decoding video takes a limited amount of memory, also when a camera changes to
  a far larger picture while it streams. ([#19])
- Streams above 8192 × 8192 pixels are refused, and pictures for viewers are at
  most 2,560 pixels high. ([#15], [#17])
- Camera passwords are masked in more places, such as options in the path or
  query. ([#15])
- A deleted user whose login or access token is still valid no longer gets the
  access of the next person who is added with the same email address. ([#19])
- A camera password is also masked if the user name contains an `@`, as email
  addresses do. ([#19])
- Without Docker, other users of the machine can no longer open the data
  directory, which holds camera passwords and pictures. ([#19])
- The image builds only with the known file of the built-in detection model, as
  loading a model can run code hidden in it. ([#18])
- The example MQTT subscriber checks event IDs before it uses them as file names.
  ([#18])

Some risks remain, and the documentation explains them: `rtsps://`
[checks certificates only if you set it up](docs/cameras.md#rtsp), and a hostile
camera can ask for its password in clear text.

## [0.1.0] - 2026-12-24

The first version. It was not tagged; the link leads to its commit.

### Added

- Live video of RTSP cameras in the browser, with boxes, labels and number plates
  drawn over it.
- Detection and tracking of people, vehicles and other objects with YOLO, also
  with your own models.
- Number plate reading.
- Alert rules by camera, label, plate pattern and confidence, with a cooldown.
- Events with a picture, filters by camera, label and plate, and deletion after
  30 days by default.
- MQTT messages for each event, which are sent later if the broker is away.
- An HTTP and WebSocket API.
- Docker Compose files for the CPU and NVIDIA GPUs, a bundled MQTT broker, and a
  demo with two sample cameras.

[Unreleased]: https://github.com/martintaylor1635/Watchdog/compare/9b51b41...main
[0.1.0]: https://github.com/martintaylor1635/Watchdog/tree/9b51b41
[#1]: https://github.com/martintaylor1635/Watchdog/pull/1
[#2]: https://github.com/martintaylor1635/Watchdog/pull/2
[#3]: https://github.com/martintaylor1635/Watchdog/pull/3
[#4]: https://github.com/martintaylor1635/Watchdog/pull/4
[#5]: https://github.com/martintaylor1635/Watchdog/pull/5
[#6]: https://github.com/martintaylor1635/Watchdog/pull/6
[#7]: https://github.com/martintaylor1635/Watchdog/pull/7
[#8]: https://github.com/martintaylor1635/Watchdog/pull/8
[#9]: https://github.com/martintaylor1635/Watchdog/pull/9
[#10]: https://github.com/martintaylor1635/Watchdog/pull/10
[#11]: https://github.com/martintaylor1635/Watchdog/pull/11
[#12]: https://github.com/martintaylor1635/Watchdog/pull/12
[#13]: https://github.com/martintaylor1635/Watchdog/pull/13
[#14]: https://github.com/martintaylor1635/Watchdog/pull/14
[#15]: https://github.com/martintaylor1635/Watchdog/pull/15
[#16]: https://github.com/martintaylor1635/Watchdog/pull/16
[#17]: https://github.com/martintaylor1635/Watchdog/pull/17
[#18]: https://github.com/martintaylor1635/Watchdog/pull/18
[#19]: https://github.com/martintaylor1635/Watchdog/pull/19
