"""The job board: listings candidates browse, and connecting a profile to a job.

A listing is what a candidate may read about a job: the ad as posted, the employer's
links to read, its vacancies,
how many candidates connected, were revealed, were asked to apply and applied, and
the place, work modes, work permits, seniority and skills to filter by. Never the
rubric's criteria, weights or minimum levels. Place, work modes and work permits come
from the approved rubric's hard filters, which are copied from the ad ("Copenhagen,
hybrid", "EU work permit"), so they say nothing the ad doesn't; seniority is read
from the title, and the skills are the taxonomy's skills the ad text names, never a
criterion's.

Connecting is the candidate's one way in to a job: it grants the job consent
(`unapply.consent`) with its time, so the job can match and rank the profile
anonymously and the employer can reveal it later. Only approved profiles can
connect; a connection can be withdrawn until the employer reveals the candidate.
Synthetic pool candidates (`unapply.evaluation.pool`) count as connected to every
demo job, so the demos always have people to rank.

A filled job (`unapply.jobs.hiring.fill_job`) is no longer on the board and takes no
new connections. Its listing can still be read by name, so those already on the job
can see what it was.

A job whose closing date has passed is closed (`Listing.closed`): it is only listed
when asked for, and takes no new connections, though those already on it stay and
an employer's invitation can still be accepted. The employer reopens it by moving or
clearing the date.
"""

from __future__ import annotations

import re
from datetime import date, datetime
from enum import StrEnum
from typing import TYPE_CHECKING, Annotated, Any
from uuid import UUID

from pydantic import BaseModel, HttpUrl, StringConstraints, computed_field

from unapply.consent import Consent
from unapply.matching.filters import permit_covers, same_place
from unapply.schemas import Job, SkillCategory, WorkMode
from unapply.taxonomy import Taxonomy, default_taxonomy

if TYPE_CHECKING:
    from unapply.db.repository import Repository


class Seniority(StrEnum):
    """How senior a job is, read from its title."""

    JUNIOR = "junior"
    MID = "mid"
    SENIOR = "senior"
    LEAD = "lead"


# Title words for each level; a title with none of them is mid-level. Checked in
# this order, so "Senior Lead" is lead and "Junior" wins over everything.
_SENIORITY = [
    (Seniority.JUNIOR, re.compile(r"\b(junior|graduate|trainee|intern|entry)\b", re.I)),
    (
        Seniority.LEAD,
        re.compile(r"\b(lead|principal|head|staff|chief|director)\b", re.I),
    ),
    (Seniority.SENIOR, re.compile(r"\b(senior|sr)\b", re.I)),
]


def seniority(title: str) -> Seniority:
    """Read a job's seniority from its title.

    Parameters
    ----------
    title : str
        The job title, such as "Senior Data Scientist".

    Returns
    -------
    Seniority
        Junior, senior or lead if the title says so (such as "Graduate", "Sr." or
        "Head of"), otherwise mid.
    """
    for level, pattern in _SENIORITY:
        if pattern.search(title):
            return level
    return Seniority.MID


# Names this short ("R", "ML", "TS") are found only in capitals, as ads write them,
# so the letter r or "ts" inside other text never counts.
_SHORT = 2


def _alias_pattern(alias: str) -> re.Pattern[str]:
    """Make a pattern that finds one skill name in text, as a whole word or phrase."""
    words = re.sub(r"[-_–—]", " ", alias).split()
    short = len("".join(words)) <= _SHORT
    body = r"[\s_–—-]+".join(re.escape(w.upper() if short else w) for w in words)
    # "+" and "#" are part of names such as "c++"; "&" keeps "R&D" from naming R.
    pattern = rf"(?<![\w+#&]){body}(?![\w+#&])"
    return re.compile(pattern) if short else re.compile(pattern, re.IGNORECASE)


def skill_categories(
    skills: list[str], taxonomy: Taxonomy | None = None
) -> dict[str, SkillCategory]:
    """Look up the taxonomy's category of each skill that has one.

    Parameters
    ----------
    skills : list of str
        Canonical skill names.
    taxonomy : Taxonomy or None, optional
        Where to look, by default `default_taxonomy()`.

    Returns
    -------
    dict of str to SkillCategory
        Each skill's category; skills the taxonomy doesn't know, or that have no
        category, are left out.
    """
    tax = taxonomy or default_taxonomy()
    found = {}
    for s in skills:
        known = tax.get(s)
        if known is not None and known.category is not None:
            found[s] = known.category
    return found


