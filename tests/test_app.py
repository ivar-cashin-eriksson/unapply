"""The candidate app, clicked through headlessly with Streamlit's AppTest.

The John Doe demo replays recorded answers, so the whole journey runs offline. No
test may create an API client: the `no_client` fixture fails if one is created.
"""

from pathlib import Path

import anthropic
import pytest
from fastapi.testclient import TestClient
from streamlit.testing.v1 import AppTest

from unapply import devtools
from unapply.api.app import create_app
from unapply.app import developer as developer_pages
from unapply.app import employer
from unapply.db.engine import init_db
from unapply.db.repository import Repository
from unapply.taxonomy import default_taxonomy
from unapply.workspace import Workspace, data_dir, jobs_dir

APP = Path(__file__).parents[1] / "src" / "unapply" / "app" / "main.py"
# Words that would give the hidden assessment away on a candidate's page.
ASSESSMENT_WORDS = ["overclaim", "underclaim", "unverified", "estimate", "confidence"]


@pytest.fixture(autouse=True)
def no_client(monkeypatch):
    def refuse(*args, **kwargs):
        raise AssertionError("the app created an API client")

    monkeypatch.setattr(anthropic, "Anthropic", refuse)


def start() -> AppTest:
    at = AppTest.from_file(str(APP), default_timeout=60).run()
    assert not at.exception
    return at


def go(at: AppTest, step: str) -> None:
    at.segmented_control(key="step").set_value(step).run()
    assert not at.exception, [e.message for e in at.exception]


def click(at: AppTest, key: str) -> None:
    at.button(key=key).click().run()
    assert not at.exception, [e.message for e in at.exception]


def flash(at: AppTest) -> str:
    return " ".join(s.value for s in at.success)


def visible_text(at: AppTest) -> str:
    """Everything a candidate can read on the current page, lowercased."""
    parts = [
        e.value
        for kind in (
            "markdown",
            "caption",
            "header",
            "subheader",
            "success",
            "info",
            "warning",
        )
        for e in getattr(at.main, kind)
    ]
    for df in at.main.dataframe:
        parts += [str(c) for c in df.value.columns] + df.value.astype(
            str
        ).values.ravel().tolist()
    return " ".join(str(p) for p in parts).lower()


def assert_no_assessment(at: AppTest) -> None:
    text = visible_text(at)
    assert not [w for w in ASSESSMENT_WORDS if w in text], text


def test_john_doe_demo_hides_the_assessment_from_the_candidate():
    at = start()
    click(at, "demo")
    assert at.session_state["workspace"] == "john-doe-demo"
    assert at.sidebar.selectbox(key="workspace").value == "john-doe-demo"

    # Material: extract (replayed); the app moves on to the review.
    click(at, "extract")
    assert "Found 7 experiences and 45 skills" in flash(at)
    assert at.session_state["step"] == "Review"

    # Review: John's edits, approved; the app moves on to the questions.
    click(at, "john_review")
    assert "Approved: 30 skills, 26 with your level" in flash(at)
    assert at.session_state["step"] == "Questions"
    assert_no_assessment(at)

    # Questions: the assessment runs in the background, then 8 questions.
    click(at, "prepare_questions")
    assert len(at.text_area) == 8
    assert_no_assessment(at)
    click(at, "john_answers")
    [submit] = [b for b in at.button if b.label == "Submit answers"]
    submit.click().run()
    assert not at.exception
    assert "4 answers saved" in flash(at)
    assert_no_assessment(at)

    # Profile: no estimates anywhere, and the download leaves them out too.
    go(at, "Profile")
    assert_no_assessment(at)
    download = at.get("download_button")[0]
    assert download.proto.label == "Download my profile"

    # Developer view: the internal page shows the assessment after the answers.
    at.sidebar.toggle(key="dev_view").set_value(True).run()
    go(at, "Assessment")
    assert any("Internal" in w.value for w in at.warning)
    assert [m.value for m in at.metric] == ["3", "3", "0", "2"]
    assert "Every skill has an estimate." in [c.value for c in at.caption]


def test_review_shows_the_evidence_in_full():
    """The review table shortens quotes; the detail view shows them as written."""
    at = start()
    click(at, "demo")
    click(at, "extract")
    assert at.session_state["step"] == "Review"
    profile = Workspace(data_dir() / "john-doe-demo").profile()
    skills = [s.name for s in profile.skills]
    quotes = {e.id: e.quote.strip() for e in profile.evidence}

    # The skill with the most evidence, chosen in the skills tab's detail view.
    most = max(profile.skills, key=lambda s: len(s.evidence_ids))
    [pick, _] = [b for b in at.selectbox if b.label == "Show the evidence for"]
    pick.set_value(skills.index(most.name)).run()
    assert not at.exception
    # Both tabs are on the page: the skills tab's view comes first.
    expected = [quotes[i] for i in most.evidence_ids]
    assert len(expected) > 1
    assert [t.value for t in at.text][: len(expected)] == expected
    assert_no_assessment(at)

    # And for an experience, in the experience tab's view, which comes last.
    [_, pick] = [b for b in at.selectbox if b.label == "Show the evidence for"]
    last = profile.experiences[-1]
    pick.set_value(len(profile.experiences) - 1).run()
    expected = [quotes[i] for i in last.evidence_ids]
    assert [t.value for t in at.text][-len(expected) :] == expected


