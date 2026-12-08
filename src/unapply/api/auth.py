"""Account routes: sign up, sign in and out, and the demo accounts."""

from __future__ import annotations

from typing import Annotated

from fastapi import APIRouter, HTTPException, Request, Response, status
from pydantic import BaseModel, Field, StringConstraints

from unapply.api.access import (
    demo_account,
    demo_only,
    end_session,
    has_account,
    refused,
    signed_in,
    start_session,
)
from unapply.api.deps import Ctx
from unapply.auth import (
    MAX_PASSWORD,
    Side,
    User,
    check_password,
    hash_password,
    needs_rehash,
    verify_password,
)
from unapply.jobs.employers import employer_jobs, employer_key, employers

router = APIRouter(prefix="/auth", tags=["accounts"])
demos = APIRouter(prefix="/demos", tags=["demos"])

Email = Annotated[
    str,
    StringConstraints(
        strip_whitespace=True, max_length=320, pattern=r"^[^@\s]+@[^@\s]+$"
    ),
]


class SignUp(BaseModel):
    """A new account: a candidate with their name, or a company."""

    side: Side
    email: Email
    password: str
    candidate_name: str | None = None
    company: str | None = None


class SignIn(BaseModel):
    """An email address and its password."""

    email: str = Field(max_length=320)
    password: str = Field(max_length=MAX_PASSWORD)


class Account(BaseModel):
    """A signed-in account. `name` is the candidate's name, or the company."""

    side: Side
    email: str | None
    name: str
    demo: bool


class Me(BaseModel):
    """Who the browser is signed in as, on each side."""

    candidate: Account | None
    employer: Account | None


class DemoSignIn(BaseModel):
    """The demo candidate or company to sign in as; give one of the two."""

    candidate: str | None = None
    company: str | None = None


@router.post("/signup", status_code=status.HTTP_201_CREATED)
def sign_up(body: SignUp, request: Request, response: Response, ctx: Ctx) -> Account:
    """Create an account and sign it in.

    A candidate account creates its candidate. A company can be signed up once:
    409 if it already has an account or jobs, so nobody gets another's jobs by
    typing the company's name.
    """
    try:
        check_password(body.password)
    except ValueError as e:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, str(e)) from e
    company = " ".join((body.company or "").split())
    if body.side == "employer":
        if not company:
            raise HTTPException(
                status.HTTP_422_UNPROCESSABLE_CONTENT, "Give the company's name."
            )
        if has_account(ctx.repo, company) or employer_jobs(ctx.repo, company):
            raise HTTPException(
                status.HTTP_409_CONFLICT,
                "That company is already here. Ask whoever runs unapply to add you "
                "to it.",
            )
    try:
        user = ctx.repo.create_user(
            body.side,
            email=body.email,
            password_hash=hash_password(body.password),
            candidate=body.candidate_name,
            company=company,
            new_candidate=body.side == "candidate",
        )
    except ValueError as e:
        raise HTTPException(status.HTTP_409_CONFLICT, str(e)) from e
    start_session(request, response, user)
    return _account(user)


@router.post("/login")
def sign_in(body: SignIn, request: Request, response: Response, ctx: Ctx) -> Account:
    """Sign in, on the account's side. A wrong email and password answer alike."""
    user = ctx.repo.user_by_email(body.email)
    if not verify_password(user.password_hash if user else None, body.password):
        raise HTTPException(
            status.HTTP_401_UNAUTHORIZED, "Wrong email address or password."
        )
    assert user is not None  # verify_password is False without a hash.
    if needs_rehash(user.password_hash):
        ctx.repo.set_password_hash(user.id, hash_password(body.password))
    start_session(request, response, user)
    return _account(user)


@router.post("/logout", status_code=status.HTTP_204_NO_CONTENT)
def sign_out(side: Side, request: Request, response: Response) -> None:
    """Sign out on one side."""
    end_session(request, response, side)


@router.get("/me")
def me(request: Request) -> Me:
    """Say who the browser is signed in as."""
    found = {}
    for side in ("candidate", "employer"):
        user = signed_in(request, side)
        found[side] = None if user is None else _account(user)
    return Me(**found)


@demos.get("/companies")
def demo_companies(ctx: Ctx) -> list[str]:
    """List the companies a demo can sign in as: those with only demo jobs."""
    # One pass over the jobs and accounts: `demo_only` would read them all per company.
    real = {
        employer_key(u.company) for u in ctx.repo.users() if u.company and not u.demo
    }
    return [
        e.name
        for e in employers(ctx.repo)
        if employer_key(e.name) not in real
        and all(ctx.repo.job_settings(j).get("demo") for j in e.jobs)
    ]


@demos.post("/sign-in")
def demo_sign_in(
    body: DemoSignIn, request: Request, response: Response, ctx: Ctx
) -> Account:
    """Sign in to a demo company, or a candidate of the synthetic pool.

    Without a password: they hold invented data only. 403 for any other account.
    """
    if (body.candidate is None) == (body.company is None):
        raise HTTPException(
            status.HTTP_422_UNPROCESSABLE_CONTENT,
            "Give a candidate or a company, not both.",
        )
    not_demo = refused("That isn't a demo account.")
    if body.candidate is not None:
        if body.candidate not in ctx.repo.candidate_names() or not ctx.repo.settings(
            body.candidate
        ).get("pool"):
            raise not_demo
        user = demo_account(ctx.repo, "candidate", candidate=body.candidate)
    else:
        jobs = employer_jobs(ctx.repo, body.company)
        if not jobs or not demo_only(ctx.repo, body.company):
            raise not_demo
        user = demo_account(ctx.repo, "employer", company=body.company)
    start_session(request, response, user)
    return _account(user)


def _account(user: User) -> Account:
    return Account(
        side=user.side,
        email=user.email,
        name=user.candidate or user.company or "",
        demo=user.demo,
    )
