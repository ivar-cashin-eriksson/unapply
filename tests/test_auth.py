"""Tests for accounts: passwords, sessions, and the guard on every route."""

from __future__ import annotations

import re
from datetime import datetime, timedelta
from uuid import uuid4

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from unapply.api import create_app
from unapply.api.access import COOKIES, INSECURE_COOKIES, PUBLIC
from unapply.auth import (
    MIN_PASSWORD,
    check_password,
    hash_password,
    new_token,
    token_hash,
    verify_password,
)
from unapply.db.engine import init_db
from unapply.db.repository import Repository

PASSWORD = "correct horse battery"


@pytest.fixture
def repo(tmp_path) -> Repository:
    url = f"sqlite:///{(tmp_path / 'auth.db').as_posix()}"
    init_db(url)
    repo = Repository.from_url(url)
    yield repo
    repo.engine.dispose()


@pytest.fixture
def app(repo, tmp_path, monkeypatch) -> FastAPI:
    monkeypatch.delenv(INSECURE_COOKIES, raising=False)
    return create_app(repo, uploads=tmp_path / "uploads", internal_routes=True)


def browser(app: FastAPI) -> TestClient:
    # HTTPS, as the session cookies are Secure.
    return TestClient(app, base_url="https://testserver")


def sign_up(client: TestClient, side: str, email: str, name: str):
    key = "candidate_name" if side == "candidate" else "company"
    return client.post(
        "/auth/signup",
        json={"side": side, "email": email, "password": PASSWORD, key: name},
    )


def candidate(app: FastAPI, name: str) -> TestClient:
    client = browser(app)
    assert sign_up(client, "candidate", f"{name}@example.com", name).status_code == 201
    return client


def employer(app: FastAPI, company: str) -> TestClient:
    client = browser(app)
    email = f"hr@{company.split()[0].lower()}.example"
    assert sign_up(client, "employer", email, company).status_code == 201
    return client


def me(client: TestClient) -> dict:
    return client.get("/auth/me").json()


def test_passwords_are_hashed_and_checked():
    hashed = hash_password(PASSWORD)
    assert hashed.startswith("$argon2") and PASSWORD not in hashed
    assert verify_password(hashed, PASSWORD)
    assert not verify_password(hashed, "something else")
    assert not verify_password(None, PASSWORD)
    assert not verify_password("not a hash", PASSWORD)
    with pytest.raises(ValueError, match="at least"):
        check_password("x" * (MIN_PASSWORD - 1))
    check_password("x" * MIN_PASSWORD)


def test_sign_up_out_and_in_again(app, repo):
    client = candidate(app, "alice")
    assert repo.candidate_names() == ["alice"]
    account = {
        "side": "candidate",
        "email": "alice@example.com",
        "name": "alice",
        "demo": False,
    }
    assert me(client) == {"candidate": account, "employer": None}
    token = client.cookies[COOKIES["candidate"]]

    assert client.post("/auth/logout?side=candidate").status_code == 204
    assert me(client) == {"candidate": None, "employer": None}
    # The session itself is gone, not only the cookie.
    assert repo.session_user(token_hash(token)) is None

    response = client.post(
        "/auth/login", json={"email": " Alice@Example.com ", "password": PASSWORD}
    )
    assert response.json() == account
    assert client.get("/candidates/alice").is_success


def test_one_session_per_side(app):
    client = candidate(app, "alice")
    sign_up(client, "employer", "hr@acme.example", "Acme")
    both = me(client)
    assert both["candidate"]["name"] == "alice"
    assert both["employer"]["name"] == "Acme"
    client.post("/auth/logout?side=employer")
    assert me(client)["candidate"]["name"] == "alice"


def test_the_cookie_is_hidden_from_scripts_and_other_sites(app, monkeypatch):
    header = sign_up(browser(app), "candidate", "a@example.com", "a").headers[
        "set-cookie"
    ]
    for flag in ("HttpOnly", "Secure", "SameSite=lax", "Path=/", "Max-Age=2592000"):
        assert flag in header
    monkeypatch.setenv(INSECURE_COOKIES, "1")
    header = sign_up(browser(app), "candidate", "b@example.com", "b").headers[
        "set-cookie"
    ]
    assert "Secure" not in header


def test_wrong_password_and_unknown_email_look_the_same(app):
    candidate(app, "alice")
    client = browser(app)
    wrong = client.post(
        "/auth/login", json={"email": "alice@example.com", "password": "nope"}
    )
    unknown = client.post(
        "/auth/login", json={"email": "nobody@example.com", "password": PASSWORD}
    )
    assert wrong.status_code == unknown.status_code == 401
    assert wrong.json() == unknown.json()
    assert "set-cookie" not in wrong.headers


