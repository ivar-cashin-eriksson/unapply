"""Job routes: the ad, rubric extraction and the recruiter's edits.

These are the employer's routes. The rubric is never shown to candidates.
"""

from __future__ import annotations

import yaml
from fastapi import APIRouter, HTTPException, Request, Response, status

from unapply.api.access import demo_employer, signed_in
from unapply.api.candidates import demos, free_name
from unapply.api.deps import AllowAPI, Context, Ctx
from unapply.api.models import JobAd, JobSummary, NewJob, RubricExtraction, RubricForm
from unapply.app import demo
from unapply.jobs.board import closing_date, job_links
from unapply.jobs.employers import (
    Employer,
    employer_jobs,
    employer_key,
    employers,
    job_employer,
)
from unapply.jobs.extract import extract_job
from unapply.jobs.sheet import apply_rubric_sheet
from unapply.schemas import Job, Rubric

router = APIRouter(prefix="/jobs", tags=["jobs"])
accounts = APIRouter(prefix="/employers", tags=["jobs"])

DEMO_EMPLOYER = "Fjord Grocery ApS"
"""The company in the Fjord Grocery demo's ad, whose account its demos open."""


RESERVED_NAMES = {"messages"}
"""Job names the web app uses for its own pages under `/jobs/`."""


@router.post("", status_code=status.HTTP_201_CREATED)
def create_job(body: NewJob, request: Request, ctx: Ctx) -> JobSummary:
    """Create a job with its ad, before the rubric is extracted.

    The job belongs to the signed-in company. A demo account only holds demo jobs
    (403). "messages" is refused (409): it is the address of the employer's messages
    page.
    """
    user = signed_in(request, "employer")
    if user is not None and user.demo:
        raise HTTPException(
            status.HTTP_403_FORBIDDEN,
            "A demo company only has demo jobs. Create an account to add your own.",
        )
    if body.name in RESERVED_NAMES:
        raise HTTPException(
            status.HTTP_409_CONFLICT, f"The name {body.name!r} is reserved."
        )
    try:
        ctx.repo.create_job(
            body.name,
            ad=body.ad,
            company=body.company,
            title=body.title,
            employer=user.company if user else body.employer,
        )
    except ValueError as e:
        raise HTTPException(status.HTTP_409_CONFLICT, str(e)) from e
    return summary(ctx, body.name)


@router.get("")
def list_jobs(request: Request, ctx: Ctx, employer: str | None = None) -> list[str]:
    """List the jobs' names, all or one employer's.

    `employer` is a company, compared without case; a job belongs to the account
    that created it, or else to the company in its ad. A signed-in company only
    sees its own.
    """
    user = signed_in(request, "employer")
    if user is not None:
        employer = user.company
    if employer is None:
        return ctx.repo.job_names()
    return employer_jobs(ctx.repo, employer)


@accounts.get("")
def list_employers(request: Request, ctx: Ctx) -> list[Employer]:
    """List the employer accounts: each company with a job, its jobs and those filled.

    A signed-in company only sees itself.
    """
    found = employers(ctx.repo)
    user = signed_in(request, "employer")
    if user is None:
        return found
    own = employer_key(user.company or "")
    return [e for e in found if employer_key(e.name) == own]


@router.get("/{name}")
def get_job(name: str, ctx: Ctx) -> JobSummary:
    """Show where a job is: its ad and rubric version."""
    return summary(ctx, name)


@router.put("/{name}/ad")
def set_ad(name: str, body: JobAd, ctx: Ctx) -> JobSummary:
    """Set the job ad to extract a rubric from, its vacancies, closing date and links.

    The current rubric stays until the ad is extracted again; the vacancies, the
    closing date and the links change at once, also on the job board. A demo's ad
    is fixed, so only those and its salary can change. Nothing can change once the
    position is filled (409).
    """
    _need_open(ctx, name)
    settings = ctx.repo.job_settings(name)
    if settings.get("demo"):
        if body.ad != settings.get("ad"):
            raise HTTPException(
                status.HTTP_409_CONFLICT,
                "The demo's ad is fixed, so the recorded answer fits it; only its "
                "vacancies, salary, closing date and links can change.",
            )
        changed = body.model_dump(
            mode="json",
            include={
                "vacancies",
                "closes_on",
                "salary_max",
                "salary_currency",
                "links",
            },
        )
    else:
        changed = body.model_dump(mode="json")
    ctx.repo.save_job_settings(name, {**settings, **changed})
    job = ctx.repo.job(name)
    if job is not None and job.vacancies != body.vacancies:
        updated = job.model_copy(update={"vacancies": body.vacancies})
        ctx.repo.save_job(name, updated, "vacancies")
    return summary(ctx, name)


