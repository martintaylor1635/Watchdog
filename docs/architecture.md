# Watchdog architecture

This page is for people who change the code. It describes the parts, how data
moves between them, and why they are built this way.

## Overview

```text
Camera: RTSP, ONVIF or capture card
     │
     ▼
┌─ app container, one process ──────────────────────────────┐
│                                                           │
│  Two threads per camera                                   │
│  ┌─────────┐  newest frame  ┌──────────────────────────┐  │
│  │ Capture │───────────────▶│ Analysis: YOLO, tracking,│  │
│  └─────────┘                │ plates, JPEG             │  │
│                             └────────────┬─────────────┘  │
│                                          │ frame and      │
│  Event loop, one thread                  ▼ detections     │
│  ┌────────────┐   ┌─────────────────────────┐             │
│  │ WebSockets │◀──│ Service and alert rules │             │
│  └─────┬──────┘   └────────────┬────────────┘             │
│        │                       ▼                          │
│        │                  ┌────────┐     ┌───────────┐    │
│        │                  │ SQLite │────▶│ Publisher │    │
│        │                  └────────┘     └─────┬─────┘    │
└────────┼───────────────────────────────────────┼──────────┘
         ▼                                       ▼
      Browser                               MQTT broker
```

## Modules

All of these are in `backend/src/watchdog_app`.

| Module | Responsibility |
| --- | --- |
| `domain.py` | Shared types: cameras, detections, rules, events, accounts |
| `ports.py` | Interfaces between the web layer and the vision layer |
| `config.py` | Settings from environment variables |
| `main.py` | Creates the parts, starts them, shuts them down |
| `service.py` | Cameras, rules and events, and who hears about them |
| `addresses.py` | The forms of camera addresses, and what they contain |
| `emails.py` | The one spelling in which email addresses are compared |
| `finder.py` | Finds cameras to add: ONVIF devices and capture cards |
| `inputs.py` | Checks the settings of cameras, rules and users that clients send |
| `alerts.py` | Decides which detections become events; does no input or output |
| `storage.py` | SQLite database and event pictures, and the limit on events |
| `mqtt.py` | Publishes events and resends unconfirmed ones |
| `messages.py` | Encodes WebSocket messages |
| `auth/` | Decides whose request it is, with one class per mechanism, and their role |
| `web/` | HTTP handlers, WebSockets and the built front-end |
| `onvif/` | ONVIF Profile S: search, login, streams |
| `vision/sources.py` | Opens a camera by the kind of its address |
| `vision/tls_relay.py` | Checks the certificates of `rtsps://` cameras |
| `vision/capture.py` | Reads frames, limits their size, reconnects, keeps the newest one |
| `vision/capture_card.py` | Lists and opens capture cards |
| `vision/analogue.py` | Corrects interlacing and shape of analogue video |
| `vision/models.py` | Finds model files and loads each once |
| `vision/detector.py` | YOLO and tracking |
| `vision/plates.py` | Number plate reading and voting |
| `vision/analyser.py` | Turns a frame into detections and a JPEG |
| `vision/runner.py` | Runs the threads of each camera |

Only `main.py` connects the web layer to the vision layer; everything else uses
the interfaces in `ports.py`. The tests therefore run without PyTorch, a GPU or a
camera.

In `frontend/src`, each folder is one area: `live`, `events`, `rules` and
`cameras` are the pages, `users` manages access, `session` is the login, `api`
holds the types and requests, `updates` the shared connection to `/ws/updates`,
`common` what several pages use, and `test` the helpers of the tests.
`AppShell.tsx` is the navigation and `theme.ts` the look.

### Live pictures in the browser

