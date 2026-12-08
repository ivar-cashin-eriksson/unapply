"""Who is signed in, and what they may open.

A browser holds one session per side, each in its own cookie, so it can be signed in
as a candidate and as a company at once. `guard` runs before every route: a candidate
account opens only its own candidate's routes, an employer account only its company's
jobs, and a route that is neither public nor one of these is refused.

Demo accounts have no password. The demo routes sign them in, and only to what is
made of demo data (see `demo_only`).
"""

from __future__ import annotations

import os
from datetime import datetime

from fastapi import HTTPException, Request, Response, status

from unapply.auth import SESSION_LIFETIME, Side, User, new_token, token_hash
from unapply.db.repository import Repository
from unapply.jobs.employers import employer_jobs, employer_key, job_employer

COOKIES: dict[Side, str] = {
    "candidate": "unapply_candidate_session",
    "employer": "unapply_employer_session",
}

INSECURE_COOKIES = "UNAPPLY_INSECURE_COOKIES"
"""Set to 1 to send the cookies over plain HTTP, for a server on this computer."""

PUBLIC = frozenset(
    {
        "/health",
        "/board",
        "/board/{job}",
        "/skills",
        "/track-record",
        "/auth/signup",
        "/auth/login",
        "/auth/logout",
        "/auth/me",
        "/demos/candidate",
        "/demos/job",
        "/demos/shortlist",
        "/demos/board",
        "/demos/companies",
        "/demos/sign-in",
    }
)
"""The routes anyone may call."""


REFUSAL_HEADER = "X-Unapply-Refusal"
"""On a 403 about the account, so the web app doesn't take it for a paid call."""


def refused(message: str) -> HTTPException:
    """Make the 403 for something this account may not do.

    Parameters
    ----------
    message : str
        What to tell the user.

    Returns
    -------
    HTTPException
        Marked with `REFUSAL_HEADER`.
    """
    return HTTPException(
        status.HTTP_403_FORBIDDEN, message, headers={REFUSAL_HEADER: "account"}
    )


def signed_in(request: Request, side: Side) -> User | None:
    """Find who the browser is signed in as on a side.

    Parameters
    ----------
    request : Request
        The request, with its cookies.
    side : {"candidate", "employer"}
        The side.

    Returns
    -------
    User or None
        The account; None without a working session, or if the app runs without
        accounts.
    """
    token = request.cookies.get(COOKIES[side])
    if not request.app.state.auth or not token:
        return None
    user = request.app.state.context.repo.session_user(token_hash(token))
    return user if user is not None and user.side == side else None


def start_session(request: Request, response: Response, user: User) -> None:
    """Sign the browser in, replacing whoever was signed in on that side.

    Parameters
    ----------
    request : Request
        The request.
    response : Response
        Gets the cookie.
    user : User
        The account.
    """
    repo: Repository = request.app.state.context.repo
    _forget(request, user.side)
    token = new_token()
    repo.create_session(user.id, token_hash(token), datetime.now() + SESSION_LIFETIME)
    response.set_cookie(
        COOKIES[user.side],
        token,
        max_age=int(SESSION_LIFETIME.total_seconds()),
        **_cookie_flags(),
    )


def end_session(request: Request, response: Response, side: Side) -> None:
    """Sign the browser out on a side.

    Parameters
    ----------
    request : Request
        The request.
    response : Response
        Clears the cookie.
    side : {"candidate", "employer"}
        The side.
    """
    _forget(request, side)
    response.delete_cookie(COOKIES[side], **_cookie_flags())


