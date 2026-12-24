"""Register Watchdog and a demo user at the development identity server."""

import json
import os
import secrets
from base64 import b64encode
from typing import Any
from urllib.error import HTTPError
from urllib.request import Request, urlopen

SERVER = "https://identity.localhost:9443"
ADMIN = b64encode(b"admin:admin").decode()
CLIENTS = "/api/identity/oauth2/dcr/v1.1/register"
APPLICATIONS = "/api/server/v1/applications"
APPLICATION_NAME = "Watchdog"
USERS = "/scim2/Users"
USER = {
    "schemas": ["urn:ietf:params:scim:schemas:core:2.0:User"],
    "userName": "demo",
    "name": {"givenName": "Demo", "familyName": "User"},
    "emails": [{"value": "demo@example.com", "primary": True}],
}
PROFILE = {
    "claimConfiguration": {
        "dialect": "LOCAL",
        "requestedClaims": [
            {"claim": {"uri": f"http://wso2.org/claims/{name}"}}
            for name in ("username", "emailaddress", "givenname", "lastname")
        ],
    },
    "advancedConfigurations": {
        "skipLoginConsent": True,
        "skipLogoutConsent": True,
    },
}


def call(method: str, path: str, body: dict[str, Any] | None = None) -> Any:
    """Send a request as the administrator and decode the reply."""
    content_type = "scim+json" if path.startswith("/scim2/") else "json"
    request = Request(  # noqa: S310
        SERVER + path,
        None if body is None else json.dumps(body).encode(),
        {
            "Authorization": f"Basic {ADMIN}",
            "Content-Type": f"application/{content_type}",
        },
        method=method,
    )
    try:
        with urlopen(request, timeout=30) as response:  # noqa: S310
            return json.loads(response.read() or "null")
    except HTTPError as error:
        raise SystemExit(
            f"{method} {path} failed: {error} {error.read().decode()}"
        ) from error


def registered_applications() -> list[dict[str, Any]]:
    """Return the registrations with Watchdog's name."""
    found = call("GET", f"{APPLICATIONS}?filter=name+eq+{APPLICATION_NAME}")
    return found["applications"]


def register_application() -> None:
    """Replace the registration, since the public URL may have changed."""
    for application in registered_applications():
        call("DELETE", f"{APPLICATIONS}/{application['id']}")
    public_url = os.environ["PUBLIC_URL"].rstrip("/")
    call(
        "POST",
        CLIENTS,
        {
            "client_name": APPLICATION_NAME,
            "ext_param_client_id": os.environ["CLIENT_ID"],
            "ext_param_client_secret": os.environ["CLIENT_SECRET"],
            # WSO2 checks the address after sign-out against this list too.
            "redirect_uris": [
                f"{public_url}/auth/callback",
                f"{public_url}/",
            ],
            "grant_types": ["authorization_code", "client_credentials"],
            "ext_pkce_mandatory": True,
            "token_type_extension": "JWT",
        },
    )
    application_id = registered_applications()[0]["id"]
    call("PATCH", f"{APPLICATIONS}/{application_id}", PROFILE)


def create_user() -> str:
    """Replace the demo user; return its new password."""
    found = call("GET", f"{USERS}?filter=userName+eq+{USER['userName']}")
    for user in found.get("Resources", []):
        call("DELETE", f"{USERS}/{user['id']}")
    # The prefix has every kind of character that the server insists on.
    password = f"Aa1-{secrets.token_urlsafe(12)}"
    call("POST", USERS, {**USER, "password": password})
    return password


def main() -> None:
    """Set everything up, replacing what an earlier run left."""
    register_application()
    password = create_user()
    print(f"Sign in as {USER['userName']} with {password}")


if __name__ == "__main__":
    main()
