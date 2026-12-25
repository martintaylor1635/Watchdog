"""The one spelling in which email addresses are compared."""

import re

ADDRESS = re.compile(r"[^@\s,]+@[^@\s,]+")


def normalize_email(email: str) -> str:
    """Return the address without differences in case.

    Only ASCII is lowered, because lowering maps some other characters to
    ASCII letters, which would make different addresses equal.
    """
    email = email.strip()
    return email.lower() if email.isascii() else email


def require_email(email: str) -> str:
    """Return the normalized address; raise `ValueError` if it is none."""
    email = normalize_email(email)
    if not ADDRESS.fullmatch(email):
        raise ValueError("must be an email address")
    return email
