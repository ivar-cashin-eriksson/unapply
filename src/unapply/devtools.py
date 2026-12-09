"""Read-only inspection of the database and the skill taxonomy, for developers.

The logic behind the Developer side of the internal Streamlit app
(`unapply.app.developer`). Nothing here writes or calls a model: `open_read_only`
opens a database whose connections refuse writes. What it shows includes the
assessment and who candidates are, so none of it may reach the candidate or
employer frontends.
"""

from __future__ import annotations

from collections import Counter
from collections.abc import Iterable
from pathlib import Path
from typing import Any

from pydantic import BaseModel, Field
from sqlalchemy import Engine, MetaData, Table, event, func, inspect, select
from sqlalchemy.engine import make_url

from unapply.db.engine import database_url, make_engine
from unapply.db.models import Base
from unapply.db.repository import Repository
from unapply.matching.audit import AuditEntry, AuditKind, check_ranking
from unapply.schemas import SkillCategory
from unapply.taxonomy import Taxonomy, normalise_skill_name

# Node colours in the graph, one per category in `SkillCategory`'s order.
_COLOURS = ["#c7d2fe", "#bbf7d0", "#fde68a", "#fbcfe8", "#bae6fd", "#e9d5ff"]
_NO_CATEGORY = "#e5e7eb"


class DatabaseUnavailable(RuntimeError):
    """The database can't be inspected. The message says what to do."""


class SkillDetail(BaseModel):
    """Everything the taxonomy says about one skill.

    Parameters
    ----------
    name : str
        Canonical name.
    category : SkillCategory or None
        Its category, if the taxonomy says.
    synonyms : list of str
        Its other names.
    implies : list of str
        Skills it directly implies.
    broader : list of str
        Skills it is directly a kind of.
    children : list of str
        Skills that directly imply it or are a kind of it.
    counts_for : list of str
        Every skill its evidence counts for, directly or not.
    supported_by : list of str
        Every skill whose evidence counts for it, directly or not.
    """

    name: str
    category: SkillCategory | None = None
    synonyms: list[str] = Field(default_factory=list)
    implies: list[str] = Field(default_factory=list)
    broader: list[str] = Field(default_factory=list)
    children: list[str] = Field(default_factory=list)
    counts_for: list[str] = Field(default_factory=list)
    supported_by: list[str] = Field(default_factory=list)


class Usage(BaseModel):
    """How often skills are used in the database, by canonical name.

    Parameters
    ----------
    candidates : dict of str to int
        How many candidates' current profiles list each skill.
    criteria : dict of str to int
        How many criteria in jobs' current rubrics ask for each skill.
    categories : dict of str to list of SkillCategory
        The categories current profiles give each skill, sorted; skills that none
        gives one are left out.
    """

    candidates: dict[str, int] = Field(default_factory=dict)
    criteria: dict[str, int] = Field(default_factory=dict)
    categories: dict[str, list[SkillCategory]] = Field(default_factory=dict)


def skill_detail(taxonomy: Taxonomy, name: str) -> SkillDetail | None:
    """Describe one skill of the taxonomy.

    Parameters
    ----------
    taxonomy : Taxonomy
        The taxonomy.
    name : str
        Canonical name or synonym.

    Returns
    -------
    SkillDetail or None
        The description, lists sorted; None if the taxonomy doesn't know the skill.
    """
    skill = taxonomy.get(name)
    if skill is None:
        return None
    return SkillDetail(
        name=skill.name,
        category=skill.category,
        synonyms=skill.synonyms,
        implies=skill.implies,
        broader=skill.broader,
        children=[
            s.name for s in taxonomy.skills if skill.name in taxonomy.parents(s.name)
        ],
        counts_for=sorted(taxonomy.implied(skill.name)),
        supported_by=sorted(taxonomy.supporting(skill.name)),
    )