def ad_skills(text: str, taxonomy: Taxonomy | None = None) -> list[str]:
    """Find the skills an ad names, through the taxonomy so synonyms count.

    Only the ad's own words are read, never a rubric, so this says nothing about
    what the job scores or how much.

    Parameters
    ----------
    text : str
        The ad, such as "Strong SQL and experience with sklearn".
    taxonomy : Taxonomy or None, optional
        The skills to look for, by default `default_taxonomy()`.

    Returns
    -------
    list of str
        Canonical names of the taxonomy's skills the text names by their name or a
        synonym, in the order the ad first names them, such as ["sql",
        "scikit-learn"]. Names of one or two letters ("R", "ML") count only in
        capitals.
    """
    taxonomy = taxonomy or default_taxonomy()
    first: dict[str, int] = {}
    for skill in taxonomy.skills:
        for alias in [skill.name, *skill.synonyms]:
            found = _alias_pattern(alias).search(text)
            if found and found.start() < first.get(skill.name, len(text) + 1):
                first[skill.name] = found.start()
    return sorted(first, key=lambda name: (first[name], name))


class ListingCounts(BaseModel):
    """How far a job's candidates got: shown on its listing and to the employer.

    Parameters
    ----------
    connected : int
        Candidates connected to the job (for a demo job, the pool too).
    revealed : int
        Candidates the employer revealed.
    requested : int
        Candidates asked to apply, whatever they answered.
    applied : int
        Applications received.
    """

    connected: int = 0
    revealed: int = 0
    requested: int = 0
    applied: int = 0


class JobLink(BaseModel):
    """A page the employer wants candidates to read, such as one about the team.

    The app only shows the link: it never fetches the page.

    Parameters
    ----------
    label : str
        What the page is, such as "Engineering blog"; 1 to 80 characters.
    url : HttpUrl
        Its address, http or https only.
    """

    label: Annotated[
        str, StringConstraints(strip_whitespace=True, min_length=1, max_length=80)
    ]
    url: HttpUrl


class Listing(BaseModel):
    """A job as candidates see it on the board.

    Parameters
    ----------
    name : str
        The job's name in the database, for its address.
    company : str
        The company.
    title : str
        The job title.
    ad : str
        The job ad as posted, in Markdown.
    vacancies : int
        How many people the job hires.
    links : list of JobLink
        Pages the employer wants candidates to read.
    locations : list of str
        Where the job is, as the ad says. Empty means anywhere.
    work_modes : list of WorkMode
        The work modes it offers. Empty means any.
    work_permits : list of str
        Work permits the ad asks for, as ISO country codes or "EU". Empty means
        none.
    seniority : Seniority
        Read from the title.
    skills : list of str
        The taxonomy's skills the ad names (see `ad_skills`), canonical names in
        the order the ad names them.
    skill_categories : dict of str to SkillCategory
        The taxonomy's category of each of `skills` that has one, so skills can be
        coloured by category as everywhere else.
    skills_via : dict of str to list of str
        For each skill filtered by that the ad doesn't name itself, the subskills
        it names instead ({"python": ["pytorch"]}). Empty unless filtered by skill.
    posted_at : datetime
        When the job was posted, local time.
    closes_on : date or None
        The day the job closes, as the employer set it; None if they set none.
        Shown to candidates and sorted by; after it the job is `closed`.
    filled_at : datetime or None
        When the employer hired and closed the job for good; None while open.
    demo : bool
        Whether it is a demo job, with an invented company.
    counts : ListingCounts or None
        How many candidates connected, were revealed, were asked to apply and
        applied. None where they weren't counted.
    """

    name: str
    company: str
    title: str
    ad: str
    vacancies: int
    links: list[JobLink] = []
    locations: list[str]
    work_modes: list[WorkMode]
    work_permits: list[str] = []
    seniority: Seniority
    skills: list[str] = []
    skill_categories: dict[str, SkillCategory] = {}
    skills_via: dict[str, list[str]] = {}
    posted_at: datetime
    closes_on: date | None = None
    filled_at: datetime | None = None
    demo: bool = False
    counts: ListingCounts | None = None

    @computed_field
    @property
    def closed(self) -> bool:
        """Whether the closing date has passed; the closing day itself is open."""
        return self.closes_on is not None and self.closes_on < date.today()


