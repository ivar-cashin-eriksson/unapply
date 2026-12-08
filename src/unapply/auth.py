"""Accounts: password hashing and session tokens.

An account is on one side: a candidate account is one candidate, an employer account
is a company, whose jobs it sees. Passwords are hashed with argon2. A session is a
random token in a cookie; the database holds only its SHA-256, so reading the
database doesn't give anyone a session. Demo accounts have no email or password:
the demo routes sign them in.
"""

from __future__ import annotations

import hashlib
import secrets
from dataclasses import dataclass
from datetime import timedelta
from typing import Literal
from uuid import UUID

from argon2 import PasswordHasher
from argon2.exceptions import InvalidHashError, VerificationError

Side = Literal["candidate", "employer"]

MIN_PASSWORD = 10
MAX_PASSWORD = 1000
SESSION_LIFETIME = timedelta(days=30)

_hasher = PasswordHasher()
# Verified against when there is no account, so an unknown email takes as long as a
# wrong password.
_DUMMY_HASH = _hasher.hash(secrets.token_urlsafe(32))


@dataclass(frozen=True)
class User:
    """An account.

    Parameters
    ----------
    id : UUID
        The account's id.
    side : {"candidate", "employer"}
        Which side it signs in to.
    email : str or None
        Lower-case; None for a demo account.
    password_hash : str or None
        The argon2 hash; None if the account has no password.
    candidate : str or None
        The candidate's name, on the candidate side.
    company : str or None
        The company, on the employer side. Several accounts may share one.
    demo : bool
        Whether a demo route made it.
    """

    id: UUID
    side: Side
    email: str | None
    password_hash: str | None
    candidate: str | None
    company: str | None
    demo: bool


def normalise_email(email: str) -> str:
    """Write an email address as it is stored and compared.

    Parameters
    ----------
    email : str
        As typed.

    Returns
    -------
    str
        Without surrounding spaces, in lower case.
    """
    return email.strip().lower()


def check_password(password: str) -> None:
    """Check that a new password is long enough, and not absurdly long.

    Parameters
    ----------
    password : str
        The new password.

    Raises
    ------
    ValueError
        If it is shorter than `MIN_PASSWORD` or longer than `MAX_PASSWORD`.
    """
    if len(password) < MIN_PASSWORD:
        raise ValueError(f"The password must be at least {MIN_PASSWORD} characters.")
    if len(password) > MAX_PASSWORD:
        raise ValueError(f"The password can be at most {MAX_PASSWORD} characters.")


def hash_password(password: str) -> str:
    """Hash a password with argon2.

    Parameters
    ----------
    password : str
        The password.

    Returns
    -------
    str
        The hash, with its salt and parameters.
    """
    return _hasher.hash(password)


def verify_password(password_hash: str | None, password: str) -> bool:
    """Check a password against a stored hash.

    Parameters
    ----------
    password_hash : str or None
        The stored hash; None if there is no account or it has no password. A dummy
        is then checked, so the answer takes as long.
    password : str
        The password given.

    Returns
    -------
    bool
        True if the password is the account's.
    """
    try:
        _hasher.verify(password_hash or _DUMMY_HASH, password)
    except (VerificationError, InvalidHashError):
        return False
    return password_hash is not None


def needs_rehash(password_hash: str) -> bool:
    """Tell whether a hash was made with weaker settings than today's.

    Parameters
    ----------
    password_hash : str
        The stored hash.

    Returns
    -------
    bool
        True if it should be made again at the next sign-in.
    """
    return _hasher.check_needs_rehash(password_hash)


def new_token() -> str:
    """Make a session token.

    Returns
    -------
    str
        32 random bytes, URL-safe.
    """
    return secrets.token_urlsafe(32)


def token_hash(token: str) -> str:
    """Hash a session token as the database stores it.

    Parameters
    ----------
    token : str
        The token from the cookie.

    Returns
    -------
    str
        Its SHA-256, in hex.
    """
    return hashlib.sha256(token.encode()).hexdigest()
