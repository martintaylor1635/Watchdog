# User guide

This guide covers the web app: adding cameras, watching them, and setting up
alerts. To install Watchdog, see [Deployment](deployment.md).

## Sign in

If your installation has a login, choose **Sign in** and use the account of your
organisation. You then return to the page you wanted. Your name and the
**Sign out** button are at the top right. When your session ends, video stops and
the login appears again.

## Start with one camera and one rule

1. Open the app and choose **Add camera**.
2. Give it a name and its RTSP URL, such as
   `rtsp://user:password@192.168.1.20:554/stream1`. The path after the port
   depends on the make of camera; its manual or web page shows it.
3. Save. The camera shows **Connecting**, then **Online**.
4. Open **Rules**, choose **New rule**, name it, and add the label `person`.

Walk in front of the camera. The event appears under **Events** and is sent to
the MQTT broker.

If the user name or password contains a character such as `@`, `/`, `:` or `#`,
write it in percent-encoded form in the URL. For example, `p@ss` becomes
`p%40ss`.

## Live view

![Live view with two cameras](images/live.png)

Every enabled camera has a tile with its name, frame rate and state. Each
detected object has a box, a label and the model's confidence. A yellow tag
shows a number plate. Click a tile for the large view.

The **Overlays** switch hides the boxes. Your browser remembers the choice, so a
wall monitor keeps it after a reload.

| State | Meaning |
| --- | --- |
| Connecting | Watchdog is loading the models or waiting for the first picture |
| Online | Pictures are arriving |
| Error | The tile says what is wrong; Watchdog keeps retrying lost connections |
| Disabled | The camera is switched off in its settings |

If pictures stop arriving, the last one turns grey and shows how old it is, so
a frozen picture never looks live. Video pauses while the browser tab is hidden
and resumes when you return. Detection and alerts continue meanwhile.

A camera that somebody else adds appears after you reload the page.

## Single camera

![A camera with a number plate and its recent events](images/camera.png)

**In view now** lists each object with its confidence and track number. An
object keeps its number while Watchdog can follow it. **Recent events** shows
the latest ten events from this camera.

## Events

![Event list](images/events.png)

An event is recorded when a detection matches a rule. The list is newest first
and updates by itself. Click an event for its picture with the object marked.

You can filter by camera, label, and part of a number plate. The filter is part
of the page address, so you can bookmark it. Plate filters ignore case, spaces
and hyphens.

Events and their pictures are deleted after 30 days, unless the
[retention setting](deployment.md#settings) says otherwise. Deleting a camera or
a rule keeps its events.

## Camera settings

| Setting | Default | What it does |
| --- | --- | --- |
| Name | | Shown on the video and included in alerts |
| RTSP URL | | Must start with `rtsp://` or `rtsps://` |
| Models | `yolo26n.pt` | Detection models to run; each extra model adds work |
| Labels to detect | all | Objects to keep; everything else is ignored |
| Minimum confidence | 40% | Detections below this are ignored |
| Max frames per second | 15 | Limits analysis, and with it the live view |
| Read number plates | off | Reads the plates of detected vehicles |
| Enabled | on | Switch off to stop the camera and keep its settings |

The app never shows a saved password; it displays `***`. Leave the URL alone to
keep the password. To change the URL, enter all of it, including the password.

Saving a change restarts that camera, which interrupts it for a few seconds.

## Alert rules

![Alert rules](images/rules.png)

A detection must meet every condition in a rule.

| Setting | Default | What it does |
| --- | --- | --- |
| Cameras | all | Cameras to watch; empty includes cameras you add later |
| Labels | any | Labels that raise the alert |
| Number plates | not required | Patterns, one of which the plate must match |
| Minimum confidence | 50% | Detections below this do not alert |
| Cooldown | 30 s | Quiet time for the same camera, label and plate |

Rule changes apply from the next picture.

### Plate patterns

| Pattern | Matches |
| --- | --- |
| `*` | Any plate that was read |
| `AB12CDE` | Exactly this plate |
| `AB12*` | Plates that start with AB12 |
| `AB1?CDE` | Any single character in place of `?` |

Case, spaces and hyphens do not matter: `ab12 cde` matches `AB12CDE`.

### When a rule fires

A rule fires **once for each object** Watchdog follows, however long it stays. A
second object of the same kind on the same camera has to wait for the cooldown.
If it is still in view when the cooldown ends, it alerts then.

Set the cooldown to 0 to hear about every object. Raise it for busy places.

[Detection and alerts](detection-and-alerts.md) explains how to tune this.

## The MQTT indicator

The cloud at the top right shows whether alerts reach the broker. **MQTT down**
means that alerts are being stored and will be sent when the broker returns.
**Offline** means that your browser has lost contact with Watchdog itself. On a
phone only the icon is shown.
