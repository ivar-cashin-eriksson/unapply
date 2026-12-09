"""Tests for drafting a CV once asked to apply: the template, or a replayed model.

No test calls a model: paid calls go to a fake factory, and the demo candidates'
tailored drafts replay their hand-written stand-ins.
"""

import anthropic
import pytest
from fastapi.testclient import TestClient

from unapply import cli
from unapply.api.app import create_app
from unapply.db.engine import database_url, init_db
from unapply.db.repository import Repository
from unapply.evaluation.pool import DEFAULT_POOL, DEMO_PREFIX, load_pool
from unapply.jobs.cv import (
    ModelBullet,
    ModelCV,
    ModelRole,
    demo_cv_recording,
    draft_cv,
    render_cv_prompt,
    tailor_cv,
)
from unapply.jobs.hiring import Contact
from unapply.llm import ReplayLLM
from unapply.schemas import Achievement, AchievementKind, PersonalNote

ASTRID = Contact(name="Astrid Holm", email="astrid.holm@example.com")
FIXTURES = DEFAULT_POOL.parent


@pytest.fixture(autouse=True)
def no_client(monkeypatch):
    def refuse(*args, **kwargs):
        raise AssertionError("an Anthropic client was created")

    monkeypatch.setattr(anthropic, "Anthropic", refuse)


class FakeLLM:
    """Answers with a fixed CV, and keeps what it was sent."""

    model = "fake-model"

    def __init__(self, answer: ModelCV):
        self.answer = answer
        self.prompts: list[str] = []

    def parse(self, *, system, prompt, output_type):
        assert output_type is ModelCV
        self.prompts.append(prompt)
        return self.answer


def answer(roles=(), skills=()) -> ModelCV:
    return ModelCV(summary="A summary.", roles=list(roles), skills=list(skills))


def bullet(text: str, *evidence: str) -> ModelBullet:
    return ModelBullet(text=text, evidence=list(evidence))


@pytest.fixture(scope="module")
def pool():
    return load_pool()


@pytest.fixture
def astrid(pool):
    profile = pool.candidates["astrid-holm"].profile.model_copy(deep=True)
    profile.achievements = [
        Achievement(kind=AchievementKind.CERTIFICATION, name="Scrum", issuer="Alliance")
    ]
    profile.personal_notes = [PersonalNote(text="I keep bees.")]
    return profile


def assert_nothing_hidden(text: str, profile) -> None:
    for hidden in ("confidence=", "estimat", "claim support", "bees", "DKK", "weight"):
        assert hidden not in text
    for skill in profile.skills:
        if skill.estimate:
            assert skill.estimate.rationale not in text


def test_the_template_names_skills_without_levels(astrid):
    cv = draft_cv(astrid, ASTRID)
    assert cv.model is None
    assert cv.markdown.startswith("# Astrid Holm\n\nastrid.holm@example.com\n")
    assert "### Lead Data Scientist, Kurv.dk A/S\n\n2021-05 to present" in cv.markdown
    assert "- Scrum, Alliance" in cv.markdown
    assert "## Languages\n\nDanish" in cv.markdown
    skills = cv.markdown.split("## Skills\n\n")[1].split("\n")[0]
    assert "python" in skills.split(", ")
    assert not any(c.isdigit() for c in skills)
    assert_nothing_hidden(cv.markdown, astrid)


def test_own_levels_are_listed_only_when_asked(astrid):
    own = {s.name: s.self_level for s in astrid.skills if s.self_level}
    assert own
    for tailored in (False, True):
        make = (
            (lambda lv: tailor_cv(astrid, ASTRID, "ad", FakeLLM(answer()), None, lv))
            if tailored
            else (lambda lv: draft_cv(astrid, ASTRID, lv))
        )
        assert "(" not in make(False).markdown.split("## Skills")[1].split("##")[0]
        text = make(True).markdown
        for name, level in own.items():
            assert f"{name} ({level.name.title()})" in text or (
                f"{name.title()} ({level.name.title()})" in text
            )
    for skill in astrid.skills:
        if skill.self_level is None and skill.estimate:
            assert f"{skill.name} (" not in draft_cv(astrid, ASTRID, True).markdown


def test_the_model_gets_no_contact_details_or_assessment(astrid):
    prompt = render_cv_prompt(astrid, "An <ad> for Astrid", ["Astrid Holm"])
    assert "Astrid Holm" not in prompt and "@example.com" not in prompt
    assert "An &lt;ad&gt;" in prompt
    assert "own_level" not in prompt
    assert_nothing_hidden(prompt, astrid)