def guard(request: Request) -> None:
    """Refuse a request that its session doesn't allow. Runs before every route.

    Parameters
    ----------
    request : Request
        The request, already matched to its route.

    Raises
    ------
    HTTPException
        401 without a session for the route's side, 403 with another account's.
    NotFound
        If a signed-in employer asks for a job that doesn't exist.
    """
    if not request.app.state.auth:
        return
    path: str = request.scope["route"].path
    if path in PUBLIC:
        return
    params = request.path_params
    route = path.removeprefix("/internal")
    if route == "/candidates" or route.startswith("/candidates/{name}"):
        user = _need(request, "candidate")
        # No account may list the candidates, or add one besides by signing up.
        allowed = route != "/candidates" and user.candidate == params["name"]
    else:
        user = _need(request, "employer")
        if route in ("/jobs", "/employers"):
            allowed = True  # These routes show and add only the account's own.
        elif route.startswith(("/jobs/{name}", "/jobs/{job}")):
            repo: Repository = request.app.state.context.repo
            job = params["job"] if "job" in params else params["name"]
            owner = job_employer(repo.job_settings(job), repo.job(job))
            allowed = owner is not None and _same(owner, user.company)
        elif route.startswith("/employers/{company"):
            allowed = _same(params["company"], user.company)
        else:
            allowed = False
    if not allowed:
        raise refused("This belongs to another account.")


def demo_employer(
    request: Request, response: Response, preferred: str, asked: str | None
) -> str:
    """Pick the company a new demo job belongs to, signing the browser in to it.

    Parameters
    ----------
    request : Request
        The request.
    response : Response
        Gets the cookie of a new demo session.
    preferred : str
        The company in the demo's ad.
    asked : str or None
        The company the request names; only followed without accounts.

    Returns
    -------
    str
        The signed-in company. Signed out, `preferred`, or `preferred` marked
        "(demo)" if a demo may not sign in to it, with a demo session for it.
    """
    if not request.app.state.auth:
        return asked or preferred
    user = signed_in(request, "employer")
    if user is not None:
        return user.company or preferred
    repo: Repository = request.app.state.context.repo
    company, number = preferred, 1
    while not demo_only(repo, company):
        suffix = "(demo)" if number == 1 else f"(demo {number})"
        company, number = f"{preferred} {suffix}", number + 1
    start_session(request, response, demo_account(repo, "employer", company=company))
    return company


def has_account(repo: Repository, company: str, demo: bool = True) -> bool:
    """Tell whether anyone has an account for a company.

    Parameters
    ----------
    repo : Repository
        The database.
    company : str
        The company, compared as `employer_key` does.
    demo : bool, optional
        Whether a demo's account counts too, by default True.

    Returns
    -------
    bool
        True if so.
    """
    return any((demo or not u.demo) and _same(company, u.company) for u in repo.users())


def demo_only(repo: Repository, company: str) -> bool:
    """Tell whether a demo may sign in as a company.

    Parameters
    ----------
    repo : Repository
        The database.
    company : str
        The company.

    Returns
    -------
    bool
        True if no real account holds it and all its jobs, if any, are demos.
    """
    return not has_account(repo, company, demo=False) and all(
        repo.job_settings(j).get("demo") for j in employer_jobs(repo, company)
    )


def demo_account(
    repo: Repository,
    side: Side,
    *,
    candidate: str | None = None,
    company: str | None = None,
) -> User:
    """Find the demo account of a candidate or company, or make it.

    Parameters
    ----------
    repo : Repository
        The database.
    side : {"candidate", "employer"}
        The side.
    candidate : str or None, optional
        The demo candidate.
    company : str or None, optional
        The company; the caller checks `demo_only` first.

    Returns
    -------
    User
        The account, without email or password.
    """
    for user in repo.users():
        if user.demo and user.side == side:
            if side == "candidate" and user.candidate == candidate:
                return user
            if side == "employer" and _same(company or "", user.company):
                return user
    return repo.create_user(side, candidate=candidate, company=company, demo=True)


def _need(request: Request, side: Side) -> User:
    user = signed_in(request, side)
    if user is None:
        who = "a candidate" if side == "candidate" else "an employer"
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, f"Sign in as {who}.")
    return user


def _same(company: str, other: str | None) -> bool:
    return other is not None and employer_key(company) == employer_key(other)


def _forget(request: Request, side: Side) -> None:
    token = request.cookies.get(COOKIES[side])
    if token:
        request.app.state.context.repo.delete_session(token_hash(token))


def _cookie_flags() -> dict:
    return {
        "path": "/",
        "httponly": True,
        "samesite": "lax",
        "secure": os.environ.get(INSECURE_COOKIES) != "1",
    }
