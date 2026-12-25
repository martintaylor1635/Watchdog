# Watchdog development

[Contributing](../CONTRIBUTING.md) covers the set-up, the checks and the code
style. This page explains how to run the parts and how to make common changes.
Read [Architecture](architecture.md) first for the threading rules.

## Run the front-end with live reload

Set `WATCHDOG_PUBLIC_URL=http://localhost:5173` in `.env`, start the app in Docker
with the [local login server](authentication.md#local-development-with-wso2), and
then run:

```shell
cd frontend
npm run dev
```

Open the address that Vite prints. It forwards `/api`, `/auth` and `/ws` to
`localhost:8080`.

## Run the back-end without Docker

Install the detection libraries with either `cpu` or `gpu`. The GPU download is
several gigabytes. Then fetch the built-in model, set the `WATCHDOG_OIDC_…`
variables of [your login provider](authentication.md#settings), and start the app:

```shell
cd backend
uv sync --extra cpu
mkdir builtin-models
curl -L -o builtin-models/yolo26n.pt https://github.com/ultralytics/assets/releases/download/v8.4.0/yolo26n.pt
echo "9b09cc8bf347f0fc8a5f7657480587f25db09b34bf33b0652110fb03a8ad4fef  builtin-models/yolo26n.pt" | sha256sum --check
uv run --extra cpu watchdog-app
```

The check matters because loading a model can run code hidden in it. In Windows
PowerShell, compare the output of `Get-FileHash builtin-models/yolo26n.pt`
instead, and in version 5 write `curl.exe` instead of `curl`.

The app listens on `127.0.0.1` at port 8080, stores its data in `backend/data`,
reads your own models from `backend/models`, and looks for a broker on
`localhost:1883`. On Linux and macOS, only your user can open the data. On
Windows and macOS, a warning in the log says that the memory for decoding video
is not limited. Stop the Docker app first, or set `WATCHDOG_PORT`; `npm run dev`
works only with port 8080. For the GPU, use `--extra gpu` and set
`WATCHDOG_DEVICE=cuda:0`.

Without `WATCHDOG_STATIC_DIR` the app serves only the API. Point the variable at
`frontend/dist` after `npm run build`, or use `npm run dev` and set
`WATCHDOG_PUBLIC_URL=http://localhost:5173`, so that the login returns there.

These variables matter only without Docker:

| Variable | Default | Purpose |
| --- | --- | --- |
| `WATCHDOG_LISTEN` | `127.0.0.1` | Address to listen on; `0.0.0.0` for every network interface |
| `WATCHDOG_PORT` | `8080` | Port to listen on |
| `WATCHDOG_DATA_DIR` | `data` | Database and event pictures |
| `WATCHDOG_MODELS_DIR` | `models` | Your own models |
| `WATCHDOG_BUILTIN_MODELS_DIR` | `builtin-models` | Models that come with Watchdog |
| `WATCHDOG_STATIC_DIR` | none | Built front-end |

[Deployment](deployment.md#settings) describes the others.

## The look of the web app

Colours, type and the navigation's size are in `frontend/src/theme.ts` and
`AppShell.tsx`. **Watchdog has a light theme only**; do not add a dark one or
follow the system setting. Only what lies directly on a picture is dark.

Design for phones first. Check changes at 360 and 390 pixels wide, on a phone
held sideways, on a tablet and on a computer.

### Pictures in the documentation

`docs/images` has a picture of every page, named after what it shows. Those taken
on a phone end in `-phone`. **Retake the ones that a change affects**, in their
present size. Most use a browser window of 1440 × 900 or a phone of 390 × 844.
Short pages use a window 700 high, long forms one 640 wide, and the tablet is
820 × 1180. Take all at twice the pixel density, and save them as JPEG. Show no
people, real addresses or real plates of others; the demo gate camera is fine.

## Tests

| File in `backend/tests` | Covers |
| --- | --- |
| `test_alerts.py` | A table of cases for when rules fire |
| `test_config.py` | Settings that are lists |
| `test_auth.py` | Login, sign-out, forged tokens, limits on logins, what needs a session |
| `test_access.py` | Roles, and giving and taking away access |
| `test_api.py` | HTTP requests against a real server, limits on connections and searches |
| `test_sockets.py` | WebSockets and their limits, stale results, lost connections |
| `test_addresses.py` | Which camera addresses are accepted, and masking their passwords |
| `test_onvif.py` | Search, login and streams, against a fake device |
| `test_finder.py` | Requests that share one search for cameras |
| `test_storage.py` | Paging, retention, the limit on events, the event queue, private data |
| `test_mqtt.py` | Delivery, resending and encryption, against a fake broker |
| `test_main.py` | Deleting expired and surplus events at the start |
| `vision/` | Reconnects, filters, plate voting, model files, analogue video, capture cards, decoder memory, the relay for `rtsps://` |

`app_harness.py` starts the real server with a fake camera runner, model list and
publisher. `fake_provider.py` is an OpenID Connect provider that can misbehave,
`fake_onvif.py` an encoder with two cameras, and `fake_broker.py` an MQTT broker
that can lose its client. `vision/vision_fakes.py` replaces models. Front-end
tests are next to the code they test, in files ending in `.test.ts` or
`.test.tsx`.

## Common changes

### Add a setting for the installation

1. Add a field with a default to `Settings` in `config.py`. The variable is its
   name in capitals after `WATCHDOG_`.
2. If users should set it in `.env`, pass it on in `compose.yaml` and add it to
   `.env.example`.
3. Describe it in [Deployment](deployment.md#settings).

### Add a field to a camera or rule

1. Add it to `CameraInput` or `AlertRuleInput` in `domain.py`, **with a default**.
   Stored objects do not have the field yet.
2. Use it in the vision layer or in `alerts.py`.
3. Add it to `frontend/src/api/types.ts` and to the form.
4. Describe it in the [User guide](user-guide.md) and the [API](api.md).

**Removing or renaming a field needs a migration.** Unknown fields in the
database are refused, and the app would not start. There is no migration
mechanism yet; the place for it is the start of `Storage`.

### Add an API path

Put the logic in `service.py`, add a handler in `web/api.py`, and register it in
`web/app.py`. Raise `NotFoundError` or `InvalidInputError` in the service; the
handler base class turns them into responses. It also refuses requests of
everyone but administrators; name the methods that viewers may use in
`viewer_methods`.

### Add a way to sign in

See [Add another mechanism](authentication.md#add-another-mechanism).

### Change the built-in model

Change the download and its checksum in the `Dockerfile` and
[above](#run-the-back-end-without-docker), the default of `CameraInput.models` in
`domain.py`, and the default of the camera form in `CameraFormDialog.tsx`.

## Dependencies

`backend/uv.lock` and `frontend/package-lock.json` fix every version, and the
Docker build uses them. Update with `uv lock --upgrade` and `npm update`, then
run the checks and the demo cameras.

Three choices in `pyproject.toml` need care:

- Ultralytics asks for `opencv-python`, and fast-alpr for
  `opencv-python-headless`. Both install the same files, so an override removes
  the first one.
- `cpu` and `gpu` list the same packages but take PyTorch from different indexes.
  Change both together.
- OpenCV stays below 4.13, because 4.13 and 4.14 garble interlaced video. Watchdog
  also limits the memory of the FFmpeg library inside the OpenCV package, which it
  finds by its file name. `test_vision_capture.py` checks both, the limit only on
  Linux.

TypeScript stays at version 6 until typescript-eslint supports version 7.

## Docker image

The `Dockerfile` first builds the front-end, then the Python application. It
installs dependencies before it copies the source, so a code change does not
download PyTorch again. The YOLO model and the plate models are downloaded during
the build. The app runs as the user `watchdog`, which can write only to its home
directory and `/app/data`.
