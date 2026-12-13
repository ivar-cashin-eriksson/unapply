"""Hiring routes: reveal a candidate, request an application, apply or decline.

The employer's actions on a shortlisted candidate go in one order: reveal (see who
they are), then request an application, which the candidate answers by applying or
declining. Requesting is refused until the candidate is revealed. At any step, the
employer can also decline a candidate, taking them off the shortlist, and undo that;
the candidate stays connected. Connecting to a
job is the candidate's consent to be revealed, so there is no accept step; no
payment is taken, but where it would be, a charge intent is recorded, and each
reveal goes in the audit log. Last, the employer fills the job, naming who they
hired, which closes it for good and tells everyone else.

Employer routes are under `/jobs/<job>`, the candidate's under `/candidates/<name>`.
A candidate's contact details, given by the candidate, reach an employer only once
that employer reveals them.
"""

from __future__ import annotations

from datetime import datetime
from pathlib import Path
from typing import Annotated, Any
from uuid import UUID

from fastapi import APIRouter, File, Form, HTTPException, Response, UploadFile, status

from unapply.api.candidates import demos
from unapply.api.deps import AllowAPI, Context, Ctx, download
from unapply.api.models import (
    Connection,
    ContactForm,
    DemoAnswers,
    EmployerProgress,
    FillForm,
    FillState,
    Hireable,
)
from unapply.app import demo
from unapply.evaluation.pool import DEFAULT_POOL
from unapply.jobs.board import connected, find_listing
from unapply.jobs.cv import CVDraft, demo_cv_recording, draft_cv, tailor_cv
from unapply.jobs.hiring import (
    APPLICATION_SUFFIXES,
    Answer,
    Contact,
    HiringError,
    NotOnJob,
    Progress,
    Stage,
    answer,
    candidate_on_job,
    contact_from_cv,
    decline_candidate,
    fill_job,
    request_application,
    reveal,
)
from unapply.jobs.messages import send, thread
from unapply.llm import (
    API_SWITCH,
    APICallsDisabled,
    ReplayLLM,
    StructuredLLM,
    api_calls_allowed,
)

MAX_APPLICATION_BYTES = 10 * 1024 * 1024
MAX_APPLICATION_FILES = 5

router = APIRouter(tags=["hiring"])


@router.post("/jobs/{job}/candidates/{profile_id}/reveal")
def reveal_candidate(
    job: str, profile_id: UUID, ctx: Ctx, response: Response
) -> EmployerProgress:
    """Reveal a candidate: their name, contact details and quotes.

    Anyone connected to the job can be revealed: connecting was their consent. So
    can a candidate a search finds, who turned on being found. No
    payment is taken; a charge intent is recorded where it would be, and the reveal
    goes in the audit log. Limited by the job's reveal quota (409 when used up).
    Revealing again changes nothing (200 instead of 201).
    """
    try:
        progress, new = reveal(ctx.repo, job, profile_id)
    except NotOnJob as e:
        raise _not_on_job() from e
    except HiringError as e:
        raise HTTPException(status.HTTP_409_CONFLICT, str(e)) from e
    response.status_code = status.HTTP_201_CREATED if new else status.HTTP_200_OK
    return employer_progress(progress, profile_id, _unread(ctx, progress))


@router.post("/jobs/{job}/candidates/{profile_id}/request-application")
def request_candidate_application(
    job: str, profile_id: UUID, ctx: Ctx, response: Response
) -> EmployerProgress:
    """Ask a revealed candidate to apply. Refused (409) before they are revealed.

    The candidate sees the request in their app and applies or declines. Asking
    again changes nothing (200 instead of 201).
    """
    try:
        progress, new = request_application(ctx.repo, job, profile_id)
    except NotOnJob as e:
        raise _not_on_job() from e
    except HiringError as e:
        raise HTTPException(status.HTTP_409_CONFLICT, str(e)) from e
    response.status_code = status.HTTP_201_CREATED if new else status.HTTP_200_OK
    return employer_progress(progress, profile_id, _unread(ctx, progress))


