# Authentication with OpenID Connect

Everyone has to sign in to use Watchdog, through an OpenID Connect provider that
you choose, for single sign-on with your existing accounts. Watchdog does not
start until you connect one.

OpenID Connect (OIDC) is the login layer on top of OAuth 2.0. Keycloak, Microsoft
Entra ID, Okta, Auth0, Google and WSO2 Identity Server all offer it. Watchdog
never sees a password; the provider does the login, including any second factor.

The provider says who somebody is. Watchdog decides what they may do: people
whom no administrator added can sign in, but see nothing.

## Connect your provider

1. Decide on the address where browsers open Watchdog, such as
   `https://watchdog.example.com`.
2. Register an application at the provider: a confidential web application that
   uses the authorisation code flow. Set:
   - the redirect URI to `https://watchdog.example.com/auth/callback`;
   - the post-logout redirect URI to `https://watchdog.example.com/`. WSO2 has no
     separate field for it: add both addresses as redirect URLs.
3. Put the result in `.env`:

   ```dotenv
   WATCHDOG_PUBLIC_URL=https://watchdog.example.com
   WATCHDOG_OIDC_ISSUER=https://login.example.com/realms/home
   WATCHDOG_OIDC_CLIENT_ID=watchdog
   WATCHDOG_OIDC_CLIENT_SECRET=the-secret-from-the-provider
   WATCHDOG_OIDC_ADMIN_EMAILS=you@example.com
   ```

4. Run `docker compose up -d`, open Watchdog and sign in as that administrator.
5. Add everyone else on the **Users** page.

The issuer must match the provider's own spelling, including any final slash. It
is the `issuer` value in the document at
`<issuer>/.well-known/openid-configuration`.

## Who has access

| Role | What they can do |
| --- | --- |
| Viewer | Watch every camera, and look back at events and their pictures |
| Administrator | Everything: also cameras, alert rules and users |

There are two kinds of administrators:

- Those in `WATCHDOG_OIDC_ADMIN_EMAILS` and `WATCHDOG_OIDC_ADMIN_IDS`. They always
  have access and cannot be changed in the app, so you cannot lock yourself out.
  At least one is required.
- Those who get the role on the Users page.

Administrators add people by email address or by user ID. The user ID is the `sub`
claim that the provider sends; Watchdog shows it to people who sign in without
access. Changes apply at once, also to people who are signed in and to open live
video.

### Email addresses

Watchdog gives access by email only if the provider says that it verified the
address, with the claim `email_verified`. Otherwise somebody could enter your
address at the provider and get your access.

Some providers, such as Microsoft Entra ID, never send that claim. Then either
use user IDs, or set `WATCHDOG_OIDC_TRUST_EMAILS=true`. **Do that only if people
cannot choose their own address at the provider.** An address that the provider
says is not verified is refused in any case.

Someone added on the Users page by email is tied to their user ID when they
first use Watchdog. If they were also added by user ID, both become one user,
with the role of the user ID. After that a new address does not matter, and
whoever gets the old address later has no access. The Users page shows the ID.
To give the address's new owner access, delete the user and add them again. The
deleted user has to sign in again before their address counts, so a login that is
still open, or an access token from before, does not get the new owner's access.

If user IDs change, for example because you move to another provider, delete those
users and add them again. Addresses in `WATCHDOG_OIDC_ADMIN_EMAILS` are not tied
to an ID: remove them when they pass to somebody else.

### Update from a version without roles

Watchdog does not start until you name an administrator in `.env`. Everyone else
who could sign in before, and every program that uses an access token, has no
access until you add them.

## Settings

