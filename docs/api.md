# Watchdog HTTP and WebSocket API

Manage cameras and alert rules, read detection events, and receive live pictures
from your own software. The web app uses this API for everything.
The base address is `http://localhost:8080`.

Every request and WebSocket, except `/api/health` and `/api/session`, needs an
[access token](authentication.md#programs-that-use-the-api) in the header
`Authorization: Bearer <token>`. The examples below leave it out.

For alerts, prefer [MQTT](mqtt.md): it can deliver events that occurred while
your software was not running.

## Conventions

- Bodies are JSON and need the header `Content-Type: application/json`. One above
  1 MiB is refused with status 400 and an empty answer.
- Times are ISO 8601 in UTC. Boxes are fractions of the picture, from 0 to 1.
- `PATCH` changes only the fields you send. Lists are replaced as a whole.
- Adding something returns 201 and the new object with its `id`. `DELETE` returns
  204 and no body.
- Unknown fields are refused, so typing errors do not go unnoticed. Unknown
  parameters in the address are ignored, as are unknown fields sent to
  `/api/onvif/streams`.

The examples are for a Unix shell. In PowerShell, use for example:

```powershell
Invoke-RestMethod http://localhost:8080/api/rules -Method Post -ContentType application/json -Body '{"name": "Person seen", "labels": ["person"]}'
```

### Errors

```json
{
  "error": {
    "message": "Some fields are not valid.",
    "fields": { "confidence": "Input should be less than or equal to 1." }
  }
}
```

`fields` is empty unless particular fields are at fault.

| Status | Meaning |
| --- | --- |
| 400 | The body is not valid JSON |
| 401 | Nobody is signed in, or the access token is not accepted |
| 403 | The user or program has no access, or only administrators can do this |
| 404 | Unknown path, camera, rule, event or user |
| 405 | The path does not support this method |
| 415 | The `Content-Type` is not `application/json` |
| 422 | A value is not valid; see `fields` |
| 429 | Ten of your searches for events are unfinished; try again later |
| 503 | 50 searches for events, of all users, are unfinished; try again later |

## Overview

| Method and path | Purpose |
| --- | --- |
| `GET /api/health` | Check that the server runs |
| `GET /api/session` | See who is signed in, and their role |
| `GET /api/cameras` | List cameras |
| `POST /api/cameras` | Add a camera |
| `PATCH /api/cameras/{id}` | Change a camera |
| `DELETE /api/cameras/{id}` | Delete a camera |
| `GET /api/onvif/devices` | Search the network for ONVIF devices |
| `POST /api/onvif/streams` | List the streams of an ONVIF device |
| `GET /api/capture-devices` | List capture cards |
| `GET /api/models` | List detection models |
| `GET /api/rules` | List alert rules |
| `POST /api/rules` | Add a rule |
| `PATCH /api/rules/{id}` | Change a rule |
| `DELETE /api/rules/{id}` | Delete a rule |
| `GET /api/users` | List who has access |
| `POST /api/users` | Give someone access |
| `PATCH /api/users/{id}` | Change someone's role |
| `DELETE /api/users/{id}` | Take someone's access away |
| `GET /api/events` | List events |
| `GET /api/events/{id}/snapshot` | Get an event's picture |
| `/ws/cameras/{id}` | Live pictures and detections |
| `/ws/updates` | Live events and states |

There is no `GET` for a single camera, rule or event.

Viewers can use only the `GET` paths for health, the session, cameras, models,
events and snapshots, and both WebSockets. Everything else is for administrators.

## Health

`GET /api/health` returns `{"status": "ok", "mqtt_connected": true}`. The status
is 200 whenever the server answers, also without a broker or working cameras.
Check `mqtt_connected` and the camera states for those.

This path never needs a login.

## Session

`GET /api/session` answers without a login too:

```json
{
  "user": { "id": "f33455f8-aee4-49bd-a8c4-413ad0cfc896", "name": "demo" },
  "role": "admin",
  "login_url": "http://localhost:8080/auth/login",
  "logout_url": "/auth/logout"
}
```

`user` is `null` when nobody is signed in. `role` is `viewer`, `admin`, or `null`
for people without access. A browser opens `login_url`, with the path to return to
in the parameter `next`, and signs out with a `POST` form to `logout_url`.

## Cameras

```shell
curl -X POST http://localhost:8080/api/cameras \
  -H "Content-Type: application/json" \
  -d '{"name": "Gate", "url": "rtsp://viewer:secret@192.168.1.20:554/stream1", "anpr": true}'
```

This returns 201 and the camera:

```json
{
  "name": "Gate",
  "url": "rtsp://viewer:***@192.168.1.20:554/stream1",
  "enabled": true,
  "models": ["yolo26n.pt"],
  "labels": [],
  "confidence": 0.4,
  "anpr": true,
  "max_fps": 15.0,
  "analogue": false,
  "id": "8f727a9c09804bb7b51e9ca4d288c5a1",
  "status": {
    "camera_id": "8f727a9c09804bb7b51e9ca4d288c5a1",
    "state": "connecting",
    "message": null
  }
}
```

| Field | Type | Default | Rules |
| --- | --- | --- | --- |
| `name` | text | required | 1 to 80 characters |
| `url` | text | required | See [Camera addresses](#camera-addresses) |
| `enabled` | true or false | `true` | |
| `models` | list of text | `["yolo26n.pt"]` | At least one; names from `/api/models` |
| `labels` | list of text | `[]` | Empty keeps every label |
| `confidence` | number | `0.4` | 0 to 1 |
| `anpr` | true or false | `false` | Reads number plates |
| `max_fps` | number | `15` | Above 0, up to 60 |
| `analogue` | true or false | `false` | Corrects [analogue video](cameras.md#analogue-cameras) |

`status.state` is `connecting`, `online`, `error` or `disabled`. `message`
explains an error, without the address, as viewers see it too.

**Passwords are not returned.** They appear as `***`, and a URL with `***` as
its password is refused. This also covers options in the path or query named
`password`, `passwd`, `pass`, `pwd`, `pw` or `psw`. If a camera takes the
password in another place, administrators can see it. An unencoded `@` in a path
looks like the end of a login; write it as `%40`. Viewers get `null` instead of
the URL. To keep the stored URL, leave `url` out of the `PATCH`.

A `PATCH` that changes anything restarts the camera. `DELETE` returns 204, closes
its live connections, and keeps its events.

### Camera addresses

| Form | Meaning |
| --- | --- |
| `rtsp://user:password@host:port/path` | A stream; also `rtsps://`, which [checks the certificate only if you set it up](cameras.md#rtsp) |
| `onvif://user:password@host:port?profile=token` | A stream of an ONVIF device; without `profile` its first one |
| `v4l2:///dev/video0?input=0&standard=pal` | A capture card; `standard` is `pal` or `ntsc`, and both options may be left out |

Write special characters in user names, passwords and profiles in percent-encoded
form. An ONVIF address may have a path if the device service is not at
`/onvif/device_service`.

### Find cameras

`GET /api/onvif/devices` takes three seconds and returns what answered, at most
256 devices. Requests during a search share its result. The list is usually empty
[in Docker](cameras.md#search-from-docker).

```json
[{ "name": "Rear gate", "url": "onvif://192.168.1.31" }]
```

`POST /api/onvif/streams` with `{"url": "onvif://user:password@192.168.1.40"}`
returns the device and its streams. If that fails, the status is 422 and
`fields.url` says why.

```json
{
  "manufacturer": "Example",
  "model": "DVR-4",
  "streams": [
    {
      "profile": "ch1",
      "name": "Main stream",
      "source": "s1",
      "encoding": "H264",
      "width": 704,
      "height": 576
    }
  ]
}
```

`source` tells the cameras of a recorder apart. `encoding`, `width` and `height`
can be `null`.

`GET /api/capture-devices` returns a list of `name` and `url`, like the first
request.

## Models

`GET /api/models` returns the usable models and the labels each one knows:

```json
[{ "name": "yolo26n.pt", "labels": ["person", "bicycle"], "builtin": true }]
```

The label list is shortened here. The first request loads every model and can
take several seconds. Files that cannot be used are left out, and the log says
why.

## Alert rules

```shell
curl -X POST http://localhost:8080/api/rules \
  -H "Content-Type: application/json" \
  -d '{"name": "Known van", "plates": ["AB12*"], "cooldown_seconds": 300}'
```

| Field | Type | Default | Rules |
| --- | --- | --- | --- |
| `name` | text | required | 1 to 80 characters |
| `enabled` | true or false | `true` | |
| `camera_ids` | list of text | `[]` | Empty watches every camera |
| `labels` | list of text | `[]` | Empty matches any label |
| `plates` | list of text | `[]` | Patterns with `*` and `?`; empty needs no plate |
| `min_confidence` | number | `0.5` | 0 to 1 |
| `cooldown_seconds` | number | `30` | 0 to 86400 |

[When a rule fires](detection-and-alerts.md#when-a-rule-fires) explains the
behaviour. Camera IDs and labels are not checked, so a typing error gives a rule
that never fires.

## Users

See [Who has access](authentication.md#who-has-access).

```json
{
  "users": [
    {
      "role": "viewer",
      "id": "0c0e6a2f4d6b4b0f9d3f6a1c5f0e7b21",
      "email": "ada@example.com",
      "user_id": null,
      "name": null
    }
  ],
  "configured_admins": ["you@example.com"]
}
```

`POST` takes `role`, which is `viewer` unless you say `admin`, and either `email`
or `user_id`. It returns 201 and the user. `PATCH` changes only `role`. `user_id`
and `name` are filled in when someone added by email first signs in. For someone
added by `user_id`, `name` is filled in when they first sign in with a browser.

## Events

`GET /api/events` returns events in the [MQTT format](mqtt.md#event-format),
newest first.

| Parameter | Meaning |
| --- | --- |
| `camera_id` | Only this camera |
| `label` | Only this label, exactly |
| `plate` | Plates containing this text; ignores case, spaces and hyphens |
| `until` | Only events at or before this time, such as `2026-12-24T17:00:00Z`; needs a time zone |
| `limit` | Events per page, 1 to 200; the default is 50 |
| `cursor` | Continue after an earlier page |

```shell
curl "http://localhost:8080/api/events?label=car&limit=100"
```

```json
{ "events": [], "next_cursor": null }
```

To read on, repeat the request with `cursor` set to `next_cursor`, until that is
`null`. Events that arrive meanwhile do not shift the pages. Treat the cursor as
opaque text.

`GET /api/events/{id}/snapshot` returns the JPEG of the whole picture without
boxes. Draw them yourself from `detection.box`.

## Live pictures: `/ws/cameras/{id}`

The server sends one binary message for each analysed picture:

```text
┌──────────────────┬────────────────────┬──────────────┐
│ 4 bytes          │ N bytes            │ rest         │
│ N, big-endian    │ header, UTF-8 JSON │ JPEG picture │
└──────────────────┴────────────────────┴──────────────┘
```

```json
{
  "captured_at": "2026-12-24T18:26:59.343275Z",
  "width": 1280,
  "height": 818,
  "fps": 9.8,
  "inference_ms": 91.2,
  "detections": []
}
```

`detections` holds the same objects as `detection` in an event. `width` and
`height` are those of the JPEG, which is at most 1280 pixels wide and 2560 high.
`inference_ms` includes plate reading.

- A client that is slow to receive misses pictures; it does not fall behind.
- A camera that is disabled or failing sends nothing, and the connection stays
  open. Follow its state on `/ws/updates`.
- Close code 4404 means that the camera does not exist or has been deleted. Do
  not reconnect.
- Close code 4403 means that the user has no access, or no longer. Do not
  reconnect.
- Close code 4401 means that nobody is signed in, or that the session or access
  token has expired. Reconnect with a new token.
- Close code 1013 means that too many WebSockets are open: 200 of the same user,
  or 500 in total. Try again later.
- The server ignores what clients send. A message above 1 KiB closes the
  connection with code 1009.

This Python client needs `pip install tornado`, and an access token in
`WATCHDOG_TOKEN`:

```python
import asyncio
import json
import os
import struct
import sys

from tornado.httpclient import HTTPRequest
from tornado.websocket import websocket_connect

HEADERS = {"Authorization": f"Bearer {os.environ['WATCHDOG_TOKEN']}"}


async def main(camera_id):
    url = f"ws://localhost:8080/ws/cameras/{camera_id}"
    socket = await websocket_connect(HTTPRequest(url, headers=HEADERS))
    while (message := await socket.read_message()) is not None:
        (length,) = struct.unpack(">I", message[:4])
        header = json.loads(message[4 : 4 + length])
        jpeg = message[4 + length :]
        labels = [item["label"] for item in header["detections"]]
        print(header["captured_at"], len(jpeg), labels)
    print("Closed with code", socket.close_code)


asyncio.run(main(sys.argv[1]))
```

## Live updates: `/ws/updates`

The server sends JSON text messages of three kinds:

```json
{ "type": "event", "event": { "id": "6f15f9d927784909964c6410d3d60b50" } }
```

```json
{ "type": "camera", "status": { "camera_id": "8f72…", "state": "online", "message": null } }
```

```json
{ "type": "mqtt", "connected": true }
```

`event` is a complete event; it is shortened here. After connecting you receive
the state of every camera and of MQTT, but no past events. After a reconnect,
read `/api/events` to fill the gap. No message announces that a camera was
deleted or that its settings changed.

A client that falls more than 256 messages behind is disconnected with code 1008.
Codes 1009, 1013, 4401 and 4403 have the same meaning as for live pictures.

## Calls from web pages

Only pages served from the same address can use the WebSockets, and the API sends
no CORS headers. Another site cannot use Watchdog from a visitor's browser.
Software outside a browser is not affected.
