# Use cases: gate opening by number plate, weapon detection and more

Examples of what you can do with Watchdog and the cameras you have. Watchdog
detects, and sends an [MQTT event](mqtt.md). Other software, such as Home
Assistant, does what should happen next.

| You want to | Labels or plates in the rule | Model |
| --- | --- | --- |
| [Open a gate for known cars](#open-a-gate-when-a-number-plate-is-read) | Your number plates | Built-in |
| [Spot guns and other weapons](#detect-guns-and-other-weapons) | Such as `gun` | Your own |
| [Hear about people where nobody should be](#detect-people-out-of-hours) | `person` | Built-in |
| [Log vehicles that come and go](#log-vehicles-and-number-plates) | Plate pattern `*` | Built-in |
| [Notice animals](#detect-animals) | Such as `dog`, `horse` or `bird` | Built-in |
| [Find parcels, forklifts and other objects](#detect-your-own-kinds-of-objects) | The labels of your model | Your own |

## Open a gate when a number plate is read

Watchdog reads the plate, and Home Assistant opens the gate or barrier.

1. Point a camera at the place where cars stop, and switch on **Read number
   plates (ANPR)** for it. See how to get
   [good results](detection-and-alerts.md#number-plate-recognition-anpr).
2. Add an alert rule named `Open the gate` for this camera only. Enter each
   permitted plate in full under **Number plates**, such as `AB12CDE`.
   [Patterns](user-guide.md#plate-patterns) with `*` or `?` let in more cars than
   you may expect.
3. [Connect Home Assistant](mqtt.md#home-assistant), and add this automation with
   the name of your own gate:

```yaml
alias: Open the gate for known number plates
triggers:
  - trigger: mqtt
    topic: watchdog/events/#
conditions:
  - "{{ trigger.payload_json.rule_name == 'Open the gate' }}"
  - >-
    {{ now() - as_datetime(trigger.payload_json.occurred_at)
       < timedelta(seconds=30) }}
actions:
  - action: cover.open_cover
    target:
      entity_id: cover.gate
```

The second condition matters: after a broken connection, events
[arrive late](mqtt.md#delivery), and the gate would open when nobody is there. It
needs correct clocks on both machines.

**A number plate is not a key.** Anyone can copy one or hold up a picture of it,
and a plate can be misread. Use this for convenience, and keep a lock or a second
check on anything that must stay closed. Also:

- [protect the MQTT broker](deployment.md#open-the-bundled-broker) with a
  password, because anyone who can publish on it can open the gate;
- keep the gate's own safety devices, such as light barriers. Watchdog does not
  check whether the way is clear;
- have another way to open the gate when a plate is not read.

## Detect guns and other weapons

Watchdog can alert when a camera sees an object that looks like a gun. **The
built-in model does not know guns**, so you need a YOLO model trained to detect
them. Of similar objects it knows only `knife` and `baseball bat`, and was not
made to find them on security cameras.

1. Train a model or find one whose licence suits you, and put it in the
   [`models`](../models/README.md) folder. Only use files you trust.
2. Select it for the camera, next to the built-in model.
3. Add an alert rule for its label, such as `gun`.
4. Test it with your own cameras, light and distances before you rely on it.

The alert says that the object is in view, not who holds it or why. Watchdog does
not link a weapon to a person, and cannot judge what somebody intends.

**Do not use it as your only protection.** Small, distant or hidden weapons are
missed, and phones, tools and toys can be mistaken for them. Let a person look at
the picture of the event before anyone acts on it, and do not alert the police
automatically.

## Detect people out of hours

Add a rule for `person` on the cameras of a yard, shop or building site. Watchdog
has no timetable for rules, so let the receiving software decide when an alert
matters. In Home Assistant, add this to the
[example automation](mqtt.md#home-assistant):

```yaml
conditions:
  - condition: time
    after: "22:00:00"
    before: "06:00:00"
```

## Log vehicles and number plates

Add a rule with the plate pattern `*`. Every plate that is read becomes an event
with its time and picture, and you can
[search for part of a plate](user-guide.md#filter). Events are deleted after 30
days unless you [change that](deployment.md#settings).

## Detect animals

The built-in model knows birds, cats, dogs, horses, sheep, cows, elephants, bears,
zebras and giraffes. Use a rule to hear about a dog at the door or a horse
outside its field. Other animals, such as foxes, need your own model.

## Detect your own kinds of objects

With a [custom YOLO model](../models/README.md) Watchdog can look for parcels at
the door, forklifts in a warehouse or anything else that you have pictures of to
train with. One camera can run it together with the built-in model.

## Before you start

Cameras, and above all number plate recognition, are regulated in many countries.
Check what applies to you, tell people that they are being filmed, and keep events
no longer than you need. The
[security and privacy checklist](deployment.md#security-and-privacy-checklist)
helps with the settings.
