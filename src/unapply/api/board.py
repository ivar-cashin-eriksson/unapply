"""Job board routes: browse and read listings, and connect a profile to a job.

Candidate routes. A listing is the ad, its vacancies and what it can be filtered by,
never the rubric. A candidate's fit for each job is a coarse band from their own
levels and the hard filters they miss, and after connecting their place in the
ranking. Connecting is the candidate's consent for that job: it lets the
job match and rank their profile anonymously, and the employer reveal it later. It
can be withdrawn until the employer reveals the candidate.
"""

from __future__ import annotations

from typing import Annotated

from fastapi import APIRouter, HTTPException, Query, status
from pydantic import BaseModel

from unapply.api.candidates import demos
from unapply.api.deps import Context, Ctx
from unapply.api.hiring import connection
from unapply.api.models import BoardDemo, Connection
from unapply.app import demo
from unapply.app.forms import candidate_view
from unapply.evaluation.pool import load_pool, store_board
from unapply.jobs.board import (
    Board,
    ConnectError,
    Listing,
    Seniority,
    connect,
    find_listing,
    is_connected,
    listings,
    search,
    withdraw,
)
from unapply.jobs.fit import BoardSort, Fit, FitFilter, arrange, fit, fits
from unapply.jobs.outcomes import CandidateJobs, candidate_jobs
from unapply.jobs.prep import PrepQuestion, ask_questions, prep_questions
from unapply.schemas import WorkMode

router = APIRouter(tags=["job board"])


@router.get("/board")
def board(
    ctx: Ctx,
    q: Annotated[
        str, Query(description="Words to find in the title, company or ad.")
    ] = "",
    location: Annotated[
        str | None, Query(description="Jobs in this place, and remote jobs.")
    ] = None,
    work_mode: Annotated[
        WorkMode | None, Query(description="Jobs offering this work mode.")
    ] = None,
    seniority: Annotated[
        Seniority | None, Query(description="Jobs at this seniority.")
    ] = None,
    work_permit: Annotated[
        str | None,
        Query(
            description="Jobs open to someone with this work permit (an ISO "
            "country code or `EU`): those asking for none, or only for permits it "
            "covers."
        ),
    ] = None,
    min_vacancies: Annotated[
        int | None, Query(ge=1, description="Jobs hiring at least this many.")
    ] = None,
    skill: Annotated[
        list[str] | None,
        Query(
            description="Jobs whose ad names this skill, by any name the taxonomy "
            "knows, or a skill that builds on it (`pytorch` for `python`, noted in "
            "`skills_via`). Repeat for several: the ad must name each."
        ),
    ] = None,
    candidate: Annotated[
        str | None,
        Query(description="The candidate whose fit `fit` and `sort=fit` use."),
    ] = None,
    fit: Annotated[
        FitFilter | None,
        Query(
            description="Jobs where the candidate's fit is this band, or `not_met`: "
            "jobs with a hard filter they don't meet. Needs `candidate`."
        ),
    ] = None,
    sort: Annotated[
        BoardSort,
        Query(
            description="`newest` first, `closing` soonest first, best `fit` "
            "first, fewest connected (`applicants`) first, or most `vacancies` "
            "first. Ties are newest first, and jobs with nothing to sort by "
            "last. `fit` needs `candidate`."
        ),
    ] = BoardSort.NEWEST,
    reverse: Annotated[
        bool, Query(description="Sort the other way; ties stay newest first.")
    ] = False,
) -> Board:
    """Browse and search the job board: jobs whose rubric is approved, newest first.

    Each listing has the ad, vacancies, closing date, place, work modes, work
    permits, seniority and the skills the ad names, never the rubric. It can be
    sorted by date posted, closing date, connected candidates or vacancies. With a
    candidate, it can also keep the jobs by their fit band, or the jobs whose
    requirements they don't meet, and sort best fit first; the fit is worked out on
    their own levels and nothing is stored.
    """
    found = search(
        listings(ctx.repo),
        q,
        location,
        work_mode,
        seniority,
        work_permit=work_permit,
        min_vacancies=min_vacancies,
        skills=skill,
    )
    by_job: dict[str, Fit] = {}
    if fit is not None or sort is BoardSort.FIT:
        if candidate is None:
            raise HTTPException(
                status.HTTP_422_UNPROCESSABLE_CONTENT,
                "Filtering or sorting by fit needs a candidate.",
            )
        by_job = {f.job: f for f in fits(ctx.repo, candidate)}
    return found.model_copy(
        update={"listings": arrange(found.listings, by_job, fit, sort, reverse)}
    )


@router.get("/board/{job}")
def read_listing(job: str, ctx: Ctx) -> Listing:
    """Read one listing in full: the ad and the vacancies, not the rubric."""
    return _listing(ctx, job)