def test_paid_steps_are_disabled_until_allowed():
    at = start()
    at.text_input(key="new_name").input("jane").run()
    click(at, "create")
    assert at.session_state["workspace"] == "jane"
    assert at.button(key="extract").disabled
    assert any("Paid API calls are off" in c.value for c in at.caption)
    # A new session starts with the toggle off; turning it on enables the button.
    assert at.toggle(key="allow_api").value is False
    at.toggle(key="allow_api").set_value(True).run()
    assert not at.button(key="extract").disabled


def test_assessment_page_is_only_in_the_developer_view():
    at = start()
    click(at, "demo")
    assert "Assessment" not in at.segmented_control(key="step").options
    at.sidebar.toggle(key="dev_view").set_value(True).run()
    assert "Assessment" in at.segmented_control(key="step").options


def test_invalid_candidate_names_are_refused():
    at = start()
    at.text_input(key="new_name").input("Jane Doe!").run()
    click(at, "create")
    assert at.error and "lowercase" in at.error[0].value
    assert Workspace.names() == []


def test_fjord_grocery_demo_job_from_ad_to_approved_rubric():
    at = start()
    at.sidebar.segmented_control(key="side").set_value("Employer").run()
    assert at.title[0].value == "Hire from a shortlist"
    click(at, "demo_job")
    assert at.session_state["job_workspace"] == "fjord-grocery-demo"
    assert "Fjord Grocery" in at.text_area(key="job_ad").value
    assert at.text_area(key="job_ad").disabled

    # Extract (replayed); the app moves on to the rubric.
    click(at, "extract_rubric")
    assert "Found 6 must-haves and 4 nice-to-haves" in flash(at)
    assert at.session_state["job_step"] == "Rubric"
    assert at.header[0].value == "Senior Data Scientist, Pricing and Forecasting"
    assert at.number_input[0].value == 4  # Minimum years

    # Approve without edits: same version, now approved.
    [approve] = [t for t in at.toggle if t.label.startswith("The rubric is right")]
    approve.set_value(True).run()
    click(at, "save_rubric")
    assert "Approved: version 1, 10 criteria." in flash(at)
    ws = Workspace(jobs_dir() / "fjord-grocery-demo")
    assert employer.steps_done(ws) == {"Job ad", "Rubric"}
    assert ws.history() == ["extracted", "rubric"]

    # The candidate side is unaffected by the employer's choice of job.
    at.sidebar.segmented_control(key="side").set_value("Candidate").run()
    assert at.title[0].value == "Apply without applying"


def test_job_extraction_needs_permission():
    at = start()
    at.sidebar.segmented_control(key="side").set_value("Employer").run()
    at.text_input(key="new_job_name").input("acme-data-engineer").run()
    click(at, "create_job")
    assert at.session_state["job_workspace"] == "acme-data-engineer"
    assert at.button(key="extract_rubric").disabled
    at.toggle(key="allow_api").set_value(True).run()
    assert not at.button(key="extract_rubric").disabled


def developer(at: AppTest, step: str) -> None:
    at.segmented_control(key="dev_step").set_value(step).run()
    assert not at.exception, [e.message for e in at.exception]


def open_developer() -> AppTest:
    at = start()
    at.segmented_control(key="side").set_value("Developer").run()
    assert not at.exception, [e.message for e in at.exception]
    return at


def test_the_developer_side_works_without_a_database():
    at = open_developer()
    at.selectbox(key="dev_skill").set_value("pytorch").run()
    assert not at.exception, [e.message for e in at.exception]
    for step in developer_pages.STEPS:
        developer(at, step)
        assert "db init" in at.info[0].value
    assert not (data_dir() / "unapply.db").exists()


def test_the_developer_side_shows_a_seeded_database_without_writing():
    init_db()
    repo = Repository.from_url()
    repo.save_taxonomy(default_taxonomy())
    with TestClient(create_app(repo)) as client:
        job = client.post("/demos/shortlist").json()["name"]
        assert client.post(f"/jobs/{job}/match").is_success
        assert client.get(f"/jobs/{job}/ranking").is_success
    before = devtools.table_counts(repo.engine)

    at = open_developer()
    at.selectbox(key="dev_skill").set_value("pytorch").run()
    at.toggle(key="dev_graph").set_value(True).run()
    assert not at.exception, [e.message for e in at.exception]
    assert "Same as the file." in [c.value for c in at.caption]
    picks = {
        "Candidates": ("dev_candidate", repo.candidate_names()[0]),
        "Jobs": ("dev_job", job),
        "Tables": ("dev_table", "candidates"),
    }
    for step, (key, value) in picks.items():
        developer(at, step)
        at.selectbox(key=key).set_value(value).run()
        assert not at.exception, [e.message for e in at.exception]
        assert at.dataframe

    developer(at, "Jobs")
    at.selectbox(key="dev_job").set_value(job).run()
    assert "Check rankings" in [s.value for s in at.subheader]
    checks = devtools.ranking_checks(repo.audit_log(repo.job(job).id))
    assert checks
    assert {c["result"] for c in checks} == {"reproduced"}
    tampered = repo.audit_log(repo.job(job).id)
    entry = next(e for e in tampered if e.payload.get("ranking"))
    entry.payload["ranking"][0]["total"] += 1
    (row,) = devtools.ranking_checks([entry])
    assert row["result"] == "NOT REPRODUCED"
    assert "ranking again gives" in row["problems"]

    assert devtools.table_counts(repo.engine) == before
    repo.engine.dispose()