| Variable | Default | Purpose |
| --- | --- | --- |
| `WATCHDOG_AUTH` | `oidc` | How people sign in; `oidc` is the only way so far |
| `WATCHDOG_PUBLIC_URL` | `http://localhost:` and `WATCHDOG_HTTP_PORT` | Where browsers open Watchdog; no path |
| `WATCHDOG_SESSION_HOURS` | `12` | How long people stay signed in |
| `WATCHDOG_OIDC_ISSUER` | required | The provider |
| `WATCHDOG_OIDC_CLIENT_ID` | required | Watchdog's ID at the provider |
| `WATCHDOG_OIDC_CLIENT_SECRET` | required | Watchdog's secret at the provider |
| `WATCHDOG_OIDC_ADMIN_EMAILS` | none | Administrators by email address, separated by commas |
| `WATCHDOG_OIDC_ADMIN_IDS` | none | Administrators by user ID, separated by commas |
| `WATCHDOG_OIDC_TRUST_EMAILS` | `false` | Accept [addresses that are not marked as verified](#email-addresses) |
| `WATCHDOG_OIDC_SCOPES` | `openid profile email` | What to ask the provider for; must contain `openid` |
| `WATCHDOG_OIDC_API_AUDIENCE` | none | Allows [access tokens](#programs-that-use-the-api) with this audience |

Watchdog does not start if a required one is missing. One of the two lists of
administrators must not be empty.

If your provider's certificate comes from a private authority, mount that
authority's certificate into the container and point `SSL_CERT_FILE` at it, as
[`compose.identity.yaml`](../compose.identity.yaml) does.

## Sessions

- A session ends after `WATCHDOG_SESSION_HOURS`, at sign-out, or when Watchdog
  restarts. After a restart the provider usually lets people back in without a
  password.
- A person can have 20 sessions. Another one ends their oldest.
- Signing out also ends the session at the provider, if the provider supports it.
- Live video stops as soon as the session ends.
- Removing someone at the provider does not end a session they already have.
  Delete them on the Users page as well, which ends their access at once.

## What needs a login

Everything except these:

| Path | Why it is open |
| --- | --- |
| `/api/health` | Docker's health check uses it |
| `/api/session` | Tells the web app whether to show the login, and your role |
| `/auth/…` | The login itself |
| The web app's own files | They contain no data |

The MQTT broker has its own access control; see
[Open the bundled broker](deployment.md#open-the-bundled-broker).

## Programs that use the API

A program cannot sign in with a browser. It sends an OAuth 2.0 access token
instead, in the header `Authorization: Bearer <token>`. To allow this, set
`WATCHDOG_OIDC_API_AUDIENCE` to the audience your provider puts in tokens for
Watchdog.

A token is accepted if it is a JWT that the provider signed, its `aud` contains
that audience, and it has not expired. Opaque tokens and ID tokens are refused.

The program also needs a role. Add the `sub` claim of its tokens as a user ID, on
the Users page or in `WATCHDOG_OIDC_ADMIN_IDS`. For the client credentials grant
that is often the client ID. Scopes are not checked.

This gets a token with the client credentials grant, here from the
[local identity server](#local-development-with-wso2):

```shell
curl --insecure -u watchdog_local_client:watchdog_local_secret \
  -d grant_type=client_credentials \
  https://localhost:9443/oauth2/token
```

Then use the `access_token` from the answer:

```shell
curl -H "Authorization: Bearer $TOKEN" http://localhost:8080/api/cameras
```

## Local development with WSO2

`compose.identity.yaml` adds a WSO2 Identity Server that is ready to use. With
`--profile demo` you also get [sample cameras](deployment.md#demo-cameras):

```shell
docker compose -f compose.yaml -f compose.identity.yaml --profile demo up --build
```

It downloads about 650 MB once, uses about 1 GB of memory, and takes about a
minute to start; Watchdog waits for it. With a GPU, put `-f compose.gpu.yaml`
before `-f compose.identity.yaml`.

1. Open <http://localhost:8080> and choose **Sign in**.
2. The browser warns about the certificate, which was made on your machine. Accept
   it for `identity.localhost`.
3. Sign in as `demo`, who is an administrator. Each `docker compose up` makes a
   new password; this shows the current one:

   ```shell
   docker logs --tail 1 watchdog-identity-setup-1
   ```

The administration console is at <https://identity.localhost:9443/console>, with
user `admin` and password `admin`. Users you add there are gone after
`docker compose down`.

**Use this only for development.** Its administrator password and Watchdog's
client secret are in this repository, so it listens only on your machine.

The name `identity.localhost` makes this work without changes to your system.
Chrome, Edge and Firefox send every `*.localhost` name to your own machine, and
Docker resolves the same name to the container. If another program cannot resolve
it, add `127.0.0.1 identity.localhost` to your hosts file.

[Run the front-end with live reload](development.md#run-the-front-end-with-live-reload)
explains how to use it with Vite.

## How a login works

```text
Browser                     Watchdog                      Provider
   │  GET /auth/login           │                            │
   │───────────────────────────▶│                            │
   │  redirect, attempt cookie  │                            │
   │◀───────────────────────────│                            │
   │  sign in                   │                            │
   │────────────────────────────────────────────────────────▶│
   │  redirect with a code      │                            │
   │◀────────────────────────────────────────────────────────│
   │  GET /auth/callback        │                            │
   │───────────────────────────▶│  code, secret, verifier    │
   │                            │───────────────────────────▶│
   │                            │  ID token, access token    │
   │                            │◀───────────────────────────│
   │  session cookie            │                            │
   │◀───────────────────────────│                            │
```

- PKCE, `state` and `nonce` tie the answer to the browser that asked.
- Watchdog checks the ID token's signature, issuer, audience and expiry. It
  accepts only public-key signatures.
- It downloads the provider's keys again after an hour, so that withdrawn ones
  stop working.
- The tokens stay on the server, except that signing out sends the ID token to
  the provider through the browser. The browser gets a random session ID in a
  cookie that scripts cannot read. Other sites cannot use it, and over HTTPS it is
  marked `Secure`.
- The name shown in the app is the first of `name`, `preferred_username`,
  `username` and `email` that the provider sends.

## Add another mechanism

Every mechanism implements `Authenticator` in
[`auth/authenticator.py`](../backend/src/watchdog_app/auth/authenticator.py):

| Member | Purpose |
| --- | --- |
| `session(request)` | Returns whose request this is, or `None` to refuse it |
| `accounts` | Who has access, for the Users page |
| `routes()` | Adds the paths that signing in needs, if any |
| `login_url`, `logout_url` | Tell the web app where to send people |

1. Write the class in `auth/`.
2. Add its name to `Settings.auth` in `config.py`, and a settings class if it
   needs its own variables.
3. Load those settings in `main.py`, and create the class in `make_authenticator`
   in `auth/__init__.py`, both by the value of `Settings.auth`.
4. Pass the variables on in `compose.yaml` and describe them on this page.

The API, the WebSockets and the web app need no changes. New API handlers require
an administrator, except for the methods they list in `viewer_methods`, or unless
they set `needs_session = False`. A `Session` needs `find_role`, which returns the
user's current role. If its `User` has an email address, set `vouched_at` to the
time when that was checked. Without it, the address of somebody who was deleted
never gives them access again.
