"""A pool of synthetic candidates for one job, and evaluating scorers on it.

A pool is a folder with a `pool.yaml` and one folder per candidate::

    pool.yaml                  the job, the date to match on, the intended ranking
    <candidate>/material/      the candidate's CV
    <candidate>/extraction.json    recorded extraction of the material
    <candidate>/review.yaml        the candidate's review edits (own levels)
    <candidate>/estimation.json    recorded estimate of the reviewed profile
    <candidate>/<match file>       recorded LLM scorer answer for the job

Loading a pool replays each candidate's journey: extract, review and approve,
estimate. The job's rubric is extracted from its recording and approved. Nothing
is stored in the database, so evaluating a pool changes nothing. `store_pool` puts a
loaded pool in the database as a demo, for the employer's shortlist.
"""

from __future__ import annotations

from collections.abc import Callable
from dataclasses import dataclass, field
from datetime import date, datetime, timedelta
from pathlib import Path
from typing import TYPE_CHECKING, Any, TypeVar
from uuid import uuid4

import yaml
from pydantic import BaseModel

from unapply.app.demo import FIXTURES, edit_review_sheet
from unapply.estimation.claims import claim_support
from unapply.estimation.skills import estimate_skills, skills_without_estimate
from unapply.evaluation.metrics import (
    ReferenceEntry,
    compare_ranking,
    parse_reference,
)
from unapply.ingest.documents import load_path
from unapply.ingest.extract import extract_profile
from unapply.jobs.board import JobLink
from unapply.jobs.extract import extract_job
from unapply.jobs.sheet import apply_rubric_sheet, export_rubric_sheet
from unapply.llm import LLMError, ReplayLLM, StructuredLLM
from unapply.matching import (
    BaselineScorer,
    LLMScorer,
    MatchResult,
    Ranked,
    Scorer,
    match_candidate,
    rank,
)
from unapply.review import apply_review_sheet, export_review_sheet
from unapply.schemas import Job, Profile

if TYPE_CHECKING:
    from unapply.db.repository import Repository

T = TypeVar("T", bound=BaseModel)

# The synthetic pool for Fjord Grocery, in a checkout of the repo.
DEFAULT_POOL = FIXTURES / "pool"
# The top-k overlaps reported by default.
DEFAULT_KS = (3, 5)
SCORERS = ("baseline", "llm")
# Pool candidates stored as demos are named with this in front of their folder name.
DEMO_PREFIX = "pool-"
# The demo job board: the jobs in tests/fixtures/jobs, with their vacancies.
DEFAULT_BOARD = FIXTURES / "jobs" / "board.yaml"
# Board jobs stored as demos are named with this in front of their folder name.
BOARD_PREFIX = "board-"

# Makes the model for one recorded step, given the recording's path: a replay of
# it by default, or a real model that records its answer there.
LLMFor = Callable[[Path], StructuredLLM]


@dataclass
class PoolCandidate:
    """A candidate in a pool, with their approved, estimated profile.

    Parameters
    ----------
    name : str
        The candidate's folder name, such as "astrid-holm".
    folder : Path
        Their folder in the pool.
    profile : Profile
        Extracted, reviewed and approved, and estimated.
    problems : list of str
        Anything that didn't fit on the way: quotes not found in the CV, skills or
        experiences dropped, review edits for skills that weren't extracted, and
        estimation problems. Empty for a consistent fixture.
    """

    name: str
    folder: Path
    profile: Profile
    problems: list[str] = field(default_factory=list)