@router.post("/jobs/{job}/candidates/{profile_id}/decline")
def employer_decline(
    job: str, profile_id: UUID, ctx: Ctx, response: Response
) -> EmployerProgress:
    """Decline a connected candidate: take them off the shortlist, at any step.

    They stay connected, and their progress and messages stay as they were; the
    candidate isn't told. The decline goes in the audit log. Declining again changes
    nothing (200 instead of 201).
    """
    return _decline(ctx, job, profile_id, response, undo=False)


@router.delete("/jobs/{job}/candidates/{profile_id}/decline")
def employer_undo_decline(
    job: str, profile_id: UUID, ctx: Ctx, response: Response
) -> EmployerProgress:
    """Take a decline back: the candidate is on the shortlist again.

    Goes in the audit log. Undoing when not declined changes nothing.
    """
    return _decline(ctx, job, profile_id, response, undo=True)


@router.get("/jobs/{job}/fill")
def fill_state(job: str, ctx: Ctx) -> FillState:
    """Say whether the job is filled, and list who can be or was marked as hired."""
    filled_at = ctx.repo.filled_at(job)  # 404 if there is no such job.
    found = [
        Hireable(
            profile_id=p.revealed_profile_id,
            name=contact(ctx, p.candidate).name,
            hired=p.hired_at is not None,
        )
        for p in ctx.repo.progresses(job=job)
        if p.revealed_at is not None and p.revealed_profile_id is not None
    ]
    return FillState(
        filled_at=filled_at, candidates=sorted(found, key=lambda c: c.name.casefold())
    )


@router.post("/jobs/{job}/fill")
def fill(job: str, body: FillForm, ctx: Ctx) -> FillState:
    """Close the job for good, naming the candidates hired. It can't be undone.

    The job leaves the board and searches, and no one can connect, be revealed, be
    asked to apply, apply or be declined any more. Everyone else on it is shown that
    the position has been filled. Messages can still be sent. Refused (409) if it is
    already filled or someone named isn't revealed.
    """
    try:
        fill_job(ctx.repo, job, body.hired)
    except NotOnJob as e:
        raise _not_on_job() from e
    except HiringError as e:
        raise HTTPException(status.HTTP_409_CONFLICT, str(e)) from e
    return fill_state(job, ctx)


@demos.post("/jobs/{job}/answers", tags=["demos"])
def play_candidates(job: str, ctx: Ctx) -> DemoAnswers:
    """Have a demo job's made-up candidates answer the employer, for free.

    Each synthetic pool candidate the employer asked to apply, and who hasn't
    answered, applies with a short letter made from their profile; each revealed
    one whose thread ends with the employer's message writes back. Real candidates,
    demo ones included, only ever answer for themselves, and no model is called.
    Refused (409) for a job that isn't a demo, or once it is filled.
    """
    if not ctx.repo.job_settings(job).get("demo"):
        raise HTTPException(
            status.HTTP_409_CONFLICT,
            "Only the made-up candidates of a demo job answer by themselves.",
        )
    if ctx.repo.filled_at(job) is not None:
        raise HTTPException(
            status.HTTP_409_CONFLICT,
            "The job is filled: its candidates don't answer any more.",
        )
    listing = find_listing(ctx.repo, job)
    title = listing.title if listing is not None else "the job"
    applied = replied = 0
    for progress in ctx.repo.progresses(job=job):
        name = progress.candidate
        if not ctx.repo.settings(name).get("pool") or progress.revealed_at is None:
            continue
        asked = progress.requested_at is not None
        if asked and progress.answer is None:
            profile = ctx.repo.profile(name)
            headline = profile.headline if profile is not None else ""
            letter = _demo_letter(title, headline, contact(ctx, name).name)
            _answer(ctx, name, job, "applied", letter)
            applied += 1
        messages = thread(ctx.repo, name, job)
        if messages and messages[-1].sender == "employer":
            send(
                ctx.repo,
                name,
                job,
                "candidate",
                DEMO_REPLY_ASKED if asked else DEMO_REPLY,
            )
            replied += 1
    return DemoAnswers(applied=applied, replied=replied)


