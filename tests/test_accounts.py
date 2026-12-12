"""Registering and signing in: make-believe accounts that are John Doe demos."""

import anthropic
import pytest
from fastapi.testclient import TestClient

from unapply.api.app import create_app
from unapply.db.engine import database_url, init_db
from unapply.db.repository import Repository


@pytest.fixture(autouse=True)
def no_client(monkeypatch):
    def refuse(*args, **kwargs):
        raise AssertionError("the API created an Anthropic client")

    monkeypatch.setattr(anthropic, "Anthropic", refuse)


@pytest.fixture
def client(tmp_path):
    init_db()
    repo = Repository.from_url(database_url())
    yield TestClient(create_app(repo=repo, uploads=tmp_path / "uploads"))
    repo.engine.dispose()


def register(client, name="alex", email="alex@example.com"):
    return client.post("/accounts/candidates", json={"name": name, "email": email})


def test_registering_creates_a_demo_candidate_with_johns_material(client):
    r = register(client)
    assert r.status_code == 201, r.text
    assert r.json()["name"] == "alex"
    files = client.get("/candidates/alex/material").json()
    assert {f["name"] for f in files} == {"cv.md", "notes.md"}
    # John's material is fixed, so the recorded answers fit it.
    assert client.post("/candidates/alex/material", files=[]).status_code != 201


def test_a_registered_candidate_builds_a_profile_without_paid_calls(client):
    register(client)
    r = client.post("/candidates/alex/extract")
    assert r.status_code == 200, r.text
    assert client.get("/candidates/alex").json()["has_profile"]


def test_signing_in_finds_the_candidate_by_email_in_any_case(client):
    register(client)
    r = client.post("/accounts/sign-in", json={"email": " Alex@Example.com "})
    assert r.status_code == 200, r.text
    assert r.json() == {"name": "alex"}


def test_signing_in_with_an_unknown_email_is_refused(client):
    r = client.post("/accounts/sign-in", json={"email": "nobody@example.com"})
    assert r.status_code == 404


@pytest.mark.parametrize(
    ("name", "email"),
    [("alex", "other@example.com"), ("other", "ALEX@example.com")],
)
def test_a_taken_username_or_email_is_refused(client, name, email):
    register(client)
    assert register(client, name, email).status_code == 409


@pytest.mark.parametrize(
    ("name", "email"), [("Alex Smith", "alex@example.com"), ("alex", "not-an-email")]
)
def test_an_invalid_username_or_email_is_refused(client, name, email):
    assert register(client, name, email).status_code == 422


def register_employer(
    client, company="Acme ApS", name="Robin Berg", email="robin@acme.example"
):
    return client.post(
        "/accounts/employers",
        json={"company": company, "name": name, "email": email},
    )


def test_an_employer_registers_their_company_and_signs_in_by_email(client):
    r = register_employer(client, company="  Acme   ApS ")
    assert r.status_code == 201, r.text
    assert r.json()["company"] == "Acme ApS"
    r = client.post(
        "/accounts/employers/sign-in", json={"email": " ROBIN@acme.example"}
    )
    assert r.status_code == 200, r.text
    assert (r.json()["company"], r.json()["name"]) == ("Acme ApS", "Robin Berg")


def test_signing_in_an_unknown_employer_is_refused(client):
    r = client.post("/accounts/employers/sign-in", json={"email": "nobody@example.com"})
    assert r.status_code == 404


@pytest.mark.parametrize(
    ("company", "email"),
    [("acme  aps", "sam@acme.example"), ("Other ApS", "Robin@Acme.example")],
)
def test_a_registered_company_or_employer_email_is_refused(client, company, email):
    register_employer(client)
    assert register_employer(client, company, "Sam", email).status_code == 409


@pytest.mark.parametrize(
    ("company", "name", "email"),
    [("", "Robin", "robin@acme.example"), ("Acme", "", "robin@acme.example")],
)
def test_an_employer_needs_a_company_a_name_and_an_email(client, company, name, email):
    assert register_employer(client, company, name, email).status_code == 422


def test_a_candidate_can_register_a_company_with_the_same_email(client):
    register(client)
    assert register_employer(client, email="alex@example.com").status_code == 201


def test_an_employer_account_can_be_read_and_changed(client):
    register_employer(client)
    assert client.get("/accounts/employers/acme aps").json()["name"] == "Robin Berg"
    r = client.put(
        "/accounts/employers/Acme ApS",
        json={"name": "Robin B.", "email": "rb@acme.example"},
    )
    assert r.status_code == 200, r.text
    r = client.post("/accounts/employers/sign-in", json={"email": "rb@acme.example"})
    assert r.json()["name"] == "Robin B."
    assert client.get("/accounts/employers/Nobody ApS").status_code == 404


def test_changing_to_another_employers_email_is_refused(client):
    register_employer(client)
    register_employer(client, "Other ApS", "Sam", "sam@other.example")
    r = client.put(
        "/accounts/employers/Acme ApS",
        json={"name": "Robin", "email": "sam@other.example"},
    )
    assert r.status_code == 409


def test_registering_a_company_with_jobs_keeps_them(client):
    job = client.post("/demos/job", params={"employer": "Acme ApS"}).json()["name"]
    register_employer(client)
    assert client.get("/jobs", params={"employer": "acme aps"}).json() == [job]


def pool_candidates():
    # The API doesn't list them: their profiles are fixtures, not journeys.
    repo = Repository.from_url(database_url())
    try:
        return [n for n in repo.candidate_names() if repo.settings(n).get("pool")]
    finally:
        repo.engine.dispose()


def test_the_demo_job_brings_the_demo_candidates_when_asked(client):
    client.post("/demos/job")
    assert pool_candidates() == []
    client.post("/demos/job", params={"pool": True})
    client.post("/demos/job", params={"pool": True})
    assert len(pool_candidates()) == 12