def neighbourhood_dot(
    taxonomy: Taxonomy, names: Iterable[str] | None = None, depth: int | None = None
) -> str:
    """Draw skills, their ancestors and their descendants as a Graphviz graph.

    Parameters
    ----------
    taxonomy : Taxonomy
        The taxonomy.
    names : iterable of str or None, optional
        The skills in the middle, drawn with a thick border; unknown names are
        ignored. None draws the whole taxonomy.
    depth : int or None, optional
        How many relations to follow up and down from `names`; None follows all.

    Returns
    -------
    str
        A graph in the DOT language. Arrows point from the specific skill to the
        general one, solid for "implies" and dashed for "broader"; nodes are
        coloured by category.
    """
    centre: set[str] = set()
    if names is None:
        shown = {s.name for s in taxonomy.skills}
    else:
        centre = {s.name for n in names if (s := taxonomy.get(n)) is not None}
        down: dict[str, list[str]] = {}
        for s in taxonomy.skills:
            for parent in taxonomy.parents(s.name):
                down.setdefault(parent, []).append(s.name)
        up = {s.name: taxonomy.parents(s.name) for s in taxonomy.skills}
        shown = centre | _reach(centre, up, depth) | _reach(centre, down, depth)

    colours = dict(zip(SkillCategory, _COLOURS, strict=False))
    lines = [
        "digraph taxonomy {",
        "  rankdir=BT;",
        '  node [shape=box, style="rounded,filled", fontname="sans-serif"];',
    ]
    edges = []
    for s in taxonomy.skills:
        if s.name not in shown:
            continue
        colour = colours.get(s.category, _NO_CATEGORY)
        width = ", penwidth=3" if s.name in centre else ""
        lines.append(f'  {_quote(s.name)} [fillcolor="{colour}"{width}];')
        for kind, targets in (("implies", s.implies), ("broader", s.broader)):
            style = "dashed" if kind == "broader" else "solid"
            edges += [
                f"  {_quote(s.name)} -> {_quote(t)} [label={kind}, style={style}];"
                for t in targets
                if t in shown
            ]
    return "\n".join([*lines, *edges, "}"])


def _reach(start: set[str], step: dict[str, list[str]], depth: int | None) -> set[str]:
    """Every node within `depth` steps of `start`."""
    found: set[str] = set()
    frontier = set(start)
    while frontier and (depth is None or depth > 0):
        frontier = {t for n in frontier for t in step.get(n, [])} - found
        found |= frontier
        depth = None if depth is None else depth - 1
    return found


def _quote(name: str) -> str:
    return '"' + name.replace("\\", "\\\\").replace('"', '\\"') + '"'


def taxonomy_problems(taxonomy: Taxonomy) -> dict[str, list[str]]:
    """Find skills the taxonomy says little about.

    Parameters
    ----------
    taxonomy : Taxonomy
        The taxonomy.

    Returns
    -------
    dict of str to list of str
        "no category": skills without one. "unrelated": skills that nothing relates
        to, either way. Names are sorted.
    """
    parents = {t for s in taxonomy.skills for t in taxonomy.parents(s.name)}
    return {
        "no category": [s.name for s in taxonomy.skills if s.category is None],
        "unrelated": [
            s.name
            for s in taxonomy.skills
            if s.name not in parents and not taxonomy.parents(s.name)
        ],
    }


def taxonomy_drift(file: Taxonomy, database: Taxonomy) -> dict[str, list[str]]:
    """Compare the taxonomy file with the copy in the database.

    Parameters
    ----------
    file : Taxonomy
        From `config/skills.yaml`.
    database : Taxonomy
        From `Repository.taxonomy()`.

    Returns
    -------
    dict of str to list of str
        Sorted skill names under "only in the file", "only in the database" and
        "different" (category, synonyms or relations). All empty if they agree.
    """
    a = {s.name: s for s in file.skills}
    b = {s.name: s for s in database.skills}
    return {
        "only in the file": sorted(a.keys() - b.keys()),
        "only in the database": sorted(b.keys() - a.keys()),
        "different": sorted(n for n in a.keys() & b.keys() if a[n] != b[n]),
    }


def skill_usage(repo: Repository, taxonomy: Taxonomy) -> Usage:
    """Count the profiles and rubric criteria that use each skill.

    Parameters
    ----------
    repo : Repository
        The database.
    taxonomy : Taxonomy
        To merge synonyms under canonical names.

    Returns
    -------
    Usage
        Counts over current profiles and current rubrics.
    """
    candidates: Counter[str] = Counter()
    categories: dict[str, set[SkillCategory]] = {}
    for name in repo.candidate_names():
        profile = repo.profile(name)
        if profile is not None:
            candidates.update({taxonomy.canonical(s.name) for s in profile.skills})
            for s in profile.skills:
                if s.category is not None:
                    canonical = taxonomy.canonical(s.name)
                    categories.setdefault(canonical, set()).add(s.category)
    criteria: Counter[str] = Counter()
    for name in repo.job_names():
        job = repo.job(name)
        if job is not None:
            criteria.update(
                taxonomy.canonical(c.skill) for c in job.rubric.criteria if c.skill
            )
    return Usage(
        candidates=dict(candidates),
        criteria=dict(criteria),
        categories={name: sorted(found) for name, found in categories.items()},
    )


