# Troubleshooting cameras, GPU, MQTT and login

Find out why a camera does not connect, a GPU is not used, alerts do not arrive or
signing in fails. Start with these three commands:

```shell
docker compose ps
docker compose logs --tail 100 app
curl http://localhost:8080/api/health
```

The app should be `healthy`, and the last command should answer with
`"mqtt_connected": true`.

## Cameras

### "Cannot connect to the camera"

Watchdog could not open the stream. Try the same URL in
[VLC](https://www.videolan.org/) under **Media > Open Network Stream**.

- **It fails in VLC too:** check the address, path, user name and password, and
  that RTSP is switched on in the camera. Write special characters in the
  password in [percent-encoded form](cameras.md#rtsp).
- **It works in VLC:** the container may not reach the camera. Do not use
  `localhost` in the URL; inside the container that is the container itself. Use
  the camera's IP address. Names ending in `.local` usually do not work in
  containers.
- **It works sometimes:** many cameras allow only a few connections. Close other
  viewers.

Watchdog uses RTSP over TCP. A camera that offers only UDP does not work.

### "The device refused the user name and password"

Many cameras do not accept their normal login for ONVIF. Create an ONVIF user on
the camera's web page. After several wrong attempts some devices refuse every
login for a while; switch the camera off in Watchdog until that is over.

### "Cannot connect to the device"

This is about ONVIF.

Switch ONVIF on in the device, and check whether it has a port of its own, such
as 8000 or 8899. Enter it after the address, as in `192.168.1.20:8000`.

If the message starts with "Cannot connect to **the camera**", ONVIF works,
but the stream does not open. The device's RTSP port, usually 554, may be
blocked.

### "Its certificate is not accepted" or "is for another address"

You told Watchdog to [check the certificates](cameras.md#rtsp) of `rtsps://`
cameras, and this one fails. The message says why:

- `self-signed certificate` or `unable to get local issuer certificate`: add the
  camera's certificate, or that of the authority that signed it, to the file that
  `WATCHDOG_RTSPS_CA_FILE` names, then restart the app. If the camera's
  certificate is there already, somebody may be posing as the camera.
- `is for another address`: enter the camera under the name or IP address in its
  certificate, or give it a certificate for the address you use.
- `certificate has expired`: renew it in the camera, and check the clock of the
  machine that runs Watchdog.

"Cannot make an encrypted connection to the camera" means that the camera does not
answer, or not with encryption. Check the address and the port, which is 322 if
you enter none. The log says more.

### "Search the network" finds nothing

The search [needs an extra file in Docker](cameras.md#search-from-docker) and
reaches only the machine's own network. You can always enter the address.

### A capture card is missing, or Watchdog may not use it

Check that it is there with `ls -l /dev/video*`, that the app was started with
`compose.capture.yaml`, and that `WATCHDOG_VIDEO_GROUP` is the number that
`stat -c %g /dev/video0` prints. See [Capture card](cameras.md#capture-card).
"Another camera or program may be using it" means that the card is busy.

### An analogue picture is black, blue, rolling or without colour

- **Black or blue:** the card gets no signal. Check the cable, the camera's power
  and the **Input**.
- **Rolling, torn or without colour:** change the **Television standard**.
- **Comb-like edges, or people look too wide:** switch on **Analogue picture**.

### "Lost the stream from the camera"

The camera closed the connection or sent nothing for several seconds. Watchdog
reconnects by itself. If it happens often, check the network and the camera's
Wi-Fi signal.

### "Model … was not found" or "cannot be loaded"

The file is missing from `models`, has another name, or is damaged, or the GPU is
full. The log says more. Correct the cause, then switch the camera off and on
under **Cameras**. This error does not go away by itself.

### "Unexpected … while processing video"

This is a fault in Watchdog or its libraries. The log contains the details. If
it mentions `OutOfMemoryError`, the GPU is full: use a smaller model or fewer
different models, or close other programs that use the GPU. The camera restarts
after 10 seconds.

### The frame rate is lower than the setting

The hardware is at its limit, or the camera sends fewer frames. The page of a
single camera shows both figures next to **In view now**: the frame rate and the
time needed for each detection. See
[Capacity](deployment.md#capacity).

## GPU

### The container does not start, or CUDA is not available

Check that Docker can use the card at all:

```shell
docker run --rm --gpus all ubuntu nvidia-smi
```

If this fails, update the NVIDIA driver, and on Linux install the NVIDIA
Container Toolkit. If it works, make sure that you started Watchdog with
`compose.gpu.yaml`. `docker compose ps` should show the image `watchdog-app:gpu`.

### The GPU is hardly used

Models in ONNX format always run on the CPU. Use the `.pt` file. Plate reading
also runs on the CPU.

## Alerts

### No events appear

Check in this order:

1. Does the live view show a box around the object? If there are no boxes at all,
   switch on **Detection boxes** at the top. If only this one is missing, look at
   the camera's labels and minimum confidence.
2. Is the rule enabled, and does it include this camera and exactly this label?
3. Is the confidence above the rule's minimum? Open the camera and look under
   **In view now**; small tiles leave it out.
4. Has the object already alerted, or is the cooldown running? See
   [When a rule fires](detection-and-alerts.md#when-a-rule-fires).

### Events appear in the app but not in MQTT

Look at the MQTT indicator. If it says **MQTT down**, the log shows the reason:

- `broker unreachable`: the host or port is wrong, or the broker is not running.
  With `WATCHDOG_MQTT_TLS=true`, the port may be the one without encryption.
- `broker refused connection`: the user name or password is wrong.
- `certificate not accepted`: the certificate has expired, is for another name, or
  is signed by an authority that Watchdog [does not know](deployment.md#use-your-own-broker).
- `no encrypted connection`: the port is probably the one without encryption.

If the log says nothing but **MQTT down** stays, the broker may expect
`WATCHDOG_MQTT_TLS=true`.

Events wait and are sent when the connection works. If the indicator is fine,
check that your subscriber uses the same broker and the right
[topic](mqtt.md#topics).

### An event has no plate

The rule fired before the plate was read. Use the plate pattern `*` in the rule.

### Many alerts for the same parked car

Its track number probably changes, because something keeps hiding it or detection
is unsteady. Raise the cooldown. Lowering the camera's minimum confidence can also
make tracking steadier.

## Web app

### The page does not open from another device

This is intended. See
[Access from other devices](deployment.md#access-from-other-devices).

### "Watchdog cannot start until these settings are right"

The log lists the variables to set or correct in `.env`, or in
`compose.override.yaml` if you set them there. Without a login provider
Watchdog does not start; see
[Connect your provider](authentication.md#connect-your-provider). If it names
`WATCHDOG_AUTH`, remove that variable.

### "Signing in did not work"

`docker compose logs app` says why. Common reasons:

- `The provider calls itself …`: copy that value to `WATCHDOG_OIDC_ISSUER`,
  including any final slash.
- `certificate verify failed`: the provider uses a private certificate. See
  [Settings](authentication.md#settings).
- `invalid_client`: the client ID or secret is wrong.
- `The answer does not match a login in progress`: the login took more than ten
  minutes, was started in two tabs, or Watchdog restarted. Try again. If it
  always happens, `WATCHDOG_PUBLIC_URL` is not the address in the browser.
- `Too many logins are waiting` or `Too many logins are finishing at once`: wait a
  moment and try again. If it happens often behind a proxy, check that the proxy
  sends `X-Forwarded-For`; without it, all visitors
  [share one limit](deployment.md#access-from-other-devices).

If the provider itself shows an error about the redirect or callback URL,
register `<WATCHDOG_PUBLIC_URL>/auth/callback` there exactly.

### "You have no access yet"

The login worked, but nobody gave this person access. An administrator adds them
on the Users page. If they are listed there by email, or in
`WATCHDOG_OIDC_ADMIN_EMAILS`, one of these is the reason:

- The provider does not say that it verified the address. Use the user ID shown
  on the page, or see [Email addresses](authentication.md#email-addresses).
- The address was used before by another account, or the provider changed. Delete
  the user and add them again.
- They were deleted and added again. They have to choose **Sign out** and sign in
  again, because their old login no longer counts for the address.

### The page opens but shows "Offline" and no video

The WebSockets fail. This usually happens behind a proxy that does not pass them
on or changes the `Host` header. In the browser's developer tools, status 403 for
`/ws/updates` points to the `Host` header.

### "Offline" comes and goes, or pictures stay at "Waiting for picture…"

If the log says `Refused a socket of user …: too many`, too many live pictures are
open. The browser's developer tools show close code 1013, "Too many connections".
Every picture and every open page needs a connection: one user can have 200, and
all users together 500. Close Watchdog in tabs, windows and devices that you do
not use. The rest connects again by itself.

### "Your earlier searches are still running"

One person can have ten event searches waiting, and all people together 50; beyond
that it says "Too many people search events now". Wait a moment, then choose **Try
again**. If it happens often, close other tabs with events, and check programs that
use the API with the same user ID.

### A picture is grey and says "No picture for … s"

The last picture is old, and Watchdog shows it so that you do not mistake it for
a live one. Either the camera or your connection to Watchdog is slow or
interrupted. It becomes live again by itself.

### Tiles say "Waiting for picture…" while scrolling

This is intended for a moment. Tiles out of view do not stream, which saves data,
and start again when they come into view.

### Full screen on an iPhone still shows the browser

Safari on iPhones allows real full screen only for video files. Watchdog fills
the page instead.

### The phone's screen turns off while watching

Browsers let a page keep the screen on only over HTTPS. See
[Access from other devices](deployment.md#access-from-other-devices). A phone in
battery saver mode may refuse it as well.

### The port is already in use

Set another one in `.env`, such as `WATCHDOG_HTTP_PORT=8081`. If you open Watchdog
at that port, correct `WATCHDOG_PUBLIC_URL` if you set it, and the
[addresses at the login provider](authentication.md#connect-your-provider).

If port 1883 is taken, another MQTT broker is running. Stop it, or change the port
of the `mqtt` service in `compose.yaml`.

### A model file does not appear in the camera form

Reload the page. If it is still missing, the log says why it was skipped. Only
`.pt` and `.onnx` files directly in `models` are found, not those in subfolders.

## Docker

### The demo cameras show an error after a restart

They do not start with Docker. Run
`docker compose --profile demo up -d --no-deps demo-cameras`.

### The app runs on the CPU after an update

It was started without the GPU file. See
[Make the GPU the default](deployment.md#make-the-gpu-the-default).

### "Other users of this machine may be able to read …"

Watchdog keeps its data directory, which holds camera passwords and pictures, for
itself, but this one belongs to another user. That happens if you mounted a folder
of your own, not with the volume in `compose.yaml`. Give the folder to the user
that runs Watchdog, with `chown` on the host; in Docker,
`docker compose exec app id -u` prints the number of that user. Then restart the
app. If the disk does not support owners, keep others out of it on the host.

### Starting over

`docker compose down --volumes` **deletes all cameras, rules, events and users**.
The next start begins empty.
