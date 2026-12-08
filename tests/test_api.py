"""The HTTP API, through FastAPI's TestClient.

Every model answer is replayed from John Doe's and Fjord Grocery's recordings: demos
replay them by design, and other candidates get a fake model factory that replays
them too, so the tests check when a paid call would be made without making one.
"""

import json
from datetime import datetime
from pathlib import Path

import anthropic
import pytest
import uvicorn
from fastapi.testclient import TestClient

from unapply.api import candidates, create_app
from unapply.app import demo
from unapply.cli import main
from unapply.db.engine import database_url, init_db
from unapply.db.repository import Repository
from unapply.llm import API_SWITCH, ReplayLLM
from unapply.matching.audit import AuditKind, check_ranking
from unapply.matching.filters import years_of_experience
from unapply.schemas import (
    ClaimSupport,
    Evidence,
    Match,
    Profile,
    Skill,
    SkillEstimate,
    SkillLevel,
    Source,
    SourceKind,
)
from unapply.taxonomy import default_taxonomy

FIXTURES = Path(__file__).parent / "fixtures"
JOHN = FIXTURES / "john_doe"
FJORD = FIXTURES / "jobs" / "fjord_grocery"
# Words of the assessment, which no candidate route may return.
ASSESSMENT_WORDS = [
    "overclaim",
    "underclaim",
    "unverified",
    "statement_only",
    "estimate",
    "confidence",
    "claim_support",
]


@pytest.fixture(autouse=True)
def no_client(monkeypatch):
    def refuse(*args, **kwargs):
        raise AssertionError("the API created an Anthropic client")

    monkeypatch.setattr(anthropic, "Anthropic", refuse)


class FakeFactory:
    """Stands in for Claude: records each call it is asked for and replays John."""

    def __init__(self):
        self.calls: list[tuple[str, bool]] = []

    def __call__(self, purpose: str, allow: bool):
        self.calls.append((purpose, allow))
        path = {
            "extract": JOHN / "extraction.json",
            "estimate": JOHN / "estimation.json",
            "questions": JOHN / "questions.json",
            "rubric": FJORD / "extraction.json",
            "match": FJORD / "match_john_doe.json",
        }[purpose]
        return ReplayLLM(path)


@pytest.fixture
def repo():
    init_db()
    repo = Repository.from_url(database_url())
    yield repo
    repo.engine.dispose()


@pytest.fixture
def fake():
    return FakeFactory()


def make_client(repo, tmp_path, fake=None, internal=False) -> TestClient:
    app = create_app(
        repo=repo,
        uploads=tmp_path / "uploads",
        llm_factory=fake,
        internal_routes=internal,
    )
    return TestClient(app)


@pytest.fixture
def client(repo, tmp_path, fake):
    return make_client(repo, tmp_path, fake)


@pytest.fixture
def internal(repo, tmp_path, fake):
    return make_client(repo, tmp_path, fake, internal=True)


def ok(response, code=200):
    assert response.status_code == code, response.text
    return response.json() if response.content else None


def assert_no_assessment(body) -> None:
    text = json.dumps(body).lower()
    assert not [w for w in ASSESSMENT_WORDS if w in text], text


def upload_john(client, name="jane"):
    files = [
        ("files", (f.name, f.read_bytes(), "text/markdown"))
        for f in sorted((JOHN / "material").iterdir())
    ]
    return client.post(f"/candidates/{name}/material", files=files)


def with_john_edits(review: dict) -> dict:
    """Make John's review edits (levels, removals, additions) to a review form."""
    edits = demo.review_edits()
    for s in review["skills"]:
        s["level"] = edits["levels"].get(s["name"], s["level"])
        s["keep"] = s["name"] not in edits["remove_skills"]
    for x in review["experiences"]:
        x["keep"] = not any(
            x["title"].startswith(t) for t in edits["remove_experiences"]
        )
    review["preferences"].update(edits["preferences"])
    return {**review, "add_skills": edits["add_skills"], "approve": True}


def demo_candidate(client) -> str:
    return ok(client.post("/demos/candidate"), 201)["name"]


def approved_demo(client) -> str:
    name = demo_candidate(client)
    ok(client.post(f"/candidates/{name}/extract"))
    review = ok(client.get(f"/candidates/{name}/demo/review"))
    ok(client.put(f"/candidates/{name}/review", json=review))
    return name


# The app


def test_docs_and_health(client):
    assert ok(client.get("/health")) == {"status": "ok"}
    assert client.get("/docs").status_code == 200
    paths = ok(client.get("/openapi.json"))["paths"]
    assert "/candidates/{name}/review" in paths
    assert "/jobs/{name}/rubric" in paths
    assert not [p for p in paths if p.startswith("/internal")]


def test_skills_lists_the_taxonomy(client):
    skills = ok(client.get("/skills"))
    names = [s["name"] for s in skills]
    assert names == sorted(s.name for s in default_taxonomy().skills)
    pytorch = next(s for s in skills if s["name"] == "pytorch")
    assert pytorch["category"] == "technology"
    assert "torch" in pytorch["synonyms"]


# Candidates


def test_create_list_and_get_candidates(client):
    created = ok(client.post("/candidates", json={"name": "jane"}), 201)
    assert created == {
        "name": "jane",
        "demo": False,
        "github": None,
        "material": [],
        "has_profile": False,
        "approved": False,
        "questions_waiting": 0,
        "history": [],
        "rebuild_waiting": False,
    }
    ok(client.post("/candidates", json={"name": "ann", "github": " ann-gh "}), 201)
    assert ok(client.get("/candidates")) == ["ann", "jane"]
    assert ok(client.get("/candidates/ann"))["github"] == "ann-gh"
    assert ok(client.patch("/candidates/ann", json={"github": ""}))["github"] is None


def test_candidate_errors(client):
    ok(client.post("/candidates", json={"name": "jane"}), 201)
    assert client.post("/candidates", json={"name": "jane"}).status_code == 409
    assert client.post("/candidates", json={"name": "Jane Doe"}).status_code == 422
    assert client.get("/candidates/nobody").status_code == 404
    assert client.get("/candidates/nobody/profile").status_code == 404
    # No profile yet: nothing to review, ask about or show.
    assert client.get("/candidates/jane/review").status_code == 409
    assert client.post("/candidates/jane/questions").status_code == 409
    assert client.get("/candidates/jane/profile").status_code == 404
    # Nothing to extract from (refused before that only if calls aren't allowed).
    response = client.post("/candidates/jane/extract?allow_api=true")
    assert response.status_code == 409
    assert "material" in response.json()["detail"]


