"""What happens after the shortlist: reveal, request an application, apply or decline.

An employer's actions on a candidate go in one order:

1. **Reveal**: the employer sees who the candidate is (name, contact details, and the
   quotes behind each score). Anyone connected to the job can be revealed, as
   connecting is the candidate's consent; there is no accept step. Reveals are
   limited by the job's `reveal_quota` and recorded in the audit log. No payment is
   taken: a `ChargeIntent` is recorded where payment would happen.
2. **Request application**: only once revealed. The candidate sees the request in
   their app and then
3. **applies**, with a letter or files (or both), or **declines**. The employer sees
   the application.

Each step is kept in one `Progress` per candidate and job. Once revealed, a candidate
can't withdraw their connection (see `unapply.jobs.board.withdraw`).

A candidate who lets employers find them (`unapply.jobs.discovery`) can also be
revealed without having connected, at the same price in reveals. The employer can
then only write to them, the first message being the invitation to connect;
requesting an application and declining need the connection.

At any step, the employer can also **decline** a candidate, to take them off the
shortlist, and take that back. The candidate stays connected and nothing else
changes: their progress, messages and application stay as they were. Each decline,
and each undoing of one, goes in the audit log.

Last, once the employer has hired, they **fill** the job (`fill_job`), naming the
revealed candidates they hired. That closes the position for good: it leaves the
board and searches, and no one can connect, be revealed, be asked to apply, answer
or be declined any more. Everyone else on the job is told that it has been filled,
all in the same words, so a decline stays private. Threads stay open. Filling is
recorded in the audit log and can't be undone.
"""

from __future__ import annotations

import re
from collections.abc import Sequence
from datetime import datetime
from enum import StrEnum
from typing import TYPE_CHECKING, Literal
from uuid import UUID

from pydantic import BaseModel, Field, computed_field

from unapply.jobs.board import connected
from unapply.jobs.discovery import findable
from unapply.matching.audit import (
    decline_entry,
    fill_entry,
    hire_entry,
    reveal_entry,
)

if TYPE_CHECKING:
    from unapply.db.repository import Repository


class Stage(StrEnum):
    """How far a connected candidate has got on a job, in order."""

    CONNECTED = "connected"
    REVEALED = "revealed"
    REQUESTED = "requested"
    APPLIED = "applied"
    DECLINED = "declined"


Answer = Literal["applied", "declined"]
Source = Literal["connected", "search"]
InvitationAnswer = Literal["connected", "declined"]


class ChargeIntent(BaseModel):
    """Where payment for a reveal would be taken. Nothing is charged.

    Parameters
    ----------
    charged : bool
        Always False: there is no payment yet.
    note : str
        Says so.
    recorded_at : datetime
        When the reveal would have been paid for, local time.
    """

    charged: bool = False
    note: str = "No payment is taken: payment isn't built yet."
    recorded_at: datetime = Field(default_factory=datetime.now)


class ApplicationFile(BaseModel):
    """A file a candidate sent with their application.

    Parameters
    ----------
    id : int
        Given by the database.
    name : str
        The file name, without folders.
    size : int
        In bytes.
    uploaded_at : datetime
        When it was sent, local time.
    """

    id: int
    name: str
    size: int
    uploaded_at: datetime


class Progress(BaseModel):
    """How far a candidate got on a job after connecting, and their application.

    Parameters
    ----------
    candidate : str
        The candidate's name in the database. Never shown to an employer before a
        reveal.
    job : str
        The job's name in the database.
    revealed_at : datetime or None
        When the employer revealed them.
    revealed_profile_id : UUID or None
        The profile the employer revealed, as the shortlist showed it.
    charge : ChargeIntent or None
        Where the reveal would have been paid for.
    requested_at : datetime or None
        When the employer asked them to apply.
    answer : {"applied", "declined"} or None
        What the candidate answered, if they have.
    answered_at : datetime or None
        When.
    source : {"connected", "search"}
        Whether they had connected when revealed, or the employer found them in a
        search.
    invited_at : datetime or None
        For "search": when the employer first wrote, which is the invitation.
    invitation_answer : {"connected", "declined"} or None
        For "search": whether they connected or declined the invitation.
    hired_at : datetime or None
        When the employer filled the job naming them as hired.
    letter : str
        The application's text, such as a cover letter; empty if none.
    files : list of ApplicationFile
        Files sent with the application, in the order sent.
    """

    candidate: str
    job: str
    revealed_at: datetime | None = None
    revealed_profile_id: UUID | None = None
    charge: ChargeIntent | None = None
    requested_at: datetime | None = None
    answer: Answer | None = None
    answered_at: datetime | None = None
    source: Source = "connected"
    invited_at: datetime | None = None
    invitation_answer: InvitationAnswer | None = None
    hired_at: datetime | None = None
    letter: str = ""
    files: list[ApplicationFile] = Field(default_factory=list)

    @computed_field  # type: ignore[prop-decorator]
    @property
    def stage(self) -> Stage:
        """How far the candidate got, from the times recorded."""
        if self.answer is not None:
            return Stage(self.answer)
        if self.requested_at is not None:
            return Stage.REQUESTED
        if self.revealed_at is not None:
            return Stage.REVEALED
        return Stage.CONNECTED