class Board(BaseModel):
    """The listings found, and what the board can be filtered by.

    Parameters
    ----------
    listings : list of Listing
        The listings that match, newest first.
    total : int
        How many listings the board has, before filtering; closed jobs only count
        when they are shown.
    closed : int
        How many jobs on the board are closed, whether or not they are shown.
    locations : list of str
        Every location on the board, sorted, for the location filter.
    work_modes : list of WorkMode
        Every work mode on the board, in `WorkMode` order.
    seniorities : list of Seniority
        Every seniority on the board, junior first.
    work_permits : list of str
        Every work permit a listing asks for, sorted.
    vacancies : list of int
        Every number of vacancies on the board, smallest first.
    skills : list of str
        Every skill a listing names, and every skill those build on (a filter by
        one finds ads naming its subskills), sorted.
    skill_categories : dict of str to SkillCategory
        The category of each of `skills` that has one.
    """

    listings: list[Listing]
    total: int
    closed: int = 0
    locations: list[str]
    work_modes: list[WorkMode]
    seniorities: list[Seniority]
    work_permits: list[str] = []
    vacancies: list[int] = []
    skills: list[str] = []
    skill_categories: dict[str, SkillCategory] = {}


class ConnectError(ValueError):
    """A candidate can't connect to or withdraw from a job. The message says why."""


def listing(
    name: str,
    job: Job,
    demo: bool = False,
    counts: ListingCounts | None = None,
    closes_on: date | None = None,
    links: list[JobLink] | None = None,
) -> Listing:
    """Make a job's listing: what candidates may read about it.

    Parameters
    ----------
    name : str
        The job's name in the database.
    job : Job
        The job, with its current rubric; only the rubric's place, work modes and
        work permits are used, which the ad states.
    demo : bool, optional
        Whether it is a demo job.
    counts : ListingCounts or None, optional
        How far its candidates got, if counted.
    closes_on : date or None, optional
        The day the job closes, if the employer set one.
    links : list of JobLink or None, optional
        Pages the employer wants candidates to read.

    Returns
    -------
    Listing
        The listing, without the rubric.
    """
    filters = job.rubric.hard_filters
    skills = ad_skills(job.ad_text)
    return Listing(
        name=name,
        company=job.company,
        title=job.title,
        ad=job.ad_text,
        vacancies=job.vacancies,
        links=links or [],
        locations=filters.locations,
        work_modes=filters.work_modes,
        work_permits=filters.required_work_permits,
        seniority=seniority(job.title),
        skills=skills,
        skill_categories=skill_categories(skills),
        posted_at=job.created_at,
        closes_on=closes_on,
        demo=demo,
        counts=counts,
    )


def listings(repo: Repository, closed: bool = False) -> list[Listing]:
    """List the jobs on the board: approved rubric, and not filled.

    A job whose rubric is still a draft isn't ready to match anyone, so it isn't
    listed. A job whose closing date has passed is left out unless `closed` is set.

    Parameters
    ----------
    repo : Repository
        The database.
    closed : bool, optional
        Also list the jobs whose closing date has passed.

    Returns
    -------
    list of Listing
        Newest first, then by name.
    """
    found = []
    for name in repo.job_names():
        job = repo.job(name)
        if (
            job is not None
            and job.rubric.approved_at is not None
            and repo.filled_at(name) is None
        ):
            listing = _listing(repo, name, job)
            if closed or not listing.closed:
                found.append(listing)
    return sorted(found, key=lambda x: (-x.posted_at.timestamp(), x.name))


def find_listing(repo: Repository, name: str) -> Listing | None:
    """Read one job's listing, if it is on the board or was until it was filled.

    Parameters
    ----------
    repo : Repository
        The database.
    name : str
        The job.

    Returns
    -------
    Listing or None
        The listing, with `filled_at` once filled; None if there is no such job or
        its rubric isn't approved.
    """
    if name not in repo.job_names():
        return None
    job = repo.job(name)
    if job is None or job.rubric.approved_at is None:
        return None
    return _listing(repo, name, job)


def _listing(repo: Repository, name: str, job: Job) -> Listing:
    """Make a stored job's listing, with its settings and counts."""
    settings = repo.job_settings(name)
    found = listing(
        name,
        job,
        bool(settings.get("demo")),
        count(repo, name),
        closing_date(settings),
        job_links(settings),
    )
    return found.model_copy(update={"filled_at": repo.filled_at(name)})


def closing_date(settings: dict[str, Any]) -> date | None:
    """Read a job's closing date from its settings.

    Parameters
    ----------
    settings : dict
        The job's settings, where `closes_on` is an ISO date or missing.

    Returns
    -------
    date or None
        The day the job closes, or None if none is set.
    """
    value = settings.get("closes_on")
    return date.fromisoformat(value) if value else None