def test_review_refuses_an_experience_that_ends_first(client):
    """An edited experience with end before start is a 422 that says what is wrong."""
    ok(client.post("/candidates", json={"name": "jane"}), 201)
    ok(upload_john(client), 201)
    ok(client.post("/candidates/jane/extract?allow_api=true"))
    review = ok(client.get("/candidates/jane/review"))
    review["experiences"][0]["start"] = "2022"
    review["experiences"][0]["end"] = "2020"

    response = client.put("/candidates/jane/review", json=review)
    assert response.status_code == 422
    assert "ends before it starts" in response.text


def test_upload_list_and_remove_material(client):
    ok(client.post("/candidates", json={"name": "jane"}), 201)
    files = ok(upload_john(client), 201)
    assert [f["name"] for f in files] == ["cv.md", "notes.md"]
    assert all(f["size"] > 0 for f in files)
    assert ok(client.get("/candidates/jane"))["material"] == files
    ok(client.delete("/candidates/jane/material/notes.md"), 204)
    assert [f["name"] for f in ok(client.get("/candidates/jane/material"))] == ["cv.md"]
    assert client.delete("/candidates/jane/material/notes.md").status_code == 404


def test_download_own_material(client, tmp_path):
    ok(client.post("/candidates", json={"name": "jane"}), 201)
    ok(upload_john(client), 201)
    response = client.get("/candidates/jane/material/cv.md")
    assert response.status_code == 200
    assert response.content == (JOHN / "material" / "cv.md").read_bytes()
    assert response.headers["content-type"] == "application/octet-stream"
    assert response.headers["content-disposition"].startswith("attachment;")
    assert response.headers["x-content-type-options"] == "nosniff"
    assert client.get("/candidates/jane/material/missing.md").status_code == 404
    assert client.get("/candidates/nobody/material/cv.md").status_code == 404


def test_material_download_stays_in_the_candidates_folder(client, tmp_path):
    """Another candidate's file, or any other file, can't be reached by its path."""
    ok(client.post("/candidates", json={"name": "jane"}), 201)
    ok(client.post("/candidates", json={"name": "joan"}), 201)
    ok(upload_john(client, "joan"), 201)
    (tmp_path / "secret.txt").write_text("not yours")
    (tmp_path / "uploads" / "jane").mkdir(parents=True)
    for path in [
        "..%2Fjoan%2Fcv.md",
        "..%5Cjoan%5Ccv.md",
        "%2E%2E%2Fjoan%2Fcv.md",
        "..%2F..%2Fsecret.txt",
        "%2E%2E",
    ]:
        response = client.get(f"/candidates/jane/material/{path}")
        assert response.status_code == 404, path
        assert b"not yours" not in response.content
        assert b"John" not in response.content


def test_every_upload_is_read_even_a_readme_and_removed_files_are_not(client, fake):
    """Uploads are the candidate's choice; they leave a file out by removing it."""
    ok(client.post("/candidates", json={"name": "jane"}), 201)
    ok(upload_john(client), 201)
    readme = ("files", ("README.md", b"About me: I build forecasts.", "text/markdown"))
    ok(client.post("/candidates/jane/material", files=[readme]), 201)
    ok(client.delete("/candidates/jane/material/notes.md"), 204)
    profile = ok(client.post("/candidates/jane/extract?allow_api=true"))["profile"]
    assert sorted(s["uri"].rsplit("/", 1)[-1] for s in profile["sources"]) == [
        "README.md",
        "cv.md",
    ]


def test_upload_refuses_unsupported_files_and_adds_nothing(client):
    ok(client.post("/candidates", json={"name": "jane"}), 201)
    files = [
        ("files", ("cv.md", b"# Jane", "text/markdown")),
        ("files", ("run.exe", b"MZ", "application/octet-stream")),
    ]
    response = client.post("/candidates/jane/material", files=files)
    assert response.status_code == 422
    assert ok(client.get("/candidates/jane/material")) == []
    # Paths in a file name are dropped, so a file can't land outside the folder.
    files = [("files", ("../../escape.md", b"# Jane", "text/markdown"))]
    assert [
        f["name"]
        for f in ok(client.post("/candidates/jane/material", files=files), 201)
    ] == ["escape.md"]


def test_upload_refuses_files_over_the_limit(client, monkeypatch):
    monkeypatch.setattr(candidates, "MAX_UPLOAD_BYTES", 10)
    ok(client.post("/candidates", json={"name": "jane"}), 201)
    files = [
        ("files", ("small.md", b"# Jane", "text/markdown")),
        ("files", ("big.md", b"# Jane " * 10, "text/markdown")),
    ]
    response = client.post("/candidates/jane/material", files=files)
    assert response.status_code == 413
    assert "big.md" in response.json()["detail"]
    assert ok(client.get("/candidates/jane/material")) == []


def test_api_command_starts_uvicorn(monkeypatch):
    started = {}

    def run(app, host, port):
        started.update(app=app, host=host, port=port)

    monkeypatch.setattr(uvicorn, "run", run)
    assert main(["api", "--port", "8123"]) == 0
    assert (started["host"], started["port"]) == ("127.0.0.1", 8123)
    paths = TestClient(started["app"]).get("/openapi.json").json()["paths"]
    assert not [p for p in paths if p.startswith("/internal")]

    assert main(["api", "--internal"]) == 0
    paths = TestClient(started["app"]).get("/openapi.json").json()["paths"]
    assert "/internal/candidates/{name}/assessment" in paths


# Paid calls


def test_paid_calls_are_refused_unless_allowed(client, fake):
    ok(client.post("/candidates", json={"name": "jane"}), 201)
    ok(upload_john(client), 201)
    response = client.post("/candidates/jane/extract")
    assert response.status_code == 403
    assert "allow_api=true" in response.json()["detail"]
    assert fake.calls == []
    assert ok(client.get("/candidates/jane"))["history"] == []

    response = client.post("/candidates/jane/extract?allow_api=true")
    extraction = ok(response)
    assert fake.calls == [("extract", True)]
    assert len(extraction["profile"]["skills"]) == 45
    assert_no_assessment(extraction)
    assert ok(client.get("/candidates/jane"))["history"] == ["extracted"]


def test_the_switch_allows_paid_calls(client, fake, monkeypatch):
    ok(client.post("/candidates", json={"name": "jane"}), 201)
    ok(upload_john(client), 201)
    monkeypatch.setenv(API_SWITCH, "1")
    ok(client.post("/candidates/jane/extract"))
    assert fake.calls == [("extract", True)]