def test_sign_up_refusals(app, repo):
    candidate(app, "alice")
    employer(app, "Acme ApS")
    repo.create_job("old", company="Old Co")
    client = browser(app)
    assert sign_up(client, "candidate", "alice@example.com", "al").status_code == 409
    assert sign_up(client, "candidate", "x@example.com", "alice").status_code == 409
    assert sign_up(client, "candidate", "x@example.com", "No Good").status_code == 409
    # Nobody gets a company's account or jobs by typing its name.
    assert sign_up(client, "employer", "x@example.com", " acme  aps").status_code == 409
    assert sign_up(client, "employer", "x@example.com", "old co").status_code == 409
    assert sign_up(client, "employer", "x@example.com", "  ").status_code == 422
    assert sign_up(client, "employer", "not-an-email", "New").status_code == 422
    short = client.post(
        "/auth/signup",
        json={
            "side": "candidate",
            "email": "x@example.com",
            "password": "short",
            "candidate_name": "x",
        },
    )
    assert short.status_code == 422
    assert repo.candidate_names() == ["alice"]


def test_expired_sessions_are_refused(app, repo):
    candidate(app, "alice")
    user = repo.user_by_email("alice@example.com")
    token = new_token()
    repo.create_session(
        user.id, token_hash(token), datetime.now() - timedelta(seconds=1)
    )
    client = browser(app)
    client.cookies.set(COOKIES["candidate"], token)
    assert client.get("/candidates/alice").status_code == 401


def test_a_session_only_works_on_its_own_side(app):
    token = candidate(app, "alice").cookies[COOKIES["candidate"]]
    client = browser(app)
    client.cookies.set(COOKIES["employer"], token)
    assert client.get("/jobs").status_code == 401


def routes(app: FastAPI) -> list[tuple[str, str]]:
    return [
        (method.upper(), path)
        for path, operations in app.openapi()["paths"].items()
        for method in operations
    ]


def public(path: str) -> bool:
    return path in {p.replace(":path", "") for p in PUBLIC}


def fill(path: str) -> str:
    values = {
        "name": "analyst" if path.startswith("/jobs") else "alice",
        "job": "analyst",
        "company": "Acme",
        "profile_id": str(uuid4()),
        "file_id": "1",
        "version": "1",
    }
    # Any other parameter is only read once the guard has let the request through.
    return re.sub(r"\{(\w+)\}", lambda m: values.get(m[1], "1"), path)


def test_every_route_is_guarded(app):
    # A new route is refused until it is public or belongs to a side.
    alice, bob = candidate(app, "alice"), candidate(app, "bob")
    acme, beta = employer(app, "Acme"), employer(app, "Beta")
    created = acme.post("/jobs", json={"name": "analyst", "ad": "Analyst wanted."})
    assert created.status_code == 201
    nobody = browser(app)
    found = routes(app)
    assert {p.replace(":path", "") for p in PUBLIC} <= {p for _, p in found}
    assert len(found) > 60

    for method, path in found:
        if public(path):
            continue
        url = fill(path)
        status = nobody.request(method, url).status_code
        assert status == 401, f"{method} {path} without a session: {status}"
        if path in ("/jobs", "/employers"):
            continue  # Any employer may call these; they show only its own.
        theirs = path.startswith(("/candidates", "/internal/candidates"))
        other = bob if theirs else beta
        status = other.request(method, url).status_code
        assert status == 403, f"{method} {path} with another account: {status}"
        # A session of the other side is no session here.
        wrong_side = acme if theirs else alice
        assert wrong_side.request(method, url).status_code == 401, f"{method} {path}"


def test_accounts_see_only_their_own(app):
    alice = candidate(app, "alice")
    acme, beta = employer(app, "Acme"), employer(app, "Beta")
    # The job belongs to the account's company, whatever the request says.
    job = acme.post(
        "/jobs", json={"name": "analyst", "ad": "An ad.", "employer": "Beta"}
    )
    assert job.json()["employer"] == "Acme"
    assert acme.get("/jobs").json() == ["analyst"]
    assert beta.get("/jobs?employer=Acme").json() == []
    assert [e["name"] for e in acme.get("/employers").json()] == ["Acme"]
    assert beta.get("/employers").json() == []
    assert acme.get("/jobs/analyst").is_success
    assert acme.get("/employers/acme/messages").is_success
    assert acme.get("/jobs/missing").status_code == 404
    assert alice.get("/candidates/alice").is_success
    # No one lists the candidates, or adds one besides signing up.
    assert alice.get("/candidates").status_code == 403
    assert alice.post("/candidates", json={"name": "eve"}).status_code == 403
    # Marked, so the web app doesn't take it for a refused paid call.
    assert beta.get("/jobs/analyst").headers["x-unapply-refusal"] == "account"
    # The board is open to anyone.
    assert browser(app).get("/board").is_success


