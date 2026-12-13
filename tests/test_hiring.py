"""Tests for revealing candidates, requesting applications, and applying or declining.

Everything runs on the demo jobs and John Doe's demo candidate, or the synthetic
pool, with the baseline scorer: no model is called.
"""

import json
from uuid import UUID, uuid4

import anthropic
import pytest
from fastapi.testclient import TestClient

from unapply.api.app import create_app
from unapply.db.engine import database_url, init_db
from unapply.db.repository import Repository
from unapply.evaluation.pool import DEFAULT_POOL, DEMO_PREFIX
from unapply.jobs.discovery import findable
from unapply.jobs.hiring import ChargeIntent, Progress, Stage, contact_from_cv
from unapply.matching.audit import AuditKind
from unapply.schemas import PersonalNote

JOHN = ("John Doe", "john.doe@example.com", "+45 00 00 00 00")


@pytest.fixture(autouse=True)
def no_client(monkeypatch):
    def refuse(*args, **kwargs):
        raise AssertionError("the API created an Anthropic client")

    monkeypatch.setattr(anthropic, "Anthropic", refuse)


@pytest.fixture
def repo():
    init_db()
    repo = Repository.from_url(database_url())
    yield repo
    repo.engine.dispose()


class NoModel:
    """A model factory that must never be used: everything here replays."""

    def __call__(self, purpose: str, allow: bool):
        raise AssertionError(f"a model was asked for ({purpose})")


@pytest.fixture
def app(repo, tmp_path):
    return create_app(repo=repo, uploads=tmp_path / "uploads", llm_factory=NoModel())


@pytest.fixture
def client(app):
    return TestClient(app)


def ok(response, code=200):
    assert response.status_code == code, response.text
    return response.json() if response.content else None


def john_on(client, *jobs: str) -> tuple[str, str]:
    """John Doe's approved demo candidate, connected to jobs; his name and profile id."""
    name = ok(client.post("/demos/candidate"), 201)["name"]
    ok(client.post(f"/candidates/{name}/extract"))
    review = ok(client.get(f"/candidates/{name}/demo/review"))
    ok(client.put(f"/candidates/{name}/review", json=review))
    for job in jobs:
        ok(client.put(f"/candidates/{name}/connections/{job}"))
        ok(client.post(f"/jobs/{job}/match"))
    return name, ok(client.get(f"/candidates/{name}/profile"))["id"]


def board(client) -> list[str]:
    return ok(client.post("/demos/board"), 201)["jobs"]


def card(client, job: str, profile_id: str) -> dict:
    shortlist = ok(client.get(f"/jobs/{job}/shortlist"))
    return next(c for c in shortlist["candidates"] if c["profile_id"] == profile_id)


def counts(client, job: str) -> dict:
    return ok(client.get(f"/jobs/{job}/shortlist"))["counts"]


def connection(client, name: str, job: str) -> dict:
    found = ok(client.get(f"/candidates/{name}/connections"))
    return next(c for c in found if c["job"] == job)


# Contact details


def test_contact_details_come_from_the_top_of_a_demo_cv():
    john = (DEFAULT_POOL.parent / "john_doe" / "material" / "cv.md").read_text("utf-8")
    assert contact_from_cv(john, "x").model_dump() == dict(
        zip(("name", "email", "phone"), JOHN, strict=True)
    )
    astrid = (DEFAULT_POOL / "astrid-holm" / "material" / "cv.md").read_text("utf-8")
    found = contact_from_cv(astrid, "x")
    assert (found.name, found.email) == ("Astrid Holm", "astrid.holm@example.com")
    assert contact_from_cv("No heading, no email", "someone").name == "someone"


def test_a_candidate_sets_their_contact_details(client):
    ok(client.post("/candidates", json={"name": "real"}), 201)
    assert ok(client.get("/candidates/real/contact")) == {
        "name": "real",
        "email": None,
        "phone": None,
    }
    saved = ok(
        client.put(
            "/candidates/real/contact",
            json={"name": " Kim Berg ", "email": "kim@example.org", "phone": ""},
        )
    )
    assert saved == {"name": "Kim Berg", "email": "kim@example.org", "phone": None}
    assert ok(client.get("/candidates/real/contact")) == saved
    assert client.put("/candidates/real/contact", json={"name": ""}).status_code == 422
    name, _ = john_on(client)
    assert ok(client.get(f"/candidates/{name}/contact"))["name"] == "John Doe"
    response = client.put(f"/candidates/{name}/contact", json={"name": "Other"})
    assert response.status_code == 409
    assert client.get("/candidates/nobody/contact").status_code == 404


# The whole flow


