"""Routes for finding candidates who let employers find them, and their side of it.

The employer searches under `/jobs/<job>/search`, and sees candidates anonymised
as on the shortlist: no name, contact details or quotes until revealed (with the
shortlist's reveal route), after which the message routes work and the first
message is the invitation to connect. The candidate turns being found on and off,
and reads and declines invitations, under `/candidates/<name>`; they accept one by
connecting to the job.
"""

from __future__ import annotations

from datetime import date
from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, HTTPException, Query, status

from unapply.api.deps import Context, Ctx
from unapply.api.hiring import contact, employer_progress
from unapply.api.models import FoundCandidate, Invitation, SearchResults
from unapply.jobs.board import find_listing, skill_categories
from unapply.jobs.discovery import (
    Discoverability,
    DiscoveryCriteria,
    DiscoveryError,
    discoverability,
    findable,
    matches_search,
    turn_off,
    turn_on,
)
from unapply.jobs.hiring import HiringError, Progress, decline_invitation
from unapply.matching import BaselineScorer
from unapply.matching.run import MatchingError, approved_job, match_job
from unapply.matching.shortlist import (
    AnonymousCandidate,
    anonymous_candidate,
    chart_skills,
    identities,
)
from unapply.schemas import Job, Profile, SkillLevel, WorkMode

router = APIRouter(tags=["finding candidates"])

Words = Annotated[
    str, Query(description="Words to find in skill names and role titles.")
]
Skill = Annotated[str | None, Query(description="A skill they must have.")]
MinLevel = Annotated[
    SkillLevel | None, Query(description="Their own level in `skill`, at least.")
]
Location = Annotated[str | None, Query(description="A place they must be open to.")]
Mode = Annotated[
    WorkMode | None, Query(description="A work mode they must be open to.")
]


@router.get("/jobs/{job}/search")
def search_candidates(
    job: str,
    ctx: Ctx,
    q: Words = "",
    skill: Skill = None,
    min_level: MinLevel = None,
    location: Location = None,
    work_mode: Mode = None,
) -> SearchResults:
    """Search the candidates who let employers find them for jobs like this one.

    Only candidates with an approved profile, being found turned on, criteria the
    job fits, and not connected to it (those are on the shortlist). Anonymised, in
    alias order: nothing is ranked or stored. 409 until the rubric is approved.
    """
    return _results(ctx, job, False, q, skill, min_level, location, work_mode)


@router.post("/jobs/{job}/search/rank")
def rank_candidates(
    job: str,
    ctx: Ctx,
    q: Words = "",
    skill: Skill = None,
    min_level: MinLevel = None,
    location: Location = None,
    work_mode: Mode = None,
) -> SearchResults:
    """Search, and rank what is found against the job's rubric.

    With the baseline scorer, which is free. Like any matching, the matches are
    stored, which locks the rubric version, and the ranking goes in the audit log.
    """
    return _results(ctx, job, True, q, skill, min_level, location, work_mode)


@router.get("/candidates/{name}/discoverability", tags=["candidates"])
def get_discoverability(name: str, ctx: Ctx) -> Discoverability:
    """Read whether employers can find you, and for which jobs.

    Before you first turn it on, the criteria are filled in from your preferences.
    """
    return discoverability(ctx.repo, name)


@router.put("/candidates/{name}/discoverability", tags=["candidates"])
def save_discoverability(
    name: str, body: DiscoveryCriteria, ctx: Ctx
) -> Discoverability:
    """Let employers find you for these jobs. Refused (409) before you approve.

    This is your consent to be shown anonymously to the employers of matching jobs,
    ranked against their rubric, and revealed to them.
    """
    try:
        return turn_on(ctx.repo, name, body)
    except DiscoveryError as e:
        raise HTTPException(status.HTTP_409_CONFLICT, str(e)) from e


@router.delete("/candidates/{name}/discoverability", tags=["candidates"])
def stop_discoverability(name: str, ctx: Ctx) -> Discoverability:
    """Stop employers finding you. Those who already revealed you keep your thread."""
    return turn_off(ctx.repo, name)


@router.get("/candidates/{name}/invitations", tags=["candidates"])
def list_invitations(name: str, ctx: Ctx) -> list[Invitation]:
    """List the employers who found and revealed you, newest first."""
    ctx.repo.settings(name)  # 404 if there is no such candidate.
    found = [
        _invitation(ctx, p)
        for p in ctx.repo.progresses(candidate=name)
        if p.source == "search" and p.revealed_at is not None
    ]
    return sorted(found, key=lambda i: i.revealed_at, reverse=True)