def test_claude_is_never_reached_without_allow(repo, tmp_path):
    """With the real factory, a refused request never creates a client."""
    client = make_client(repo, tmp_path)
    ok(client.post("/candidates", json={"name": "jane"}), 201)
    ok(upload_john(client), 201)
    assert client.post("/candidates/jane/extract").status_code == 403
    ok(client.post("/jobs", json={"name": "acme", "ad": "We need a data person."}), 201)
    assert client.post("/jobs/acme/extract").status_code == 403
    assert ok(client.get("/jobs/acme"))["has_rubric"] is False


def test_questions_and_answers_without_allow(client, fake):
    """Questions are refused; answers are saved, and assessed only once allowed."""
    ok(client.post("/candidates", json={"name": "jane"}), 201)
    ok(upload_john(client), 201)
    ok(client.post("/candidates/jane/extract?allow_api=true"))
    review = ok(client.get("/candidates/jane/review"))
    ok(client.put("/candidates/jane/review", json=with_john_edits(review)))

    assert client.post("/candidates/jane/questions").status_code == 403
    assert ok(client.get("/candidates/jane"))["history"] == ["extracted", "reviewed"]
    assert fake.calls == [("extract", True)]

    waiting = ok(client.post("/candidates/jane/questions?allow_api=true"))["waiting"]
    assert [c[0] for c in fake.calls] == ["extract", "estimate", "questions"]
    assert waiting
    skill = waiting[0]["skill"]
    answered = ok(
        client.post(
            "/candidates/jane/answers",
            json={"answers": {skill: "I used it every day for three years."}},
        )
    )
    assert answered == {"answered": 1}
    assert len(fake.calls) == 3  # No re-assessment without allow.
    summary = ok(client.get("/candidates/jane"))
    assert summary["history"][-1] == "interviewed"
    assert summary["questions_waiting"] == 0


def test_editing_an_answer(client, repo, fake):
    """The new text replaces the old; the skill is assessed again only if allowed."""
    ok(client.post("/candidates", json={"name": "jane"}), 201)
    ok(upload_john(client), 201)
    ok(client.post("/candidates/jane/extract?allow_api=true"))
    review = ok(client.get("/candidates/jane/review"))
    ok(client.put("/candidates/jane/review", json=with_john_edits(review)))
    waiting = ok(client.post("/candidates/jane/questions?allow_api=true"))["waiting"]
    skill = waiting[0]["skill"]
    ok(client.post("/candidates/jane/answers", json={"answers": {skill: "Weekly."}}))
    [answered] = ok(client.get("/candidates/jane/questions"))["answered"]
    url = f"/candidates/jane/answers/{answered['id']}"
    calls = len(fake.calls)

    edited = ok(client.put(url, json={"answer": " Daily, for years. "}))
    assert edited["answered"] == [answered | {"answer": "Daily, for years."}]
    assert_no_assessment(edited)
    quotes = [
        e["quote"] for e in ok(client.get("/candidates/jane/profile"))["evidence"]
    ]
    assert "Daily, for years." in quotes and "Weekly." not in quotes
    assert len(fake.calls) == calls  # No re-assessment without allow.
    assert repo.profile("jane").skill(skill).estimate is None

    ok(client.put(url + "?allow_api=true", json={"answer": "Daily."}))
    assert [c[0] for c in fake.calls[calls:]] == ["estimate"]

    # The same text again changes nothing.
    history = ok(client.get("/candidates/jane"))["history"]
    ok(client.put(url + "?allow_api=true", json={"answer": "Daily."}))
    assert ok(client.get("/candidates/jane"))["history"] == history
    assert len(fake.calls) == calls + 1

    assert client.put(url, json={"answer": "  "}).status_code == 422
    missing = "/candidates/jane/answers/10000"
    assert client.put(missing, json={"answer": "x"}).status_code == 404
    # A profile extracted again no longer holds the answer.
    ok(client.post("/candidates/jane/extract?allow_api=true"))
    ok(client.post("/candidates/jane/rebuild", json={"keep": []}))
    response = client.put(url, json={"answer": "Hourly."})
    assert response.status_code == 409
    [kept] = ok(client.get("/candidates/jane/questions"))["answered"]
    assert kept["answer"] == "Daily."


def test_questions_ask_about_skills_theirs_build_on(client, repo, fake):
    """Skills the candidate's build on but that they don't list are asked about."""
    ok(client.post("/candidates", json={"name": "jane"}), 201)
    cv = Source(kind=SourceKind.CV)
    quote = Evidence(source_id=cv.id, quote="Trained models in PyTorch.")
    estimate = SkillEstimate(
        level=SkillLevel(3), confidence=0.8, rationale="", model="t"
    )
    pytorch = Skill(
        name="pytorch",
        self_level=SkillLevel(3),
        estimate=estimate,
        evidence_ids=[quote.id],
    )
    profile = Profile(
        sources=[cv],
        evidence=[quote],
        skills=[pytorch],
        claim_support=ClaimSupport(rated=1),
        approved_by_candidate_at=datetime.now(),
    )
    repo.save_profile("jane", profile, "reviewed")

    waiting = ok(client.post("/candidates/jane/questions?allow_api=true"))["waiting"]
    # Nothing the documents leave open, so no model call: templates only.
    assert fake.calls == [("estimate", True), ("questions", True)]
    assert [(q["skill"], q["category"]) for q in waiting] == [
        ("deep learning", "method"),
        ("python", "technology"),
    ]
    assert all("pytorch" in q["text"] and q["why"] for q in waiting)
    assert_no_assessment(waiting)

    answer = "Built a CNN for defect detection from scratch."
    ok(client.post("/candidates/jane/answers", json={"answers": {"python": answer}}))
    skills = {
        s["name"]: s for s in ok(client.get("/candidates/jane/profile"))["skills"]
    }
    assert set(skills) == {"pytorch", "python"}
    assert skills["python"]["category"] == "technology"
    assert skills["python"]["self_level"] is None


def test_demos_never_need_allow(client, fake):
    name = demo_candidate(client)
    ok(client.post(f"/candidates/{name}/extract"))
    assert fake.calls == []


# John Doe's journey, as a demo


