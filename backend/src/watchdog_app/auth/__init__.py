"""Decides who may use Watchdog, with the mechanism the settings choose."""

from datetime import timedelta

from watchdog_app.auth.authenticator import Authenticator, NoAuthentication
from watchdog_app.auth.login import OidcAuthenticator
from watchdog_app.auth.oidc import OidcProvider
from watchdog_app.config import OidcSettings, Settings


def make_authenticator(settings: Settings) -> Authenticator:
    """Return the configured mechanism."""
    match settings.auth:
        case "none":
            return NoAuthentication()
        case "oidc":
            oidc = OidcSettings()
            provider = OidcProvider(
                oidc.issuer,
                oidc.client_id,
                oidc.client_secret.get_secret_value(),
                oidc.scopes,
            )
            return OidcAuthenticator(
                provider,
                settings.public_url,
                timedelta(hours=settings.session_hours),
                oidc.api_audience,
            )