DEMO_REPLY = (
    "Thanks for getting in touch! Happy to talk about the role: what suits you?"
)
DEMO_REPLY_ASKED = (
    "Thank you! I've sent my application, and look forward to hearing from you."
)


def _demo_letter(title: str, headline: str, signature: str) -> str:
    """Write a made-up candidate's short application letter from their headline."""
    about = f"{headline.strip().rstrip('.')}.\n\n" if headline.strip() else ""
    return (
        f"Thank you for asking me to apply for {title}.\n\n{about}"
        "I'd be glad to talk about the role, and how I could help your team.\n\n"
        f"Best regards,\n{signature}"
    )


@router.get("/jobs/{job}/candidates/{profile_id}/files/{file_id}")
def application_file(job: str, profile_id: UUID, file_id: int, ctx: Ctx) -> Response:
    """Download a file a candidate sent with their application.

    Only once they applied; 404 otherwise, as for a file that isn't theirs.
    """
    try:
        candidate = candidate_on_job(ctx.repo, job, profile_id)
    except NotOnJob as e:
        raise _not_on_job() from e
    progress = ctx.repo.progress(candidate, job)
    found = ctx.repo.application_file(candidate, job, file_id)
    if progress is None or progress.answer != "applied" or found is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "No such application file.")
    return download(*found)


@router.get("/candidates/{name}/contact", tags=["candidates"])
def get_contact(name: str, ctx: Ctx) -> Contact:
    """Read the name and contact details an employer sees once they reveal you."""
    return contact(ctx, name)


@router.put("/candidates/{name}/contact", tags=["candidates"])
def save_contact(name: str, body: ContactForm, ctx: Ctx) -> Contact:
    """Set the name and contact details an employer sees once they reveal you.

    Refused (409) for demo candidates, whose details come from their CV.
    """
    settings = ctx.repo.settings(name)
    if settings.get("demo"):
        raise HTTPException(
            status.HTTP_409_CONFLICT, "A demo candidate's details come from their CV."
        )
    given = Contact(
        name=body.name.strip(),
        email=(body.email or "").strip() or None,
        phone=(body.phone or "").strip() or None,
    )
    ctx.repo.save_settings(name, {**settings, "contact": given.model_dump()})
    return contact(ctx, name)


@router.post("/candidates/{name}/applications/{job}", tags=["candidates"])
def apply(
    name: str,
    job: str,
    ctx: Ctx,
    letter: Annotated[str, Form(description="A cover letter or other text.")] = "",
    files: Annotated[
        list[UploadFile] | None, File(description="A CV, a cover letter, ...")
    ] = None,
) -> Connection:
    """Apply for a job whose employer asked you to: a letter, files, or both.

    Refused (409) if the employer hasn't asked, or you already answered. Files are
    PDF, Markdown, text or word processor documents, up to 10 MB and 5 files.
    """
    checked = _checked(files or [])
    _answer(ctx, name, job, "applied", letter, checked)
    return connection(ctx, name, job)


@router.post("/candidates/{name}/applications/{job}/decline", tags=["candidates"])
def decline(name: str, job: str, ctx: Ctx) -> Connection:
    """Decline the employer's request to apply. Refused (409) once answered."""
    _answer(ctx, name, job, "declined")
    return connection(ctx, name, job)


