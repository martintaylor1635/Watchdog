"""Tells names of local networks from those that websites can have."""

from ipaddress import ip_address

LOCAL_SUFFIXES = (".localhost", ".local", ".lan", ".internal", ".home.arpa")
"""Endings that nobody can register."""


def is_local_name(host: str) -> bool:
    """Tell whether no website can have this host name."""
    if "." not in host or host.endswith(LOCAL_SUFFIXES):
        # Includes IPv6 addresses, and the names that Docker gives.
        return True
    try:
        ip_address(host)
    except ValueError:
        return False
    return True