class Contact(BaseModel):
    """Who a candidate is: what an employer sees once they reveal them.

    Parameters
    ----------
    name : str
        The candidate's full name.
    email : str or None
        Email address, if given.
    phone : str or None
        Phone number, if given.
    """

    name: str
    email: str | None = None
    phone: str | None = None


class HiringError(ValueError):
    """An action that isn't allowed at this step. The message says why."""


class NotOnJob(LookupError):
    """No candidate connected to the job has this profile id."""


FILLED = "the position is filled"

# Application material: text and documents, as for the candidate's own material.
APPLICATION_SUFFIXES = {".pdf", ".md", ".txt", ".docx", ".odt", ".rtf"}
MAX_LETTER_CHARS = 20_000


def candidate_on_job(repo: Repository, job: str, profile_id: UUID) -> str:
    """Find which connected candidate a shortlisted profile id belongs to.

    Parameters
    ----------
    repo : Repository
        The database.
    job : str
        The job.
    profile_id : UUID
        A profile id as the shortlist shows it: the candidate's current or an
        earlier one.

    Returns
    -------
    str
        The candidate's name.

    Raises
    ------
    NotOnJob
        If no candidate connected to the job has had that profile.
    NotFound
        If there is no such job.
    """
    for name in connected(repo, job):
        if profile_id in repo.profile_ids(name):
            return name
    raise NotOnJob(f"no candidate on job {job!r} has profile {profile_id}")


def thread_candidate(repo: Repository, job: str, profile_id: UUID) -> str:
    """Find a candidate the employer may have a thread with, by profile id.

    Parameters
    ----------
    repo : Repository
        The database.
    job : str
        The job.
    profile_id : UUID
        The candidate's current or an earlier profile.

    Returns
    -------
    str
        The name of a connected candidate, or of one revealed from a search.

    Raises
    ------
    NotOnJob
        If neither has that profile.
    NotFound
        If there is no such job.
    """
    try:
        return candidate_on_job(repo, job, profile_id)
    except NotOnJob:
        for p in repo.progresses(job=job):
            if p.revealed_at and profile_id in repo.profile_ids(p.candidate):
                return p.candidate
        raise


def fill_job(repo: Repository, job: str, hired: Sequence[UUID]) -> datetime:
    """Close a job for good, naming the candidates hired.

    Records when each was hired and when the job was filled, with an audit log entry
    for each hire and one for the filling. It can't be undone.

    Parameters
    ----------
    repo : Repository
        The database.
    job : str
        The job.
    hired : sequence of UUID
        The candidates hired, as the shortlist shows them: at least one, each
        revealed on this job. Fewer than the job's vacancies is allowed.

    Returns
    -------
    datetime
        When the job was filled, local time.

    Raises
    ------
    NotOnJob
        If no candidate on the job has one of the profile ids.
    HiringError
        If the job is already filled, has no rubric yet or an unapproved one, nobody
        is named, or one of those named isn't revealed.
    NotFound
        If there is no such job.
    """
    _need_open(repo, job)
    found = repo.job(job)
    if found is None:
        raise HiringError("the job has no rubric yet")
    if found.rubric.approved_at is None:
        raise HiringError("approve the rubric first")
    if not hired:
        raise HiringError("name at least one candidate you hired")
    # Everyone is checked before anything is written. Two ids of one candidate
    # (an earlier and the current profile) hire them once.
    chosen: dict[str, tuple[UUID, Progress]] = {}
    for profile_id in hired:
        candidate = thread_candidate(repo, job, profile_id)
        progress = repo.progress(candidate, job)
        if progress is None or progress.revealed_at is None:
            raise HiringError("reveal a candidate before marking them as hired")
        chosen[candidate] = (profile_id, progress)
    now = datetime.now()
    for candidate, (profile_id, progress) in chosen.items():
        repo.save_progress(progress.model_copy(update={"hired_at": now}))
        repo.append_audit(hire_entry(found, profile_id, repo.profile(candidate)))
    repo.save_filled(job, now)
    repo.append_audit(fill_entry(found, len(chosen)))
    return now