@router.post("/candidates/{name}/applications/{job}/cv-draft", tags=["candidates"])
def cv_draft(
    name: str,
    job: str,
    ctx: Ctx,
    tailored: bool = False,
    allow_api: AllowAPI = False,
) -> CVDraft:
    """Draft a CV, in Markdown, for a job whose employer asked you to apply.

    From your reviewed profile, with your skills by name only. With `tailored`, a
    model writes it to suit the job ad: a paid call, refused (403) unless allowed,
    except for the demo candidates' recorded drafts. Refused (409) if the employer
    hasn't asked, or you already answered. Nothing is stored.
    """
    progress = ctx.repo.progress(name, job)
    if (
        progress is None
        or progress.stage != Stage.REQUESTED
        or ctx.repo.filled_at(job) is not None
    ):
        raise HTTPException(
            status.HTTP_409_CONFLICT,
            "A CV is drafted while an employer waits for your application.",
        )
    profile = ctx.repo.profile(name)
    if not tailored:
        return draft_cv(profile, contact(ctx, name))
    listing = find_listing(ctx.repo, job)
    ad = listing.ad if listing else ""
    if not ad:
        raise HTTPException(status.HTTP_409_CONFLICT, "The job has no ad to suit.")
    settings = ctx.repo.settings(name)
    llm = _cv_model(ctx, settings, ad, allow_api)
    names = [settings["github"]] if settings.get("github") else []
    return tailor_cv(profile, contact(ctx, name), ad, llm, names)


def _cv_model(
    ctx: Context, settings: dict[str, Any], ad: str, allow: bool
) -> StructuredLLM:
    """Replay a demo candidate's recorded CV, else Claude if paid calls are allowed."""
    recording = demo_cv_recording(settings, ad)
    if recording is not None:
        return ReplayLLM(recording)
    if not (allow or api_calls_allowed()):
        raise APICallsDisabled(
            "tailoring a CV would make a paid API call, which is off. Add "
            f"?allow_api=true to the request to allow it, or set {API_SWITCH}=1."
        )
    return ctx.llm_factory("cv", True)


@router.get(
    "/candidates/{name}/applications/{job}/files/{file_id}", tags=["candidates"]
)
def own_application_file(name: str, job: str, file_id: int, ctx: Ctx) -> Response:
    """Download a file you sent with your application."""
    found = ctx.repo.application_file(name, job, file_id)
    if found is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "No such application file.")
    return download(*found)


def employer_progress(
    progress: Progress | None,
    profile_id: UUID,
    unread_messages: int = 0,
    declined_at: datetime | None = None,
) -> EmployerProgress:
    """Describe a candidate's progress as the employer sees it: no names.

    Parameters
    ----------
    progress : Progress or None
        The candidate's progress on the job, or None before a reveal.
    profile_id : UUID
        The candidate, as the shortlist shows them.
    unread_messages : int, optional
        Messages from the candidate the employer hasn't read.
    declined_at : datetime or None, optional
        When the employer declined the candidate, if they did.

    Returns
    -------
    EmployerProgress
        The stage and its times, and the application once sent.
    """
    if progress is None:
        return EmployerProgress(profile_id=profile_id, declined_at=declined_at)
    applied = progress.answer == "applied"
    return EmployerProgress(
        profile_id=profile_id,
        stage=progress.stage,
        revealed_at=progress.revealed_at,
        requested_at=progress.requested_at,
        answered_at=progress.answered_at,
        letter=progress.letter if applied else "",
        files=progress.files if applied else [],
        unread_messages=unread_messages,
        declined_at=declined_at,
    )


def contact(ctx: Context, name: str) -> Contact:
    """Find a candidate's name and contact details.

    Parameters
    ----------
    ctx : Context
        The app's context.
    name : str
        The candidate.

    Returns
    -------
    Contact
        What the candidate gave; for demo candidates, what their CV says; else
        their name in the database alone.

    Raises
    ------
    NotFound
        If there is no such candidate.
    """
    settings = ctx.repo.settings(name)
    if settings.get("contact"):
        return Contact.model_validate(settings["contact"])
    cv = None
    if settings.get("pool"):
        cv = DEFAULT_POOL / settings["pool"] / "material" / "cv.md"
    elif settings.get("demo"):
        cv = demo.FIXTURE / "material" / "cv.md"
    if cv is not None and cv.is_file():
        return contact_from_cv(cv.read_text(encoding="utf-8"), name)
    return Contact(name=name)