def test_reveal_request_and_apply(client, repo):
    jobs = board(client)
    job = jobs[0]  # Fjord Grocery, with the pool connected.
    name, profile_id = john_on(client, job)
    url = f"/jobs/{job}/candidates/{profile_id}"

    # Connected: anonymous, no quotes, and counted.
    before = card(client, job, profile_id)
    assert before["progress"]["stage"] == "connected"
    assert before["contact"] is None and before["evidence"] == []
    assert counts(client, job) == {
        "connected": 13,
        "revealed": 0,
        "requested": 0,
        "applied": 0,
    }
    assert ok(client.get(f"/board/{job}"))["counts"]["connected"] == 13
    assert connection(client, name, job)["stage"] == "connected"

    # Asking to apply before a reveal is refused, in the API.
    response = client.post(f"{url}/request-application")
    assert response.status_code == 409
    assert "reveal" in response.json()["detail"]
    assert repo.progress(name, job) is None

    # Reveal: once, with a charge intent and an audit entry.
    revealed = ok(client.post(f"{url}/reveal"), 201)
    assert revealed["stage"] == "revealed" and revealed["profile_id"] == profile_id
    assert "John" not in json.dumps(revealed)
    assert ok(client.post(f"{url}/reveal"))["revealed_at"] == revealed["revealed_at"]
    progress = repo.progress(name, job)
    assert progress.charge == ChargeIntent.model_validate(progress.charge)
    assert progress.charge.charged is False
    entries = repo.audit_log(repo.job(job).id, AuditKind.REVEAL)
    assert len(entries) == 1
    assert str(entries[0].profile_id) == profile_id
    assert entries[0].profile_hash is not None
    assert entries[0].payload["charge"]["charged"] is False
    assert "John" not in json.dumps(entries[0].model_dump(mode="json"))

    # Now the employer sees who it is, and the quotes behind each score.
    shown = card(client, job, profile_id)
    assert shown["contact"] == dict(zip(("name", "email", "phone"), JOHN, strict=True))
    quotes = {e["id"] for e in shown["evidence"]}
    assert quotes
    ranked = ok(client.get(f"/jobs/{job}/ranking"))["candidates"]
    mine = next(r for r in ranked if r["profile_id"] == profile_id)
    for score in mine["criterion_scores"]:
        assert set(score["evidence_ids"]) <= quotes
    assert counts(client, job)["revealed"] == 1
    assert connection(client, name, job)["stage"] == "revealed"
    # Revealed: the connection can't be withdrawn.
    assert client.delete(f"/candidates/{name}/connections/{job}").status_code == 409

    # Applying before being asked is refused.
    response = client.post(f"/candidates/{name}/applications/{job}", data={"x": "y"})
    assert response.status_code == 409

    # Request an application: once.
    asked = ok(client.post(f"{url}/request-application"), 201)
    assert asked["stage"] == "requested"
    again = ok(client.post(f"{url}/request-application"))
    assert again["requested_at"] == asked["requested_at"]
    assert counts(client, job)["requested"] == 1
    mine = connection(client, name, job)
    assert mine["stage"] == "requested"
    assert mine["listing"]["company"] == "Fjord Grocery ApS"
    assert mine["listing"]["ad"]
    assert mine["listing"]["counts"]["requested"] == 1

    # Applying needs a letter or a file, of a kind that is allowed.
    apply = f"/candidates/{name}/applications/{job}"
    assert client.post(apply, data={"letter": "  "}).status_code == 409
    bad = client.post(apply, files={"files": ("run.exe", b"MZ", "application/x")})
    assert bad.status_code == 422
    assert repo.progress(name, job).answer is None
    applied = ok(
        client.post(
            apply,
            data={"letter": "Dear Fjord Grocery, I would like to apply."},
            files=[
                ("files", ("cv.md", b"# John Doe\n", "text/markdown")),
                ("files", ("../../letter.txt", b"Hello", "text/plain")),
            ],
        )
    )
    assert applied["stage"] == "applied"
    assert [f["name"] for f in applied["progress"]["files"]] == ["cv.md", "letter.txt"]
    assert client.post(apply, data={"letter": "Again"}).status_code == 409
    assert client.post(f"{apply}/decline").status_code == 409

    # The employer sees the application, and can download its files.
    seen = card(client, job, profile_id)["progress"]
    assert seen["stage"] == "applied"
    assert seen["letter"] == "Dear Fjord Grocery, I would like to apply."
    first = seen["files"][0]
    download = client.get(f"{url}/files/{first['id']}")
    assert download.status_code == 200 and download.content == b"# John Doe\n"
    assert download.headers["content-disposition"].startswith("attachment;")
    assert download.headers["content-type"] == "application/octet-stream"
    own = client.get(f"/candidates/{name}/applications/{job}/files/{first['id']}")
    assert own.content == b"# John Doe\n"
    assert client.get(f"{url}/files/999").status_code == 404
    assert (
        client.get(f"/jobs/{jobs[1]}/candidates/{profile_id}/files/1").status_code
        == 404
    )
    assert counts(client, job) == {
        "connected": 13,
        "revealed": 1,
        "requested": 1,
        "applied": 1,
    }


def test_a_candidate_declines(client, repo):
    jobs = board(client)
    job = jobs[1]
    name, profile_id = john_on(client, job)
    url = f"/jobs/{job}/candidates/{profile_id}"
    ok(client.post(f"{url}/reveal"), 201)
    ok(client.post(f"{url}/request-application"), 201)
    declined = ok(client.post(f"/candidates/{name}/applications/{job}/decline"))
    assert declined["stage"] == "declined"
    assert declined["progress"]["letter"] == "" and declined["progress"]["files"] == []
    assert card(client, job, profile_id)["progress"]["stage"] == "declined"
    assert (
        client.post(f"/candidates/{name}/applications/{job}/decline").status_code == 409
    )
    shown = ok(client.get(f"/jobs/{job}/shortlist"))["counts"]
    assert (shown["requested"], shown["applied"]) == (1, 0)


