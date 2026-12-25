# MQTT events for Home Assistant and other software

Watchdog publishes one MQTT message for each alert, such as a detected person or
a number plate. This page is for people who connect other software to it.

## Topics

| Topic | Retained | Content |
| --- | --- | --- |
| `watchdog/events/<camera id>/<label>` | no | One event as JSON |
| `watchdog/status` | yes | `online` or `offline` |

All messages use QoS 1. The first part of the topic can be
[changed](deployment.md#less-common-settings). In the label, every character
other than `A` to `Z`, `a` to `z`, digits, `_` and `-` becomes `_`, so
`traffic light` is published under `traffic_light`. The JSON keeps the original
label.

Useful subscriptions:

| Filter | Receives |
| --- | --- |
| `watchdog/events/#` | Every event |
| `watchdog/events/+/person` | People on any camera |
| `watchdog/events/<camera id>/#` | Everything from one camera |

The camera ID stays the same when you rename a camera. `GET /api/cameras` lists
the IDs.

Watch the messages from the bundled broker with:

```shell
docker compose exec mqtt mosquitto_sub -v -t "watchdog/#"
```

## Event format

```json
{
  "id": "6f15f9d927784909964c6410d3d60b50",
  "occurred_at": "2026-12-24T18:26:59.343275Z",
  "rule_id": "74aa2d97b03840bfacfcb7113833cb2f",
  "rule_name": "Any number plate",
  "camera_id": "8f727a9c09804bb7b51e9ca4d288c5a1",
  "camera_name": "Demo gate",
  "detection": {
    "label": "car",
    "confidence": 0.7390177845954895,
    "box": { "x1": 0.082, "y1": 0.131, "x2": 0.875, "y2": 0.818 },
    "model": "yolo26n.pt",
    "track_id": 4,
    "plate": "5AU5341",
    "plate_box": { "x1": 0.591, "y1": 0.568, "x2": 0.748, "y2": 0.637 }
  }
}
```

| Field | Meaning |
| --- | --- |
| `id` | Unique ID of the event; use it to ignore duplicates |
| `occurred_at` | When the picture was received, in UTC |
| `rule_name`, `camera_name` | Names at the time of the event |
| `detection.label` | What was recognised; `license_plate` for a [plate without a vehicle](detection-and-alerts.md#number-plate-recognition-anpr) |
| `detection.confidence` | 0 to 1 |
| `detection.box` | Corners as fractions of the picture; `x1`, `y1` is top left |
| `detection.model` | Model that found the object or the plate |
| `detection.track_id` | Number of the tracked object, or `null` |
| `detection.plate` | Upper-case letters and digits, or `null` |
| `detection.plate_box` | Where the plate was, if it was located in this picture, or `null` |

If two rules match the same detection, each publishes its own event.

The message does not contain the picture. Get it from the web app at
`/api/events/<id>/snapshot`, with an
[access token](authentication.md#programs-that-use-the-api).

## Delivery

Watchdog stores each event before it publishes it, and marks it as sent when the
broker confirms it. Events raised while the broker is down, or not yet confirmed
when Watchdog restarts, are sent later in their original order.

This has two consequences for subscribers:

- **An event can arrive twice.** Ignore an `id` you have already handled.
- **An event can arrive late.** Compare `occurred_at` with the current time
  before you sound an alarm.

An event that Watchdog deletes before it could send it, because it is too old or
the camera has [too many](deployment.md#disk-space-for-events), may never arrive.

All this covers the way from Watchdog to the broker. For the broker to keep
messages while your subscriber is away, connect with a fixed client ID, without a
clean session, and subscribe with QoS 1.

`watchdog/status` becomes `offline` when Watchdog stops. If it crashes or loses
its connection, the broker sets it within about 45 seconds.

## Home Assistant

There is no Watchdog integration for Home Assistant, but its
[MQTT integration](https://www.home-assistant.io/integrations/mqtt/) can receive
the events. Both have to use the same broker: either point Watchdog at
[the one Home Assistant uses](deployment.md#use-your-own-broker), or
[open the bundled one](deployment.md#open-the-bundled-broker).

This automation shows a notification in Home Assistant when an alert rule finds a
person:

```yaml
alias: Watchdog saw a person
triggers:
  - trigger: mqtt
    topic: watchdog/events/+/person
actions:
  - action: persistent_notification.create
    data:
      title: "{{ trigger.payload_json.rule_name }}"
      message: "Person at {{ trigger.payload_json.camera_name }}"
```

For number plates, listen to `watchdog/events/#` and use
`trigger.payload_json.detection.plate`. It is `null` if no plate was read.

## Example subscriber

This needs Python and `pip install paho-mqtt`. It keeps its place on the broker
while it is stopped, skips duplicates, and downloads the picture of each event.
Set `WATCHDOG_TOKEN` to an access token of a program that has access. Tokens
expire, so a program that runs for long has to fetch new ones.

```python
import json
import os
import re
from pathlib import Path
from urllib.request import Request, urlopen

from paho.mqtt.client import Client
from paho.mqtt.enums import CallbackAPIVersion

WATCHDOG = "http://localhost:8080"
HEADERS = {"Authorization": f"Bearer {os.environ['WATCHDOG_TOKEN']}"}
seen = set()


def on_connect(client, userdata, flags, reason, properties):
    client.subscribe("watchdog/events/#", qos=1)


def on_message(client, userdata, message):
    event = json.loads(message.payload)
    # The ID becomes a file name, and others may publish on the broker too.
    if event["id"] in seen or not re.fullmatch("[0-9a-f]{32}", event["id"]):
        return
    seen.add(event["id"])
    detection = event["detection"]
    print(event["camera_name"], detection["label"], detection["plate"])
    url = f"{WATCHDOG}/api/events/{event['id']}/snapshot"
    with urlopen(Request(url, headers=HEADERS)) as picture:
        Path(f"{event['id']}.jpg").write_bytes(picture.read())


client = Client(
    CallbackAPIVersion.VERSION2,
    client_id="alert-printer",
    clean_session=False,
)
client.on_connect = on_connect
client.on_message = on_message
client.connect("localhost", 1883)  # Encrypted: call tls_set() before.
client.loop_forever()
```
