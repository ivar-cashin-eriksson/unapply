"""Employer accounts: which company each job belongs to.

An employer signs in as a company and sees only that company's jobs. There are no
passwords yet: the sign-in is a demo, so this module only groups jobs by company.

A job's employer is the account that created it (the `employer` setting), or else
the company named in its ad or rubric, so jobs created before accounts, and the demo
jobs on the board, belong to the company in their ad. Names are compared without
case or surrounding spaces, so "Fjord Grocery" and "fjord grocery " are one
employer.
"""

from __future__ import annotations

from typing import TYPE_CHECKING, Any

from pydantic import BaseModel

if TYPE_CHECKING:
    from unapply.db.repository import Repository
    from unapply.schemas import Job


class Employer(BaseModel):
    """An employer account and its jobs.

    Parameters
    ----------
    name : str
        The company, as first written on one of its jobs.
    jobs : list of str
        The names of its jobs, sorted.
    filled : list of str
        Those of `jobs` that are filled, and so closed for good.
    titles : dict of str to str
        The title of each job that has one (the setting, else the rubric's), by name.
    """

    name: str
    jobs: list[str]
    filled: list[str]
    titles: dict[str, str] = {}


def employer_key(name: str) -> str:
    """Normalise an employer's name for comparing.

    Parameters
    ----------
    name : str
        The company, as written.

    Returns
    -------
    str
        The name without case and surrounding or repeated spaces.
    """
    return " ".join(name.split()).casefold()


def job_employer(settings: dict[str, Any], job: Job | None) -> str | None:
    """Find which employer a job belongs to.

    Parameters
    ----------
    settings : dict
        The job's settings, as `Repository.job_settings` returns them.
    job : Job or None
        The job with its rubric, or None before a rubric is extracted.

    Returns
    -------
    str or None
        The account that created the job, or else the company in its settings or
        its rubric; None if none is known, as for a job created with only a name.
    """
    for name in (
        settings.get("employer"),
        settings.get("company"),
        job.company if job else None,
    ):
        if name and name.strip():
            return " ".join(name.split())
    return None


def employers(repo: Repository) -> list[Employer]:
    """List the employers with their jobs.

    Parameters
    ----------
    repo : Repository
        The database.

    Returns
    -------
    list of Employer
        One per company with a job, sorted by name without case. Jobs without a
        known employer are left out.
    """
    found: dict[str, Employer] = {}
    for name in repo.job_names():
        settings, job = repo.job_settings(name), repo.job(name)
        employer = job_employer(settings, job)
        if employer is None:
            continue
        key = employer_key(employer)
        account = found.setdefault(key, Employer(name=employer, jobs=[], filled=[]))
        account.jobs.append(name)
        title = settings.get("title") or (job.title if job else None)
        if title:
            account.titles[name] = title
        if repo.filled_at(name) is not None:
            account.filled.append(name)
    return [found[k] for k in sorted(found)]


def employer_jobs(repo: Repository, employer: str) -> list[str]:
    """List one employer's jobs.

    Parameters
    ----------
    repo : Repository
        The database.
    employer : str
        The company, compared without case or surrounding spaces.

    Returns
    -------
    list of str
        The names of its jobs, sorted; empty if it has none.
    """
    key = employer_key(employer)
    for e in employers(repo):
        if employer_key(e.name) == key:
            return e.jobs
    return []
