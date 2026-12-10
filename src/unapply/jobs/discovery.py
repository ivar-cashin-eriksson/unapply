"""Candidates who let employers find them, and what an employer finds.

A candidate can turn on "Let employers find me" (off by default) and say which jobs
they want to be found for: seniorities, places, work modes, skills, words in the
title and a minimum salary. Turning it on is their consent to be shown, anonymised,
to the employer of a matching job, ranked against its rubric and revealed. Turning
it off stops new searches finding them; reveals and message threads already made
stay, as their identity was shared.

A revealed candidate the employer found is not connected to the job: the employer's
first message is an invitation to connect, which they can answer, accept by
connecting (they stay revealed) or decline (see `unapply.jobs.hiring`).
"""

from __future__ import annotations

from datetime import datetime
from typing import TYPE_CHECKING, Any

from pydantic import BaseModel, Field, computed_field

from unapply.jobs.board import Listing, Seniority, connected, find_listing
from unapply.matching.filters import same_place
from unapply.matching.shortlist import AnonymousCandidate
from unapply.schemas import Profile, SkillLevel, WorkMode
from unapply.taxonomy import Taxonomy, default_taxonomy

if TYPE_CHECKING:
    from unapply.db.repository import Repository


class DiscoveryCriteria(BaseModel):
    """Which jobs a candidate wants to be found for. An empty field means any.

    Parameters
    ----------
    seniorities : list of Seniority
        The job's seniority must be one of these.
    locations : list of str
        The job must be in one of these places, or offer remote work.
    work_modes : list of WorkMode
        The job must offer one of these.
    skills : list of str
        The job's ad must name at least one of these skills, or a subskill of one.
    title_words : list of str
        The job's title must contain at least one of these, ignoring case.
    salary_min : int or None
        Lowest yearly gross salary wanted. Jobs that state a highest salary below
        it don't find the candidate; jobs that state none are not excluded.
    salary_currency : str or None
        ISO 4217 code of `salary_min`, such as "DKK". A job stating another
        currency isn't compared.
    """

    seniorities: list[Seniority] = Field(default_factory=list, max_length=10)
    locations: list[str] = Field(default_factory=list, max_length=30)
    work_modes: list[WorkMode] = Field(default_factory=list, max_length=10)
    skills: list[str] = Field(default_factory=list, max_length=50)
    title_words: list[str] = Field(default_factory=list, max_length=30)
    salary_min: int | None = Field(default=None, ge=0)
    salary_currency: str | None = Field(default=None, max_length=3)


class Discoverability(DiscoveryCriteria):
    """A candidate's choice to be found, with when they made it.

    Parameters
    ----------
    enabled_at : datetime or None
        When they last turned it on, local time; None if they never did.
    disabled_at : datetime or None
        When they turned it off, local time; None while it is on.
    """

    enabled_at: datetime | None = None
    disabled_at: datetime | None = None

    @computed_field  # type: ignore[prop-decorator]
    @property
    def on(self) -> bool:
        """Whether employers can find them now."""
        return self.enabled_at is not None and self.disabled_at is None


class DiscoveryError(ValueError):
    """Something about being found that isn't allowed. The message says why."""


def discoverability(repo: Repository, candidate: str) -> Discoverability:
    """Read a candidate's choice, or what it would start as.

    Parameters
    ----------
    repo : Repository
        The database.
    candidate : str
        The candidate.

    Returns
    -------
    Discoverability
        The stored choice; if they never turned it on, off, with criteria filled
        in from their profile's preferences.

    Raises
    ------
    NotFound
        If there is no such candidate.
    """
    found = repo.discoverability(candidate)
    if found is not None:
        return found
    profile = repo.profile(candidate)
    if profile is None:
        return Discoverability()
    wanted = profile.preferences
    return Discoverability(
        locations=wanted.locations,
        work_modes=wanted.work_modes,
        salary_min=wanted.salary_min,
        salary_currency=wanted.salary_currency,
    )


def turn_on(
    repo: Repository, candidate: str, criteria: DiscoveryCriteria
) -> Discoverability:
    """Let employers find a candidate, or change for which jobs.

    Parameters
    ----------
    repo : Repository
        The database.
    candidate : str
        The candidate.
    criteria : DiscoveryCriteria
        Which jobs.

    Returns
    -------
    Discoverability
        The stored choice. Changing the criteria while on keeps `enabled_at`.

    Raises
    ------
    NotFound
        If there is no such candidate.
    DiscoveryError
        If their profile isn't approved.
    """
    profile = repo.profile(candidate)
    if profile is None or profile.approved_by_candidate_at is None:
        raise DiscoveryError("approve your profile first; only approved ones are found")
    current = repo.discoverability(candidate)
    since = current.enabled_at if current and current.on else datetime.now()
    found = Discoverability(**criteria.model_dump(), enabled_at=since)
    repo.save_discoverability(candidate, found)
    return found


def turn_off(repo: Repository, candidate: str) -> Discoverability:
    """Stop employers finding a candidate. Their criteria are kept for next time.

    Parameters
    ----------
    repo : Repository
        The database.
    candidate : str
        The candidate.

    Returns
    -------
    Discoverability
        The choice, now off.

    Raises
    ------
    NotFound
        If there is no such candidate.
    """
    current = repo.discoverability(candidate)
    if current is None or not current.on:
        return discoverability(repo, candidate)
    off = current.model_copy(update={"disabled_at": datetime.now()})
    repo.save_discoverability(candidate, off)
    return off