@dataclass
class Pool:
    """A job and its synthetic candidates, with the intended ranking.

    Parameters
    ----------
    folder : Path
        The pool folder.
    job : Job
        The job, with its rubric approved.
    today : date
        The date current roles run to, so years of experience don't change over
        time.
    candidates : dict of str to PoolCandidate
        By name, sorted.
    intended : list of ReferenceEntry
        The ranking the pool was written to have, best first.
    match_file : str
        File name of each candidate's recorded LLM scorer answer.
    """

    folder: Path
    job: Job
    today: date
    candidates: dict[str, PoolCandidate]
    intended: list[ReferenceEntry]
    match_file: str

    def match_recording(self, name: str) -> Path:
        """Where a candidate's recorded LLM scorer answer is.

        Parameters
        ----------
        name : str
            The candidate.

        Returns
        -------
        Path
            The file.
        """
        return self.folder / name / self.match_file


@dataclass
class Evaluation:
    """One scorer's ranking of a pool, compared with a reference ranking.

    Parameters
    ----------
    scorer : str
        "baseline" or "llm".
    model : str
        Model or method that scored, as recorded on the matches.
    results : dict of str to MatchResult
        Each candidate's match, by name.
    ranking : list of tuple of (str, Ranked)
        Candidate name and place, best first.
    top_k : dict of int to float
        Top-k overlap with the reference, by k.
    tau : float or None
        Kendall's tau-b with the reference; None if it can't be computed.
    """

    scorer: str
    model: str
    results: dict[str, MatchResult]
    ranking: list[tuple[str, Ranked]]
    top_k: dict[int, float]
    tau: float | None


class _NoAnswer:
    """Stands in for a model when a candidate has no recorded answer."""

    model = "replay:none"

    def __init__(self, path: Path) -> None:
        self.path = path

    def parse(self, *, system: str, prompt: str, output_type: type[T]) -> T:
        raise LLMError(f"no recorded answer at {self.path}")


def load_pool(folder: Path = DEFAULT_POOL, llm_for: LLMFor = ReplayLLM) -> Pool:
    """Load a pool: replay every candidate's journey and approve the job's rubric.

    Parameters
    ----------
    folder : Path, optional
        The pool folder, by default the Fjord Grocery pool in `tests/fixtures/pool`.
    llm_for : callable, optional
        Makes the model for each candidate's extraction and estimation from the
        recording's path; by default it replays the recording. The job's rubric is
        always replayed: it has its own recording command.

    Returns
    -------
    Pool
        The job and the candidates, each with an approved, estimated profile.

    Raises
    ------
    FileNotFoundError
        If `pool.yaml`, the job or a candidate's files are missing.
    ValueError
        If `pool.yaml` or the intended ranking is invalid, or the intended ranking
        names a candidate without a folder.
    """
    spec = yaml.safe_load((folder / "pool.yaml").read_text(encoding="utf-8")) or {}
    for key in ("job", "today", "intended"):
        if key not in spec:
            raise ValueError(f"{folder / 'pool.yaml'}: `{key}` is missing")
    intended = parse_reference(spec["intended"], str(folder / "pool.yaml"))
    job = _approved_job(folder / spec["job"])
    names = [e.candidate for e in intended]
    missing = [n for n in names if not (folder / n / "material").is_dir()]
    if missing:
        raise ValueError(f"no candidate folder for: {', '.join(missing)}")
    candidates = {n: _candidate(folder / n, llm_for) for n in sorted(names)}
    today = spec["today"]
    if not isinstance(today, date):
        today = date.fromisoformat(str(today))
    return Pool(
        folder=folder,
        job=job,
        today=today,
        candidates=candidates,
        intended=intended,
        match_file=spec.get("match_file", "match.json"),
    )


def _approved_job(folder: Path) -> Job:
    ad = (folder / "ad.md").read_text(encoding="utf-8")
    job = extract_job(ad, ReplayLLM(folder / "extraction.json")).job
    sheet = export_rubric_sheet(job).replace("approve: false", "approve: true")
    return apply_rubric_sheet(job, sheet)


