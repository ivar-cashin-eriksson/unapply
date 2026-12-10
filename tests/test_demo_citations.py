"""John Doe's recordings still cite the quotes they were written to cite.

A recording cites evidence by position ("E30"): the n-th item of the profile's
evidence list. Changing John's material, review or interview answers shifts the
positions, and a shifted id usually still resolves, so a demo would show the wrong
quote as support without any other test noticing. This test pins, for every id each
recording cites, the quote it points to, in `tests/fixtures/john_doe/cited_quotes.json`.

After a deliberate change, check the new quotes and regenerate the file with
`UNAPPLY_UPDATE_CITED=1 uv run pytest tests/test_demo_citations.py`.
"""

from __future__ import annotations

import json
import os
import re
from pathlib import Path
from typing import Any

import pytest

from unapply.app import demo, forms
from unapply.estimation.claims import claim_support
from unapply.estimation.skills import estimate_skills, skills_without_estimate
from unapply.ingest.documents import load_path
from unapply.ingest.extract import extract_profile
from unapply.interview.questions import select_topics, write_questions
from unapply.interview.sheet import apply_interview_sheet
from unapply.llm import ReplayLLM
from unapply.review import apply_review_sheet
from unapply.schemas import Profile

FIXTURES = Path(__file__).parent / "fixtures"
JOHN = FIXTURES / "john_doe"
FJORD = FIXTURES / "jobs" / "fjord_grocery"
EXPECTED = JOHN / "cited_quotes.json"

# Each recording, and the profile whose evidence list its ids index into.
RECORDINGS = {
    "john_doe/estimation.json": ("reviewed", JOHN / "estimation.json"),
    "john_doe/estimation_after_interview.json": (
        "interviewed",
        JOHN / "estimation_after_interview.json",
    ),
    "john_doe/cv_fjord_grocery.json": ("reestimated", JOHN / "cv_fjord_grocery.json"),
    "john_doe/cv_lynfjord_power.json": ("reestimated", JOHN / "cv_lynfjord_power.json"),
    "jobs/fjord_grocery/match_john_doe.json": (
        "reestimated",
        FJORD / "match_john_doe.json",
    ),
}
LABEL = re.compile(r"E\d+")


def _estimated(profile: Profile, recording: str) -> Profile:
    result = estimate_skills(
        profile, ReplayLLM(JOHN / recording), skills_without_estimate(profile)
    )
    return result.profile.model_copy(
        update={"claim_support": claim_support(result.profile)}
    )


@pytest.fixture(scope="module")
def profiles() -> dict[str, Profile]:
    """John's profile along his demo path, from his recordings."""
    draft = extract_profile(
        load_path(JOHN / "material"), ReplayLLM(JOHN / "extraction.json")
    ).profile
    reviewed = apply_review_sheet(draft, demo.john_review_sheet(draft))
    estimated = _estimated(reviewed, "estimation.json")
    questions = write_questions(
        estimated, select_topics(estimated), ReplayLLM(JOHN / "questions.json")
    )
    asked = [
        {"skill": q.skill, "reason": q.reason.value, "text": q.text} for q in questions
    ]
    sheet = forms.interview_sheet(estimated, asked, demo.john_answers())
    interviewed, _ = apply_interview_sheet(estimated, sheet)
    return {
        "reviewed": reviewed,
        "interviewed": interviewed,
        "reestimated": _estimated(interviewed, "estimation_after_interview.json"),
    }


def _cited(node: Any) -> set[str]:
    """Every evidence label in the lists under an "evidence" key, anywhere in a tree."""
    found: set[str] = set()
    if isinstance(node, dict):
        for key, value in node.items():
            if key == "evidence" and isinstance(value, list):
                found |= {v for v in value if isinstance(v, str) and LABEL.fullmatch(v)}
            else:
                found |= _cited(value)
    elif isinstance(node, list):
        for item in node:
            found |= _cited(item)
    return found


def _quotes(profiles: dict[str, Profile]) -> dict[str, dict[str, str]]:
    out: dict[str, dict[str, str]] = {}
    for name, (which, path) in RECORDINGS.items():
        evidence = profiles[which].evidence
        labels = sorted(_cited(json.loads(path.read_text(encoding="utf-8"))), key=_n)
        # An id past the end of the list is itself a finding, shown as such.
        out[name] = {
            label: (
                " ".join(evidence[_n(label) - 1].quote.split())
                if 1 <= _n(label) <= len(evidence)
                else "<no such evidence>"
            )
            for label in labels
        }
    return out


def _n(label: str) -> int:
    return int(label[1:])


def test_recordings_cite_the_quotes_they_meant(profiles: dict[str, Profile]) -> None:
    """Each cited id points to the quote in `cited_quotes.json`."""
    actual = _quotes(profiles)
    if os.environ.get("UNAPPLY_UPDATE_CITED") == "1":
        EXPECTED.write_text(
            json.dumps(actual, indent=2, ensure_ascii=False) + "\n", encoding="utf-8"
        )
    expected = json.loads(EXPECTED.read_text(encoding="utf-8"))
    changes = [
        f"{name} {label}:\n  was: {expected.get(name, {}).get(label)!r}\n"
        f"  now: {quote!r}"
        for name, cited in actual.items()
        for label, quote in cited.items()
        if expected.get(name, {}).get(label) != quote
    ] + [
        f"{name} {label} is no longer cited"
        for name, cited in expected.items()
        for label in cited
        if label not in actual.get(name, {})
    ]
    assert not changes, (
        "Cited quotes changed; fix the recording's ids, or if intended regenerate "
        "with UNAPPLY_UPDATE_CITED=1:\n" + "\n".join(changes)
    )


def test_no_cited_id_is_missing(profiles: dict[str, Profile]) -> None:
    """No recording cites an id past the end of the evidence list."""
    for name, cited in _quotes(profiles).items():
        assert "<no such evidence>" not in cited.values(), name