def test_reveal_errors_and_the_quota(client):
    job = ok(client.post("/demos/shortlist"), 201)["name"]
    ranking = ok(client.post(f"/jobs/{job}/match"))["candidates"]
    ids = [c["profile_id"] for c in ranking]
    stranger = uuid4()
    assert client.post(f"/jobs/{job}/candidates/{stranger}/reveal").status_code == 404
    assert client.post(f"/jobs/{job}/candidates/x/reveal").status_code == 422
    assert client.post(f"/jobs/nothing/candidates/{ids[0]}/reveal").status_code == 404
    assert (
        client.post(f"/jobs/{job}/candidates/{stranger}/request-application")
    ).status_code == 404

    # Ten reveals, the job's quota; then no more, though revealing again works.
    for profile_id in ids[:10]:
        ok(client.post(f"/jobs/{job}/candidates/{profile_id}/reveal"), 201)
    response = client.post(f"/jobs/{job}/candidates/{ids[10]}/reveal")
    assert response.status_code == 409
    assert "all 10 reveals" in response.json()["detail"]
    ok(client.post(f"/jobs/{job}/candidates/{ids[0]}/reveal"))
    # A revealed pool candidate shows their name from their CV.
    shortlist = ok(client.get(f"/jobs/{job}/shortlist"))
    names = {c["contact"]["name"] for c in shortlist["candidates"] if c["contact"]}
    assert len(names) == 10 and "Astrid Holm" in names
    assert shortlist["counts"]["revealed"] == 10


# Declining candidates


def test_the_employer_declines_a_candidate_and_takes_it_back(client, repo):
    job = ok(client.post("/demos/shortlist"), 201)["name"]
    ranking = ok(client.post(f"/jobs/{job}/match"))["candidates"]
    first, second = (c["profile_id"] for c in ranking[:2])
    path = f"/jobs/{job}/candidates/{first}/decline"

    declined = ok(client.post(path), 201)
    assert declined["profile_id"] == first and declined["declined_at"]
    assert declined["stage"] == "connected"
    # Declining again changes nothing.
    assert ok(client.post(path))["declined_at"] == declined["declined_at"]
    shortlist = ok(client.get(f"/jobs/{job}/shortlist"))
    by_id = {c["profile_id"]: c for c in shortlist["candidates"]}
    assert by_id[first]["progress"]["declined_at"] == declined["declined_at"]
    assert by_id[second]["progress"]["declined_at"] is None
    # Still ranked and still connected: only taken off the employer's list.
    assert first in [c["profile_id"] for c in shortlist["ranking"]["candidates"]]
    assert shortlist["counts"]["connected"] == len(ranking)

    undone = ok(client.delete(path))
    assert undone["declined_at"] is None
    assert ok(client.delete(path))["declined_at"] is None
    assert card(client, job, first)["progress"]["declined_at"] is None

    job_id = repo.job(job).id
    kinds = [e.kind for e in repo.audit_log(job_id) if e.profile_id == UUID(first)]
    assert kinds[-2:] == [AuditKind.DECLINE, AuditKind.UNDO_DECLINE]
    assert all(e.payload == {} for e in repo.audit_log(job_id, AuditKind.DECLINE))


def test_a_revealed_candidate_can_be_declined_and_keeps_their_progress(client):
    job = board(client)[0]
    name, profile_id = john_on(client, job)
    ok(client.post(f"/jobs/{job}/candidates/{profile_id}/reveal"), 201)
    ok(client.post(f"/jobs/{job}/candidates/{profile_id}/request-application"), 201)
    declined = ok(client.post(f"/jobs/{job}/candidates/{profile_id}/decline"), 201)
    assert declined["stage"] == "requested" and declined["revealed_at"]
    shown = card(client, job, profile_id)
    assert shown["contact"]["name"] == "John Doe"
    assert shown["progress"]["declined_at"] == declined["declined_at"]
    # The candidate stays connected and can still answer.
    assert connection(client, name, job)["stage"] == "requested"
    ok(client.post(f"/candidates/{name}/applications/{job}/decline"))
    assert card(client, job, profile_id)["progress"]["stage"] == "declined"


def test_declining_errors(client):
    job = ok(client.post("/demos/shortlist"), 201)["name"]
    ranking = ok(client.post(f"/jobs/{job}/match"))["candidates"]
    stranger = uuid4()
    assert client.post(f"/jobs/{job}/candidates/{stranger}/decline").status_code == 404
    assert (
        client.delete(f"/jobs/{job}/candidates/{stranger}/decline").status_code == 404
    )
    first = ranking[0]["profile_id"]
    assert client.post(f"/jobs/nothing/candidates/{first}/decline").status_code == 404


def test_pool_candidates_see_their_connection_to_demo_jobs(client):
    job = ok(client.post("/demos/shortlist"), 201)["name"]
    ranking = ok(client.post(f"/jobs/{job}/match"))["candidates"]
    ok(client.post(f"/jobs/{job}/candidates/{ranking[0]['profile_id']}/reveal"), 201)
    name = DEMO_PREFIX + "astrid-holm"
    # The shortlist job isn't on the board, but the progress is still there.
    response = client.post(f"/candidates/{name}/applications/{job}/decline")
    assert response.status_code == 409


# Nothing identifying before a reveal


def employer_gets(app) -> list[str]:
    """Every employer route that reads: GET under /jobs, and the board's."""
    return sorted(
        path
        for path, methods in app.openapi()["paths"].items()
        if "get" in methods and path.startswith(("/jobs", "/board"))
    )