@router.post("/{name}/extract")
def extract(name: str, ctx: Ctx, allow_api: AllowAPI = False) -> RubricExtraction:
    """Extract a draft rubric from the ad (a model call).

    Replaces the job and its rubric, unless candidates were matched against it.
    The job keeps the vacancies set with the ad.
    Every criterion quotes the ad; criteria whose quote isn't in it are dropped.
    Refused (409), before any model call, once the position is filled.
    """
    _need_open(ctx, name)
    settings = ctx.repo.job_settings(name)
    ad = settings.get("ad") or ""
    if not ad.strip():
        raise HTTPException(status.HTTP_409_CONFLICT, "Set the job ad first.")
    llm = ctx.model(settings, "rubric", allow_api)
    result = extract_job(
        ad, llm, company=settings.get("company"), title=settings.get("title")
    )
    job = result.job.model_copy(update={"vacancies": settings.get("vacancies", 1)})
    ctx.repo.save_job(name, job, "extracted")
    return RubricExtraction(job=job, dropped=result.dropped)


@router.get("/{name}/rubric")
def get_rubric(name: str, ctx: Ctx) -> Rubric:
    """Read the current rubric: hard filters and criteria, each quoting the ad."""
    return _need_job(ctx, name).rubric


@router.get("/{name}/rubric/{version}")
def get_rubric_version(name: str, version: int, ctx: Ctx) -> Rubric:
    """Read an earlier version of the rubric."""
    rubric = ctx.repo.rubric(_need_job(ctx, name).id, version)
    if rubric is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, f"No rubric version {version}.")
    return rubric


@router.put("/{name}/rubric")
def save_rubric(name: str, body: RubricForm, ctx: Ctx) -> Rubric:
    """Save the recruiter's edit of the rubric, and approve it if asked.

    Criteria left out of the form, or with `keep` false, are removed; criteria
    without an id are added. Any change raises the version; a version that
    candidates were matched against never changes. Refused (409) once the position
    is filled.
    """
    _need_open(ctx, name)
    job = _need_job(ctx, name)
    updated = apply_rubric_sheet(job, rubric_sheet(job, body))
    ctx.repo.save_job(name, updated, "rubric")
    return updated.rubric


@demos.post("/job", status_code=status.HTTP_201_CREATED, tags=["demos"])
def create_demo_job(
    request: Request, response: Response, ctx: Ctx, employer: str | None = None
) -> JobSummary:
    """Create a Fjord Grocery demo job, which replays a recorded rubric for free.

    Named "fjord-grocery-demo", or with a number if taken. Its ad is fixed, so the
    recording fits it. It belongs to the signed-in company; signed out, the browser
    is signed in to a demo account of Fjord Grocery ApS. Without accounts it belongs
    to `employer`, if given.
    """
    if not demo.available():
        raise HTTPException(status.HTTP_404_NOT_FOUND, "The demo isn't installed.")
    company = demo_employer(request, response, DEMO_EMPLOYER, employer)
    name = free_name(ctx.repo.job_names(), "fjord-grocery-demo")
    ad = (demo.JOB_FIXTURE / "ad.md").read_text(encoding="utf-8")
    ctx.repo.create_job(
        name,
        demo=True,
        ad=ad,
        company=None,
        title=None,
        employer=company,
    )
    return summary(ctx, name)


def summary(ctx: Context, name: str) -> JobSummary:
    """Describe where a job is.

    Parameters
    ----------
    ctx : Context
        The app's context.
    name : str
        The job.

    Returns
    -------
    JobSummary
        The ad, rubric version, approval and history.

    Raises
    ------
    NotFound
        If there is no such job.
    """
    settings = ctx.repo.job_settings(name)
    job = ctx.repo.job(name)
    ad = JobAd(
        ad=settings.get("ad") or (job.ad_text if job else ""),
        company=settings.get("company") or (job.company if job else None),
        title=settings.get("title") or (job.title if job else None),
        vacancies=job.vacancies if job else settings.get("vacancies", 1),
        closes_on=closing_date(settings),
        salary_max=settings.get("salary_max"),
        salary_currency=settings.get("salary_currency"),
        links=job_links(settings),
    )
    return JobSummary(
        name=name,
        employer=job_employer(settings, job),
        demo=bool(settings.get("demo")),
        ad=ad,
        has_rubric=job is not None,
        rubric_version=job.rubric.version if job else None,
        approved=bool(job and job.rubric.approved_at),
        history=ctx.repo.job_history(name),
        filled_at=ctx.repo.filled_at(name),
        hired=[
            p.revealed_profile_id
            for p in ctx.repo.progresses(job=name)
            if p.hired_at is not None and p.revealed_profile_id is not None
        ],
    )


def rubric_sheet(job: Job, form: RubricForm) -> str:
    """Turn a rubric form into a rubric sheet, so the sheet's checks apply.

    Parameters
    ----------
    job : Job
        The job edited.
    form : RubricForm
        The recruiter's edit.

    Returns
    -------
    str
        A sheet for `unapply.jobs.sheet.apply_rubric_sheet`.
    """
    sheet = {"job": str(job.id), **form.model_dump(mode="json")}
    return yaml.safe_dump(sheet, allow_unicode=True, sort_keys=False)


def _need_open(ctx: Context, name: str) -> None:
    if ctx.repo.filled_at(name) is not None:
        raise HTTPException(
            status.HTTP_409_CONFLICT,
            "The position is filled, so the job ad and rubric can't change.",
        )


def _need_job(ctx: Context, name: str) -> Job:
    job = ctx.repo.job(name)
    if job is None:
        raise HTTPException(
            status.HTTP_409_CONFLICT, "Extract a rubric from the job ad first."
        )
    return job
