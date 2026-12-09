"""Building a profile again: what is carried over and what is lost."""

from datetime import datetime

from unapply.ingest.documents import SourceDocument
from unapply.ingest.rebuild import (
    KEPT_STATEMENT,
    LossReason,
    carry_over,
    lost_skills,
)
from unapply.review import ATTACHED
from unapply.schemas import (
    Evidence,
    PersonalKind,
    PersonalNote,
    Profile,
    Skill,
    SkillEstimate,
    SkillLevel,
    Source,
    SourceKind,
)

CV = "I build services in Python and deploy them with Docker."


def document(text=CV, name="cv.md") -> SourceDocument:
    return SourceDocument(Source(kind=SourceKind.CV, uri=name), name, text)


def current_profile() -> Profile:
    old_cv = Source(kind=SourceKind.CV, uri="cv.md")
    said = Source(kind=SourceKind.INTERVIEW, uri="review sheet")
    attached = Source(kind=SourceKind.FREE_TEXT, uri="diploma.pdf")
    quotes = {
        "docker": Evidence(source_id=old_cv.id, quote="deploy them with Docker"),
        "cobol": Evidence(source_id=old_cv.id, quote="maintained COBOL batch jobs"),
        "sailing": Evidence(source_id=said.id, quote="I sail every summer."),
        "diploma": Evidence(
            source_id=attached.id,
            quote="Attached document: diploma.pdf",
            locator=ATTACHED,
        ),
    }
    estimate = SkillEstimate(
        level=SkillLevel(2), confidence=0.5, rationale="", model="t"
    )
    return Profile(
        sources=[old_cv, said, attached],
        evidence=list(quotes.values()),
        skills=[
            Skill(name="cobol", evidence_ids=[quotes["cobol"].id]),
            Skill(
                name="docker",
                self_level=SkillLevel(4),
                estimate=estimate,
                evidence_ids=[quotes["docker"].id],
            ),
            Skill(
                name="sailing",
                evidence_ids=[quotes["sailing"].id, quotes["diploma"].id],
            ),
        ],
        approved_by_candidate_at=datetime.now(),
    )


def test_lost_skills_say_why():
    lost = lost_skills(current_profile(), Profile(), [document()])
    assert {x.skill.name: x.reason for x in lost} == {
        "cobol": LossReason.UNSUPPORTED,
        "docker": LossReason.STILL_QUOTED,
        "sailing": LossReason.OWN,
    }


def test_a_skill_the_draft_has_under_a_synonym_is_not_lost():
    current = Profile(skills=[Skill(name="sklearn")])
    draft = Profile(skills=[Skill(name="scikit-learn")])
    assert lost_skills(current, draft, []) == []


def test_skills_not_chosen_are_dropped():
    draft = Profile()
    assert carry_over(current_profile(), draft, [document()]).skills == []


def test_kept_skills_keep_only_what_still_backs_them():
    current = current_profile()
    doc = document()
    draft = Profile(sources=[doc.source])
    profile = carry_over(
        current,
        draft,
        [doc],
        keep=["cobol", "docker", "sailing"],
        files=["cv.md"],  # diploma.pdf was removed
    )
    evidence = {e.id: e for e in profile.evidence}
    quotes = {
        s.name: [evidence[i].quote for i in s.evidence_ids] for s in profile.skills
    }
    assert quotes == {
        "cobol": [KEPT_STATEMENT],
        "docker": ["deploy them with Docker"],
        "sailing": ["I sail every summer."],
    }
    docker = profile.skill("docker")
    assert docker.self_level == 4 and docker.estimate is None
    # The quote now points to the draft's source for the same file.
    assert evidence[docker.evidence_ids[0]].source_id == doc.source.id
    assert profile.approved_by_candidate_at is None
    kinds = {s.id: s.kind for s in profile.sources}
    cobol = evidence[profile.skill("cobol").evidence_ids[0]]
    assert kinds[cobol.source_id] == SourceKind.INTERVIEW


def test_an_attached_document_still_there_stays():
    profile = carry_over(
        current_profile(), Profile(), keep=["sailing"], files=["diploma.pdf"]
    )
    assert len(profile.skill("sailing").evidence_ids) == 2


def test_own_notes_stay_and_matching_suggestions_go():
    def note(text, quotes=()):
        return PersonalNote(kind=PersonalKind.INTEREST, text=text, quotes=list(quotes))

    own = note("I bake  sourdough")
    current = Profile(personal_notes=[own, note("I run", ["I run"])])
    draft = Profile(
        personal_notes=[
            note("i bake sourdough", ["bake sourdough"]),
            note("I climb", ["I climb"]),
        ]
    )
    notes = carry_over(current, draft).personal_notes
    assert [n.text for n in notes] == ["I climb", "I bake  sourdough"]
    assert notes[1] == own


def test_a_skill_both_profiles_have_keeps_level_and_answers_not_estimate():
    current = current_profile()
    doc = document()
    draft_estimate = SkillEstimate(
        level=SkillLevel(3), confidence=0.6, rationale="", model="t"
    )
    quote = Evidence(source_id=doc.source.id, quote="Python")
    draft = Profile(
        sources=[doc.source],
        evidence=[quote],
        skills=[
            Skill(name="sailing", evidence_ids=[quote.id], estimate=draft_estimate),
            Skill(name="docker"),
        ],
    )
    profile = carry_over(current, draft, [doc])
    sailing = profile.skill("sailing")
    assert sailing.estimate == draft_estimate
    evidence = {e.id: e for e in profile.evidence}
    assert [evidence[i].quote for i in sailing.evidence_ids] == [
        "Python",
        "I sail every summer.",
    ]
    assert profile.skill("docker").self_level == 4
    assert profile.skill("docker").evidence_ids == []  # its quote is the CV's
    assert profile.approved_by_candidate_at is None


def test_the_draft_own_level_wins():
    draft = Profile(skills=[Skill(name="docker", self_level=SkillLevel(2))])
    assert carry_over(current_profile(), draft).skill("docker").self_level == 2
