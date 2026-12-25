"""Decides who may use Watchdog, with the mechanism the settings choose."""

import logging
import os
from datetime import timedelta

from watchdog_app.auth.accounts import Accounts
from watchdog_app.auth.authenticator import Authenticator, NoAuthentication
from watchdog_app.auth.login import OidcAuthenticator
from watchdog_app.auth.oidc import OidcProvider
from watchdog_app.config import OidcSettings, Settings
from watchdog_app.storage import Storage

log = logging.getLogger(__name__)


def make_authenticator(settings: Settings, storage: Storage) -> Authenticator:
    """Return the configured mechanism."""
    match settings.auth:
        case "none":
            if os.environ.get("WATCHDOG_OIDC_ISSUER"):
                log.warning(
                    "There is no login, although WATCHDOG_OIDC_ISSUER is set."
                    " Set WATCHDOG_AUTH=oidc to require one."
                )
            return NoAuthentication(settings.public_url)
        case "oidc":
            oidc = OidcSettings()
            provider = OidcProvider(
                oidc.issuer,
                oidc.client_id,
                oidc.client_secret.get_secret_value(),
                oidc.scopes,
                trust_emails=oidc.trust_emails,
            )
            return OidcAuthenticator(
                provider,
                Accounts(storage, oidc.admin_emails, oidc.admin_ids),
                settings.public_url,
                timedelta(hours=settings.session_hours),
                oidc.api_audience,
            )