@router.post("/candidates/{name}/invitations/{job}/decline", tags=["candidates"])
def decline(name: str, job: str, ctx: Ctx) -> Invitation:
    """Decline an invitation to connect. The message thread stays.

    Declining again changes nothing; 409 without an invitation or once connected.
    You can still connect later.
    """
    try:
        return _invitation(ctx, decline_invitation(ctx.repo, name, job))
    except HiringError as e:
        raise HTTPException(status.HTTP_409_CONFLICT, str(e)) from e


def _invitation(ctx: Context, progress: Progress) -> Invitation:
    key = (progress.candidate, progress.job)
    unread = ctx.repo.unread_messages(
        "employer", job=progress.job, candidate=progress.candidate
    )
    assert progress.revealed_at is not None  # An invitation follows a reveal.
    return Invitation(
        job=progress.job,
        listing=find_listing(ctx.repo, progress.job),
        revealed_at=progress.revealed_at,
        invited_at=progress.invited_at,
        answer=progress.invitation_answer,
        unread_messages=unread.get(key, 0),
        filled_at=ctx.repo.filled_at(progress.job),
        hired=progress.hired_at is not None,
    )


def _results(
    ctx: Context,
    name: str,
    ranked: bool,
    query: str,
    skill: str | None,
    min_level: SkillLevel | None,
    location: str | None,
    work_mode: WorkMode | None,
) -> SearchResults:
    try:
        job = approved_job(ctx.repo, name)
    except MatchingError as e:
        raise HTTPException(status.HTTP_409_CONFLICT, str(e)) from e
    settings = ctx.repo.job_settings(name)
    today = date.fromisoformat(settings["today"]) if settings.get("today") else None
    found = findable(ctx.repo, name)
    progresses = ctx.repo.progresses(job=name)
    revealed = [
        p
        for p in progresses
        if p.source == "search"
        and p.revealed_at is not None
        and p.invitation_answer != "connected"
    ]
    revealed.sort(key=lambda p: p.revealed_at, reverse=True)
    theirs = {p.candidate: ctx.repo.profile(p.candidate) for p in revealed}
    profiles = [*found.values(), *(x for x in theirs.values() if x is not None)]
    known_as = identities((p.id for p in profiles), job.id)

    def shown(candidate: str, profile: Profile, quotes: bool) -> AnonymousCandidate:
        github = ctx.repo.settings(candidate).get("github")
        return anonymous_candidate(
            profile,
            job.rubric,
            [github] if github else [],
            known_as=known_as[profile.id],
            quotes=quotes,
            today=today,
        )

    matched = {}
    for candidate, profile in found.items():
        card = shown(candidate, profile, False)
        wanted = ctx.repo.discoverability(candidate)
        if wanted is not None and matches_search(
            card,
            profile,
            wanted,
            query,
            skill,
            min_level,
            location,
            work_mode,
        ):
            matched[candidate] = card
    places = _rank(ctx, name, job, list(matched), today) if ranked else {}
    unread = ctx.repo.unread_messages("candidate", job=name)
    unrevealed = [
        FoundCandidate(
            **dict(card),
            progress=employer_progress(None, card.profile_id),
            rank=places.get(candidate, (None, None))[0],
            total=places.get(candidate, (None, None))[1],
        )
        for candidate, card in matched.items()
    ]
    unrevealed.sort(key=lambda c: (c.rank or 0, c.alias))
    cards = []
    for p in revealed:
        profile = theirs[p.candidate]
        if profile is None:
            continue
        cards.append(
            FoundCandidate(
                **dict(shown(p.candidate, profile, True)),
                progress=employer_progress(
                    p, profile.id, unread.get((p.candidate, name), 0)
                ),
                contact=contact(ctx, p.candidate),
                invited_at=p.invited_at,
                invitation_answer=p.invitation_answer,
            )
        )
    skills = chart_skills(job.rubric)
    return SearchResults(
        candidates=unrevealed,
        revealed=cards,
        ranked=ranked,
        rubric=job.rubric,
        skills=skills,
        skill_categories=skill_categories(skills),
        reveal_quota=job.reveal_quota,
        reveals_used=sum(p.revealed_at is not None for p in progresses),
    )


def _rank(
    ctx: Context, name: str, job: Job, candidates: list[str], today: date | None
) -> dict[str, tuple[int, float | None]]:
    """Match the candidates found against the rubric: their rank and total."""
    if not candidates:
        return {}
    matching = match_job(
        ctx.repo,
        name,
        lambda _name, _settings: BaselineScorer(today=today),
        candidates=candidates,
        today=today,
        pool="findable",
    )
    ids: dict[UUID, str] = {r.match.id: n for n, r in matching.results.items()}
    return {ids[r.match.id]: (r.rank, r.total) for r in matching.ranking}