def fits(
    wanted: DiscoveryCriteria,
    listing: Listing,
    job_settings: dict[str, Any],
    taxonomy: Taxonomy | None = None,
) -> bool:
    """Say whether a job is one a candidate wants to be found for.

    Parameters
    ----------
    wanted : DiscoveryCriteria
        The candidate's criteria.
    listing : Listing
        The job as candidates see it.
    job_settings : dict
        The job's settings, for its `salary_max` and `salary_currency`, if set.
    taxonomy : Taxonomy or None, optional
        To read skill names, by default `default_taxonomy()`.

    Returns
    -------
    bool
        True if every criterion given is met.
    """
    tax = taxonomy or default_taxonomy()
    if wanted.seniorities and listing.seniority not in wanted.seniorities:
        return False
    if wanted.locations and not (
        WorkMode.REMOTE in listing.work_modes
        or not listing.locations
        or any(same_place(a, b) for a in wanted.locations for b in listing.locations)
    ):
        return False
    if (
        wanted.work_modes
        and listing.work_modes
        and not set(wanted.work_modes) & set(listing.work_modes)
    ):
        return False
    if wanted.skills:
        named = set(listing.skills)
        if not any(
            s in named or tax.supporting(s) & named
            for s in map(tax.canonical, wanted.skills)
        ):
            return False
    title = listing.title.casefold()
    if wanted.title_words and not any(
        w.casefold() in title for w in wanted.title_words
    ):
        return False
    highest = job_settings.get("salary_max")
    if wanted.salary_min is None or highest is None:
        return True
    theirs, ours = wanted.salary_currency, job_settings.get("salary_currency")
    if theirs and ours and theirs.upper() != ours.upper():
        return True
    return highest >= wanted.salary_min


def findable(repo: Repository, job: str) -> dict[str, Profile]:
    """List the candidates an employer's search on a job may find.

    Parameters
    ----------
    repo : Repository
        The database.
    job : str
        The job.

    Returns
    -------
    dict of str to Profile
        By name: those with an approved profile who turned on being found, whose
        criteria the job fits, who aren't connected to it (they are on its
        shortlist), didn't withdraw from it and weren't revealed on it already. Empty for a job that isn't
        on the board or is filled.

    Raises
    ------
    NotFound
        If there is no such job.
    """
    settings = repo.job_settings(job)
    listing = find_listing(repo, job)
    if listing is None or listing.filled_at is not None:
        return {}
    taken = (
        set(connected(repo, job))
        | repo.withdrawn(job)
        | {p.candidate for p in repo.progresses(job=job)}
    )
    found = {}
    for name in repo.discoverable_names():
        if name in taken:
            continue
        wanted = repo.discoverability(name)
        profile = repo.profile(name)
        if (
            wanted is not None
            and profile is not None
            and profile.approved_by_candidate_at is not None
            and fits(wanted, listing, settings)
        ):
            found[name] = profile
    return found


def matches_search(
    shown: AnonymousCandidate,
    profile: Profile,
    wanted: DiscoveryCriteria,
    query: str = "",
    skill: str | None = None,
    min_level: SkillLevel | None = None,
    location: str | None = None,
    work_mode: WorkMode | None = None,
    taxonomy: Taxonomy | None = None,
) -> bool:
    """Say whether a findable candidate matches what the employer searched for.

    Only what the employer may see before a reveal is searched, so a search can't
    probe for names or other hidden text.

    Parameters
    ----------
    shown : AnonymousCandidate
        The candidate as the employer sees them, for their redacted role titles.
    profile : Profile
        Their profile, for skill names and own levels.
    wanted : DiscoveryCriteria
        Where and how they said they want to work.
    query : str, optional
        Words that must each be in a skill name or a role title.
    skill : str or None, optional
        A skill they must have; without `min_level`, a subskill counts too.
    min_level : SkillLevel or None, optional
        Their own level in `skill` must be at least this.
    location : str or None, optional
        A place they must be open to; those naming none are open to any.
    work_mode : WorkMode or None, optional
        A work mode they must be open to; likewise.
    taxonomy : Taxonomy or None, optional
        To read skill names, by default `default_taxonomy()`.

    Returns
    -------
    bool
        True if everything given matches.
    """
    tax = taxonomy or default_taxonomy()
    own = {tax.canonical(s.name): s.self_level for s in profile.skills}
    text = "\n".join([*own, *(e.title for e in shown.experiences)]).casefold()
    if any(word not in text for word in query.casefold().split()):
        return False
    if skill:
        name = tax.canonical(skill)
        if min_level is not None:
            level = own.get(name)
            if level is None or level < min_level:
                return False
        elif name not in own and not tax.supporting(name) & set(own):
            return False
    if (
        location
        and wanted.locations
        and not any(same_place(location, p) for p in wanted.locations)
    ):
        return False
    return not (work_mode and wanted.work_modes and work_mode not in wanted.work_modes)
