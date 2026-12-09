"""The developer side of the app: look into the database and the skill taxonomy.

Four read-only pages: the taxonomy, candidates' assessments, jobs' rubrics and
matches, and the raw tables. They work on the API's database
(`UNAPPLY_DATABASE_URL`), not on workspace folders, and never write or call a
model. The logic is in `unapply.devtools`.
"""

from __future__ import annotations

from collections.abc import Callable
from typing import Any

import streamlit as st
from sqlalchemy.engine import make_url

from unapply import devtools
from unapply.db.engine import database_url
from unapply.db.repository import Repository
from unapply.estimation.claims import summary
from unapply.estimation.skills import skills_without_estimate
from unapply.matching.shortlist import rubric_skills, skill_levels
from unapply.schemas import Profile, SkillLevel
from unapply.taxonomy import Taxonomy, TaxonomyError, taxonomy_path

STEPS = ["Taxonomy", "Candidates", "Jobs", "Tables"]
ICONS = {
    "Taxonomy": ":material/account_tree:",
    "Candidates": ":material/group:",
    "Jobs": ":material/work:",
    "Tables": ":material/table:",
}
ROW_LIMIT = 500


def show(step: str) -> None:
    """Draw one developer page.

    Parameters
    ----------
    step : str
        One of `STEPS`.
    """
    st.caption(
        f"Read-only view of {make_url(database_url()).render_as_string()}. "
        "Internal: it shows the assessment and who candidates are."
    )
    repo, why = None, ""
    try:
        repo = devtools.open_read_only()
    except devtools.DatabaseUnavailable as e:
        why = str(e)
    try:
        if step == "Taxonomy":
            _taxonomy_page(repo)
        if repo is None:
            st.info(why, icon=":material/database:")
        elif step != "Taxonomy":
            pages: dict[str, Callable[[Repository], None]] = {
                "Candidates": _candidates_page,
                "Jobs": _jobs_page,
                "Tables": _tables_page,
            }
            pages[step](repo)
    finally:
        if repo is not None:
            repo.engine.dispose()


def _load_taxonomy() -> Taxonomy | None:
    # Read on every run, so edits to the file show without restarting the app.
    try:
        return Taxonomy.load(taxonomy_path())
    except (TaxonomyError, OSError) as e:
        st.error(str(e))
        return None


def _table(rows: list[dict[str, Any]], empty: str) -> None:
    if rows:
        st.dataframe(rows, hide_index=True)
    else:
        st.caption(empty)


def _names(label: str, names: list[str]) -> None:
    st.markdown(f"**{label}:** {', '.join(names) or '-'}")


def _level(level: SkillLevel | None) -> int | None:
    return None if level is None else int(level)


def _taxonomy_page(repo: Repository | None) -> None:
    st.header("Skill taxonomy")
    taxonomy = _load_taxonomy()
    if taxonomy is None:
        return
    usage = devtools.skill_usage(repo, taxonomy) if repo else None
    st.caption(f"{len(taxonomy.skills)} skills in {taxonomy_path().name}.")

    labels = {
        s.name: f"{s.name} ({', '.join(s.synonyms)})" if s.synonyms else s.name
        for s in taxonomy.skills
    }
    name = st.selectbox(
        "Skill",
        list(labels),
        index=None,
        format_func=labels.get,
        placeholder="Search by name or synonym",
        key="dev_skill",
    )
    detail = devtools.skill_detail(taxonomy, name) if name else None
    if detail:
        st.subheader(detail.name)
        category = detail.category.value if detail.category else "none"
        st.markdown(f"**Category:** {category}")
        _names("Synonyms", detail.synonyms)
        _names("Implies", detail.implies)
        _names("Is a kind of", detail.broader)
        _names("Directly built on by", detail.children)
        _names("Counts for", detail.counts_for)
        _names("Counted for by", detail.supported_by)
        if usage:
            st.markdown(
                f"**In use:** {usage.candidates.get(detail.name, 0)} profiles, "
                f"{usage.criteria.get(detail.name, 0)} rubric criteria"
            )
    whole = st.toggle("Show the whole graph", key="dev_graph")
    if whole or detail:
        centre = None if whole else [detail.name]
        st.graphviz_chart(devtools.neighbourhood_dot(taxonomy, centre))
        st.caption("Arrows point to the general skill; dashed means 'a kind of'.")

    st.subheader("Health checks")
    for label, names in devtools.taxonomy_problems(taxonomy).items():
        _names(f"{label.capitalize()} ({len(names)})", names)
    if repo is None or usage is None:
        return
    st.markdown("**Skills in use that the taxonomy doesn't know**")
    _table(devtools.unknown_skills(usage, taxonomy), "None.")
    st.markdown("**The database's copy** (refreshed by `unapply db init`)")
    drift = devtools.taxonomy_drift(taxonomy, repo.taxonomy())
    if not any(drift.values()):
        st.caption("Same as the file.")
    else:
        for label, names in drift.items():
            _names(f"{label.capitalize()} ({len(names)})", names)