def _candidate(folder: Path, llm_for: LLMFor) -> PoolCandidate:
    """Replay one candidate's journey: extract, review and approve, estimate."""
    extracted = extract_profile(
        load_path(folder / "material"), llm_for(folder / "extraction.json")
    )
    problems = [
        f"quote not found in {q.source}: {q.quote!r}" for q in extracted.rejected_quotes
    ]
    problems += [f"dropped, no quote found: {u}" for u in extracted.unsupported]
    edits: dict[str, Any] = {
        "levels": {},
        "remove_skills": [],
        "remove_experiences": [],
        "preferences": {},
        "add_skills": [],
    }
    review = folder / "review.yaml"
    if review.is_file():
        edits |= yaml.safe_load(review.read_text(encoding="utf-8")) or {}
    sheet, unknown = edit_review_sheet(export_review_sheet(extracted.profile), edits)
    problems += [f"review edit for a skill that wasn't extracted: {n}" for n in unknown]
    reviewed = apply_review_sheet(extracted.profile, sheet)
    estimated = estimate_skills(
        reviewed, llm_for(folder / "estimation.json"), skills_without_estimate(reviewed)
    )
    problems += [f"estimation: {p}" for p in estimated.problems]
    profile = estimated.profile.model_copy(
        update={"claim_support": claim_support(estimated.profile)}
    )
    return PoolCandidate(folder.name, folder, profile, problems)


def pool_scorer(
    pool: Pool, kind: str, llm_for: LLMFor = ReplayLLM
) -> Callable[[str], Scorer]:
    """Make the function that gives each candidate in a pool their scorer.

    Parameters
    ----------
    pool : Pool
        The pool.
    kind : str
        "baseline" or "llm".
    llm_for : callable, optional
        For "llm": makes the model from the path of the candidate's recorded
        answer; by default it replays it. Candidates without a recording to
        replay get a model that fails when asked.

    Returns
    -------
    callable
        From candidate name to scorer.

    Raises
    ------
    ValueError
        If `kind` isn't a known scorer.
    """
    if kind == "baseline":
        baseline = BaselineScorer(today=pool.today)
        return lambda name: baseline
    if kind != "llm":
        raise ValueError(f"unknown scorer {kind!r}; use one of {', '.join(SCORERS)}")

    def llm_scorer(name: str) -> Scorer:
        path = pool.match_recording(name)
        try:
            llm: StructuredLLM = llm_for(path)
        except FileNotFoundError:  # Nothing recorded to replay.
            llm = _NoAnswer(path)
        return LLMScorer(llm)

    return llm_scorer


def evaluate_pool(
    pool: Pool,
    kind: str,
    reference: list[ReferenceEntry] | None = None,
    ks: tuple[int, ...] = DEFAULT_KS,
    llm_for: LLMFor = ReplayLLM,
) -> Evaluation:
    """Match and rank a pool with one scorer, and compare with a reference.

    Parameters
    ----------
    pool : Pool
        The pool.
    kind : str
        "baseline" or "llm".
    reference : list of ReferenceEntry or None, optional
        The ranking to compare with, by default the pool's intended ranking.
    ks : tuple of int, optional
        The top-k overlaps to report.
    llm_for : callable, optional
        For "llm": makes the model from each recording's path; see `pool_scorer`.

    Returns
    -------
    Evaluation
        The ranking and how it compares.

    Raises
    ------
    ValueError
        If `kind` is unknown, or the reference has no candidate of the pool.
    LLMError
        If a candidate has no recorded answer.
    """
    reference = reference if reference is not None else pool.intended
    scorer_for = pool_scorer(pool, kind, llm_for)
    results = {
        name: match_candidate(c.profile, pool.job, scorer_for(name), pool.today)
        for name, c in pool.candidates.items()
    }
    names = {r.match.id: name for name, r in results.items()}
    ranked = rank([r.match for r in results.values()], pool.job.rubric)
    ranking = [(names[r.match.id], r) for r in ranked]
    top_k, tau = compare_ranking(
        {n: r.rank for n, r in ranking}, [n for n, _ in ranking], reference, ks
    )
    models = sorted({r.match.model for r in results.values()})
    return Evaluation(
        scorer=kind,
        model=", ".join(models) or "-",
        results=results,
        ranking=ranking,
        top_k=top_k,
        tau=tau,
    )