def _need_open(repo: Repository, job: str) -> None:
    if repo.filled_at(job) is not None:
        raise HiringError(FILLED)


def reveal(repo: Repository, job: str, profile_id: UUID) -> tuple[Progress, bool]:
    """Reveal a candidate to the employer: connected, or found in a search.

    Records a charge intent (nothing is paid) and an audit log entry. Revealing
    again changes nothing.

    Parameters
    ----------
    repo : Repository
        The database.
    job : str
        The job.
    profile_id : UUID
        The candidate, as the shortlist shows them.

    Returns
    -------
    tuple of Progress and bool
        The candidate's progress, and whether they were revealed just now.

    Raises
    ------
    NotOnJob
        If no connected or findable candidate has that profile.
    HiringError
        If the job is filled or has no rubric yet, or every reveal of its quota is
        used.
    """
    _need_open(repo, job)
    source: Source = "connected"
    try:
        candidate = thread_candidate(repo, job, profile_id)
    except NotOnJob:
        source = "search"
        candidate = next(
            (n for n in findable(repo, job) if profile_id in repo.profile_ids(n)),
            None,
        )
        if candidate is None:
            raise
    current = repo.progress(candidate, job)
    if current is not None and current.revealed_at is not None:
        return current, False
    found = repo.job(job)
    if found is None:
        raise HiringError("the job has no rubric yet")
    used = sum(p.revealed_at is not None for p in repo.progresses(job=job))
    if used >= found.reveal_quota:
        raise HiringError(f"all {found.reveal_quota} reveals for this job are used")
    now = datetime.now()
    charge = ChargeIntent(recorded_at=now)
    progress = Progress(
        candidate=candidate,
        job=job,
        revealed_at=now,
        revealed_profile_id=profile_id,
        charge=charge,
        source=source,
    )
    profile = repo.profile(candidate)
    repo.save_progress(progress)
    repo.append_audit(
        reveal_entry(found, profile_id, profile, charge.model_dump(mode="json"))
    )
    return repo.progress(candidate, job) or progress, True


def request_application(
    repo: Repository, job: str, profile_id: UUID
) -> tuple[Progress, bool]:
    """Ask a revealed candidate to apply.

    Asking again changes nothing.

    Parameters
    ----------
    repo : Repository
        The database.
    job : str
        The job.
    profile_id : UUID
        The candidate, as the shortlist shows them.

    Returns
    -------
    tuple of Progress and bool
        The candidate's progress, and whether they were asked just now.

    Raises
    ------
    NotOnJob
        If no connected candidate has that profile.
    HiringError
        If the job is filled, or the candidate isn't revealed yet.
    """
    _need_open(repo, job)
    candidate = candidate_on_job(repo, job, profile_id)
    current = repo.progress(candidate, job)
    if current is None or current.revealed_at is None:
        raise HiringError("reveal the candidate before requesting an application")
    if current.requested_at is not None:
        return current, False
    repo.save_progress(current.model_copy(update={"requested_at": datetime.now()}))
    return repo.progress(candidate, job) or current, True