def test_nothing_identifying_or_quoted_reaches_the_employer_before_a_reveal(
    app, client, repo
):
    jobs = board(client)
    job = jobs[0]
    name, profile_id = john_on(client, job)
    profile = repo.profile(name)
    secrets = [*JOHN, name, *(e.quote for e in profile.evidence if len(e.quote) > 20)]
    assert len(secrets) > 10
    values = {
        "name": job,
        "job": job,
        "profile_id": profile_id,
        "file_id": "1",
        "version": "1",
    }

    def read_everything() -> dict[str, str]:
        found = {}
        for path in employer_gets(app):
            url = path
            for key, value in values.items():
                url = url.replace("{" + key + "}", value)
            response = client.get(url)
            assert response.status_code in (200, 404), (url, response.text)
            found[path] = response.text
            for scorer in ("baseline", "llm"):
                if path.endswith(("/ranking", "/shortlist", "/overview")):
                    found[f"{path}?{scorer}"] = client.get(
                        f"{url}?scorer={scorer}"
                    ).text
        found["POST match"] = client.post(f"/jobs/{job}/match").text
        return found

    pages = read_everything()
    # Every employer route that reads was asked.
    assert {p for p in pages if p.startswith("/") and "?" not in p} == set(
        employer_gets(app)
    )
    assert "/jobs/{name}/shortlist" in pages
    for path, text in pages.items():
        leaked = [s for s in secrets if s in text]
        assert not leaked, (path, leaked)

    # Revealed: the shortlist names him and quotes him, and the list of whom the
    # employer can mark as hired names him; other routes still don't.
    ok(client.post(f"/jobs/{job}/candidates/{profile_id}/reveal"), 201)
    after = read_everything()
    shortlist = after["/jobs/{name}/shortlist"]
    assert "John Doe" in shortlist and "john.doe@example.com" in shortlist
    assert any(e.quote in json.loads(shortlist).__repr__() for e in profile.evidence)
    for path, text in after.items():
        if "shortlist" not in path:
            allowed = {"John Doe"} if path.endswith("/fill") else set()
            assert not [s for s in secrets if s in text and s not in allowed], path


def test_awards_and_certifications_show_before_a_reveal_and_what_they_were_for_after(
    client,
):
    job = board(client)[0]
    name = ok(client.post("/demos/candidate"), 201)["name"]
    ok(client.post(f"/candidates/{name}/extract"))
    review = ok(client.get(f"/candidates/{name}/demo/review"))
    review["achievements"] = [
        {
            "kind": "award",
            "name": "Zebrafish Data Challenge, first prize",
            "issuer": "Synthetic Society",
            "received": "2020",
            "description": "Best tracker of 400 striped fish.",
        }
    ]
    ok(client.put(f"/candidates/{name}/review", json=review))
    ok(client.put(f"/candidates/{name}/connections/{job}"))
    ok(client.post(f"/jobs/{job}/match"))
    profile_id = ok(client.get(f"/candidates/{name}/profile"))["id"]

    [before] = card(client, job, profile_id)["achievements"]
    assert before["name"] == "Zebrafish Data Challenge, first prize"
    assert before["issuer"] == "Synthetic Society"
    assert before["description"] == ""
    assert "striped fish" not in json.dumps(ok(client.get(f"/jobs/{job}/shortlist")))

    ok(client.post(f"/jobs/{job}/candidates/{profile_id}/reveal"), 201)
    [award] = card(client, job, profile_id)["achievements"]
    assert award["name"] == "Zebrafish Data Challenge, first prize"
    assert award["issuer"] == "Synthetic Society"
    assert award["received_precision"] == "year"
    assert award["description"] == "Best tracker of 400 striped fish."


def test_personal_notes_reach_the_employer_only_once_revealed(client):
    job = board(client)[0]
    name = ok(client.post("/demos/candidate"), 201)["name"]
    ok(client.post(f"/candidates/{name}/extract"))
    review = ok(client.get(f"/candidates/{name}/demo/review"))
    review["personal_notes"] = [{"kind": "interest", "text": "I race pigeons."}]
    ok(client.put(f"/candidates/{name}/review", json=review))
    ok(client.put(f"/candidates/{name}/connections/{job}"))
    ok(client.post(f"/jobs/{job}/match"))
    profile_id = ok(client.get(f"/candidates/{name}/profile"))["id"]

    assert card(client, job, profile_id)["personal_notes"] == []
    assert "pigeons" not in json.dumps(ok(client.get(f"/jobs/{job}/shortlist")))
    assert "pigeons" not in json.dumps(ok(client.get(f"/jobs/{job}/overview")))

    ok(client.post(f"/jobs/{job}/candidates/{profile_id}/reveal"), 201)
    assert card(client, job, profile_id)["personal_notes"] == [
        {"kind": "interest", "text": "I race pigeons."}
    ]