def test_the_candidate_demo_signs_in(app):
    client = browser(app)
    name = client.post("/demos/candidate").json()["name"]
    assert me(client)["candidate"] == {
        "side": "candidate",
        "email": None,
        "name": name,
        "demo": True,
    }
    assert client.get(f"/candidates/{name}").is_success
    assert browser(app).get(f"/candidates/{name}").status_code == 401


@pytest.mark.parametrize("route", ["/demos/job", "/demos/shortlist"])
def test_the_employer_demos_sign_in(app, route):
    client = browser(app)
    created = client.post(f"{route}?employer=Someone")
    assert created.status_code == 201
    account = me(client)["employer"]
    assert (account["name"], account["demo"]) == ("Fjord Grocery ApS", True)
    assert client.get(f"/jobs/{created.json()['name']}").is_success
    # Another visitor gets the same demo company, not a second account.
    again = browser(app)
    again.post(route)
    assert me(again)["employer"] == account


def test_a_demo_job_joins_the_signed_in_company(app):
    acme = employer(app, "Acme")
    name = acme.post("/demos/shortlist").json()["name"]
    assert me(acme)["employer"]["name"] == "Acme"
    assert acme.get(f"/jobs/{name}").json()["employer"] == "Acme"


def test_a_demo_never_opens_a_real_company(app):
    real = employer(app, "Fjord Grocery ApS")
    real.post("/jobs", json={"name": "secret", "ad": "An ad."})
    demo = browser(app)
    demo.post("/demos/job")
    assert me(demo)["employer"]["name"] == "Fjord Grocery ApS (demo)"
    assert demo.get("/jobs/secret").status_code == 403
    refused = demo.post("/demos/sign-in", json={"company": "Fjord Grocery ApS"})
    assert refused.status_code == 403


def test_a_demo_company_has_only_demos(app):
    demo = browser(app)
    job = demo.post("/demos/shortlist").json()["name"]
    assert demo.post("/jobs", json={"name": "mine", "ad": "x"}).status_code == 403
    # Nor can a demo account be signed up over.
    taken = sign_up(browser(app), "employer", "x@example.com", "Fjord Grocery ApS")
    assert taken.status_code == 409

    demo.post(f"/jobs/{job}/match")
    ranked = demo.get(f"/jobs/{job}/ranking").json()["candidates"]
    pool_profile = ranked[0]["profile_id"]
    assert demo.post(f"/jobs/{job}/candidates/{pool_profile}/reveal").is_success


def test_a_demo_company_cannot_reveal_a_real_candidate(app, repo, monkeypatch):
    demo = browser(app)
    job = demo.post("/demos/shortlist").json()["name"]
    candidate(app, "alice")
    monkeypatch.setattr(Repository, "candidate_of", lambda self, _id: "alice")
    refused = demo.post(f"/jobs/{job}/candidates/{uuid4()}/reveal")
    assert refused.status_code == 403
    assert "demo candidates" in refused.json()["detail"]


def test_signing_in_to_demo_accounts(app):
    client = browser(app)
    client.post("/demos/board")
    companies = client.get("/demos/companies").json()
    assert "Fjord Grocery ApS" in companies and len(companies) > 1
    signed = client.post("/demos/sign-in", json={"company": companies[-1]})
    assert signed.json()["demo"] is True
    assert client.get("/jobs").json()

    pool = client.post("/demos/sign-in", json={"candidate": "pool-jonas-friis"})
    assert pool.json()["name"] == "pool-jonas-friis"
    assert client.get("/candidates/pool-jonas-friis").is_success

    candidate(app, "alice")
    john = browser(app).post("/demos/candidate").json()["name"]
    for refused in ("alice", john, "nobody"):
        response = client.post("/demos/sign-in", json={"candidate": refused})
        assert response.status_code == 403, refused
    assert client.post("/demos/sign-in", json={"company": "No"}).status_code == 403
    assert client.post("/demos/sign-in", json={}).status_code == 422