def _candidates_page(repo: Repository) -> None:
    st.header("Candidates")
    name = st.selectbox(
        "Candidate", repo.candidate_names(), index=None, key="dev_candidate"
    )
    if name is None:
        return
    profile = repo.profile(name)
    if profile is None:
        st.caption("No profile yet.")
    else:
        _assessment(profile)
    st.subheader("Profile history")
    st.markdown(" → ".join(repo.history(name)) or "-")
    st.subheader("Waiting questions")
    _table(repo.pending_questions(name) or [], "None.")
    st.subheader("Answered questions")
    _table(repo.answered_questions(name), "None.")


def _assessment(profile: Profile) -> None:
    taxonomy = _load_taxonomy()
    st.subheader("Skills")
    _table(
        [
            {
                "skill": s.name,
                "own": _level(s.self_level),
                "estimated": _level(s.estimate.level) if s.estimate else None,
                "confidence": s.estimate.confidence if s.estimate else None,
                "quotes": len(s.evidence_ids),
                "also counts for": ", ".join(sorted(taxonomy.implied(s.name)))
                if taxonomy
                else "",
                "model": s.estimate.model if s.estimate else "",
                "rationale": s.estimate.rationale if s.estimate else "",
            }
            for s in profile.skills
        ],
        "No skills.",
    )
    _names("Not estimated yet", sorted(skills_without_estimate(profile)))
    st.subheader("Claim support")
    if profile.claim_support is None:
        st.caption("Not computed.")
    else:
        st.markdown(summary(profile.claim_support))
        st.json(profile.claim_support.model_dump(mode="json"), expanded=False)


def _jobs_page(repo: Repository) -> None:
    st.header("Jobs")
    name = st.selectbox("Job", repo.job_names(), index=None, key="dev_job")
    if name is None:
        return
    job = repo.job(name)
    if job is None:
        st.caption("No ad extracted yet.")
        return
    st.markdown(f"**{job.title}**, {job.company}")

    st.subheader("Rubric versions")
    rubrics = {
        v: r
        for v in range(1, job.rubric.version + 1)
        if (r := repo.rubric(job.id, v)) is not None
    }
    for version, rubric in rubrics.items():
        state = "approved" if rubric.approved_at else "not approved"
        current = ", current" if version == job.rubric.version else ""
        with st.expander(f"Version {version} ({state}{current})"):
            st.json(rubric.hard_filters.model_dump(mode="json"))
            _table(
                [c.model_dump(mode="json", exclude={"id"}) for c in rubric.criteria],
                "No criteria.",
            )

    st.subheader("Matches")
    matches = repo.matches(job.id)
    audit = repo.audit_log(job.id)
    scorers = {e.match_id: e.scorer for e in audit if e.match_id}
    criteria = {c.id: c.description for r in rubrics.values() for c in r.criteria}
    _table(
        [
            {
                "candidate": repo.candidate_of(m.profile_id) or "(earlier profile)",
                "scorer": scorers.get(m.id, ""),
                "model": m.model,
                "rubric version": m.rubric_version,
                "scored at": m.scored_at,
                "passed filters": m.passed_hard_filters,
                "criterion": criteria.get(s.criterion_id, str(s.criterion_id)),
                "score": s.score,
                "reason": s.rationale,
            }
            for m in matches
            for s in m.criterion_scores
        ],
        "No matches.",
    )

    st.subheader("Inferred estimates")
    st.caption("For rubric skills that a matched candidate doesn't have.")
    _table(_inferred(repo, job.rubric, {m.profile_id for m in matches}), "None.")

    st.subheader("Check rankings")
    st.caption("Each recorded ranking, ranked again from what it recorded.")
    _table(devtools.ranking_checks(audit), "No rankings recorded.")

    st.subheader("Audit log")
    _table(
        [e.model_dump(mode="json") | {"payload": str(e.payload)} for e in audit],
        "No entries.",
    )


def _inferred(repo: Repository, rubric: Any, profile_ids: set) -> list[dict]:  # noqa: ANN401
    taxonomy = _load_taxonomy()
    if taxonomy is None:
        return []
    rows = []
    for profile_id in profile_ids:
        profile = repo.profile_by_id(profile_id)
        if profile is None:
            continue
        for skill in rubric_skills(rubric, taxonomy):
            levels = skill_levels(profile, skill, taxonomy)
            if levels.inferred_from:
                rows.append(
                    {
                        "candidate": repo.candidate_of(profile_id),
                        "skill": levels.skill,
                        "estimated": _level(levels.estimated_level),
                        "confidence": levels.confidence,
                        "inferred from": ", ".join(levels.inferred_from),
                    }
                )
    return sorted(rows, key=lambda r: (r["candidate"], r["skill"]))


def _tables_page(repo: Repository) -> None:
    st.header("Tables")
    counts = devtools.table_counts(repo.engine)
    _table([{"table": t, "rows": n} for t, n in counts.items()], "No tables.")
    table = st.selectbox("Table", list(counts), index=None, key="dev_table")
    if table:
        st.caption(f"The first {ROW_LIMIT} rows at most.")
        _table(devtools.table_rows(repo.engine, table, ROW_LIMIT), "No rows.")