def test_a_suggested_notes_quote_is_shown_only_to_the_candidate(client, repo):
    job = board(client)[0]
    name, profile_id = john_on(client, job)
    note = PersonalNote(text="I keep bees.", quotes=["Interests: zebrafinch breeding"])
    profile = repo.profile(name).model_copy(update={"personal_notes": [note]})
    repo.save_profile(name, profile, "reviewed")

    review = ok(client.get(f"/candidates/{name}/review"))
    assert review["personal_notes"][0]["evidence"] == [f"material: {note.quotes[0]}"]
    # The form's quotes are read-only; saving an edit keeps the note's own.
    review["personal_notes"][0] |= {"text": "I keep two hives.", "evidence": []}
    review["approve"] = True
    saved = ok(client.put(f"/candidates/{name}/review", json=review))
    assert saved["personal_notes"][0]["quotes"] == note.quotes

    ok(client.post(f"/jobs/{job}/match"))
    assert "zebrafinch" not in json.dumps(ok(client.get(f"/jobs/{job}/shortlist")))
    ok(client.post(f"/jobs/{job}/candidates/{profile_id}/reveal"), 201)
    assert card(client, job, profile_id)["personal_notes"] == [
        {"kind": "other", "text": "I keep two hives."}
    ]
    assert "zebrafinch" not in json.dumps(ok(client.get(f"/jobs/{job}/shortlist")))


# Messages after a reveal


def test_there_is_no_thread_before_a_reveal(client, repo):
    job = board(client)[0]
    name, profile_id = john_on(client, job)
    employer = f"/jobs/{job}/candidates/{profile_id}/messages"
    candidate = f"/candidates/{name}/messages/{job}"

    for url in (employer, candidate):
        assert client.get(url).status_code == 404
        assert client.post(f"{url}/read").status_code == 404
        response = client.post(url, json={"text": "Hello"})
        assert response.status_code == 409, url
        assert "reveal" in response.json()["detail"]
    assert ok(client.get(f"/candidates/{name}/messages")) == []
    assert repo.messages(name, job) == []
    assert card(client, job, profile_id)["progress"]["unread_messages"] == 0
    assert connection(client, name, job)["unread_messages"] == 0


def test_a_revealed_candidate_and_the_employer_write_to_each_other(client, repo):
    job = board(client)[0]
    name, profile_id = john_on(client, job)
    employer = f"/jobs/{job}/candidates/{profile_id}/messages"
    candidate = f"/candidates/{name}/messages/{job}"
    ok(client.post(f"/jobs/{job}/candidates/{profile_id}/reveal"), 201)

    # The reveal starts an empty thread, on both sides.
    assert ok(client.get(employer)) == {"messages": [], "unread": 0}
    assert ok(client.get(candidate)) == {"messages": [], "unread": 0}
    [listed] = ok(client.get(f"/candidates/{name}/messages"))
    listing = ok(client.get(f"/board/{job}"))
    assert listed["job"] == job and listed["messages"] == []
    assert (listed["company"], listed["title"]) == (
        listing["company"],
        listing["title"],
    )

    # The employer writes; the candidate has one unread, until they read it.
    sent = ok(client.post(employer, json={"text": "  Hi John, are you free?  "}), 201)
    assert sent["sender"] == "employer" and sent["text"] == "Hi John, are you free?"
    assert sent["read_at"] is None
    assert connection(client, name, job)["unread_messages"] == 1
    assert ok(client.get(candidate))["unread"] == 1
    assert ok(client.get(employer))["unread"] == 0  # Their own isn't unread.
    read = ok(client.post(f"{candidate}/read"))
    assert read["unread"] == 0 and read["messages"][0]["read_at"] is not None
    assert connection(client, name, job)["unread_messages"] == 0

    # The candidate answers; the employer sees it unread on the shortlist.
    ok(client.post(candidate, json={"text": "Yes, Tuesday works."}), 201)
    ok(client.post(candidate, json={"text": "Any time after ten."}), 201)
    assert card(client, job, profile_id)["progress"]["unread_messages"] == 2
    thread = ok(client.post(f"{employer}/read"))
    assert thread["unread"] == 0
    assert card(client, job, profile_id)["progress"]["unread_messages"] == 0
    # Oldest first, the same on both sides.
    texts = ["Hi John, are you free?", "Yes, Tuesday works.", "Any time after ten."]
    assert [m["text"] for m in thread["messages"]] == texts
    assert [m["sender"] for m in thread["messages"]] == [
        "employer",
        "candidate",
        "candidate",
    ]
    assert ok(client.get(candidate))["messages"] == thread["messages"]

    # The candidate's list is their export: every message, in full.
    [listed] = ok(client.get(f"/candidates/{name}/messages"))
    assert [m["text"] for m in listed["messages"]] == texts
    assert [m.text for m in repo.messages(name, job)] == texts


def move_to(repo, job: str, company: str) -> None:
    """Put a job in a company's account."""
    repo.save_job_settings(job, {**repo.job_settings(job), "employer": company})