@router.get("/candidates/{name}/connections", tags=["candidates"])
def list_connections(name: str, ctx: Ctx) -> list[Connection]:
    """List the jobs a candidate connected their profile to, newest first.

    Each says how far they got: revealed, asked to apply, applied or declined.
    """
    ctx.repo.settings(name)  # 404 if there is no such candidate.
    found = []
    for job in ctx.repo.job_names():
        consent = ctx.repo.consent(name, job)
        if consent is not None:
            found.append(connection(ctx, name, job))
    return sorted(found, key=lambda c: c.connected_at, reverse=True)


@router.get("/candidates/{name}/jobs", tags=["candidates"])
def list_candidate_jobs(name: str, ctx: Ctx) -> CandidateJobs:
    """List the jobs a candidate is connected to, how far they got, and the rate.

    Each job has its stage, the candidate's fit, and how they compare with the
    others it revealed, asked to apply, or who applied, whatever their own stage:
    from own levels only, and only for a group of at least five others. Never a
    weight, criterion or anything about one other candidate.
    """
    return candidate_jobs(ctx.repo, name)


@router.get("/candidates/{name}/fit", tags=["candidates"])
def list_fits(name: str, ctx: Ctx) -> list[Fit]:
    """How well the candidate fits each job on the board, in board order.

    A coarse band from their own levels only, the hard filters they don't meet as
    the ad names them, and once connected their place in the job's latest
    ranking. Never a score, criterion, weight or minimum level, and nothing from
    the assessment. Free, and nothing is stored.
    """
    return fits(ctx.repo, name)


@router.get("/candidates/{name}/fit/{job}", tags=["candidates"])
def read_fit(name: str, job: str, ctx: Ctx) -> Fit:
    """How well the candidate fits one job on the board (see `GET .../fit`)."""
    found = fit(ctx.repo, name, job)
    if found is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, f"No job {job!r} on the board.")
    return found


class Prep(BaseModel):
    """Interview preparation: what the candidate may be asked, and may ask."""

    asked: list[PrepQuestion]
    to_ask: list[PrepQuestion]


@router.get("/candidates/{name}/prep/{job}", tags=["candidates"])
def read_prep(name: str, job: str, ctx: Ctx) -> Prep:
    """Questions to prepare for an interview for this job, and to ask in it.

    `asked` are questions the candidate might be asked, `to_ask` questions they
    could ask. Written without a model from the ad and the candidate's own
    profile; nothing from the rubric or the assessment. Free, and nothing is
    stored. Refused (409) unless the candidate is connected to the job; without a
    profile `asked` is empty.
    """
    ctx.repo.settings(name)  # NotFound if there is no such candidate.
    found = _listing(ctx, job)
    if not is_connected(ctx.repo, name, job):
        raise HTTPException(
            status.HTTP_409_CONFLICT, "Connect to the job to prepare for it."
        )
    profile = ctx.repo.profile(name)
    if profile is None:
        return Prep(asked=[], to_ask=ask_questions(None, found))
    return Prep(
        asked=prep_questions(candidate_view(profile), found),
        to_ask=ask_questions(profile, found),
    )


@router.put("/candidates/{name}/connections/{job}", tags=["candidates"])
def connect_profile(name: str, job: str, ctx: Ctx) -> Connection:
    """Connect the candidate's approved profile to a job on the board.

    This is the candidate's consent for that job, recorded with its time: the job
    may match and rank the profile anonymously, and the employer may reveal it.
    Connecting again changes nothing. Refused (409) if the profile isn't approved.
    """
    try:
        consent = connect(ctx.repo, name, job)
    except ConnectError as e:
        raise HTTPException(status.HTTP_409_CONFLICT, str(e)) from e
    return connection(ctx, name, consent.job)


@router.delete(
    "/candidates/{name}/connections/{job}",
    status_code=status.HTTP_204_NO_CONTENT,
    tags=["candidates"],
)
def withdraw_profile(name: str, job: str, ctx: Ctx) -> None:
    """Withdraw the connection: the job's next ranking leaves the candidate out.

    Earlier audit entries stay. Refused (409) once the employer has revealed the
    candidate, and if they aren't connected.
    """
    try:
        withdraw(ctx.repo, name, job)
    except ConnectError as e:
        raise HTTPException(status.HTTP_409_CONFLICT, str(e)) from e


@demos.post("/board", status_code=status.HTTP_201_CREATED, tags=["demos"])
def create_board_demo(ctx: Ctx) -> BoardDemo:
    """Put the demo jobs on the board, with the synthetic pool connected to each.

    Eleven invented jobs from `tests/fixtures/jobs` (Fjord Grocery and ten more),
    each with its rubric approved, so they can be browsed, connected to and matched
    with the baseline scorer for free. Calling again keeps the jobs already there.
    """
    if not demo.available():
        raise HTTPException(status.HTTP_404_NOT_FOUND, "The demo isn't installed.")
    try:
        names = store_board(ctx.repo, load_pool())
    except ValueError as e:
        raise HTTPException(status.HTTP_409_CONFLICT, str(e)) from e
    return BoardDemo(jobs=names)


def _listing(ctx: Context, job: str) -> Listing:
    found = find_listing(ctx.repo, job)
    if found is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, f"No job {job!r} on the board.")
    return found
