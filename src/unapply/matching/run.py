"""Match a job's candidates from the database, save the matches and rank them.

Used by `unapply match` and the API. Only candidates connected to the job
(`unapply.jobs.board`) who approved their profile are matched, and only against an
approved rubric: matching locks the rubric version, so
a draft would be frozen before the recruiter is done with it. Every match and the
ranking are recorded in the audit log (`unapply.matching.audit`).
"""

from __future__ import annotations

from collections.abc import Callable
from dataclasses import dataclass
from datetime import date
from typing import Any, Literal

from unapply.db.repository import NotFound, Repository
from unapply.jobs.board import connected
from unapply.jobs.discovery import findable
from unapply.jobs.hiring import FILLED
from unapply.matching.audit import AuditEntry, match_entry, ranking_entry
from unapply.matching.scoring import MatchResult, Ranked, Scorer, match_candidate, rank
from unapply.schemas import Job, Profile

# Makes the scorer for one candidate, given their name and settings. Called for
# every candidate before any is scored, so a refused paid call changes nothing.
ScorerFor = Callable[[str, dict[str, Any]], Scorer]
# Which of a job's candidates: those who connected, or those a search may find.
Pool = Literal["connected", "findable"]


class MatchingError(ValueError):
    """The job or a candidate isn't ready to match. The message says why."""


@dataclass
class JobMatching:
    """A job's candidates, matched and ranked.

    Parameters
    ----------
    job : Job
        The job, with the rubric version used.
    results : dict of str to MatchResult
        Each candidate's match, by candidate name.
    ranking : list of Ranked
        The matches, best first.
    audit : AuditEntry
        The ranking's entry in the audit log, as stored.
    """

    job: Job
    results: dict[str, MatchResult]
    ranking: list[Ranked]
    audit: AuditEntry

    def name_of(self, ranked: Ranked) -> str:
        """Return the candidate name of a ranked match.

        Parameters
        ----------
        ranked : Ranked
            An entry of `ranking`.

        Returns
        -------
        str
            The candidate's name in the database. Not for employers: they see
            candidates anonymised.
        """
        return next(n for n, r in self.results.items() if r.match.id == ranked.match.id)


def approved_job(repo: Repository, name: str) -> Job:
    """Read a job that is ready to match.

    Parameters
    ----------
    repo : Repository
        The database.
    name : str
        The job.

    Returns
    -------
    Job
        The job, with its current rubric.

    Raises
    ------
    NotFound
        If there is no such job.
    MatchingError
        If it has no rubric yet, or the rubric isn't approved.
    """
    job = repo.job(name)
    if job is None:
        if name not in repo.job_names():
            raise NotFound(f"no job called {name!r}")
        raise MatchingError(f"job {name!r} has no rubric yet; extract one first")
    if job.rubric.approved_at is None:
        raise MatchingError(
            f"rubric version {job.rubric.version} of job {name!r} isn't approved; "
            "approve it first, as matching locks it"
        )
    return job


def approved_candidates(
    repo: Repository,
    names: list[str] | None = None,
    job: str | None = None,
    pool: Pool = "connected",
) -> dict[str, Profile]:
    """Read the candidates whose approved profile can be matched.

    Parameters
    ----------
    repo : Repository
        The database.
    names : list of str or None, optional
        Only these candidates; each must have an approved profile, and be
        connected to `job` if it is given. By default every candidate who has
        one (connected to `job`, if given).
    job : str or None, optional
        Only candidates connected to this job (see `unapply.jobs.board.connected`).
    pool : {"connected", "findable"}, optional
        "findable": instead of the connected, those the job's employer may find in
        a search (see `unapply.jobs.discovery.findable`).

    Returns
    -------
    dict of str to Profile
        Profiles by candidate name, sorted by name.

    Raises
    ------
    NotFound
        If a named candidate doesn't exist.
    MatchingError
        If a named candidate has no approved profile, or isn't connected to `job`.
    """
    allowed = None
    if job is not None:
        allowed = (
            list(findable(repo, job)) if pool == "findable" else connected(repo, job)
        )
    named = names is not None
    if names is None:
        names = allowed if allowed is not None else repo.candidate_names()
    profiles = {}
    for name in names:
        if allowed is not None and name not in allowed:
            repo.settings(name)  # NotFound if there is no such candidate.
            raise MatchingError(f"candidate {name!r} isn't connected to job {job!r}")
        profile = repo.profile(name)
        if profile is None or profile.approved_by_candidate_at is None:
            if named:
                raise MatchingError(f"candidate {name!r} has no approved profile")
            continue
        profiles[name] = profile
    return dict(sorted(profiles.items()))


def match_job(
    repo: Repository,
    job_name: str,
    scorer_for: ScorerFor,
    candidates: list[str] | None = None,
    today: date | None = None,
    pool: Pool = "connected",
) -> JobMatching:
    """Match candidates to a job, save the matches and rank them.

    Parameters
    ----------
    repo : Repository
        The database. The matches are saved in it, which locks the rubric version.
    job_name : str
        The job; its rubric must be approved.
    scorer_for : callable
        Makes each candidate's scorer from their name and settings. All are made
        before anyone is scored.
    candidates : list of str or None, optional
        Only these candidates, each connected to the job; by default everyone
        connected to it with an approved profile.
    today : date or None, optional
        The date current roles run to, for years of experience; by default today.
    pool : {"connected", "findable"}, optional
        Match the connected candidates, or those an employer's search may find.

    Returns
    -------
    JobMatching
        Each candidate's match and the ranking. Each match is stored with its
        audit entry, then the ranking's entry is added.

    Raises
    ------
    NotFound, MatchingError
        If the job or a named candidate isn't ready, or the position is filled;
        nothing is saved.
    APICallsDisabled
        If a scorer would make a paid call that isn't allowed; nothing is saved.
    """
    job = approved_job(repo, job_name)
    if repo.filled_at(job_name) is not None:
        raise MatchingError(FILLED)
    profiles = approved_candidates(repo, candidates, job_name, pool)
    scorers = {name: scorer_for(name, repo.settings(name)) for name in profiles}
    results = {
        name: match_candidate(profile, job, scorers[name], today)
        for name, profile in profiles.items()
    }
    for name, result in results.items():
        entry = match_entry(result, profiles[name], job.rubric, scorers[name].name)
        repo.save_match(result.match, audit=entry)
    ranking = rank([r.match for r in results.values()], job.rubric)
    audit = repo.append_audit(
        ranking_entry(job, ranking, [s.name for s in scorers.values()], pool)
    )
    return JobMatching(job=job, results=results, ranking=ranking, audit=audit)


def record_ranking(
    repo: Repository, job: Job, ranking: list[Ranked], scorer: str
) -> AuditEntry:
    """Record a ranking read back from stored matches in the audit log.

    For rankings shown again without scoring, such as the API's ranking route;
    `match_job` records its own.

    Parameters
    ----------
    repo : Repository
        The database.
    job : Job
        The job, with the rubric version the matches were ranked against.
    ranking : list of Ranked
        The ranking, best first, as shown.
    scorer : str
        The scorer whose matches were ranked, "baseline" or "llm".

    Returns
    -------
    AuditEntry
        The entry, as stored.
    """
    return repo.append_audit(ranking_entry(job, ranking, [scorer]))