def test_an_employer_lists_the_threads_of_all_their_jobs(client, repo):
    first, second, third = board(client)[:3]
    for job in (first, second):
        move_to(repo, job, "Nordlys A/S")
    move_to(repo, third, "Another ApS")
    name, profile_id = john_on(client, first, second, third)
    # A slash in the name, as in "A/S", and compared without case.
    url = "/employers/nordlys%20a%2Fs/messages"
    assert ok(client.get(url)) == []
    for job in (first, second, third):
        ok(client.post(f"/jobs/{job}/candidates/{profile_id}/reveal"), 201)

    # One empty thread per job of this company, the latest reveal first.
    threads = ok(client.get(url))
    assert [t["job"] for t in threads] == [second, first]
    assert threads[0] == {
        "job": second,
        "title": ok(client.get(f"/jobs/{second}"))["ad"]["title"],
        "profile_id": profile_id,
        "name": "John Doe",
        "revealed_at": threads[0]["revealed_at"],
        "found": False,
        "invitation_pending": False,
        "messages": [],
        "unread": 0,
    }

    # Unread first, even when another thread has a newer message.
    ok(client.post(f"/candidates/{name}/messages/{first}", json={"text": "Hi"}), 201)
    ok(
        client.post(
            f"/jobs/{second}/candidates/{profile_id}/messages", json={"text": "Hello"}
        ),
        201,
    )
    threads = ok(client.get(url))
    assert [(t["job"], t["unread"]) for t in threads] == [(first, 1), (second, 0)]
    # Once read, the newest message comes first.
    ok(client.post(f"/jobs/{first}/candidates/{profile_id}/messages/read"))
    assert [t["job"] for t in ok(client.get(url))] == [second, first]


def test_a_company_without_jobs_has_no_threads(client):
    assert ok(client.get("/employers/Nobody%20ApS/messages")) == []


def test_no_job_takes_the_messages_pages_name(client):
    response = client.post("/jobs", json={"name": "messages"})
    assert response.status_code == 409 and "reserved" in response.json()["detail"]


def test_messages_that_are_empty_or_too_long_are_refused(client):
    job = board(client)[0]
    name, profile_id = john_on(client, job)
    ok(client.post(f"/jobs/{job}/candidates/{profile_id}/reveal"), 201)
    url = f"/candidates/{name}/messages/{job}"
    assert client.post(url, json={"text": "   "}).status_code == 422
    assert client.post(url, json={"text": ""}).status_code == 422
    assert client.post(url, json={"text": "x" * 5_001}).status_code == 422
    ok(client.post(url, json={"text": "x" * 5_000}), 201)


def test_each_side_sees_only_its_own_threads(client, repo):
    jobs = board(client)
    first, second = jobs[0], jobs[1]
    name, profile_id = john_on(client, first, second)
    ok(client.post(f"/jobs/{first}/candidates/{profile_id}/reveal"), 201)
    ok(
        client.post(
            f"/jobs/{first}/candidates/{profile_id}/messages", json={"text": "For John"}
        ),
        201,
    )
    # Someone from the pool, revealed on the same job, gets their own thread.
    shortlist = ok(client.get(f"/jobs/{first}/shortlist"))
    other_id = next(
        c["profile_id"]
        for c in shortlist["candidates"]
        if c["profile_id"] != profile_id
    )
    ok(client.post(f"/jobs/{first}/candidates/{other_id}/reveal"), 201)
    other = repo.candidate_of(UUID(other_id))
    ok(
        client.post(
            f"/candidates/{other}/messages/{first}", json={"text": "From the pool"}
        ),
        201,
    )

    # The employer: one thread per candidate, each with only its own messages.
    johns = ok(client.get(f"/jobs/{first}/candidates/{profile_id}/messages"))
    others = ok(client.get(f"/jobs/{first}/candidates/{other_id}/messages"))
    assert [m["text"] for m in johns["messages"]] == ["For John"]
    assert [m["text"] for m in others["messages"]] == ["From the pool"]
    # The second job's employer hasn't revealed John: no thread there.
    assert (
        client.get(f"/jobs/{second}/candidates/{profile_id}/messages").status_code
        == 404
    )
    assert (
        client.post(
            f"/jobs/{second}/candidates/{profile_id}/messages", json={"text": "Hi"}
        ).status_code
        == 409
    )
    assert client.get(f"/candidates/{name}/messages/{second}").status_code == 404
    # A candidate who isn't on a job can't be reached through it.
    stranger = str(uuid4())
    assert (
        client.get(f"/jobs/{first}/candidates/{stranger}/messages").status_code == 404
    )

    # Each candidate lists only their own threads.
    [mine] = ok(client.get(f"/candidates/{name}/messages"))
    assert mine["job"] == first
    assert [m["text"] for m in mine["messages"]] == ["For John"]
    [theirs] = ok(client.get(f"/candidates/{other}/messages"))
    assert [m["text"] for m in theirs["messages"]] == ["From the pool"]
    assert ok(client.get(f"/candidates/{other}/messages/{first}"))["unread"] == 0
    assert client.get("/candidates/nobody/messages").status_code == 404


# The package


def test_progress_round_trips_with_files(repo, client):
    jobs = board(client)
    name, _ = john_on(client, jobs[0])
    assert repo.progress(name, jobs[0]) is None
    progress = Progress(candidate=name, job=jobs[0])
    assert progress.stage is Stage.CONNECTED
    repo.save_progress(progress.model_copy(update={"revealed_at": progress_time()}))
    repo.save_progress(
        repo.progress(name, jobs[0]).model_copy(
            update={"requested_at": progress_time(), "answer": "applied"}
        ),
        [("a.md", b"A"), ("b.pdf", b"BB")],
    )
    found = repo.progress(name, jobs[0])
    assert found.stage is Stage.APPLIED
    assert [(f.name, f.size) for f in found.files] == [("a.md", 1), ("b.pdf", 2)]
    assert repo.progresses(job=jobs[0]) == [found]
    assert repo.progresses(candidate=name) == [found]
    assert repo.application_file(name, jobs[0], found.files[1].id) == ("b.pdf", b"BB")
    assert repo.application_file(name, jobs[1], found.files[1].id) is None