def test_john_doe_demo_journey(client, fake):
    created = ok(client.post("/demos/candidate"), 201)
    name = created["name"]
    assert name == "john-doe-demo"
    assert created["demo"] is True
    assert [f["name"] for f in created["material"]] == ["cv.md", "notes.md"]
    assert ok(client.post("/demos/candidate"), 201)["name"] == "john-doe-demo-2"

    extraction = ok(client.post(f"/candidates/{name}/extract"))
    profile = extraction["profile"]
    assert (len(profile["experiences"]), len(profile["skills"])) == (7, 45)
    kinds = {x["kind"] for x in profile["experiences"]}
    assert kinds == {"work", "education", "project"}

    review = ok(client.get(f"/candidates/{name}/review"))
    by_id = {x["id"]: x["kind"] for x in profile["experiences"]}
    assert {x["id"]: x["kind"] for x in review["experiences"]} == by_id
    assert review["approve"] is False
    assert len(review["skills"]) == 45
    assert all(s["evidence"] for s in review["skills"])
    # Each skill names the nearest skills in the profile it builds on.
    names = {s["name"] for s in review["skills"]}
    parents = {s["name"]: s["parents"] for s in review["skills"]}
    assert all(set(p) <= names - {n} for n, p in parents.items())
    assert parents["python"] == []
    assert any(parents.values())
    assert_no_assessment(review)

    john = ok(client.get(f"/candidates/{name}/demo/review"))
    assert john["approve"] is True
    reviewed = ok(client.put(f"/candidates/{name}/review", json=john))
    assert reviewed["approved_by_candidate_at"]
    rated = [s for s in reviewed["skills"] if s["self_level"]]
    assert (len(reviewed["skills"]), len(rated)) == (30, 26)
    assert_no_assessment(reviewed)

    questions = ok(client.post(f"/candidates/{name}/questions"))
    assert len(questions["waiting"]) == 8
    assert questions["answered"] == []
    assert all(q["why"] and q["text"] for q in questions["waiting"])
    # Each skill carries its category from the profile, to colour it.
    category = {s["name"]: s["category"] for s in reviewed["skills"]}
    assert all(q["category"] == category[q["skill"]] for q in questions["waiting"])
    assert any(q["category"] for q in questions["waiting"])
    assert_no_assessment(questions)
    assert ok(client.get(f"/candidates/{name}"))["questions_waiting"] == 8
    # Prepared once; answer or discard them before asking again.
    assert client.post(f"/candidates/{name}/questions").status_code == 409

    answers = ok(client.get(f"/candidates/{name}/demo/answers"))
    assert sorted(answers["answers"]) == [
        "deep learning",
        "git",
        "kubernetes",
        "pandas",
    ]
    assert ok(client.post(f"/candidates/{name}/answers", json=answers)) == {
        "answered": 4
    }
    after = ok(client.get(f"/candidates/{name}/questions"))
    assert after["waiting"] == []
    assert [q["skill"] for q in after["answered"]] == [
        q["skill"] for q in questions["waiting"] if q["skill"] in answers["answers"]
    ]
    assert all(q["category"] == category[q["skill"]] for q in after["answered"])
    assert_no_assessment(after)

    shown = ok(client.get(f"/candidates/{name}/profile"))
    assert_no_assessment(shown)
    assert all(
        set(s) == {"name", "category", "self_level", "evidence_ids"}
        for s in shown["skills"]
    )
    summary = ok(client.get(f"/candidates/{name}"))
    assert summary["approved"] is True
    assert summary["history"] == [
        "extracted",
        "reviewed",
        "assessed",
        "interviewed",
        "assessed",
    ]
    assert fake.calls == []


def test_review_errors(client):
    name = demo_candidate(client)
    ok(client.post(f"/candidates/{name}/extract"))
    review = ok(client.get(f"/candidates/{name}/review"))
    # Not approved: no questions yet.
    ok(client.put(f"/candidates/{name}/review", json=review))
    assert client.post(f"/candidates/{name}/questions").status_code == 409
    # An added skill must say where it was used.
    bad = {
        **review,
        "add_skills": [{"name": "matlab", "category": "technology", "note": " "}],
    }
    response = client.put(f"/candidates/{name}/review", json=bad)
    assert response.status_code == 422
    assert "where you used" in response.json()["detail"]
    # Dates are YYYY or YYYY-MM.
    experiences = [{**review["experiences"][0], "start": "last spring"}]
    bad = {**review, "experiences": experiences + review["experiences"][1:]}
    assert client.put(f"/candidates/{name}/review", json=bad).status_code == 422
    assert ok(client.get(f"/candidates/{name}"))["history"] == ["extracted", "reviewed"]


def test_review_merges_synonyms_and_keeps_added_skills(client):
    name = demo_candidate(client)
    ok(client.post(f"/candidates/{name}/extract"))
    review = ok(client.get(f"/candidates/{name}/review"))
    review["add_skills"] = [
        {
            "name": "Matlab",
            "category": "technology",
            "level": 2,
            "note": "Signal processing coursework, 2014.",
        }
    ]
    review["skills"][0]["keep"] = False
    reviewed = ok(client.put(f"/candidates/{name}/review", json=review))
    names = [s["name"] for s in reviewed["skills"]]
    assert "matlab" in names
    assert review["skills"][0]["name"] not in names


def test_profile_counts_years_of_work_as_the_filter_does(client, repo):
    name = approved_demo(client)
    shown = ok(client.get(f"/candidates/{name}/profile"))
    years = years_of_experience(repo.profile(name))
    assert years is not None and years > 0
    assert shown["years_of_experience"] == pytest.approx(years)


def test_review_attaches_uploaded_documents(client):
    ok(client.post("/candidates", json={"name": "jane"}), 201)
    ok(upload_john(client), 201)
    # A fake model answers, so allowing calls costs nothing.
    ok(client.post("/candidates/jane/extract?allow_api=true"))
    review = ok(client.get("/candidates/jane/review"))
    review["add_skills"] = [
        {"name": "matlab", "note": "Thesis, 2019.", "documents": ["thesis.pdf"]}
    ]
    review["achievements"] = [
        {"kind": "award", "name": "Best thesis award", "documents": ["thesis.pdf"]}
    ]
    # Only files in the candidate's own material can be attached.
    response = client.put("/candidates/jane/review", json=review)
    assert response.status_code == 422
    assert "thesis.pdf" in response.json()["detail"]
    for path in ["../other/thesis.pdf", ".hidden"]:
        review["achievements"][0]["documents"] = [path]
        response = client.put("/candidates/jane/review", json=review)
        assert response.status_code == 422, path
    review["achievements"][0]["documents"] = ["thesis.pdf"]

    files = [("files", ("thesis.pdf", b"%PDF-1.4 synthetic", "application/pdf"))]
    ok(client.post("/candidates/jane/material", files=files), 201)
    ok(client.put("/candidates/jane/review", json=review))
    review = ok(client.get("/candidates/jane/review"))
    matlab = next(s for s in review["skills"] if s["name"] == "matlab")
    attached = "your document: Attached document: thesis.pdf"
    assert matlab["evidence"] == ["your statement: Thesis, 2019.", attached]
    [award] = review["achievements"]
    assert award["evidence"] == [attached]
    assert award["documents"] == []


