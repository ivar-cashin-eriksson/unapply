"""Tests for finding candidates who let employers find them, and inviting them.

Everything runs on the demo jobs and John Doe's demo candidate with the baseline
scorer: no model is called.
"""

# The fixtures imported from test_hiring are used by name.
# ruff: noqa: F811
import json
from uuid import uuid4

import pytest
from test_hiring import app, board, client, john_on, no_client, ok, repo  # noqa: F401

from unapply.jobs.board import count, find_listing
from unapply.jobs.discovery import DiscoveryCriteria, fits
from unapply.matching.audit import AuditKind
from unapply.schemas import WorkMode

JOB = "board-fjord-grocery"


def john(client) -> tuple[str, str]:
    """John's approved demo profile, not connected anywhere, and the demo board."""
    board(client)
    return john_on(client)


def turn_on(client, name: str, **criteria) -> dict:
    return ok(client.put(f"/candidates/{name}/discoverability", json=criteria))


def search(client, job: str = JOB, **params) -> dict:
    return ok(client.get(f"/jobs/{job}/search", params=params))


def found_ids(results: dict) -> list[str]:
    return [c["profile_id"] for c in results["candidates"]]


@pytest.mark.parametrize(
    ("criteria", "settings", "expected"),
    [
        ({}, {}, True),
        ({"seniorities": ["senior"]}, {}, True),
        ({"seniorities": ["junior"]}, {}, False),
        ({"locations": ["Copenhagen"]}, {}, True),
        ({"locations": ["Tokyo"]}, {}, False),
        ({"work_modes": [WorkMode.HYBRID]}, {}, True),
        ({"skills": ["python"]}, {}, True),
        ({"skills": ["cobol"]}, {}, False),
        ({"title_words": ["SCIENTIST"]}, {}, True),
        ({"title_words": ["nurse"]}, {}, False),
        ({"salary_min": 900_000}, {}, True),
        ({"salary_min": 900_000}, {"salary_max": 800_000}, False),
        ({"salary_min": 700_000}, {"salary_max": 800_000}, True),
        (
            {"salary_min": 900_000, "salary_currency": "DKK"},
            {"salary_max": 90_000, "salary_currency": "EUR"},
            True,
        ),
    ],
)
def test_each_criterion_narrows_which_jobs_find_a_candidate(
    client, repo, criteria, settings, expected
):
    board(client)
    listing = find_listing(repo, JOB)
    assert fits(DiscoveryCriteria(**criteria), listing, settings) is expected


def test_only_those_who_turn_it_on_are_found(client, repo):
    name, profile_id = john(client)
    assert not ok(client.get(f"/candidates/{name}/discoverability"))["on"]
    assert found_ids(search(client)) == []

    assert turn_on(client, name)["on"]
    assert found_ids(search(client)) == [profile_id]

    off = ok(client.delete(f"/candidates/{name}/discoverability"))
    assert not off["on"] and off["disabled_at"]
    assert found_ids(search(client)) == []


def test_an_unapproved_or_connected_candidate_is_not_found(client):
    board(client)
    new = ok(client.post("/demos/candidate"), 201)["name"]
    ok(client.put(f"/candidates/{new}/discoverability", json={}), 409)
    name, _ = john_on(client)
    turn_on(client, name)
    ok(client.put(f"/candidates/{name}/connections/{JOB}"))
    assert found_ids(search(client)) == []


def test_withdrawing_from_a_job_keeps_its_search_from_finding_them(client):
    name, profile_id = john(client)
    turn_on(client, name)
    ok(client.put(f"/candidates/{name}/connections/{JOB}"))
    ok(client.delete(f"/candidates/{name}/connections/{JOB}"), 204)
    assert found_ids(search(client)) == []
    ok(client.post(f"/jobs/{JOB}/candidates/{profile_id}/reveal"), 404)


def test_a_search_shows_nothing_identifying(client):
    name, _ = john(client)
    turn_on(client, name)
    results = search(client)
    (card,) = results["candidates"]
    assert card["contact"] is None
    assert card["evidence"] == []
    assert card["achievements"] == [] and card["personal_notes"] == []
    assert all(e["summary"] == "" for e in card["experiences"])
    text = json.dumps(results)
    assert "John" not in text and "example.com" not in text and name not in text


def test_the_employer_filters_what_is_found(client):
    name, profile_id = john(client)
    turn_on(client, name, work_modes=["hybrid"])
    assert found_ids(search(client, skill="python")) == [profile_id]
    assert found_ids(search(client, skill="python", min_level=1)) == [profile_id]
    assert found_ids(search(client, skill="cobol")) == []
    assert found_ids(search(client, q="python")) == [profile_id]
    assert found_ids(search(client, q="john")) == []
    assert found_ids(search(client, work_mode="remote")) == []


def test_ranking_what_is_found_stores_it_apart_from_the_shortlist(client, repo):
    name, profile_id = john(client)
    turn_on(client, name)
    results = ok(client.post(f"/jobs/{JOB}/search/rank"))
    (card,) = results["candidates"]
    assert card["rank"] == 1 and card["total"] > 0
    shortlist = ok(client.get(f"/jobs/{JOB}/shortlist"))
    assert profile_id not in [c["profile_id"] for c in shortlist["candidates"]]
    entries = repo.audit_log(repo.job(JOB).id)
    assert any(e.payload.get("pool") == "findable" for e in entries)