| File in `live` | Task |
| --- | --- |
| `socket.ts` | Keeps a WebSocket open and reconnects |
| `LatestFrameDecoder.ts` | Decodes the newest frame and skips those it has no time for |
| `SceneRenderer.ts`, `overlay.ts` | Draw the picture and its detections on a canvas |
| `useFrameStream.ts` | Connects these, and tells React a summary twice a second |
| `wallLayout.ts` | Chooses the columns that show all cameras at once |
| `camera/` | The single camera: zoom, gestures, full screen and controls |

Frames never pass through React, so a page does not render again for each one. A
tile out of view closes its socket and forgets its picture. When it returns it
waits for a new one, so **an old picture never looks live**.

## Threads

**The event loop owns all shared state**: the database connection, the rules, the
camera list and the client connections. Nothing else touches them, so they need
no locks.

Each camera has two threads:

- **Capture** decodes the stream without pause and overwrites one slot with the
  newest frame.
- **Analysis** takes the frame from that slot, detects, tracks, reads plates and
  encodes the JPEG.

The slot is why a slow model lowers the frame rate instead of adding delay.

If `WATCHDOG_RTSPS_CA_FILE` is set, each connection to an `rtsps://` camera has
one more thread, for the relay that checks the certificate. It runs an event loop
of its own, touches no shared state, and ends with the connection.

The vision threads hand results to the loop with `add_callback`. Paho, the MQTT
library, has one more thread, and its callbacks are handed over the same way.
Loading models for `/api/models` and looking for cameras to add run in an
executor.

Lists of events are the one exception to the loop's ownership of the database. A
search for a part of a plate can read every event, so one separate thread runs
these queries, each on a read-only connection of its own. Only a few may wait for
it, in total and per person.

Three rules keep this correct:

1. Ultralytics models are not thread-safe. Cameras share one instance of each
   model, and a lock lets one camera in at a time.
2. After `CameraManager.stop` returns, the stopped run calls no listener.
   A lock around every call guarantees it.
3. Results queued on the loop before the stop would still arrive. The service
   drops them until a callback queued after the stop has run.

## From frame to alert

1. `CameraManager` calls the service with an `AnalysedFrame`: the JPEG plus its
   detections.
2. `AlertEngine.evaluate` returns the matches. It uses the frame's capture time
   as its clock.
3. For each match, the service writes the picture, then the database row, tells
   the browsers, and gives the event to the publisher.
4. The service sends the frame to viewers that have received the previous one.

Track numbers come from one counter for all cameras and are not reused while the
process runs. The alert engine relies on this to remember which objects have
already alerted, also across a short loss of the connection. It forgets a track
that it has not seen for 60 seconds.

## Storage

The volume holds `watchdog.db` and `snapshots/<event id>.jpg`.

| Table | Contents |
| --- | --- |
| `cameras`, `rules`, `accounts` | ID and the object as JSON |
| `removals` | When someone's account was last deleted, by the provider's user ID |
| `events` | The event as JSON, the columns used for searching, and `published` |

Events do not reference cameras or rules with foreign keys, because they must
outlive them. They carry the names from the time of the event.

Removals are stored because an access token outlives a restart. An email address
in a login or token from before the removal gives no access, as the address may
belong to somebody else by now.

The picture is written before the row. A crash in between leaves a picture
without an event, which is deleted at the next start. Expired events are removed
at start and then every hour. So are the oldest events of a camera that has more
than `WATCHDOG_MAX_EVENTS_PER_DAY` for each day of the retention period. A camera
that is 100 events over loses them at once, when the next event is stored. The
limit is per camera, so that one that raises events without end cannot push out
those of the others.

`Storage` counts the events of each camera at start and keeps the counts in
memory. Code that adds or deletes events must keep them right.

## MQTT delivery

The `published` column is the queue:

1. An event is stored with `published = 0`.
2. If the broker is connected, the event is sent with QoS 1.
3. The broker's confirmation sets `published = 1`.
4. After each connect, events still at 0 are sent, except those that Paho already
   holds and resends itself.

At most 10,000 events wait for a confirmation at a time. Further ones stay at 0
until those are confirmed.