def progress_time():
    from datetime import datetime

    return datetime(2026, 11, 27, 12, 0)


def test_messages_need_a_progress_row(repo, client):
    jobs = board(client)
    name, _ = john_on(client, jobs[0])
    with pytest.raises(ValueError, match="no thread"):
        repo.add_message(name, jobs[0], "employer", "Hi")
    repo.save_progress(
        Progress(candidate=name, job=jobs[0], revealed_at=progress_time())
    )
    sent = repo.add_message(name, jobs[0], "employer", "Hi")
    assert repo.unread_messages("employer") == {(name, jobs[0]): 1}
    assert repo.unread_messages("candidate") == {}
    assert repo.mark_read(name, jobs[0], "employer") == 1
    assert repo.unread_messages("employer", job=jobs[0], candidate=name) == {}
    assert repo.messages(name, jobs[0])[0].id == sent.id


# Filling a job


def test_filling_a_job_closes_it_and_tells_the_others(client, repo):
    job, other_job = board(client)[:2]
    name, john = john_on(client, job)
    ranking = ok(client.post(f"/jobs/{job}/match"))["candidates"]
    hire, declined = [c["profile_id"] for c in ranking if c["profile_id"] != john][:2]
    url = f"/jobs/{job}/candidates"
    ok(client.post(f"{url}/{hire}/reveal"), 201)
    ok(client.post(f"{url}/{john}/reveal"), 201)
    ok(client.post(f"{url}/{john}/request-application"), 201)
    ok(client.post(f"{url}/{declined}/decline"), 201)

    def fill(*ids):
        return client.post(f"/jobs/{job}/fill", json={"hired": list(ids)})

    # Refused, with nothing written: nobody, a stranger, or someone not revealed.
    assert fill().status_code == 422
    assert fill(str(uuid4())).status_code == 404
    assert fill(hire, declined).status_code == 409
    state = ok(client.get(f"/jobs/{job}/fill"))
    assert state["filled_at"] is None and len(state["candidates"]) == 2
    assert not any(c["hired"] for c in state["candidates"])
    assert connection(client, name, job)["filled_at"] is None

    state = ok(fill(hire, hire))
    assert state["filled_at"]
    assert [c["profile_id"] for c in state["candidates"] if c["hired"]] == [hire]
    summary = ok(client.get(f"/jobs/{job}"))
    assert summary["filled_at"] == state["filled_at"] and summary["hired"] == [hire]
    assert fill(hire).status_code == 409
    accounts = ok(client.get("/employers"))
    assert [name for a in accounts for name in a["filled"]] == [job]

    job_id = repo.job(job).id
    hires = repo.audit_log(job_id, AuditKind.HIRE)
    assert [str(e.profile_id) for e in hires] == [hire]
    assert [e.payload for e in repo.audit_log(job_id, AuditKind.FILL)] == [{"hired": 1}]

    # Off the board and searches, and nothing new happens on it.
    assert job not in [x["name"] for x in ok(client.get("/board"))["listings"]]
    assert ok(client.get(f"/board/{job}"))["filled_at"] == state["filled_at"]
    assert ok(client.get(f"/board/{other_job}"))["filled_at"] is None
    for response in (
        client.put(f"/candidates/{name}/connections/{job}"),
        client.post(f"{url}/{declined}/reveal"),
        client.post(f"{url}/{hire}/reveal"),
        client.post(f"{url}/{hire}/request-application"),
        client.post(f"{url}/{hire}/decline"),
        client.delete(f"{url}/{declined}/decline"),
        client.post(f"/candidates/{name}/applications/{job}/decline"),
        client.post(f"/candidates/{name}/applications/{job}", data={"letter": "Hi"}),
        client.post(f"/candidates/{name}/applications/{job}/cv-draft"),
    ):
        assert response.status_code == 409, response.text
    assert findable(repo, job) == {}
    # Messages still go both ways.
    ok(client.post(f"{url}/{hire}/messages", json={"text": "Welcome"}), 201)
    ok(client.post(f"/candidates/{name}/messages/{job}", json={"text": "Hi"}), 201)

    # The one hired sees it; everyone else sees the same, declined or not.
    def shown(profile_id: str) -> tuple:
        who = repo.candidate_of(UUID(profile_id))
        found = client.get(f"/candidates/{who}/jobs").json()["jobs"]
        outcome = next(j for j in found if j["job"] == job)
        return outcome["filled_at"], outcome["hired"], outcome["stage"]

    assert shown(hire)[:2] == (state["filled_at"], True)
    assert shown(declined) == (state["filled_at"], False, "connected")
    third = next(
        c["profile_id"]
        for c in ranking
        if c["profile_id"] not in (john, hire, declined)
    )
    assert shown(third) == shown(declined)
    mine = connection(client, name, job)
    assert (mine["filled_at"], mine["hired"]) == (state["filled_at"], False)