def job_links(settings: dict[str, Any]) -> list[JobLink]:
    """Read the links a job's employer gave candidates, from its settings.

    Parameters
    ----------
    settings : dict
        The job's settings, where `links` is a list of labels and URLs, or missing.

    Returns
    -------
    list of JobLink
        The links in the employer's order; empty if none were given.
    """
    return [JobLink.model_validate(x) for x in settings.get("links") or []]


def search(
    found: list[Listing],
    query: str = "",
    location: str | None = None,
    work_mode: WorkMode | None = None,
    level: Seniority | None = None,
    work_permit: str | None = None,
    min_vacancies: int | None = None,
    skills: list[str] | None = None,
    taxonomy: Taxonomy | None = None,
    closed: bool = False,
) -> Board:
    """Filter the board's listings.

    Parameters
    ----------
    found : list of Listing
        Every listing on the board.
    query : str, optional
        Free text. A listing matches if each word is in its title, company or ad,
        ignoring case.
    location : str or None, optional
        Only jobs in this place (see `same_place`), and jobs offering remote work.
    work_mode : WorkMode or None, optional
        Only jobs offering this work mode, and jobs that leave it open.
    level : Seniority or None, optional
        Only jobs at this seniority.
    work_permit : str or None, optional
        Only jobs open to someone with this work permit: those asking for none,
        and those whose every permit it covers (see `permit_covers`; "EU" covers
        "DK").
    min_vacancies : int or None, optional
        Only jobs hiring at least this many people.
    skills : list of str or None, optional
        Only jobs whose ad names every one of these skills, by any name the
        taxonomy knows ("sklearn" finds "scikit-learn"), or a subskill of it
        ("pytorch" for "python", see `Taxonomy.supporting`), noted in the
        listing's `skills_via`.
    taxonomy : Taxonomy or None, optional
        To read the skill names, by default `default_taxonomy()`.
    closed : bool, optional
        Also list jobs whose closing date has passed. Left out otherwise, from the
        listings and the filter options.

    Returns
    -------
    Board
        The listings that match, in the order given, and the filter options:
        among them the skills the ads name and the skills those build on.
    """
    words = query.casefold().split()
    tax = taxonomy or default_taxonomy()
    wanted = {tax.canonical(s) for s in skills or []}
    subskills = {w: tax.supporting(w) for w in wanted}
    permit = (work_permit or "").strip().upper()

    def matches(x: Listing) -> bool:
        text = f"{x.title}\n{x.company}\n{x.ad}".casefold()
        if any(w not in text for w in words):
            return False
        if location and not (
            WorkMode.REMOTE in x.work_modes
            or not x.locations
            or any(same_place(location, place) for place in x.locations)
        ):
            return False
        if work_mode and x.work_modes and work_mode not in x.work_modes:
            return False
        if permit and not all(
            permit_covers(permit, p.strip().upper()) for p in x.work_permits
        ):
            return False
        if min_vacancies is not None and x.vacancies < min_vacancies:
            return False
        named = set(x.skills)
        if any(w not in named and not subskills[w] & named for w in wanted):
            return False
        return level is None or x.seniority == level

    def via(x: Listing) -> Listing:
        """Note which subskills stand in for skills the ad doesn't name itself."""
        named = [w for w in sorted(wanted) if w not in x.skills]
        through = {w: [s for s in x.skills if s in subskills[w]] for w in named}
        return x.model_copy(update={"skills_via": through}) if through else x

    closed_jobs = sum(x.closed for x in found)
    if not closed:
        found = [x for x in found if not x.closed]
    named = {s for x in found for s in x.skills}
    options = named | {p for s in named for p in tax.implied(s)}
    return Board(
        listings=[via(x) for x in found if matches(x)],
        total=len(found),
        closed=closed_jobs,
        locations=sorted({p for x in found for p in x.locations}),
        work_modes=[m for m in WorkMode if any(m in x.work_modes for x in found)],
        seniorities=[s for s in Seniority if any(x.seniority == s for x in found)],
        work_permits=sorted({p for x in found for p in x.work_permits}),
        vacancies=sorted({x.vacancies for x in found}),
        skills=sorted(options),
        skill_categories=skill_categories(sorted(options), tax),
    )


def connected(repo: Repository, job: str) -> list[str]:
    """List the candidates connected to a job: the ones it may match and rank.

    Parameters
    ----------
    repo : Repository
        The database.
    job : str
        The job.

    Returns
    -------
    list of str
        Candidate names, sorted: everyone who connected, and for a demo job every
        synthetic pool candidate too.

    Raises
    ------
    NotFound
        If there is no such job.
    """
    names = {c.candidate for c in repo.consents(job)}
    if repo.job_settings(job).get("demo"):
        names |= {n for n in repo.candidate_names() if repo.settings(n).get("pool")}
    return sorted(names)