A crash between steps 2 and 3 sends the event again. That is why delivery is "at
least once".

## Failures

| Failure | Behaviour |
| --- | --- |
| Camera unreachable or stream lost | Error state, then retries after 1, 2, 4 … up to 30 s |
| Unexpected error in a camera thread | Logged with its traceback; the camera restarts after 10 s |
| Model missing or broken | That camera shows an error until it is changed, switched off and on, or the app restarts |
| Broker down or refusing the login | Events queue in SQLite; reconnects continue |
| Login provider down | Nobody can sign in; existing sessions go on |
| Slow live viewer | Skips frames |
| Slow updates client | Disconnected after 256 waiting messages |
| Shutdown | Cameras stop, `offline` is published, last confirmations are stored |

One camera's failure does not affect the others.

## Limits

No client or camera may use up the memory, threads or disk that the others need.
Apart from the limit on events, which is a setting, the limits are constants in
these modules:

| Module | What it limits |
| --- | --- |
| `web/app.py` | Open connections, the size of requests, and the time they take |
| `web/sockets.py` | Open WebSockets, in total and per user, and unsent updates |
| `web/api.py` | Waiting searches for events, in total and per user |
| `auth/login.py` | Unfinished logins, in total and per network address, and sessions per user |
| `vision/capture.py` | The size of pictures, and the memory FFmpeg may take at a time |
| `storage.py` | Events per camera |

WebSockets need their own limit, because Tornado no longer counts a connection
once it becomes one. FFmpeg needs one because it decodes a picture before OpenCV
tells its size. OpenCV cannot pass that limit on, so `limit_decoder_memory` sets it
directly in the FFmpeg library that comes with OpenCV for Linux.

## Decisions

**Pictures and boxes travel together as JPEG over a WebSocket.** Boxes always
match the picture, the browser does not have to support the camera's codec, and
there is no media server. The price is bandwidth, and a live view that is limited
to the analysed frame rate. WebRTC would use less bandwidth, but would need a
media server and a way to match boxes to frames.

**One process with SQLite.** An installation has few cameras and one machine, so
a database server and a job queue would add work without a benefit. The limit is
that Watchdog cannot be spread over several machines.

**Plates are read on the CPU.** The models are small, and this leaves GPU memory
to YOLO. Reading is limited to two vehicles per frame, and each vehicle to one
read every 0.3 s.

**Detection starts at a lower confidence than the camera's setting.** ByteTrack
uses weak detections to keep following an object. The camera's minimum is applied
to the tracked result.

**Full precision on the GPU.** Half precision produces invalid numbers on GTX 16
cards.

**The login is required and done elsewhere.** Watchdog stores no passwords of its
users; an OpenID Connect provider checks them. There is no way to switch the login
off, so nobody can do so by mistake. The Compose files publish the ports only on
the local machine, as HTTPS belongs in the reverse proxy.

**A relay checks the certificates of `rtsps://` cameras.** FFmpeg offers no way to
do it for RTSP. `vision/tls_relay.py` makes the encrypted connection instead, and
FFmpeg reads from it on this machine. This happens only if
`WATCHDOG_RTSPS_CA_FILE` names the certificates to trust, because most cameras
make their own. Otherwise FFmpeg connects by itself and nobody checks them.

**Sessions are in memory.** That needs no storage or clean-up and lets sign-out
take effect at once, also for open WebSockets. The price is that a restart ends
every session.

**The provider identifies people, Watchdog gives them a role.** Administrators add
people in the app, which works the same with every provider and needs no groups
or claims set up there. The first administrators come from the environment, so
that a mistake in the app cannot lock everyone out.

**Sockets check the session and the role before each message.** Either can end
while a socket is open. The check compares times and searches a short list in
memory, so it costs next to nothing per frame. A socket without a session is
accepted and then closed with code 4401, because browsers do not tell a page why
a handshake failed.