def connection(ctx: Context, name: str, job: str) -> Connection:
    """Describe a candidate's connection to a job, with how far they got.

    Parameters
    ----------
    ctx : Context
        The app's context.
    name : str
        The candidate.
    job : str
        The job.

    Returns
    -------
    Connection
        The connection; for a pool candidate of a demo job, who is connected
        without having connected, the time the job was posted.

    Raises
    ------
    NotFound
        If there is no such candidate or job.
    HTTPException
        404 if the candidate isn't connected to the job.
    """
    consent = ctx.repo.consent(name, job)
    if consent is None and name not in connected(ctx.repo, job):
        raise HTTPException(status.HTTP_404_NOT_FOUND, f"Not connected to {job!r}.")
    progress = ctx.repo.progress(name, job)
    listing = find_listing(ctx.repo, job)
    connected_at = (
        consent.granted_at
        if consent
        else (listing.posted_at if listing else datetime.now())
    )
    return Connection(
        job=job,
        connected_at=connected_at,
        listing=listing,
        stage=progress.stage if progress else Stage.CONNECTED,
        progress=progress,
        unread_messages=ctx.repo.unread_messages(
            "employer", job=job, candidate=name
        ).get((name, job), 0),
        filled_at=ctx.repo.filled_at(job),
        hired=progress is not None and progress.hired_at is not None,
    )


def _answer(
    ctx: Context,
    name: str,
    job: str,
    choice: Answer,
    letter: str = "",
    files: list[tuple[str, bytes]] | None = None,
) -> None:
    try:
        answer(ctx.repo, name, job, choice, letter, files or [])
    except HiringError as e:
        raise HTTPException(status.HTTP_409_CONFLICT, str(e)) from e


def _checked(files: list[UploadFile]) -> list[tuple[str, bytes]]:
    """Check uploaded application files; nothing is stored if one is refused."""
    files = [f for f in files if f.filename]
    if len(files) > MAX_APPLICATION_FILES:
        raise HTTPException(
            status.HTTP_422_UNPROCESSABLE_CONTENT,
            f"at most {MAX_APPLICATION_FILES} files",
        )
    checked = []
    for f in files:
        filename = Path(f.filename or "").name
        if not filename or filename.startswith("."):
            raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "no file name")
        if Path(filename).suffix.lower() not in APPLICATION_SUFFIXES:
            raise HTTPException(
                status.HTTP_422_UNPROCESSABLE_CONTENT,
                f"{filename}: use one of {', '.join(sorted(APPLICATION_SUFFIXES))}",
            )
        content = f.file.read(MAX_APPLICATION_BYTES + 1)
        if len(content) > MAX_APPLICATION_BYTES:
            raise HTTPException(
                status.HTTP_413_CONTENT_TOO_LARGE,
                f"{filename} is over {MAX_APPLICATION_BYTES // 1024 // 1024} MB",
            )
        checked.append((filename, content))
    return checked


def _decline(
    ctx: Context, job: str, profile_id: UUID, response: Response, *, undo: bool
) -> EmployerProgress:
    """Decline a candidate or undo it, and describe their progress afterwards."""
    try:
        declined_at, changed = decline_candidate(ctx.repo, job, profile_id, undo=undo)
        candidate = candidate_on_job(ctx.repo, job, profile_id)
    except NotOnJob as e:
        raise _not_on_job() from e
    except HiringError as e:
        raise HTTPException(status.HTTP_409_CONFLICT, str(e)) from e
    if not undo:
        response.status_code = (
            status.HTTP_201_CREATED if changed else status.HTTP_200_OK
        )
    progress = ctx.repo.progress(candidate, job)
    unread = _unread(ctx, progress) if progress else 0
    return employer_progress(progress, profile_id, unread, declined_at)


def _unread(ctx: Context, progress: Progress) -> int:
    """Count the candidate's messages on the job that the employer hasn't read."""
    found = ctx.repo.unread_messages(
        "candidate", job=progress.job, candidate=progress.candidate
    )
    return found.get((progress.candidate, progress.job), 0)


def _not_on_job() -> HTTPException:
    return HTTPException(
        status.HTTP_404_NOT_FOUND, "No such candidate connected to this job."
    )
