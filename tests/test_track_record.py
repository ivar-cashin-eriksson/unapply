"""Experience ("track record") criteria: names, scoring, extraction and storage."""

from datetime import date

import pytest
from pydantic import ValidationError

from unapply.ingest.documents import SourceDocument
from unapply.ingest.extract import ExtractedProfile, build_profile
from unapply.jobs.extract import ExtractedJob, build_job
from unapply.jobs.sheet import apply_rubric_sheet, export_rubric_sheet
from unapply.matching.baseline import BaselineScorer, held_experience
from unapply.matching.shortlist import (
    Identity,
    anonymous_candidate,
    chart_skills,
    rubric_categories,
)
from unapply.review import apply_review_sheet, export_review_sheet
from unapply.schemas import (
    Achievement,
    Criterion,
    DatePrecision,
    Evidence,
    Experience,
    Job,
    Profile,
    Rubric,
    Skill,
    SkillCategory,
    Source,
    SourceKind,
)
from unapply.track_record import canonical, counts_for

TODAY = date(2026, 11, 26)


def _criterion(experience: str, min_years: float | None = None) -> Criterion:
    return Criterion(
        kind="must_have",
        description=f"Has {experience}",
        experience=experience,
        min_years=min_years,
    )


def _profile(*roles: Experience, kind: SourceKind = SourceKind.CV) -> Profile:
    source = Source(kind=kind, uri="cv.md")
    evidence = Evidence(source_id=source.id, quote="Secretly named Zanzibar Bank")
    return Profile(
        sources=[source],
        evidence=[evidence],
        experiences=[
            r.model_copy(update={"evidence_ids": [evidence.id]}) for r in roles
        ],
    )


def _role(start: date | None, end: date | None, *items: str, **kw) -> Experience:
    return Experience(
        title="Lead",
        organisation="Zanzibar Bank",
        start=start,
        end=end,
        track_record=list(items),
        **kw,
    )


def test_a_criterion_names_a_skill_or_an_experience_not_both():
    with pytest.raises(ValidationError, match="not both"):
        Criterion(kind="must_have", description="x", skill="sql", experience="retail")


def test_older_data_loads_without_the_new_fields():
    old = Criterion.model_validate({"kind": "must_have", "description": "x"})
    assert (old.experience, old.min_years) == (None, None)
    role = Experience.model_validate({"title": "a", "organisation": "b"})
    assert role.track_record == []


def test_names_are_canonical_and_narrower_ones_count():
    assert canonical("Line  Management") == "people management"
    assert canonical("Beekeeping") == "beekeeping"
    assert counts_for("retail") == {"retail", "e-commerce"}
    assert counts_for("e-commerce") == {"e-commerce"}


def test_years_are_the_union_of_the_roles_and_open_roles_run_to_today():
    profile = _profile(
        _role(date(2020, 1, 1), date(2021, 12, 1), "retail"),
        _role(date(2021, 1, 1), date(2022, 12, 1), "e-commerce"),
        _role(date(2025, 12, 1), None, "retail"),
    )
    found = held_experience(profile, "retail", TODAY)
    # 36 months from 2020 to 2022, and 12 up to November 2026.
    assert (len(found.roles), found.years) == (3, 4.0)
    assert len(held_experience(profile, "e-commerce", TODAY).roles) == 1


def test_a_date_known_to_the_year_counts_from_january():
    role = _role(
        date(2020, 1, 1),
        date(2021, 1, 1),
        "retail",
        start_precision=DatePrecision.YEAR,
        end_precision=DatePrecision.YEAR,
    )
    assert held_experience(_profile(role), "retail", TODAY).years == 13 / 12


@pytest.mark.parametrize(("min_years", "score"), [(None, 0.9), (2, 0.9), (4, 0.45)])
def test_the_baseline_scores_presence_and_years(min_years, score):
    profile = _profile(_role(date(2020, 1, 1), date(2021, 12, 1), "retail"))
    scorer = BaselineScorer(today=TODAY)
    found = scorer.score(profile, Rubric(criteria=[_criterion("retail", min_years)]))
    (result,) = found.scores
    assert result.score == pytest.approx(score, abs=0.005)
    assert result.rationale.startswith(
        "Has about 2 years of retail experience, across 1 role."
    )
    asked = f" The job asks for {min_years} years." if min_years else " Backed by"
    assert asked in result.rationale
    assert "Zanzibar" not in result.rationale
    assert result.evidence_ids == [profile.evidence[0].id]