def ranking_checks(log: Iterable[AuditEntry]) -> list[dict[str, Any]]:
    """Check each ranking in a job's audit log, without writing anything.

    Parameters
    ----------
    log : iterable of AuditEntry
        The job's audit log.

    Returns
    -------
    list of dict
        One row per ranking entry: "id", "when", "scorer", "model",
        "rubric version", "candidates", "result" ("reproduced" or "NOT
        REPRODUCED") and "problems" (what `check_ranking` found, joined).
    """
    entries = list(log)
    rows = []
    for e in entries:
        if e.kind is not AuditKind.RANKING:
            continue
        problems = check_ranking(e, entries)
        rows.append(
            {
                "id": e.id,
                "when": e.recorded_at,
                "scorer": e.scorer,
                "model": e.model,
                "rubric version": e.rubric_version,
                "candidates": len(e.payload["ranking"]),
                "result": "NOT REPRODUCED" if problems else "reproduced",
                "problems": "; ".join(problems),
            }
        )
    return rows


def unknown_skills(usage: Usage, taxonomy: Taxonomy) -> list[dict[str, Any]]:
    """List the skills in use that the taxonomy doesn't know.

    These are the best candidates for new entries or synonyms.

    Parameters
    ----------
    usage : Usage
        From `skill_usage`.
    taxonomy : Taxonomy
        The taxonomy.

    Returns
    -------
    list of dict
        `skill`, `candidates` and `criteria` counts and `categories` (those profiles
        give it, comma-separated, or ""), the most used first.
    """
    rows = [
        {
            "skill": normalise_skill_name(name),
            "candidates": usage.candidates.get(name, 0),
            "criteria": usage.criteria.get(name, 0),
            "categories": ", ".join(usage.categories.get(name, [])),
        }
        for name in usage.candidates.keys() | usage.criteria.keys()
        if taxonomy.get(name) is None
    ]
    return sorted(rows, key=lambda r: (-(r["candidates"] + r["criteria"]), r["skill"]))


def open_read_only(url: str | None = None) -> Repository:
    """Open the database so that nothing can be written to it.

    SQLite connections are set to `query_only` and Postgres transactions to read
    only. A missing SQLite file is not created.

    Parameters
    ----------
    url : str or None, optional
        SQLAlchemy URL, by default `database_url()`, the one the API uses.

    Returns
    -------
    Repository
        The repository. Dispose of `repo.engine` when done.

    Raises
    ------
    DatabaseUnavailable
        If there is no database yet, or its tables are missing or out of date.
    """
    url = url or database_url()
    parsed = make_url(url)
    sqlite = parsed.get_backend_name() == "sqlite"
    init = "Run `uv run unapply db init`."
    if sqlite and not (parsed.database and Path(parsed.database).is_file()):
        raise DatabaseUnavailable(f"There is no database yet. {init}")
    engine = make_engine(url)
    if sqlite:
        event.listen(engine, "connect", _query_only)
    else:
        engine = engine.execution_options(postgresql_readonly=True)
    tables = inspect(engine)
    existing = set(tables.get_table_names())
    for table in Base.metadata.sorted_tables:
        if table.name not in existing or {c.name for c in table.columns} - {
            c["name"] for c in tables.get_columns(table.name)
        }:
            engine.dispose()
            raise DatabaseUnavailable(f"The database's tables are out of date. {init}")
    return Repository(engine)


def _query_only(dbapi_connection: Any, _record: Any) -> None:  # noqa: ANN401
    cursor = dbapi_connection.cursor()
    cursor.execute("PRAGMA query_only=ON")
    cursor.close()


def table_counts(engine: Engine) -> dict[str, int]:
    """Count the rows of every table.

    Parameters
    ----------
    engine : Engine
        The database.

    Returns
    -------
    dict of str to int
        Row count per table name, sorted by name.
    """
    names = sorted(inspect(engine).get_table_names())
    with engine.connect() as connection:
        return {
            name: connection.scalar(
                select(func.count()).select_from(_table(engine, name))
            )
            for name in names
        }


def table_rows(engine: Engine, table: str, limit: int = 500) -> list[dict[str, str]]:
    """Read the first rows of a table as text.

    Parameters
    ----------
    engine : Engine
        The database.
    table : str
        A table's name.
    limit : int, optional
        The most rows to read, by default 500.

    Returns
    -------
    list of dict
        Column name to value as text, in primary key order. NULL is "" and file
        contents are only their size, such as "<120 bytes>".

    Raises
    ------
    ValueError
        If there is no such table.
    """
    if table not in inspect(engine).get_table_names():
        raise ValueError(f"no table called {table!r}")
    reflected = _table(engine, table)
    query = select(reflected).order_by(*reflected.primary_key.columns).limit(limit)
    with engine.connect() as connection:
        return [
            {key: _text(value) for key, value in row.items()}
            for row in connection.execute(query).mappings()
        ]


def _table(engine: Engine, name: str) -> Table:
    return Table(name, MetaData(), autoload_with=engine)


def _text(value: Any) -> str:  # noqa: ANN401
    if value is None:
        return ""
    if isinstance(value, bytes):
        return f"<{len(value)} bytes>"
    return str(value)
