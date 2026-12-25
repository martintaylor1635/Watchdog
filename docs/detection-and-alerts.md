# Object detection, number plate recognition and alerts

This page explains how a camera's picture becomes an alert, and which setting to change
when you get too many or too few.

## The path of a frame

1. Watchdog takes the camera's newest picture, at most **Max frames per second**
   times a second.
2. Each of the camera's models detects objects.
3. **Labels to detect** removes the kinds of objects you do not want.
4. A tracker links objects to those in earlier pictures and gives each a number.
5. **Minimum confidence** of the camera removes uncertain objects.
6. If plate reading is on, the remaining vehicles are searched for plates.
7. The result is shown live and compared with every alert rule.

What the camera's settings remove never reaches a rule. A rule for `person` at
30% has no effect below 40% on a camera whose own minimum is 40%.

## YOLO models

The built-in model, `yolo26n.pt`, knows the 80 everyday objects of the
[COCO dataset](https://docs.ultralytics.com/datasets/detect/coco), such as
person, bicycle, car, dog and backpack. It is the smallest and fastest of its
family. Larger ones, such as `yolo26s.pt` and `yolo26m.pt`, find more small and
distant objects and take longer.

To add a model, put its `.pt` or `.onnx` file in the
[`models`](../models/README.md) folder and reload the page. Only models that
detect boxes work; segmentation, pose and classification models do not appear.

A camera can run several models, for example the built-in one for people and your
own for parcels. Each runs on every frame, and each tracks its own objects. If
two models both know `person`, one person gets two boxes and can raise two
alerts.

After replacing a model file with another of the same name, restart the app;
loaded models stay in memory.

## Object tracking

Watchdog uses ByteTrack. It links boxes by position and movement, not by
appearance. As a result:

- An object must be detected in two pictures in a row before it counts.
- An object that is hidden briefly keeps its number. After about 30 analysed
  pictures, which is 2 seconds at 15 frames per second, it gets a new one.
- Somebody who leaves and returns is a new object.
- At very low frame rates, fast objects move too far between pictures and get new
  numbers.

## Number plate recognition (ANPR)

ANPR is also called ALPR or licence plate recognition. Reading happens in two
steps: one model finds the plate inside a vehicle's box, and another reads its
characters. A plate is reported only after **two reads agree**. After three
matching reads Watchdog stops reading that vehicle, which keeps the cost low.

If no vehicle is in view, Watchdog searches the whole picture once a second. This
covers cameras so close that only the plate is visible. Such a plate appears with
the label `license_plate`; the event list calls it **Number plate**.

For good results:

- Point the camera so that plates are sharp and large. If you cannot read the
  plate in the live picture, Watchdog cannot either.
- Use the camera's full-resolution stream; the plate is cut from the original
  picture.
- Shorten the exposure time to avoid blur at night.
- Keep `car` and the other vehicle labels in **Labels to detect**, if you use it.
  Vehicles that are filtered out are not searched. For close-up cameras add
  `license_plate`.

If your own model uses other names for vehicles, add them to
[`WATCHDOG_VEHICLE_LABELS`](deployment.md#less-common-settings).

## When a rule fires

A detection matches a rule if the camera, label, confidence and plate all fit. A
matching detection then raises an event unless:

- the rule has already fired for this tracked object, or
- the rule fired for the same camera, label and plate within the cooldown.

A match that the cooldown suppresses does not count as fired. If the object is
still there when the cooldown ends, it alerts then.

This example uses a rule for `person` with a 30-second cooldown:

| Time | What happens | Result |
| --- | --- | --- |
| 0 s | Person 1 appears | Alert |
| 10 s | Person 2 appears, person 1 stays | Nothing: cooldown |
| 30 s | Both are still there | Alert for person 2 |
| 60 s | Both are still there | Nothing: both have alerted |

Three details are easy to miss:

- **Each plate has its own cooldown.** Two different cars alert right after each
  other.
- **A rule without a plate pattern often fires before the plate is read**, so the
  event's plate is empty. Use the pattern `*` when you need the plate.
- **Plates without a vehicle have no track number**, so only the cooldown limits
  them. A plate parked in front of a close-up camera alerts again each time the
  cooldown ends.

Patterns support `*` and `?`. Character ranges such as `[A-Z]` do not work,
because hyphens are removed first.

Tracks and cooldowns are kept in memory. After the app restarts, objects in view
count as new and alert again.

## Reduce false and missed alerts

| Problem | Try |
| --- | --- |
| Alerts for things that are not there | Raise the rule's minimum confidence, then the camera's |
| Real objects are missed | Lower the camera's minimum confidence, or use a larger model |
| Repeated alerts for one object | Raise the cooldown; check whether its track number keeps changing |
| Too many alerts in a busy place | Raise the cooldown, or limit the rule to some cameras |
| Fast objects are missed | Raise **Max frames per second** if the hardware keeps up |
| Plates are missing or wrong | Improve the picture first; see above |

Watchdog recognises kinds of objects, not people. It cannot tell who somebody is
or what they intend.
