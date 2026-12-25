# Watchdog user guide

This guide covers the web app: adding security cameras, watching them live in the
browser, and setting up alerts for people, vehicles and number plates. To install
Watchdog, see [Deployment](deployment.md).

- [Find your way around](#find-your-way-around)
- [Sign in](#sign-in)
- [Start with one camera and one rule](#start-with-one-camera-and-one-rule)
- [Live view](#live-view)
- [Single camera](#single-camera)
- [Events](#events)
- [Cameras](#cameras)
- [Alert rules](#alert-rules)
- [Users](#users)
- [The MQTT indicator](#the-mqtt-indicator)
- [Keyboard and touch](#keyboard-and-touch)

## Find your way around

The app has up to five pages. On a phone or an upright tablet you switch between
them at the bottom of the screen, elsewhere on the left.

| Page | What you do there |
| --- | --- |
| Live | Watch all cameras, and open one of them large |
| Events | Look back at what raised an alert |
| Rules | Decide what raises an alert |
| Cameras | Add, change, switch off and delete cameras |
| Users | Choose who has access |

The last three are only for [administrators](#users).

Everything works on phones, tablets and computers. The app has a light look only,
whatever your device is set to.

| Sign in | First start |
| --- | --- |
| <img src="images/sign-in-phone.jpeg" alt="The sign-in page on a phone" width="240"> | <img src="images/start-phone.jpeg" alt="The app on a phone before the first camera is added" width="240"> |

## Sign in

![The sign-in page](images/sign-in.jpeg)

Choose **Sign in** and use the account of your organisation. You then return to
the page you wanted. The **Sign out** button is at the bottom left, or at the top
right on a phone or an upright tablet. When your session ends, video stops and
the login appears again.

If the app says that you have no access yet, send the user ID it shows to an
administrator. Choose **Check again** once they have added you. If you had access
before and were deleted, choose **Sign out** instead, and sign in again.

## Start with one camera and one rule

![The live view before the first camera is added](images/start.jpeg)

1. Open the app and choose **Add camera**.
2. Give it a name and connect it. For most network cameras, enter the address,
   user name and password under **ONVIF**, then choose **Connect and list
   streams**. [Connect cameras](cameras.md) explains this and the other ways,
   also for analogue cameras.
3. Save. The camera shows **Connecting**, then **Online**.
4. Open **Rules**, choose **New rule** (**New** on a phone after the first one),
   name it, and add the label `person`.

Walk in front of the camera. The event appears under **Events** and is sent to
the MQTT broker.

## Live view

![Live view with four cameras and their detected objects](images/live.jpeg)

Every enabled camera has a tile with its name and frame rate. The dot is green
while its picture is live. If a camera is not online, the top of the page says
how many are, such as **5/7 online**, or just **5/7** on a phone. Select a tile
for the large view.

Each detected object has a box, a label and, on larger pictures, the model's
confidence. A yellow tag shows a number plate. The **Detection boxes** button
hides all of this. Your browser remembers the choice, so a wall monitor keeps it
after a reload.

On a computer or tablet, the tiles are sized so that all cameras fit in the
window, unless that would make them too small.

<img src="images/live-tablet.jpeg" alt="The live view on an upright tablet" width="400">

**Full screen** shows nothing but the cameras, for example on a wall monitor.
Leave it with the button in the corner or the Escape key.

![Live view of the security cameras in full screen](images/live-full-screen.jpeg)

On a phone the pictures fill the width. **Two cameras per row** gives an overview,
and your browser remembers that choice too.

| One per row | Two per row |
| --- | --- |
| <img src="images/live-phone.jpeg" alt="One camera per row" width="240"> | <img src="images/live-two-per-row-phone.jpeg" alt="Two cameras per row" width="240"> |

### When a camera is not live

![A live view in which one camera has an error and one is connecting](images/live-states.jpeg)

| State | Meaning |
| --- | --- |
| Connecting | Watchdog is loading the models or waiting for the first picture |
| Online | Pictures are arriving |
| Error | The tile, or the large view if it is small, says what is wrong; Watchdog keeps retrying lost connections |
| Disabled | The camera is switched off, so the live view leaves it out |

If pictures stop arriving, the last one turns grey and shows how old it is, so
a frozen picture never looks live.

### Saving data, and keeping the screen on

To save data and battery, video pauses while the browser tab is hidden or a tile
is scrolled out of view, and resumes when you return. Detection and alerts
continue meanwhile.

The screen of your phone or tablet stays on while you watch. Browsers allow this
only over HTTPS, or on the machine that runs Watchdog.

A camera that somebody else adds appears after you reload the page.

## Single camera

![A live camera with detected cars, a recognised number plate and recent events](images/camera.jpeg)

The strip of names switches to another camera, and so do the arrow keys and, on a
touch screen, a swipe across the picture. A coloured dot marks a camera that is
not online. On a phone the picture stays in view while you scroll.

| Picture and details | Zoomed in | Something is wrong |
| --- | --- | --- |
| <img src="images/camera-phone.jpeg" alt="Live camera with detected cars on a phone" width="240"> | <img src="images/camera-zoomed-phone.jpeg" alt="Live picture zoomed in on a recognised number plate" width="240"> | <img src="images/camera-error-phone.jpeg" alt="A camera that cannot be reached" width="240"> |

Turn the phone sideways to give the picture the whole height. Scroll down for the
details.

![A camera on a phone held sideways](images/camera-sideways-phone.jpeg)

### Zoom

To look closer, pinch or double-tap the picture, or hold Ctrl and turn the mouse
wheel. In full screen the wheel is enough. Drag to move around; the button that
shows the magnification resets it.

### Full screen

![One camera in full screen](images/camera-full-screen.jpeg)

**Full screen**, or the `f` key, leaves only the picture. The controls fade after
a few seconds; tap or move the mouse to bring them back. On an iPhone the browser
does not allow real full screen, so the picture fills the page instead.

### In view now and recent events

**In view now** lists each object with its confidence and track number. An
object keeps its number while Watchdog can follow it. **Recent events** shows
the latest ten events from this camera.

## Events

![Detection events grouped by day](images/events.jpeg)

An event is recorded when a detection matches a rule. Events are grouped by day,
newest first, and new ones appear by themselves. If you have scrolled down, they
wait behind a button at the top so that the list does not move.

### Look at one event

![An event with its picture, plate, time and rule](images/event.jpeg)

Select an event for its picture with the object marked. Go to the next one with
**Newer** and **Older**, the arrow keys, or a swipe. A button there opens the live
picture of the camera.

| The list | One event |
| --- | --- |
| <img src="images/events-phone.jpeg" alt="Detection events on a phone" width="240"> | <img src="images/event-phone.jpeg" alt="One detection event on a phone" width="240"> |

### Filter

![Events filtered by camera and part of a number plate](images/events-filtered.jpeg)

You can filter by camera, label, and part of a number plate. The filter is part
of the page address, so you can bookmark it. Plate filters ignore case, spaces
and hyphens. The cross in a filter clears it.

### How long events are kept

Events and their pictures are deleted after 30 days, unless the
[retention setting](deployment.md#settings) says otherwise. A camera with a very
large number of events [loses its oldest ones sooner](deployment.md#disk-space-for-events).
Deleting a camera or a rule keeps its events.

## Cameras

![The list of cameras](images/cameras.jpeg)

The switch in the list turns a camera on or off. On a phone, the menu next to it
has **Edit** and **Delete**.

| The list | Edit or delete | Add a camera |
| --- | --- | --- |
| <img src="images/cameras-phone.jpeg" alt="The cameras on a phone" width="240"> | <img src="images/camera-menu-phone.jpeg" alt="The menu of a camera" width="240"> | <img src="images/camera-form-phone.jpeg" alt="The form for a new camera on a phone" width="240"> |

Deleting asks first. Events that the camera recorded are kept.

![The question before a camera is deleted](images/camera-delete.jpeg)

### Camera settings

![The settings of a camera](images/camera-form.jpeg)

Closing a form with unsaved changes asks first. On a phone, the Back gesture does
not ask, and the changes are lost.

| Setting | Default | What it does |
| --- | --- | --- |
| Name | | Shown on the video and included in alerts |
| Address | | How to reach the camera; see [Connect cameras](cameras.md) |
| Analogue picture | off; on for capture cards | Corrects [analogue video](cameras.md#analogue-cameras) |
| Models | `yolo26n.pt` | Detection models to run; each extra model adds work |
| Labels to detect | all | Objects to keep; everything else is ignored |
| Minimum confidence | 40% | Detections below this are ignored |
| Max frames per second | 15 | Limits analysis, and with it the live view |
| Read number plates (ANPR) | off | Reads the plates of detected vehicles |
| Enabled | on | Switch off to stop the camera and keep its settings |

The app never shows a saved password; it displays `***`. Leave the address
alone to keep the password. To change it, enter all of it, including the password.
The address of an ONVIF camera has the form
`onvif://user:password@192.168.1.20?profile=stream`.

Saving a change restarts that camera, which interrupts it for a few seconds.

## Alert rules

![Object detection alert rules](images/rules.jpeg)

Each rule is described in a sentence, and the switch next to it turns it on or
off.

<img src="images/rules-phone.jpeg" alt="Alert rules on a phone" width="240">

### Rule settings

![The settings of an alert rule](images/rule-form.jpeg)

A detection must meet every condition in a rule.

| Setting | Default | What it does |
| --- | --- | --- |
| Cameras | all | Cameras to watch; empty includes cameras you add later |
| Labels | any | Labels that raise the alert |
| Number plates | not required | Patterns, one of which the plate must match |
| Minimum confidence | 50% | Detections below this do not alert |
| Cooldown in seconds | 30 | Quiet time for the same camera, label and plate |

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

## Users

![The users who have access](images/users.jpeg)

Only administrators see this page. Choose **Add user**, enter the email address
of the person's account at your login provider, and choose a role:

| Role | What they can do |
| --- | --- |
| Viewer | Watch every camera, and look back at events |
| Administrator | Everything, also change cameras, rules and users |

<img src="images/users-phone.jpeg" alt="Users on a phone" width="240">

Watchdog sends no invitation; tell them to sign in. If their address is not
accepted, add them by the user ID that the app shows them.

Some login providers let people choose their own name. Watchdog therefore puts the
email address or user ID before the name when you change or delete a user; check
that one.

You can change the role or delete the user at any time. Both apply at once, also
where they are signed in now. Somebody whom you delete and add again by email has
to sign out and sign in again. The administrators under the list come from the
server's settings and cannot be changed here.

## The MQTT indicator

The cloud at the bottom left, or at the top right on a phone or an upright
tablet, shows whether alerts reach the broker. **MQTT down** means that alerts are
being stored and will be sent when the broker returns. **Offline** means that your
browser has lost contact with Watchdog itself. Phones and upright tablets show
only the icon: a crossed-out cloud, as in [Two per row](#live-view), or a broken
link.

## Keyboard and touch

| Where | Keys and mouse | Touch | Effect |
| --- | --- | --- | --- |
| Single camera | Left and right arrow | Swipe | Previous or next camera |
| Single camera | `f` | **Full screen** button | Full screen on and off |
| Single camera | Ctrl and wheel; in full screen, the wheel | Pinch | Zoom |
| Single camera | Double-click | Double tap | Zoom in, or back out |
| Single camera, zoomed | Drag | Drag | Move around the picture |
| Full screen | Escape | Button in the corner | Leave full screen |
| An event | Left and right arrow | Swipe | Newer or older event |
| An event | Escape | Back | Close it |
