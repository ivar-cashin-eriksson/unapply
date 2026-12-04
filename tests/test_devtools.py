"""The developer tools: read-only looks into the database and the taxonomy."""

import pytest
from sqlalchemy.exc import OperationalError

from unapply import devtools
from unapply.db.engine import database_url, init_db
from unapply.db.repository import Repository
from unapply.schemas import Criterion, CriterionKind, Job, Profile, Rubric, Skill
from unapply.taxonomy import Taxonomy

TAXONOMY = Taxonomy.from_yaml(
    """
skills:
  python: {category: technology}
  deep learning: {category: method}
  pytorch:
    category: technology
    synonyms: [torch]
    implies: [python]
    broader: [deep learning]
  lightning: {implies: [pytorch]}
  danish: {category: language}
"""
)


@pytest.fixture
def filled() -> Repository:
    init_db()
    repo = Repository.from_url()
    repo.create_candidate("jane")
    repo.save_profile(
        "jane",
        Profile(skills=[Skill(name="torch"), Skill(name="basket weaving")]),
        "extracted",
    )
    repo.create_job("acme")
    criteria = [
        Criterion(kind=CriterionKind.MUST_HAVE, description="d", skill=skill)
        for skill in ["pytorch", "juggling"]
    ]
    repo.save_job(
        "acme",
        Job(
            company="Acme",
            title="Engineer",
            ad_text="ad",
            rubric=Rubric(criteria=criteria),
        ),
        "rubric",
    )
    yield repo
    repo.engine.dispose()


def test_a_skill_is_described_with_both_directions():
    detail = devtools.skill_detail(TAXONOMY, "Torch")
    assert detail.name == "pytorch"
    assert detail.children == ["lightning"]
    assert detail.counts_for == ["deep learning", "python"]
    assert detail.supported_by == ["lightning"]
    assert devtools.skill_detail(TAXONOMY, "juggling") is None


def test_the_graph_holds_the_neighbourhood_only():
    dot = devtools.neighbourhood_dot(TAXONOMY, ["pytorch"])
    assert '"pytorch" -> "python" [label=implies, style=solid];' in dot
    assert '"pytorch" -> "deep learning" [label=broader, style=dashed];' in dot
    assert '"lightning" -> "pytorch"' in dot
    assert "danish" not in dot
    near = devtools.neighbourhood_dot(TAXONOMY, ["python"], depth=1)
    assert "pytorch" in near and "lightning" not in near
    assert "danish" in devtools.neighbourhood_dot(TAXONOMY)


def test_problems_and_drift():
    assert devtools.taxonomy_problems(TAXONOMY) == {
        "no category": ["lightning"],
        "unrelated": ["danish"],
    }
    assert not any(devtools.taxonomy_drift(TAXONOMY, TAXONOMY).values())
    older = Taxonomy.from_yaml("skills:\n  python: {}\n  cobol: {}\n")
    assert devtools.taxonomy_drift(TAXONOMY, older) == {
        "only in the file": ["danish", "deep learning", "lightning", "pytorch"],
        "only in the database": ["cobol"],
        "different": ["python"],
    }


def test_usage_and_unknown_skills(filled):
    usage = devtools.skill_usage(filled, TAXONOMY)
    assert usage.candidates["pytorch"] == 1
    assert usage.criteria["pytorch"] == 1
    assert devtools.unknown_skills(usage, TAXONOMY) == [
        {"skill": "basket weaving", "candidates": 1, "criteria": 0},
        {"skill": "juggling", "candidates": 0, "criteria": 1},
    ]


def test_tables_can_be_read_but_not_written(filled):
    repo = devtools.open_read_only()
    counts = devtools.table_counts(repo.engine)
    assert counts["candidates"] == 1 and counts["criteria"] == 2
    assert devtools.table_rows(repo.engine, "candidates")[0]["name"] == "jane"
    assert len(devtools.table_rows(repo.engine, "criteria", limit=1)) == 1
    with pytest.raises(ValueError, match="no table"):
        devtools.table_rows(repo.engine, "nothing")
    with pytest.raises(OperationalError, match="readonly"):
        repo.create_candidate("john")
    repo.engine.dispose()


def test_a_missing_database_is_not_created(tmp_path):
    path = tmp_path / "data" / "unapply.db"
    with pytest.raises(devtools.DatabaseUnavailable, match="db init"):
        devtools.open_read_only()
    assert not path.exists()
    path.parent.mkdir(parents=True)
    path.touch()
    with pytest.raises(devtools.DatabaseUnavailable, match="out of date"):
        devtools.open_read_only(database_url())
