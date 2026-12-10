"""Registering and signing in, for candidates.

For now this is make-believe, for the demo app: registering asks only for a
username and an email, signing in only for the email, and there are no passwords
or sessions. Every registered candidate is a John Doe demo under their own name:
John's material, and recorded answers instead of paid model calls.
"""

from __future__ import annotations

from fastapi import APIRouter, HTTPException, status

from unapply.api.candidates import copy_demo_material, summary
from unapply.api.deps import Ctx
from unapply.api.models import CandidateSummary, Registration, SignedIn, SignIn
from unapply.app import demo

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