def answer(
    repo: Repository,
    candidate: str,
    job: str,
    choice: Answer,
    letter: str = "",
    files: Sequence[tuple[str, bytes]] = (),
) -> Progress:
    """Apply for a job the employer asked the candidate to apply for, or decline.

    Parameters
    ----------
    repo : Repository
        The database.
    candidate : str
        The candidate.
    job : str
        The job.
    choice : {"applied", "declined"}
        Apply or decline.
    letter : str, optional
        The application's text. With "applied", a letter or at least one file is
        needed; with "declined", neither is kept.
    files : sequence of (str, bytes), optional
        File names and contents, already checked by the caller.

    Returns
    -------
    Progress
        The candidate's progress, with the answer.

    Raises
    ------
    HiringError
        If the job is filled, the employer hasn't asked them to apply, they already
        answered, or an application has neither a letter nor a file.
    NotFound
        If there is no such candidate or job.
    """
    current = repo.progress(candidate, job)
    if current is None or current.requested_at is None:
        raise HiringError("the employer hasn't asked you to apply for this job")
    if current.answer is not None:
        raise HiringError(f"you already {current.answer} for this job")
    _need_open(repo, job)
    letter = letter.strip()
    if choice == "applied" and not letter and not files:
        raise HiringError("write a letter or add a file to apply")
    if len(letter) > MAX_LETTER_CHARS:
        raise HiringError(f"the letter is over {MAX_LETTER_CHARS} characters")
    applied = choice == "applied"
    repo.save_progress(
        current.model_copy(
            update={
                "answer": choice,
                "answered_at": datetime.now(),
                "letter": letter if applied else "",
            }
        ),
        files if applied else (),
    )
    return repo.progress(candidate, job) or current


def decline_candidate(
    repo: Repository, job: str, profile_id: UUID, *, undo: bool = False
) -> tuple[datetime | None, bool]:
    """Decline a connected candidate, taking them off the shortlist, or undo that.

    The candidate stays connected; their progress and messages stay as they were.
    Each change goes in the audit log. Declining again, or undoing when not
    declined, changes nothing.

    Parameters
    ----------
    repo : Repository
        The database.
    job : str
        The job.
    profile_id : UUID
        The candidate, as the shortlist shows them.
    undo : bool, optional
        Take an earlier decline back instead.

    Returns
    -------
    tuple of (datetime or None) and bool
        When the candidate was declined (None if not, after an undo), and whether
        anything changed just now.

    Raises
    ------
    NotOnJob
        If no connected candidate has that profile.
    HiringError
        If the job is filled or has no rubric yet.
    """
    _need_open(repo, job)
    candidate = candidate_on_job(repo, job, profile_id)
    found = repo.job(job)
    if found is None:
        raise HiringError("the job has no rubric yet")
    current = repo.declines(job=job, candidate=candidate).get((candidate, job))
    if (current is None) == undo:
        return current, False
    declined_at = None if undo else datetime.now()
    repo.save_decline(candidate, job, declined_at)
    repo.append_audit(
        decline_entry(found, profile_id, repo.profile(candidate), undo=undo)
    )
    return declined_at, True


def decline_invitation(repo: Repository, candidate: str, job: str) -> Progress:
    """Decline an employer's invitation to connect to a job.

    The thread stays, and the candidate can still connect later. Declining again
    changes nothing.

    Parameters
    ----------
    repo : Repository
        The database.
    candidate : str
        The candidate.
    job : str
        The job.

    Returns
    -------
    Progress
        Their progress, with the answer.

    Raises
    ------
    HiringError
        If no employer found them for this job, or they already connected.
    NotFound
        If there is no such candidate or job.
    """
    current = repo.progress(candidate, job)
    if current is None or current.source != "search":
        raise HiringError("you have no invitation for this job")
    if current.invitation_answer == "connected":
        raise HiringError("you already connected to this job")
    if current.invitation_answer is None:
        current = current.model_copy(update={"invitation_answer": "declined"})
        repo.save_progress(current)
    return current


_EMAIL = re.compile(r"[\w.+-]+@[\w-]+(?:\.[\w-]+)+")
_PHONE = re.compile(r"\+?\d[\d ()-]{6,}\d")


def contact_from_cv(text: str, fallback: str) -> Contact:
    """Read a name and contact details from the top of a Markdown CV.

    Used for demo candidates, whose CVs are fixtures; real candidates give their
    contact details themselves.

    Parameters
    ----------
    text : str
        The CV, whose first "# " heading is the name.
    fallback : str
        The name to use if the CV has no heading.

    Returns
    -------
    Contact
        The name, and the first email address and phone number in the first ten
        lines, if any.
    """
    head = text.splitlines()[:10]
    name = next((x[2:].strip() for x in head if x.startswith("# ")), fallback)
    top = "\n".join(head)
    email = _EMAIL.search(top)
    phone = _PHONE.search(_EMAIL.sub("", top))
    return Contact(
        name=name or fallback,
        email=email.group(0) if email else None,
        phone=phone.group(0).strip() if phone else None,
    )