def match_recording(candidate: str, folder: Path = DEFAULT_POOL) -> Path:
    """Where a pool candidate's recorded LLM scorer answer is, without loading the pool.

    Parameters
    ----------
    candidate : str
        The candidate's folder name in the pool, such as "astrid-holm".
    folder : Path, optional
        The pool folder, by default the Fjord Grocery pool.

    Returns
    -------
    Path
        The file.
    """
    spec = yaml.safe_load((folder / "pool.yaml").read_text(encoding="utf-8")) or {}
    return folder / candidate / spec.get("match_file", "match.json")


def store_pool(repo: Repository, pool: Pool, job_name: str) -> list[str]:
    """Store a pool in the database as a demo: its job and its candidates.

    The job is created with its approved rubric, marked as a demo, and with the
    pool's `today`, so matching it gives the pool's results on any day. Each
    candidate is stored with their approved, estimated profile as a demo
    candidate named "pool-<folder name>", with `pool` in their settings so the LLM
    scorer replays their recording. Candidates stored by an earlier call are kept
    as they are, so every pool job ranks the same people. As demo candidates they
    count as connected to every demo job (`unapply.jobs.board.connected`), though
    a job's agent over MCP only sees those who opted in to it.

    Parameters
    ----------
    repo : Repository
        The database.
    pool : Pool
        The loaded pool.
    job_name : str
        Name for the new job; must be free.

    Returns
    -------
    list of str
        The candidates' names in the database, sorted.

    Raises
    ------
    ValueError
        If the job name is taken, or a candidate name is taken by someone who
        isn't from the pool.
    """
    repo.create_job(
        job_name,
        demo=True,
        pool=True,
        today=pool.today.isoformat(),
        ad=pool.job.ad_text,
        company=None,
        title=None,
    )
    # A new id, so a second pool job doesn't clash with the first.
    job = pool.job.model_copy(update={"id": uuid4()})
    repo.save_job(job_name, job, "rubric")
    return store_pool_candidates(repo, pool)


def store_pool_candidates(repo: Repository, pool: Pool) -> list[str]:
    """Store a pool's candidates as demo candidates, unless they are stored already.

    Parameters
    ----------
    repo : Repository
        The database.
    pool : Pool
        The loaded pool.

    Returns
    -------
    list of str
        The candidates' names in the database ("pool-<folder name>"), sorted.

    Raises
    ------
    ValueError
        If a candidate name is taken by someone who isn't from the pool.
    """
    taken = set(repo.candidate_names())
    names = []
    for folder_name, candidate in pool.candidates.items():
        name = DEMO_PREFIX + folder_name
        names.append(name)
        if name in taken:
            if repo.settings(name).get("pool") != folder_name:
                raise ValueError(f"{name!r} is taken by a candidate not from the pool")
            continue
        repo.create_candidate(name, demo=True, pool=folder_name)
        repo.save_profile(name, candidate.profile, "assessed")
    return sorted(names)


@dataclass
class BoardJob:
    """One demo job on the board, as `board.yaml` describes it.

    Parameters
    ----------
    folder : str
        The job's folder in `tests/fixtures/jobs`, such as "fjord_grocery".
    job : Job
        The job, with its rubric approved and its vacancies set.
    llm : bool
        Whether the pool has recorded LLM scorer answers for it.
    closes_in : int or None
        How many days after the board is stored the job closes; None for no
        closing date.
    links : tuple of JobLink
        Example pages for candidates to read, as the employer would give them.
    """

    folder: str
    job: Job
    llm: bool = False
    closes_in: int | None = None
    links: tuple[JobLink, ...] = ()

    @property
    def name(self) -> str:
        """The job's name in the database: "board-" and the folder, with dashes."""
        return BOARD_PREFIX + self.folder.replace("_", "-")