def test_review_adds_edits_and_removes_achievements(client):
    name = demo_candidate(client)
    ok(client.post(f"/candidates/{name}/extract"))
    review = ok(client.get(f"/candidates/{name}/review"))
    assert review["achievements"] == []
    review["achievements"] = [
        {
            "kind": "certification",
            "name": "Certified Kubernetes Administrator",
            "issuer": "CNCF",
            "received": "2022-03",
        },
        {"kind": "award", "name": "Hackathon winner", "received": "2019"},
    ]
    saved = ok(client.put(f"/candidates/{name}/review", json=review))
    assert [a["name"] for a in saved["achievements"]] == [
        "Certified Kubernetes Administrator",
        "Hackathon winner",
    ]
    # Read back from the database, with ids, in the profile and in the form.
    profile = ok(client.get(f"/candidates/{name}/profile"))
    assert profile["achievements"][0]["received"] == "2022-03-01"
    assert profile["achievements"][1]["received_precision"] == "year"
    review = ok(client.get(f"/candidates/{name}/review"))
    cert, award = review["achievements"]
    assert cert["id"] and cert["received"] == "2022-03"
    assert award["received"] == "2019"

    cert["keep"] = False
    award["description"] = "First prize, student hackathon."
    saved = ok(client.put(f"/candidates/{name}/review", json=review))
    [left] = saved["achievements"]
    assert left["id"] == award["id"]
    assert left["description"] == "First prize, student hackathon."

    review = ok(client.get(f"/candidates/{name}/review"))
    review["achievements"].append({"kind": "award", "name": " "})
    response = client.put(f"/candidates/{name}/review", json=review)
    assert response.status_code == 422
    assert "name" in response.json()["detail"]


def test_review_adds_edits_and_removes_personal_notes(client):
    name = demo_candidate(client)
    ok(client.post(f"/candidates/{name}/extract"))
    review = ok(client.get(f"/candidates/{name}/review"))
    assert review["personal_notes"] == []
    review["personal_notes"] = [
        {"kind": "trait", "text": "Curious about everything."},
        {"kind": "interest", "text": "Bouldering on weekends."},
    ]
    saved = ok(client.put(f"/candidates/{name}/review", json=review))
    assert [n["text"] for n in saved["personal_notes"]] == [
        "Curious about everything.",
        "Bouldering on weekends.",
    ]
    # Read back from the database, with ids, in the profile and in the form.
    assert ok(client.get(f"/candidates/{name}/profile"))["personal_notes"][1][
        "kind"
    ] == ("interest")
    review = ok(client.get(f"/candidates/{name}/review"))
    trait, interest = review["personal_notes"]
    assert trait["id"] and trait["keep"]

    # A form without notes leaves them as they are.
    del review["personal_notes"]
    saved = ok(client.put(f"/candidates/{name}/review", json=review))
    assert len(saved["personal_notes"]) == 2

    review = ok(client.get(f"/candidates/{name}/review"))
    review["personal_notes"][0]["keep"] = False
    saved = ok(client.put(f"/candidates/{name}/review", json=review))
    assert [n["id"] for n in saved["personal_notes"]] == [interest["id"]]

    review["personal_notes"] = [{"kind": "other", "text": "x" * 501}]
    response = client.put(f"/candidates/{name}/review", json=review)
    assert response.status_code == 422
    assert "500 characters" in response.json()["detail"]


def test_answer_errors(client):
    name = approved_demo(client)
    assert (
        client.post(
            f"/candidates/{name}/answers", json={"answers": {"git": "Daily."}}
        ).status_code
        == 409
    )
    ok(client.post(f"/candidates/{name}/questions"))
    response = client.post(
        f"/candidates/{name}/answers", json={"answers": {"cobol": "Daily."}}
    )
    assert response.status_code == 422
    # Nothing answered: nothing changes, and the questions keep waiting.
    blank = {"answers": {"git": "  "}}
    assert ok(client.post(f"/candidates/{name}/answers", json=blank)) == {"answered": 0}
    assert ok(client.get(f"/candidates/{name}"))["questions_waiting"] == 8
    ok(client.delete(f"/candidates/{name}/questions"), 204)
    assert ok(client.get(f"/candidates/{name}"))["questions_waiting"] == 0


def test_demo_material_is_fixed(client):
    name = demo_candidate(client)
    files = [("files", ("extra.md", b"# More", "text/markdown"))]
    assert client.post(f"/candidates/{name}/material", files=files).status_code == 409
    assert client.delete(f"/candidates/{name}/material/cv.md").status_code == 409
    # Downloading is still allowed: it is the candidate's own material.
    assert client.get(f"/candidates/{name}/material/cv.md").status_code == 200
    assert client.patch(f"/candidates/{name}", json={"github": "x"}).status_code == 409


def test_demo_helpers_only_for_demos(client):
    ok(client.post("/candidates", json={"name": "jane"}), 201)
    assert client.get("/candidates/jane/demo/review").status_code == 404
    assert client.get("/candidates/jane/demo/answers").status_code == 404


# The internal assessment


def test_assessment_routes_exist_only_when_internal(client, internal):
    name = approved_demo(client)
    assert client.get(f"/internal/candidates/{name}/assessment").status_code == 404
    paths = ok(internal.get("/openapi.json"))["paths"]
    assert "/internal/candidates/{name}/assessment" in paths


def test_internal_assessment_after_interview(client, internal):
    name = approved_demo(client)
    ok(client.post(f"/candidates/{name}/questions"))
    answers = ok(client.get(f"/candidates/{name}/demo/answers"))
    ok(client.post(f"/candidates/{name}/answers", json=answers))

    assessment = ok(internal.get(f"/internal/candidates/{name}/assessment"))
    assert assessment["not_estimated"] == []
    assert assessment["summary"].startswith("3 overclaims")
    skills = {s["name"]: s for s in assessment["profile"]["skills"]}
    # John's detailed pandas answer raised the estimate (see interview_answers.yaml).
    assert skills["pandas"]["estimate"]["level"] == 4
    assert skills["kubernetes"]["estimate"]["confidence"] <= 0.3


def test_internal_estimate(internal, fake):
    name = demo_candidate(internal)
    ok(internal.post(f"/candidates/{name}/extract"))
    review = ok(internal.get(f"/candidates/{name}/demo/review"))
    ok(internal.put(f"/candidates/{name}/review", json=review))
    before = ok(internal.get(f"/internal/candidates/{name}/assessment"))
    assert before["summary"] is None
    assert len(before["not_estimated"]) == 30

    after = ok(internal.post(f"/internal/candidates/{name}/estimate"))
    assert after["not_estimated"] == []
    assert after["summary"]
    # Nothing left to estimate: no model call, claim support recomputed.
    again = ok(internal.post(f"/internal/candidates/{name}/estimate"))
    assert again["summary"] == after["summary"]
    assert fake.calls == []

    ok(internal.post("/candidates", json={"name": "jane"}), 201)
    ok(upload_john(internal), 201)
    ok(internal.post("/candidates/jane/extract?allow_api=true"))
    assert internal.post("/internal/candidates/jane/estimate").status_code == 403
    ok(internal.post("/internal/candidates/jane/estimate?allow_api=true&all=true"))
    assert fake.calls[-1] == ("estimate", True)


