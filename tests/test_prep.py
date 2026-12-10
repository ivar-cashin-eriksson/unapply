"""Tests for the interview questions, written without a model from the ad and profile.

The profile is a synthetic pool candidate.
"""

from datetime import date

import pytest

from unapply.evaluation.pool import load_board, load_pool
from unapply.jobs.board import listing
from unapply.jobs.prep import MAX_ASK, MAX_QUESTIONS, ask_questions, prep_questions
from unapply.schemas import (
    ClaimSupport,
    Experience,
    Preferences,
    Profile,
    Skill,
    SkillEstimate,
)


@pytest.fixture(scope="module")
def job():
    return load_board()[1][0].job


def ad(job, text: str):
    return listing("job", job.model_copy(update={"ad_text": text}))


def profile() -> Profile:
    return Profile(
        skills=[
            Skill(name="python", self_level=4),
            Skill(name="postgresql", self_level=3),
        ],
        experiences=[
            Experience(
                title="Analyst",
                organisation="Oldco",
                start=date(2018, 1, 1),
                end=date(2020, 1, 1),
                skills=["python"],
            ),
            Experience(
                title="Data Scientist",
                organisation="Newco",
                start=date(2020, 2, 1),
                skills=["python"],
            ),
        ],
    )


def test_skills_the_candidate_has_point_to_their_own_roles(job):
    python, sql, *_ = prep_questions(profile(), ad(job, "Python and SQL."))
    assert python.skill == "python"
    assert python.question == (
        "Tell us about a time you used python, and a hard problem you solved with it."
    )
    assert python.experiences == ["Data Scientist at Newco", "Analyst at Oldco"]
    # A subskill counts, and is named as the reason.
    assert sql.question == "Tell us about a time you used sql."
    assert "postgresql, which builds on it" in sql.why
    assert sql.experiences == []


def test_skills_the_candidate_lacks_and_the_general_questions(job):
    found = prep_questions(profile(), ad(job, "Docker, Danish and leadership."))
    assert [q.question for q in found] == [
        "The ad names docker: how would you get up to speed?",
        f"Why {job.company}?",
        "Walk us through your most recent role (Data Scientist at Newco).",
    ]


def test_an_empty_profile_still_gets_a_question(job):
    found = prep_questions(Profile(), ad(job, "We sell food."))
    assert [q.question for q in found] == [f"Why {job.company}?"]


def test_the_questions_are_capped_with_room_for_new_skills(job):
    text = "Python, SQL, Docker, Spark, dbt, Snowflake, Excel, Power BI, Kafka."
    many = profile()
    many.skills += [Skill(name=n) for n in ("docker", "spark", "dbt", "snowflake")]
    many.skills.append(Skill(name="excel"))
    found = prep_questions(many, ad(job, text))
    assert len(found) == MAX_QUESTIONS
    new = [q.skill for q in found if "up to speed" in q.question]
    assert new == ["power bi", "kafka"]


def test_nothing_hidden_changes_the_questions(job):
    astrid = load_pool().candidates["astrid-holm"].profile
    found = listing("job", job)
    before = prep_questions(astrid, found)
    assert before
    changed = astrid.model_copy(deep=True)
    for skill in changed.skills:
        skill.estimate = SkillEstimate(
            level=1, confidence=0.1, rationale="Thin.", model="m"
        )
    changed.claim_support = ClaimSupport(score=0.0)
    assert prep_questions(changed, found) == before
    # Nor does the rubric: only the ad's own words are read.
    rubric = job.rubric.model_copy(update={"criteria": job.rubric.criteria[:1]})
    other = listing("job", job.model_copy(update={"rubric": rubric}))
    assert prep_questions(astrid, other) == before


def test_questions_to_ask_come_from_what_the_ad_leaves_open(job):
    found = listing("job", job).model_copy(update={"work_modes": [], "vacancies": 3})
    me = profile().model_copy(
        update={
            "preferences": Preferences(
                work_modes=["remote"], dealbreakers=["weekend shifts"]
            )
        }
    )
    asks = ask_questions(me, found)
    assert 1 < len(asks) <= MAX_ASK
    assert "weekend shifts" in asks[0].question
    assert "remote" in asks[1].question and "remote" in asks[1].why
    assert "3 openings" in asks[-1].question
    assert all(not q.experiences for q in asks)


def test_questions_to_ask_skip_what_the_ad_states(job):
    found = listing("job", job).model_copy(
        update={"work_modes": ["hybrid"], "vacancies": 1}
    )
    asks = ask_questions(None, found)
    assert not any("on-site" in q.question for q in asks)
    assert asks[-1].question.startswith("How is the team set up")


def test_nothing_hidden_changes_the_questions_to_ask(job):
    astrid = load_pool().candidates["astrid-holm"].profile
    found = listing("job", job)
    before = ask_questions(astrid, found)
    assert before
    rubric = job.rubric.model_copy(update={"criteria": job.rubric.criteria[:1]})
    other = listing("job", job.model_copy(update={"rubric": rubric}))
    assert ask_questions(astrid, other) == before
