"""Registering and signing in, for candidates and employers.

For now this is make-believe, for the demo app: registering asks only for a
username and an email (an employer: their company, name and email), signing in only
for the email, and there are no passwords or sessions. Every registered candidate
is a John Doe demo under their own name: John's material, and recorded answers
instead of paid model calls. An employer's jobs are the demo job for now (see
`unapply.api.jobs.create_demo_job`), whose rubric is a recording.
"""

from __future__ import annotations

from fastapi import APIRouter, HTTPException, status

from unapply.api.candidates import copy_demo_material, summary
from unapply.api.deps import Ctx
from unapply.api.models import (
    CandidateSummary,
    EmployerContact,
    EmployerRegistration,
    Registration,
    SignedIn,
    SignIn,
)
from unapply.app import demo
from unapply.jobs.employers import EmployerAccount

router = APIRouter(prefix="/accounts", tags=["accounts"])


@router.post("/candidates", status_code=status.HTTP_201_CREATED)
def register(body: Registration, ctx: Ctx) -> CandidateSummary:
    """Register a candidate: a John Doe demo under their username and email."""
    if not demo.available():
        raise HTTPException(status.HTTP_404_NOT_FOUND, "The demo isn't installed.")
    try:
        ctx.repo.create_candidate(body.name, email=body.email, demo=True)
    except ValueError as e:
        raise HTTPException(status.HTTP_409_CONFLICT, str(e)) from e
    copy_demo_material(ctx, body.name)
    return summary(ctx, body.name)


@router.post("/sign-in")
def sign_in(body: SignIn, ctx: Ctx) -> SignedIn:
    """Sign a candidate in by the email they registered with."""
    name = ctx.repo.candidate_by_email(body.email)
    if name is None:
        raise HTTPException(
            status.HTTP_404_NOT_FOUND, "Nobody has registered with that email."
        )
    return SignedIn(name=name)


@router.post("/employers", status_code=status.HTTP_201_CREATED)
def register_employer(body: EmployerRegistration, ctx: Ctx) -> EmployerAccount:
    """Register an employer: their company, their name and the email they sign in by.

    A company with jobs here already, such as a demo company on the board, can be
    registered too: jobs belong to a company by its name, so they are the
    account's. Refused (409) if the company has an account already, compared
    without case, or another employer registered with the email.
    """
    try:
        return ctx.repo.create_employer_account(body.company, body.name, body.email)
    except ValueError as e:
        raise HTTPException(status.HTTP_409_CONFLICT, str(e)) from e


@router.post("/employers/sign-in")
def sign_in_employer(body: SignIn, ctx: Ctx) -> EmployerAccount:
    """Sign an employer in by the email they registered with."""
    account = ctx.repo.employer_account_by_email(body.email)
    if account is None:
        raise HTTPException(
            status.HTTP_404_NOT_FOUND, "No employer has registered with that email."
        )
    return account


@router.get("/employers/{company:path}")
def get_employer_account(company: str, ctx: Ctx) -> EmployerAccount:
    """Read a company's account: who registered it and their email.

    Not found (404) for a company nobody registered, such as a demo company.
    """
    account = ctx.repo.employer_account(company)
    if account is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, f"{company} has no account.")
    return account


@router.put("/employers/{company:path}")
def change_employer_account(
    company: str, body: EmployerContact, ctx: Ctx
) -> EmployerAccount:
    """Change the name and email of a company's account.

    Refused (409) if another employer registered with the email.
    """
    try:
        return ctx.repo.change_employer_account(company, body.name, body.email)
    except ValueError as e:
        raise HTTPException(status.HTTP_409_CONFLICT, str(e)) from e