# Jobs


def test_fjord_grocery_demo_job(client, fake):
    created = ok(client.post("/demos/job"), 201)
    name = created["name"]
    assert name == "fjord-grocery-demo"
    assert "Fjord Grocery" in created["ad"]["ad"]
    assert created["has_rubric"] is False
    response = client.put(f"/jobs/{name}/ad", json={"ad": "Another ad."})
    assert response.status_code == 409

    extraction = ok(client.post(f"/jobs/{name}/extract"))
    job = extraction["job"]
    assert job["title"] == "Senior Data Scientist, Pricing and Forecasting"
    rubric = job["rubric"]
    kinds = [c["kind"] for c in rubric["criteria"]]
    assert (kinds.count("must_have"), kinds.count("nice_to_have")) == (6, 4)
    assert rubric["hard_filters"]["min_years_experience"] == 4
    assert extraction["dropped"] == []
    assert ok(client.get(f"/jobs/{name}/rubric")) == rubric

    summary = ok(client.get(f"/jobs/{name}"))
    assert (summary["has_rubric"], summary["rubric_version"]) == (True, 1)
    assert summary["approved"] is False
    assert fake.calls == []


def test_edit_and_approve_a_rubric(client):
    name = ok(client.post("/demos/job"), 201)["name"]
    job = ok(client.post(f"/jobs/{name}/extract"))["job"]
    criteria = [
        {
            "id": c["id"],
            "kind": c["kind"],
            "description": c["description"],
            "skill": c["skill"],
            "min_level": c["min_level"],
            "experience": c["experience"],
            "min_years": c["min_years"],
            "weight": int(c["weight"]),
        }
        for c in job["rubric"]["criteria"]
    ]
    form = {
        "company": job["company"],
        "title": job["title"],
        "hard_filters": job["rubric"]["hard_filters"],
        "criteria": criteria,
        "approve": True,
    }
    # Unchanged and approved: the same version.
    approved = ok(client.put(f"/jobs/{name}/rubric", json=form))
    assert (approved["version"], bool(approved["approved_at"])) == (1, True)

    # A changed weight, a removed and an added criterion: a new draft version.
    criteria[0]["weight"] = 1
    criteria[1]["keep"] = False
    criteria.append(
        {"kind": "nice_to_have", "description": "Has used Kubernetes", "skill": "k8s"}
    )
    edited = ok(
        client.put(
            f"/jobs/{name}/rubric",
            json={**form, "criteria": criteria, "approve": False},
        )
    )
    assert (edited["version"], edited["approved_at"]) == (2, None)
    assert len(edited["criteria"]) == 10
    assert edited["criteria"][-1]["skill"] == "kubernetes"
    assert ok(client.get(f"/jobs/{name}/rubric/1"))["criteria"][0]["weight"] != 1
    assert client.get(f"/jobs/{name}/rubric/9").status_code == 404
    assert ok(client.get(f"/jobs/{name}"))["history"] == [
        "extracted",
        "rubric",
        "rubric",
    ]

    # Invalid edits are refused with the sheet's message.
    bad = {**form, "criteria": [{**criteria[0], "id": "not-a-criterion"}]}
    response = client.put(f"/jobs/{name}/rubric", json=bad)
    assert response.status_code == 422
    assert "unknown criterion" in response.json()["detail"]
    nothing = {**form, "criteria": [{**c, "keep": False} for c in criteria]}
    assert client.put(f"/jobs/{name}/rubric", json=nothing).status_code == 422


def test_create_and_set_a_job_ad(client, fake):
    created = ok(client.post("/jobs", json={"name": "acme"}), 201)
    assert created["ad"] == {
        "ad": "",
        "company": None,
        "title": None,
        "vacancies": 1,
        "closes_on": None,
        "salary_max": None,
        "salary_currency": None,
    }
    assert client.post("/jobs", json={"name": "acme"}).status_code == 409
    assert client.get("/jobs/acme/rubric").status_code == 409
    assert client.post("/jobs/acme/extract?allow_api=true").status_code == 409

    ad = (FJORD / "ad.md").read_text(encoding="utf-8")
    body = {
        "ad": ad,
        "company": "Fjord Grocery A/S",
        "title": None,
        "vacancies": 2,
        "closes_on": None,
        "salary_max": None,
        "salary_currency": None,
    }
    assert ok(client.put("/jobs/acme/ad", json=body))["ad"] == body
    assert ok(client.get("/jobs")) == ["acme"]
    job = ok(client.post("/jobs/acme/extract?allow_api=true"))["job"]
    assert job["company"] == "Fjord Grocery A/S"
    assert job["vacancies"] == 2
    assert fake.calls == [("rubric", True)]
    # Vacancies change at once, without extracting again.
    body["vacancies"] = 3
    assert ok(client.put("/jobs/acme/ad", json=body))["ad"]["vacancies"] == 3
    assert ok(client.get("/jobs/acme"))["ad"]["vacancies"] == 3
    assert fake.calls == [("rubric", True)]
    assert client.put("/jobs/acme/ad", json={**body, "vacancies": 0}).status_code == 422


def test_a_matched_rubric_is_not_replaced(client, repo):
    name = ok(client.post("/demos/job"), 201)["name"]
    job = ok(client.post(f"/jobs/{name}/extract"))["job"]
    repo.save_match(
        Match(
            job_id=job["id"],
            profile_id=job["id"],
            rubric_version=1,
            passed_hard_filters=True,
            model="test",
            scored_at=datetime(2026, 11, 26),
        )
    )
    response = client.post(f"/jobs/{name}/extract")
    assert response.status_code == 409
    assert ok(client.get(f"/jobs/{name}/rubric"))["version"] == 1


# Matching


def connect(client, candidate: str, job: str) -> dict:
    """Connect a candidate's approved profile to a job, as the job board does."""
    return ok(client.put(f"/candidates/{candidate}/connections/{job}"))


def interviewed_demo(client) -> str:
    """John's demo candidate through the interview and re-estimation."""
    name = approved_demo(client)
    ok(client.post(f"/candidates/{name}/questions"))
    answers = ok(client.get(f"/candidates/{name}/demo/answers"))
    ok(client.post(f"/candidates/{name}/answers", json=answers))
    return name


