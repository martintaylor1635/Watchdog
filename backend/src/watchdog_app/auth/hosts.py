"""Tells which host names cannot be pointed at Watchdog by somebody else."""

from ipaddress import ip_address


def is_unclaimable(host: str) -> bool:
    """Tell whether nobody can answer for this host name.

    Names of local networks, such as those in `.local`, do not count: any
    device there can claim one, show a page under it, and then let it lead
    to Watchdog.
    """
    if host == "localhost" or host.endswith(".localhost"):
        return True
    try:
        ip_address(host.strip("[]"))
    except ValueError:
        return False
    return True