def is_connected(repo: Repository, candidate: str, job: str) -> bool:
    """Say whether a candidate is connected to a job, as `connected` lists them.

    Cheaper than looking in `connected`, which reads every candidate for a demo job.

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
    bool
        True if they connected, or the job is a demo job and they are a synthetic
        pool candidate.

    Raises
    ------
    NotFound
        If there is no such candidate or job.
    """
    if repo.consent(candidate, job) is not None:
        return True
    return bool(
        repo.job_settings(job).get("demo") and repo.settings(candidate).get("pool")
    )


def count(repo: Repository, job: str) -> ListingCounts:
    """Count how far a job's candidates got.

    Parameters
    ----------
    repo : Repository
        The database.
    job : str
        The job.

    Returns
    -------
    ListingCounts
        Connected, revealed, asked to apply and applied.

    Raises
    ------
    NotFound
        If there is no such job.
    """
    progress = repo.progresses(job=job)
    return ListingCounts(
        connected=len(connected(repo, job)),
        revealed=sum(p.revealed_at is not None for p in progress),
        requested=sum(p.requested_at is not None for p in progress),
        applied=sum(p.answer == "applied" for p in progress),
    )


def connected_profiles(repo: Repository, job: str) -> set[UUID]:
    """Find every profile id of the candidates connected to a job.

    Matches keep the profile id they scored, which changes when a candidate's
    material is extracted again, so all of each candidate's ids are included.

    Parameters
    ----------
    repo : Repository
        The database.
    job : str
        The job.

    Returns
    -------
    set of UUID
        Current and earlier profile ids.

    Raises
    ------
    NotFound
        If there is no such job.
    """
    return {pid for name in connected(repo, job) for pid in repo.profile_ids(name)}


def revealed(repo: Repository, candidate: str, job: str) -> bool:
    """Tell whether the employer has revealed a candidate on a job.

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
    bool
        True once the employer revealed them (see `unapply.jobs.hiring.reveal`).
        The early reveal intents, kept as history, revealed no one and don't
        count.

    Raises
    ------
    NotFound
        If there is no such candidate or job.
    """
    progress = repo.progress(candidate, job)
    return progress is not None and progress.revealed_at is not None


def connect(repo: Repository, candidate: str, job: str) -> Consent:
    """Connect a candidate's profile to a job: their consent to be matched.

    Connecting again keeps the first time and what the candidate shares.

    Parameters
    ----------
    repo : Repository
        The database.
    candidate : str
        The candidate.
    job : str
        The job; it must be on the board.

    Returns
    -------
    Consent
        The consent, with when it was given.

    Raises
    ------
    NotFound
        If there is no such candidate or job.
    ConnectError
        If the candidate's profile isn't approved, or the job isn't on the board or
        is filled, or it has closed and the candidate is neither connected to it nor
        invited.
    """
    profile = repo.profile(candidate)
    if profile is None or profile.approved_by_candidate_at is None:
        raise ConnectError("approve your profile first; only approved profiles connect")
    found = find_listing(repo, job)
    if found is None:
        repo.job_settings(job)  # NotFound if there is no such job.
        raise ConnectError(f"job {job!r} isn't on the board yet")
    if found.filled_at is not None:
        raise ConnectError("the position is filled")
    consent = repo.consent(candidate, job)
    progress = repo.progress(candidate, job)
    invited = progress is not None and progress.source == "search"
    if consent is None:
        if found.closed and not invited:
            raise ConnectError(f"applications closed on {found.closes_on}")
        consent = repo.grant_consent(candidate, job)
    # Found in a search and already revealed: connecting accepts the invitation.
    if invited:
        repo.save_progress(
            progress.model_copy(update={"invitation_answer": "connected"})
        )
    return consent


def withdraw(repo: Repository, candidate: str, job: str) -> None:
    """Withdraw a candidate's connection to a job.

    The job's next ranking leaves them out; earlier audit entries stay as they
    are.

    Parameters
    ----------
    repo : Repository
        The database.
    candidate : str
        The candidate.
    job : str
        The job.

    Raises
    ------
    NotFound
        If there is no such candidate or job.
    ConnectError
        If they aren't connected, or the employer has revealed them: their
        identity is shared, so the connection can't be undone.
    """
    if repo.consent(candidate, job) is None:
        raise ConnectError(f"you aren't connected to {job!r}")
    if revealed(repo, candidate, job):
        raise ConnectError(
            "the employer has revealed you for this job, so the connection can't "
            "be withdrawn"
        )
    repo.withdraw_consent(candidate, job)