def test_what_the_profile_doesnt_back_is_dropped(astrid):
    llm = FakeLLM(
        answer(
            roles=[
                ModelRole(
                    role="R1",
                    bullets=[
                        bullet("Backed.\n## Injected", "E2"),
                        bullet("Another employer's work.", "E8"),
                        bullet("Made up.", "E99"),
                    ],
                ),
                ModelRole(role="R9", bullets=[bullet("No such role.", "E2")]),
            ],
            skills=["SQL", "cobol"],
        )
    )
    cv = tailor_cv(astrid, ASTRID, "An ad", llm)
    assert cv.model == "fake-model" and len(cv.problems) == 4
    assert "- Backed. ## Injected\n" in cv.markdown
    for dropped in ("Another employer's", "Made up", "No such role", "cobol"):
        assert dropped not in cv.markdown
    # The model's order first, and no skill of theirs left out.
    skills = cv.markdown.split("## Skills\n\n")[1].split("\n")[0].split(", ")
    assert skills[0] == "sql" and "python" in skills


@pytest.mark.parametrize(
    ("folder", "job"),
    [
        ("john_doe", "fjord_grocery"),
        ("john_doe", "lynfjord_power"),
        ("pool/astrid-holm", "fjord_grocery"),
        ("pool/mikkel-lund", "fjord_grocery"),
    ],
)
def test_the_recorded_drafts_hold(folder, job, capsys):
    name = folder.removeprefix("pool/")
    recording = FIXTURES / folder / f"cv_{job}.json"
    assert cli.main(["cv", name, job, "--replay", str(recording)]) == 0
    printed = capsys.readouterr().out
    assert "## Skills" in printed and "problem:" not in printed
    settings = {"demo": True, "pool": name if folder.startswith("pool/") else None}
    ad = (FIXTURES / "jobs" / job / "ad.md").read_text(encoding="utf-8")
    assert demo_cv_recording(settings, ad) == recording
    assert demo_cv_recording({}, ad) is None
    assert ReplayLLM(recording).model.startswith("replay:hand-written")


def test_the_command_refuses_paid_calls_and_unknown_names():
    assert cli.main(["cv", "john_doe", "fjord_grocery"]) == 3
    replay = str(FIXTURES / "john_doe" / "cv_fjord_grocery.json")
    assert cli.main(["cv", "nobody", "fjord_grocery", "--replay", replay]) == 2
    assert cli.main(["cv", "john_doe", "nothing", "--replay", replay]) == 2


class NoModel:
    def __call__(self, purpose: str, allow: bool):
        raise AssertionError(f"a model was asked for ({purpose})")


def ok(response, code=200):
    assert response.status_code == code, response.text
    return response.json()


def test_drafting_through_the_api(tmp_path):
    init_db()
    repo = Repository.from_url(database_url())
    app = create_app(repo=repo, uploads=tmp_path / "uploads", llm_factory=NoModel())
    client = TestClient(app)
    jobs = ["board-fjord-grocery", "board-lynfjord-power", "board-havnelys-logistics"]
    ok(client.post("/demos/board"), 201)
    name = DEMO_PREFIX + "astrid-holm"
    profile_id = str(repo.profile(name).id)

    def draft(job, **params):
        url = f"/candidates/{name}/applications/{job}/cv-draft"
        return client.post(url, params=params)

    # Only while a request to apply waits.
    ok(draft(jobs[0]), 409)
    for job in jobs[:2]:
        ok(client.post(f"/jobs/{job}/match"))
        ok(client.post(f"/jobs/{job}/candidates/{profile_id}/reveal"), 201)
        ok(draft(job), 409)
        ok(client.post(f"/jobs/{job}/candidates/{profile_id}/request-application"), 201)
    plain = ok(draft(jobs[0]))
    assert plain["model"] is None and plain["markdown"].startswith("# Astrid Holm")
    assert "(" not in plain["markdown"].split("## Skills")[1].split("##")[0]
    with_levels = ok(draft(jobs[0], levels=True))
    assert "(" in with_levels["markdown"].split("## Skills")[1].split("##")[0]
    tailored = ok(draft(jobs[0], tailored=True))
    assert tailored["model"].startswith("replay:") and tailored["problems"] == []
    # No recording for this job: a paid call, refused unless allowed.
    refused = ok(draft(jobs[1], tailored=True), 403)
    assert "paid API call" in refused["detail"]
    ok(draft(jobs[2]), 409)
    ok(client.post(f"/candidates/{name}/applications/{jobs[0]}/decline"))
    ok(draft(jobs[0]), 409)
    ok(client.post("/candidates/nobody/applications/x/cv-draft"), 404)
    repo.engine.dispose()