def test_a_filled_job_is_not_matched_or_edited(client, repo):
    job = board(client)[0]
    _, john = john_on(client, job)
    ok(client.post(f"/jobs/{job}/candidates/{john}/reveal"), 201)
    ad = ok(client.get(f"/jobs/{job}"))["ad"]
    rubric = ok(client.get(f"/jobs/{job}/rubric"))
    ok(client.post(f"/jobs/{job}/fill", json={"hired": [john]}))
    audit = repo.audit_log(repo.job(job).id)

    form = {
        "title": "Another title",
        "company": ad["company"],
        "hard_filters": rubric["hard_filters"],
        "criteria": [],
    }
    for response in (
        client.post(f"/jobs/{job}/match"),
        client.post(f"/jobs/{job}/match?scorer=llm"),
        client.put(f"/jobs/{job}/ad", json={**ad, "vacancies": 9}),
        client.post(f"/jobs/{job}/extract"),
        client.put(f"/jobs/{job}/rubric", json=form),
    ):
        assert response.status_code == 409, response.text
        assert "filled" in response.json()["detail"]
    assert ok(client.get(f"/jobs/{job}"))["ad"] == ad
    assert ok(client.get(f"/jobs/{job}/rubric")) == rubric
    assert repo.audit_log(repo.job(job).id) == audit
    # What was ranked can still be read.
    assert ok(client.get(f"/jobs/{job}/shortlist"))["candidates"]


def test_hiring_someone_found_in_a_search_tells_them(client, repo):
    job = board(client)[0]
    name, profile_id = john_on(client)
    ok(client.put(f"/candidates/{name}/discoverability", json={}))
    ok(client.post(f"/jobs/{job}/candidates/{profile_id}/reveal"), 201)
    state = ok(client.post(f"/jobs/{job}/fill", json={"hired": [profile_id]}))
    assert state["candidates"][0]["name"] == "John Doe"
    (invitation,) = ok(client.get(f"/candidates/{name}/invitations"))
    assert invitation["filled_at"] == state["filled_at"] and invitation["hired"]
    assert repo.progress(name, job).hired_at is not None


def test_the_made_up_candidates_of_a_demo_job_answer_when_played(client):
    job = ok(client.post("/demos/shortlist"), 201)["name"]
    ok(client.post(f"/jobs/{job}/match"))
    asked, written, untouched = [
        c["profile_id"]
        for c in ok(client.get(f"/jobs/{job}/shortlist"))["candidates"][:3]
    ]
    john, john_id = john_on(client, job)
    for profile_id in (asked, written, john_id):
        ok(client.post(f"/jobs/{job}/candidates/{profile_id}/reveal"), 201)
    for profile_id in (asked, john_id):
        ok(client.post(f"/jobs/{job}/candidates/{profile_id}/request-application"), 201)
    for profile_id in (asked, written, john_id):
        ok(
            client.post(
                f"/jobs/{job}/candidates/{profile_id}/messages", json={"text": "Hello!"}
            ),
            201,
        )

    # The pool candidate asked to apply applies, with a letter; both write back.
    assert ok(client.post(f"/demos/jobs/{job}/answers")) == {"applied": 1, "replied": 2}
    shortlist = {
        c["profile_id"]: c
        for c in ok(client.get(f"/jobs/{job}/shortlist"))["candidates"]
    }
    progress = shortlist[asked]["progress"]
    assert progress["stage"] == "applied"
    assert progress["letter"].startswith("Thank you for asking me to apply for")
    assert shortlist[asked]["contact"]["name"] in progress["letter"]
    assert shortlist[written]["progress"]["stage"] == "revealed"
    assert shortlist[untouched]["progress"]["stage"] == "connected"
    for profile_id in (asked, written):
        thread = ok(client.get(f"/jobs/{job}/candidates/{profile_id}/messages"))
        assert [m["sender"] for m in thread["messages"]] == ["employer", "candidate"]

    # A real candidate, even a demo one, answers only for themselves.
    assert connection(client, john, job)["progress"]["answer"] is None
    john_thread = ok(client.get(f"/jobs/{job}/candidates/{john_id}/messages"))
    assert [m["sender"] for m in john_thread["messages"]] == ["employer"]

    # Played again, nobody answers twice.
    assert ok(client.post(f"/demos/jobs/{job}/answers")) == {"applied": 0, "replied": 0}


def test_the_made_up_candidates_answer_no_more_once_the_job_is_filled(client):
    job = ok(client.post("/demos/shortlist"), 201)["name"]
    ok(client.post(f"/jobs/{job}/match"))
    profile_id = ok(client.get(f"/jobs/{job}/shortlist"))["candidates"][0]["profile_id"]
    ok(client.post(f"/jobs/{job}/candidates/{profile_id}/reveal"), 201)
    message = {"text": "Hello!"}
    ok(client.post(f"/jobs/{job}/candidates/{profile_id}/messages", json=message), 201)
    ok(client.post(f"/jobs/{job}/fill", json={"hired": [profile_id]}))

    response = client.post(f"/demos/jobs/{job}/answers")
    assert response.status_code == 409
    assert "filled" in response.json()["detail"]
    thread = ok(client.get(f"/jobs/{job}/candidates/{profile_id}/messages"))
    assert [m["sender"] for m in thread["messages"]] == ["employer"]


def test_only_a_demo_jobs_candidates_answer_by_themselves(client):
    ad = "# Analyst\n\nWe hire an analyst."
    job = ok(client.post("/jobs", json={"name": "analyst", "ad": ad}), 201)["name"]
    response = client.post(f"/demos/jobs/{job}/answers")
    assert response.status_code == 409
    assert "demo" in response.json()["detail"]