def test_reveal_invite_reply_and_connect(client, repo):
    name, profile_id = john(client)
    turn_on(client, name)
    url = f"/jobs/{JOB}/candidates/{profile_id}"
    ok(client.get(f"{url}/messages"), 404)

    assert ok(client.post(f"{url}/reveal"), 201)["stage"] == "revealed"
    progress = repo.progress(name, JOB)
    assert progress.source == "search" and progress.charge is not None
    assert any(e.kind == AuditKind.REVEAL for e in repo.audit_log(repo.job(JOB).id))
    # A found reveal is counted apart: not revealed, and not connected.
    counts = count(repo, JOB)
    assert (counts.found, counts.revealed) == (1, 0)
    # Requesting an application and declining need the connection.
    ok(client.post(f"{url}/request-application"), 404)
    ok(client.post(f"{url}/decline"), 404)

    # Turning it off keeps the reveal and the thread.
    ok(client.delete(f"/candidates/{name}/discoverability"))
    results = search(client)
    assert results["candidates"] == [] and results["reveals_used"] == 1
    assert results["revealed"][0]["contact"]["name"] == "John Doe"
    ok(client.post(f"{url}/reveal"))

    (invitation,) = ok(client.get(f"/candidates/{name}/invitations"))
    assert invitation["invited_at"] is None
    ok(client.post(f"{url}/messages", json={"text": "Join us?"}), 201)
    ok(client.post(f"/candidates/{name}/messages/{JOB}", json={"text": "Hm"}), 201)
    (invitation,) = ok(client.get(f"/candidates/{name}/invitations"))
    assert invitation["invited_at"] and invitation["unread_messages"] == 1
    assert ok(client.get(f"/candidates/{name}/connections")) == []

    connection = ok(client.put(f"/candidates/{name}/connections/{JOB}"))
    assert connection["stage"] == "revealed"
    after = repo.progress(name, JOB)
    assert after.invitation_answer == "connected"
    # Once they accept, they join the connected funnel.
    counts = count(repo, JOB)
    assert (counts.found, counts.revealed) == (0, 1)
    assert (after.revealed_at, after.charge) == (progress.revealed_at, progress.charge)
    ok(client.delete(f"/candidates/{name}/connections/{JOB}"), 409)
    ok(client.post(f"/candidates/{name}/invitations/{JOB}/decline"), 409)
    assert search(client)["revealed"] == []
    ok(client.post(f"/jobs/{JOB}/match"))
    shortlist = ok(client.get(f"/jobs/{JOB}/shortlist"))
    card = next(c for c in shortlist["candidates"] if c["profile_id"] == profile_id)
    assert card["progress"]["stage"] == "revealed" and card["contact"]


def test_a_found_candidates_thread_is_listed_with_the_invitation(client):
    name, profile_id = john(client)
    turn_on(client, name)
    ok(client.post(f"/jobs/{JOB}/candidates/{profile_id}/reveal"), 201)
    company = ok(client.get(f"/jobs/{JOB}"))["employer"]
    url = f"/employers/{company}/messages"
    (thread,) = ok(client.get(url))
    assert thread["profile_id"] == profile_id
    assert thread["found"] and thread["invitation_pending"]
    ok(
        client.post(
            f"/jobs/{JOB}/candidates/{profile_id}/messages", json={"text": "Join us?"}
        ),
        201,
    )
    (thread,) = ok(client.get(url))
    assert thread["found"] and not thread["invitation_pending"]
    # Connected, they are on the shortlist like anyone else.
    ok(client.put(f"/candidates/{name}/connections/{JOB}"))
    (thread,) = ok(client.get(url))
    assert not thread["found"]


def test_declining_an_invitation_keeps_the_thread(client):
    name, profile_id = john(client)
    turn_on(client, name)
    ok(client.post(f"/candidates/{name}/invitations/{JOB}/decline"), 409)
    ok(client.post(f"/jobs/{JOB}/candidates/{profile_id}/reveal"), 201)
    url = f"/candidates/{name}/invitations/{JOB}/decline"
    assert ok(client.post(url))["answer"] == "declined"
    assert ok(client.post(url))["answer"] == "declined"
    ok(client.post(f"/candidates/{name}/messages/{JOB}", json={"text": "No"}), 201)
    assert search(client)["revealed"][0]["invitation_answer"] == "declined"


def test_only_findable_candidates_can_be_revealed(client, repo):
    name, profile_id = john(client)
    ok(client.post(f"/jobs/{JOB}/candidates/{profile_id}/reveal"), 404)
    ok(client.post(f"/jobs/{JOB}/candidates/{uuid4()}/reveal"), 404)
    turn_on(client, name, seniorities=["junior"])
    ok(client.post(f"/jobs/{JOB}/candidates/{profile_id}/reveal"), 404)


def test_found_reveals_count_against_the_quota(client, repo):
    name, profile_id = john(client)
    turn_on(client, name)
    job = repo.job(JOB)
    repo.save_job(JOB, job.model_copy(update={"reveal_quota": 1}), "quota")
    ok(client.post(f"/jobs/{JOB}/match"))
    other = ok(client.get(f"/jobs/{JOB}/shortlist"))["candidates"][0]["profile_id"]
    ok(client.post(f"/jobs/{JOB}/candidates/{other}/reveal"), 201)
    ok(client.post(f"/jobs/{JOB}/candidates/{profile_id}/reveal"), 409)


def test_a_job_keeps_the_salary_it_states(client):
    ok(client.post("/jobs", json={"name": "paid", "ad": "An ad"}), 201)
    body = {"ad": "An ad", "salary_max": 800_000, "salary_currency": "DKK"}
    saved = ok(client.put("/jobs/paid/ad", json=body))["ad"]
    assert saved["salary_max"] == 800_000 and saved["salary_currency"] == "DKK"