def approve_rubric(client, name: str, allow: bool = False) -> dict:
    """Extract a job's rubric and approve it unchanged."""
    query = "?allow_api=true" if allow else ""
    job = ok(client.post(f"/jobs/{name}/extract{query}"))["job"]
    form = {
        "company": job["company"],
        "title": job["title"],
        "hard_filters": job["rubric"]["hard_filters"],
        "criteria": [
            {
                "id": c["id"],
                "kind": c["kind"],
                "description": c["description"],
                "skill": c["skill"],
                "min_level": c["min_level"],
                "experience": c["experience"],
                "min_years": c["min_years"],
                "weight": int(c["weight"]),
            }
            for c in job["rubric"]["criteria"]
        ],
        "approve": True,
    }
    return ok(client.put(f"/jobs/{name}/rubric", json=form))


def test_match_the_demos_with_both_scorers_for_free(client, fake):
    candidate = interviewed_demo(client)
    job = ok(client.post("/demos/job"), 201)["name"]
    rubric = approve_rubric(client, job)
    connect(client, candidate, job)

    baseline = ok(client.post(f"/jobs/{job}/match"))
    assert (baseline["job"], baseline["rubric_version"]) == (job, 1)
    assert baseline["scorer"] == "baseline"
    (ranked,) = baseline["candidates"]
    assert (ranked["rank"], ranked["model"]) == (1, "baseline-v1")
    assert ranked["total"] == pytest.approx(0.76, abs=0.005)
    assert ranked["passed_hard_filters"] is True
    assert [f["outcome"] for f in ranked["hard_filters"]] == ["pass"] * 4
    assert len(ranked["criterion_scores"]) == 10
    assert ranked["problems"] == []
    # Anonymised: the profile's id, never the candidate's name.
    assert candidate not in json.dumps(baseline)
    profile = ok(client.get(f"/candidates/{candidate}/profile"))
    assert ranked["profile_id"] == profile["id"]

    llm = ok(client.post(f"/jobs/{job}/match?scorer=llm"))
    (scored,) = llm["candidates"]
    assert scored["model"].startswith("replay:hand-written placeholder")
    assert scored["total"] == pytest.approx(0.71, abs=0.005)
    assert len(scored["criterion_scores"]) == len(rubric["criteria"]) == 10
    assert scored["problems"] == []
    evidence = {e["id"] for e in profile["evidence"]}
    assert all(
        set(s["evidence_ids"]) <= evidence and s["evidence_ids"]
        for s in scored["criterion_scores"]
    )
    assert fake.calls == []

    # The rankings are read back from the stored matches, without scoring again.
    stored = ok(client.get(f"/jobs/{job}/ranking"))
    assert stored["candidates"][0]["match_id"] == ranked["match_id"]
    assert stored["candidates"][0]["problems"] == []
    stored_llm = ok(client.get(f"/jobs/{job}/ranking?scorer=llm&version=1"))
    assert stored_llm["candidates"][0]["match_id"] == scored["match_id"]
    assert client.get(f"/jobs/{job}/ranking?version=9").status_code == 404
    # Matching again adds a match; the ranking shows the newest.
    again = ok(client.post(f"/jobs/{job}/match"))["candidates"][0]
    latest = ok(client.get(f"/jobs/{job}/ranking"))["candidates"]
    assert [c["match_id"] for c in latest] == [again["match_id"]]
    # The matched rubric is locked.
    assert client.post(f"/jobs/{job}/extract").status_code == 409


def test_every_ranking_shown_is_in_the_audit_log(client, repo):
    candidate = interviewed_demo(client)
    job = ok(client.post("/demos/job"), 201)["name"]
    approve_rubric(client, job)
    connect(client, candidate, job)
    matched = ok(client.post(f"/jobs/{job}/match"))["candidates"][0]
    ok(client.get(f"/jobs/{job}/ranking"))
    log = repo.audit_log()
    assert [e.kind for e in log] == [
        AuditKind.MATCH,
        AuditKind.RANKING,
        AuditKind.RANKING,
    ]
    assert str(log[0].match_id) == matched["match_id"]
    for entry in log[1:]:
        assert entry.scorer == "baseline"
        assert entry.payload["ranking"][0]["match"]["id"] == matched["match_id"]
        assert check_ranking(entry, log) == []


def test_matching_refuses_paid_llm_calls_unless_allowed(client, fake):
    ok(client.post("/candidates", json={"name": "jane"}), 201)
    ok(upload_john(client), 201)
    ok(client.post("/candidates/jane/extract?allow_api=true"))
    review = ok(client.get("/candidates/jane/review"))
    ok(client.put("/candidates/jane/review", json=with_john_edits(review)))
    job = ok(client.post("/demos/job"), 201)["name"]
    approve_rubric(client, job)
    connect(client, "jane", job)
    fake.calls.clear()

    # A demo job doesn't make a real candidate's scoring free.
    response = client.post(f"/jobs/{job}/match?scorer=llm")
    assert response.status_code == 403
    assert "paid API calls" in response.json()["detail"]
    assert ok(client.get(f"/jobs/{job}/ranking?scorer=llm"))["candidates"] == []
    assert ok(client.get(f"/jobs/{job}/ranking"))["candidates"] == []
    assert fake.calls == []

    ranked = ok(client.post(f"/jobs/{job}/match?scorer=llm&allow_api=true"))
    assert fake.calls == [("match", True)]
    assert len(ranked["candidates"]) == 1

    # Nor does a demo candidate make a real job's scoring free.
    candidate = interviewed_demo(client)
    ok(client.post("/jobs", json={"name": "acme"}), 201)
    ad = (FJORD / "ad.md").read_text(encoding="utf-8")
    ok(client.put("/jobs/acme/ad", json={"ad": ad, "company": None, "title": None}))
    approve_rubric(client, "acme", allow=True)
    for name in (candidate, "jane"):
        connect(client, name, "acme")
    fake.calls.clear()
    assert client.post("/jobs/acme/match?scorer=llm").status_code == 403
    assert fake.calls == []
    # The baseline never needs permission.
    assert len(ok(client.post("/jobs/acme/match"))["candidates"]) == 2


def test_matching_needs_an_approved_rubric(client):
    approved_demo(client)
    job = ok(client.post("/demos/job"), 201)["name"]
    assert client.post(f"/jobs/{job}/match").status_code == 409
    assert client.get(f"/jobs/{job}/ranking").status_code == 409
    ok(client.post(f"/jobs/{job}/extract"))
    response = client.post(f"/jobs/{job}/match")
    assert response.status_code == 409
    assert "isn't approved" in response.json()["detail"]
    assert client.post("/jobs/nothing/match").status_code == 404
    assert client.get("/jobs/nothing/ranking").status_code == 404