def test_the_baseline_scores_nothing_without_a_role_and_halves_statements():
    scorer = BaselineScorer(today=TODAY)
    criterion = _criterion("banking")
    none = scorer.score_experience(_profile(), criterion)
    assert (none.score, none.rationale) == (
        0.0,
        "No role in their profile shows banking experience.",
    )
    said = _profile(_role(None, None, "banking"), kind=SourceKind.INTERVIEW)
    halved = scorer.score_experience(said, criterion)
    assert halved.score == 0.5
    assert halved.rationale == (
        "Has banking experience in 1 role, with no dates given. "
        "No quotes from their documents back this."
    )


def test_a_criterion_with_neither_is_reported():
    bare = Criterion(kind="must_have", description="Is nice")
    found = BaselineScorer().score(Profile(), Rubric(criteria=[bare]))
    assert found.scores == []
    assert "names no skill or experience" in found.problems[0]


def test_the_rubric_extraction_canonicalises_experiences():
    criterion = {
        "kind": "must_have",
        "description": "Has led a team",
        "skill": "leadership",
        "min_level": 3,
        "weight": 3,
        "quote": "led a team",
        "experience": "Team Lead",
        "min_years": 2,
    }
    answer = ExtractedJob.model_validate(
        {
            "company": "c",
            "title": "t",
            "hard_filters": {
                "locations": [],
                "work_modes": [],
                "required_work_permits": [],
                "min_years_experience": None,
            },
            "criteria": [criterion],
        }
    )
    (built,) = build_job(answer, "You have led a team.").job.rubric.criteria
    assert (built.experience, built.min_years) == ("people management", 2)
    assert (built.skill, built.min_level) == (None, None)


def test_the_profile_extraction_keeps_items_only_on_evidenced_roles():
    document = SourceDocument(
        source=Source(kind=SourceKind.CV, uri="cv.md"),
        name="cv.md",
        text="Managed five people.",
    )
    role = {
        "title": "Lead",
        "organisation": "a",
        "start": None,
        "end": None,
        "summary": "",
        "skills": [],
        "track_record": ["Line management", "managing people"],
        "evidence": [{"source": "S1", "quote": "Managed five people."}],
    }
    unbacked = role | {"evidence": [{"source": "S1", "quote": "Ran a bank."}]}
    answer = ExtractedProfile.model_validate(
        {
            "headline": "",
            "experiences": [role, unbacked],
            "skills": [],
            "preferences": {
                "locations": [],
                "work_modes": [],
                "work_permits": [],
                "dealbreakers": [],
            },
        }
    )
    (kept,) = build_profile(answer, [document]).profile.experiences
    assert kept.track_record == ["people management"]


def test_both_sheets_carry_the_new_fields():
    job = Job(
        company="c",
        title="t",
        ad_text="ad",
        rubric=Rubric(criteria=[_criterion("banking", 2.5)]),
    )
    back = apply_rubric_sheet(job, export_rubric_sheet(job))
    assert back.rubric == job.rubric

    # A sheet needs a skill: an empty list of them doesn't load back.
    profile = _profile(_role(None, None, "banking")).model_copy(
        update={"skills": [Skill(name="sql", category="technology")]}
    )
    sheet = export_review_sheet(profile)
    assert apply_review_sheet(profile, sheet).experiences[0].track_record == ["banking"]
    edited = sheet.replace('track_record: ["banking"]', 'track_record: ["Pharma"]')
    assert apply_review_sheet(profile, edited).experiences[0].track_record == [
        "pharmaceuticals"
    ]


def test_the_shortlist_says_held_without_names_and_leaves_certificates_off_chart():
    profile = _profile(_role(date(2020, 1, 1), date(2021, 12, 1), "banking"))
    profile = profile.model_copy(
        update={
            "achievements": [
                Achievement(
                    kind="certification", name="PRINCE2", issuer="Zanzibar Institute"
                )
            ]
        }
    )
    certificate = Criterion(kind="nice_to_have", description="p", skill="prince2")
    rubric = Rubric(
        criteria=[
            _criterion("banking"),
            _criterion("retail"),
            certificate,
            Criterion(kind="must_have", description="s", skill="sql"),
        ]
    )
    shown = anonymous_candidate(
        profile,
        rubric,
        known_as=Identity(alias="Teal Otter", avatar=0),
        quotes=False,
        today=TODAY,
    )
    assert [(f.held, f.years, f.roles) for f in shown.track_record] == [
        (True, 2.0, 1),
        (False, None, 0),
        (True, None, 0),
    ]
    assert chart_skills(rubric) == ["sql"]
    assert rubric_categories(rubric) == {
        "prince2": SkillCategory.CERTIFICATION,
        "sql": SkillCategory.TECHNOLOGY,
    }
    assert [s.skill for s in shown.skills] == ["sql"]
    assert shown.evidence == []
    # Before a reveal: what the certificate is and who issued it, not what it was for.
    [held] = shown.achievements
    assert (held.name, held.issuer, held.description) == (
        "PRINCE2",
        "Zanzibar Institute",
        "",
    )