def load_board(path: Path = DEFAULT_BOARD) -> tuple[date, list[BoardJob]]:
    """Load the demo job board: every job in `board.yaml`, with its rubric approved.

    Parameters
    ----------
    path : Path, optional
        The board file, by default `tests/fixtures/jobs/board.yaml`.

    Returns
    -------
    tuple of (date, list of BoardJob)
        The date years of experience are counted to, and the jobs in the order
        they are posted.

    Raises
    ------
    FileNotFoundError
        If the file or a job's ad or recording is missing.
    ValueError
        If the file is invalid.
    """
    spec = yaml.safe_load(path.read_text(encoding="utf-8")) or {}
    if "today" not in spec or not spec.get("jobs"):
        raise ValueError(f"{path}: `today` and `jobs` are needed")
    today = spec["today"]
    if not isinstance(today, date):
        today = date.fromisoformat(str(today))
    jobs = []
    for entry in spec["jobs"]:
        job = _approved_job(path.parent / entry["folder"])
        job = job.model_copy(update={"vacancies": int(entry.get("vacancies", 1))})
        closes_in = entry.get("closes_in")
        jobs.append(
            BoardJob(
                entry["folder"],
                job,
                bool(entry.get("llm", False)),
                None if closes_in is None else int(closes_in),
                tuple(JobLink.model_validate(x) for x in entry.get("links", [])),
            )
        )
    return today, jobs


def store_board(repo: Repository, pool: Pool, path: Path = DEFAULT_BOARD) -> list[str]:
    """Store the demo job board: its jobs, and the pool connected to each.

    Each job is stored once, as a demo job named "board-<folder>" with its rubric
    approved and the board's `today`; calling again keeps the jobs already there,
    so matches and connections on them stay. The pool's candidates are stored as
    `store_pool` does; as demo candidates they count as connected to every board
    job. Jobs are posted a minute
    apart in the file's order, the first newest, so the board lists them in that
    order. A job's closing date is counted from the day it is stored, so it is
    ahead; when called again, a closing date that has passed is moved forward
    to today plus the job's `closes_in`, so the demo jobs stay open. Dates still
    ahead are left alone.

    Parameters
    ----------
    repo : Repository
        The database.
    pool : Pool
        The loaded pool.
    path : Path, optional
        The board file, by default `tests/fixtures/jobs/board.yaml`.

    Returns
    -------
    list of str
        The board jobs' names, in the file's order.

    Raises
    ------
    ValueError
        If a job name is taken by a job that isn't that board job, or a candidate
        name by someone not from the pool.
    """
    today, jobs = load_board(path)
    taken = set(repo.job_names())
    store_pool_candidates(repo, pool)
    now = datetime.now().replace(microsecond=0)
    for i, board_job in enumerate(jobs):
        name = board_job.name
        if name in taken:
            settings = repo.job_settings(name)
            if settings.get("board") != board_job.folder:
                raise ValueError(f"{name!r} is taken by a job not from the board")
            stored = settings.get("closes_on")
            if (
                board_job.closes_in is not None
                and stored
                and date.fromisoformat(stored) < now.date()
            ):
                settings["closes_on"] = (
                    now.date() + timedelta(days=board_job.closes_in)
                ).isoformat()
                repo.save_job_settings(name, settings)
        else:
            closes_on = (
                None
                if board_job.closes_in is None
                else (now.date() + timedelta(days=board_job.closes_in)).isoformat()
            )
            repo.create_job(
                name,
                demo=True,
                pool=True,
                board=board_job.folder,
                llm=board_job.llm,
                today=today.isoformat(),
                ad=board_job.job.ad_text,
                vacancies=board_job.job.vacancies,
                closes_on=closes_on,
                links=[x.model_dump(mode="json") for x in board_job.links],
                company=None,
                title=None,
            )
            job = board_job.job.model_copy(
                update={"id": uuid4(), "created_at": now - timedelta(minutes=i)}
            )
            repo.save_job(name, job, "rubric")
    return [j.name for j in jobs]