def test_employer_accounts_group_jobs_by_company(client):
    # Created by an account: it belongs to that account, whatever the ad says.
    ok(client.post("/jobs", json={"name": "acme-analyst", "employer": "Acme"}), 201)
    # Created before accounts, with a company: it belongs to that company.
    body = {"name": "acme-engineer", "company": " acme ", "title": None}
    ok(client.post("/jobs", json=body), 201)
    # Only a name: no employer yet, so in no account.
    ok(client.post("/jobs", json={"name": "unnamed"}), 201)
    # The demos open the demo company's account, or the signed-in one's.
    demo = ok(client.post("/demos/job"), 201)
    assert demo["employer"] == "Fjord Grocery ApS"
    mine = ok(client.post("/demos/job", params={"employer": "Acme"}), 201)
    shortlist = ok(client.post("/demos/shortlist"), 201)["name"]

    assert ok(client.get(f"/jobs/{shortlist}"))["employer"] == "Fjord Grocery ApS"
    assert ok(client.get("/jobs/unnamed"))["employer"] is None
    assert ok(client.get("/employers")) == [
        {"name": "Acme", "jobs": ["acme-analyst", "acme-engineer", mine["name"]]},
        {"name": "Fjord Grocery ApS", "jobs": [demo["name"], shortlist]},
    ]
    assert ok(client.get("/jobs", params={"employer": "ACME"})) == [
        "acme-analyst",
        "acme-engineer",
        mine["name"],
    ]
    assert ok(client.get("/jobs", params={"employer": "Nobody"})) == []
    assert "unnamed" in ok(client.get("/jobs"))


def test_review_adds_experience(client):
    name = demo_candidate(client)
    ok(client.post(f"/candidates/{name}/extract"))
    review = ok(client.get(f"/candidates/{name}/review"))
    count = len(review["experiences"])
    new = {
        "id": None,
        "kind": "education",
        "title": "Statistics",
        "organisation": "DTU",
        "start": "2014",
        "end": "2016",
    }
    review["experiences"].append(new)
    # A document must be in the candidate's material.
    new["documents"] = ["diploma.pdf"]
    response = client.put(f"/candidates/{name}/review", json=review)
    assert response.status_code == 422
    assert "diploma.pdf" in response.json()["detail"]
    new["documents"] = []
    # The title needn't name a degree: the chosen kind is stored.

    saved = ok(client.put(f"/candidates/{name}/review", json=review))
    added = next(x for x in saved["experiences"] if x["title"] == "Statistics")
    assert added["kind"] == "education"
    form = ok(client.get(f"/candidates/{name}/review"))
    assert len(form["experiences"]) == count + 1
    shown = next(x for x in form["experiences"] if x["title"] == "Statistics")
    assert shown["id"]
    assert shown["evidence"] == ["your statement: Statistics at DTU, 2014 to 2016"]

    # An existing entry's kind can be corrected too, and the years of work follow.
    years = saved["years_of_experience"]
    for x in form["experiences"]:
        if x["kind"] == "work":
            x["kind"] = "project"
    corrected = ok(client.put(f"/candidates/{name}/review", json=form))
    assert "work" not in {x["kind"] for x in corrected["experiences"]}
    assert years and corrected["years_of_experience"] is None


def test_building_again_keeps_own_notes(client):
    ok(client.post("/candidates", json={"name": "jane"}), 201)
    ok(upload_john(client), 201)
    ok(client.post("/candidates/jane/extract?allow_api=true"))
    review = ok(client.get("/candidates/jane/review"))
    note = {"kind": "family", "text": "Two kids.", "keep": True}
    review["personal_notes"] = [*review["personal_notes"], note]
    ok(client.put("/candidates/jane/review", json=review))

    extraction = ok(client.post("/candidates/jane/extract?allow_api=true"))
    assert not extraction["rebuild_waiting"]  # No skill lost: replaced at once.
    notes = ok(client.get("/candidates/jane/profile"))["personal_notes"]
    assert [n["text"] for n in notes].count("Two kids.") == 1
    assert client.get("/candidates/jane/rebuild").status_code == 404


def test_building_again_waits_when_skills_would_be_dropped(client):
    ok(client.post("/candidates", json={"name": "jane"}), 201)
    ok(upload_john(client), 201)
    ok(client.post("/candidates/jane/extract?allow_api=true"))
    review = ok(client.get("/candidates/jane/review"))
    review["add_skills"] = [{"name": "sailing", "level": 3, "note": "Every summer."}]
    review["approve"] = True
    ok(client.put("/candidates/jane/review", json=review))
    before = ok(client.get("/candidates/jane/profile"))

    extraction = ok(client.post("/candidates/jane/extract?allow_api=true"))
    assert extraction["rebuild_waiting"]
    assert ok(client.get("/candidates/jane"))["rebuild_waiting"]
    # Nothing changes, approval included, until the candidate decides.
    assert ok(client.get("/candidates/jane/profile")) == before
    rebuild = ok(client.get("/candidates/jane/rebuild"))
    assert rebuild["lost"] == [
        {
            "name": "sailing",
            "category": None,
            "level": 3,
            "reason": "own",
            "evidence": ["your statement: Every summer."],
        }
    ]
    assert_no_assessment(rebuild)

    refused = client.post("/candidates/jane/rebuild", json={"keep": ["fishing"]})
    assert refused.status_code == 422
    profile = ok(client.post("/candidates/jane/rebuild", json={"keep": ["sailing"]}))
    assert "sailing" in [s["name"] for s in profile["skills"]]
    assert profile["approved_by_candidate_at"] is None
    assert not ok(client.get("/candidates/jane"))["rebuild_waiting"]
    assert client.post("/candidates/jane/rebuild", json={}).status_code == 404


def test_a_waiting_draft_can_be_applied_without_or_discarded(client):
    ok(client.post("/candidates", json={"name": "jane"}), 201)
    ok(upload_john(client), 201)
    ok(client.post("/candidates/jane/extract?allow_api=true"))
    review = ok(client.get("/candidates/jane/review"))
    review["add_skills"] = [{"name": "sailing", "note": "Every summer."}]
    ok(client.put("/candidates/jane/review", json=review))
    before = ok(client.get("/candidates/jane/profile"))

    ok(client.post("/candidates/jane/extract?allow_api=true"))
    ok(client.delete("/candidates/jane/rebuild"), 204)
    assert not ok(client.get("/candidates/jane"))["rebuild_waiting"]
    assert ok(client.get("/candidates/jane/profile")) == before

    ok(client.post("/candidates/jane/extract?allow_api=true"))
    profile = ok(client.post("/candidates/jane/rebuild", json={"keep": []}))
    assert "sailing" not in [s["name"] for s in profile["skills"]]
