"""Extract a `Profile` from source documents with a language model.

The model answers in the `Extracted*` schemas below, which refer to sources by short
ids and quote them verbatim. `extract_profile` then checks every quote against the
source text, keeps only the quotes it finds, and builds the `Profile`.
"""

from __future__ import annotations

import re
import unicodedata
from dataclasses import dataclass, field
from datetime import date
from importlib import resources
from typing import Literal

from pydantic import BaseModel, Field

from unapply.dates import parse_partial_date
from unapply.ingest.documents import SourceDocument
from unapply.llm import StructuredLLM
from unapply.review import MAX_PERSONAL_NOTE_CHARS
from unapply.schemas import (
    Achievement,
    AchievementKind,
    DatePrecision,
    Evidence,
    Experience,
    ExperienceKind,
    PersonalKind,
    PersonalNote,
    Preferences,
    Profile,
    Skill,
    SkillCategory,
    SkillLevel,
    WorkMode,
)
from unapply.taxonomy import canonical_skill
from unapply.track_record import canonical_items

# The Extracted* models are the schema the model answers in. Their field
# descriptions are sent to the model, so they are written as instructions.


class ExtractedQuote(BaseModel):
    """A verbatim quote from one source."""

    source: str = Field(description="Source id, such as 'S1'.")
    quote: str = Field(description="Verbatim text copied from that source.")


class ExtractedExperience(BaseModel):
    """A job, project or education entry as the model extracted it."""

    title: str
    organisation: str
    start: str | None = Field(description="'YYYY-MM' or 'YYYY', or null if unknown.")
    end: str | None = Field(
        description="'YYYY-MM' or 'YYYY'; null if current or unknown."
    )
    summary: str = Field(
        description="What the candidate did, in one to three sentences."
    )
    skills: list[str] = Field(description="Names of skills used in this role.")
    evidence: list[ExtractedQuote]
    # Defaults, so answers recorded before these fields still replay.
    kind: ExperienceKind | None = Field(
        default=None,
        description=(
            "'work' for a job or engagement (a paid student job is work), "
            "'education' for a degree, course or thesis, 'project' for a personal "
            "or open-source project. Null if the material doesn't say."
        ),
    )
    track_record: list[str] = Field(
        default_factory=list,
        description=(
            "What this role's quotes show the candidate has done, or the industry "
            "it was in, such as 'people management' or 'retail'."
        ),
    )


class ExtractedSkill(BaseModel):
    """A skill as the model extracted it."""

    name: str = Field(
        description=(
            "The most specific conventional name the material supports, such as "
            "'sparse gaussian processes' rather than 'gaussian processes'."
        )
    )
    category: Literal[
        "technology", "method", "domain", "soft_skill", "language", "certification"
    ]
    self_level: int | None = Field(
        description=(
            "Only if the candidate states a level themselves: 1 aware, 2 basic, "
            "3 working, 4 advanced, 5 expert or native. Otherwise null."
        )
    )
    evidence: list[ExtractedQuote]


class ExtractedAchievement(BaseModel):
    """An award or a certification as the model extracted it."""

    kind: Literal["award", "certification"] = Field(
        description=(
            "'award' for prizes, scholarships, honours and competition results; "
            "'certification' for certificates and licences from an issuer."
        )
    )
    name: str = Field(
        description="What it is called, such as 'AWS Certified Solutions Architect'."
    )
    issuer: str = Field(
        description="Who gave it: an organisation, competition or institution. "
        "Empty if not stated."
    )
    received: str | None = Field(
        description="'YYYY-MM' or 'YYYY' when it was received, or null if unknown."
    )
    description: str = Field(
        description="What it was for, in one sentence. Empty if not stated."
    )
    evidence: list[ExtractedQuote]


class ExtractedPersonalNote(BaseModel):
    """Something about the candidate as a person, as the model suggests it."""

    kind: Literal["trait", "interest"] = Field(
        description=(
            "'trait' for personality the candidate states; 'interest' for hobbies "
            "and interests outside work."
        )
    )
    text: str = Field(
        description=(
            "One short note close to the material's own words, in the first person "
            "where natural, such as 'I run marathons'."
        )
    )
    evidence: list[ExtractedQuote]


class ExtractedPreferences(BaseModel):
    """Job preferences stated in the material."""

    locations: list[str] = Field(description="Cities or regions, such as 'Copenhagen'.")
    work_modes: list[Literal["onsite", "hybrid", "remote"]]
    work_permits: list[str] = Field(description="ISO country codes, or 'EU'.")
    dealbreakers: list[str]


class ExtractedProfile(BaseModel):
    """The full answer the model gives."""

    headline: str = Field(
        description="One line describing the candidate professionally, without names."
    )
    experiences: list[ExtractedExperience]
    skills: list[ExtractedSkill]
    # A default, so answers recorded before achievements were extracted still replay.
    achievements: list[ExtractedAchievement] = Field(
        default_factory=list,
        description="Awards and certifications the material names.",
    )
    # A default, so answers recorded before notes were suggested still replay.
    personal_notes: list[ExtractedPersonalNote] = Field(
        default_factory=list,
        description=(
            "Traits and interests the candidate states about themselves. Never "
            "family, health, religion or politics."
        ),
    )
    preferences: ExtractedPreferences


@dataclass
class ExtractionResult:
    """A profile and what was dropped while building it.

    Parameters
    ----------
    profile : Profile
        The draft profile, not yet approved by the candidate.
    rejected_quotes : list of ExtractedQuote
        Quotes that were not found in the source they cite.
    unsupported : list of str
        Experiences, skills, achievements and personal notes dropped because none
        of their quotes were found.
    """

    profile: Profile
    rejected_quotes: list[ExtractedQuote] = field(default_factory=list)
    unsupported: list[str] = field(default_factory=list)


def render_sources(documents: list[SourceDocument]) -> str:
    """Render documents as `<source>` elements with ids S1, S2, ...

    Parameters
    ----------
    documents : list of SourceDocument
        The candidate's material.

    Returns
    -------
    str
        The prompt text listing every document.
    """
    return "\n\n".join(
        f'<source id="S{i}" kind="{d.source.kind}" name="{d.name}">\n{d.text}\n</source>'
        for i, d in enumerate(documents, start=1)
    )


def extract_profile(
    documents: list[SourceDocument], llm: StructuredLLM
) -> ExtractionResult:
    """Extract a draft profile from a candidate's documents.

    Parameters
    ----------
    documents : list of SourceDocument
        The candidate's material. Must not be empty.
    llm : StructuredLLM
        The model to extract with.

    Returns
    -------
    ExtractionResult
        The draft profile, with every claim backed by a quote found in its source,
        and a record of what was dropped.

    Raises
    ------
    ValueError
        If `documents` is empty.
    """
    if not documents:
        raise ValueError("no documents to extract from")
    system = resources.files(__package__).joinpath("prompts/extract_profile.md")
    extracted = llm.parse(
        system=system.read_text(encoding="utf-8"),
        prompt=render_sources(documents),
        output_type=ExtractedProfile,
    )
    return build_profile(extracted, documents)


def build_profile(
    extracted: ExtractedProfile, documents: list[SourceDocument]
) -> ExtractionResult:
    """Check the model's quotes and turn its answer into a `Profile`.

    Parameters
    ----------
    extracted : ExtractedProfile
        The model's answer.
    documents : list of SourceDocument
        The documents it was given, in the same order, so `S1` is the first.

    Returns
    -------
    ExtractionResult
        The profile and what was dropped. Experiences, skills, achievements and
        personal notes with no verified quote are dropped; skills with the same
        canonical name are merged. A note's quotes stay on the note, not in the
        profile's evidence.
    """
    by_id = {f"S{i}": d for i, d in enumerate(documents, start=1)}
    normalised = {sid: normalise_quote(d.text) for sid, d in by_id.items()}
    evidence: dict[tuple[str, str], Evidence] = {}
    result = ExtractionResult(profile=Profile())

    def in_sources(q: ExtractedQuote) -> bool:
        text = normalised.get(q.source)
        if text is None or not q.quote.strip() or normalise_quote(q.quote) not in text:
            result.rejected_quotes.append(q)
            return False
        return True

    def verified(quotes: list[ExtractedQuote]) -> list[Evidence]:
        found: list[Evidence] = []
        for q in quotes:
            if not in_sources(q):
                continue
            key = (q.source, normalise_quote(q.quote))
            if key not in evidence:
                evidence[key] = Evidence(
                    source_id=by_id[q.source].source.id, quote=q.quote.strip()
                )
            found.append(evidence[key])
        return found

    experiences: list[Experience] = []
    for x in extracted.experiences:
        ev = verified(x.evidence)
        if not ev:
            result.unsupported.append(f"experience: {x.title} at {x.organisation}")
            continue
        start, start_precision = _parse_date(x.start)
        end, end_precision = _parse_date(x.end)
        experiences.append(
            Experience(
                title=x.title,
                organisation=x.organisation,
                start=start,
                end=end,
                start_precision=start_precision,
                end_precision=end_precision,
                summary=x.summary,
                skills=sorted({canonical_skill(s) for s in x.skills}),
                evidence_ids=[e.id for e in ev],
                track_record=canonical_items(x.track_record),
                kind=x.kind,
            )
        )

    skills: dict[str, Skill] = {}
    for s in extracted.skills:
        name = canonical_skill(s.name)
        ev = verified(s.evidence)
        if not ev:
            result.unsupported.append(f"skill: {s.name}")
            continue
        level = SkillLevel(s.self_level) if s.self_level in range(1, 6) else None
        if name in skills:
            existing = skills[name]
            ids = existing.evidence_ids + [
                e.id for e in ev if e.id not in existing.evidence_ids
            ]
            existing.evidence_ids = ids
            existing.self_level = existing.self_level or level
        else:
            skills[name] = Skill(
                name=name,
                category=SkillCategory(s.category),
                self_level=level,
                evidence_ids=[e.id for e in ev],
            )

    achievements: list[Achievement] = []
    for a in extracted.achievements:
        ev = verified(a.evidence)
        if not a.name.strip() or not ev:
            result.unsupported.append(f"achievement: {a.name}")
            continue
        received, received_precision = _parse_date(a.received)
        achievements.append(
            Achievement(
                kind=AchievementKind(a.kind),
                name=a.name.strip(),
                issuer=a.issuer.strip(),
                received=received,
                received_precision=received_precision,
                description=a.description.strip(),
                evidence_ids=[e.id for e in ev],
            )
        )

    # Not `verified`: a note's quotes must never become evidence, which is sent to
    # models and to employers before a reveal.
    notes: list[PersonalNote] = []
    for n in extracted.personal_notes:
        quotes = [q.quote.strip() for q in n.evidence if in_sources(q)]
        text = n.text.strip()[:MAX_PERSONAL_NOTE_CHARS].strip()
        if not text or not quotes:
            result.unsupported.append(f"personal note: {n.text}")
            continue
        notes.append(
            PersonalNote(
                kind=PersonalKind(n.kind),
                text=text,
                quotes=list(dict.fromkeys(quotes)),
            )
        )

    p = extracted.preferences
    result.profile = Profile(
        headline=extracted.headline,
        sources=[d.source for d in documents],
        evidence=list(evidence.values()),
        experiences=experiences,
        skills=sorted(skills.values(), key=lambda s: s.name),
        achievements=achievements,
        personal_notes=notes,
        preferences=Preferences(
            locations=p.locations,
            work_modes=[WorkMode(m) for m in p.work_modes],
            work_permits=p.work_permits,
            dealbreakers=p.dealbreakers,
        ),
    )
    return result


def normalise_quote(text: str) -> str:
    """Normalise text for quote matching: Unicode, case, quotes, dashes, whitespace.

    Parameters
    ----------
    text : str
        A quote, or the text it should be found in.

    Returns
    -------
    str
        The text in a form where `normalise_quote(q) in normalise_quote(source)`
        ignores differences in case, quote marks, dashes and spacing.
    """
    text = unicodedata.normalize("NFKC", text).lower()
    text = re.sub(r"[‘’‚′]", "'", text)
    text = re.sub(r"[“”„″]", '"', text)
    text = re.sub(r"[‐‑‒–—―−]", "-", text)
    return " ".join(text.split())


def _parse_date(value: str | None) -> tuple[date | None, DatePrecision]:
    """Parse the model's 'YYYY-MM' or 'YYYY' to a date and its precision.

    Unreadable dates are unknown; a month out of range keeps only the year.
    """
    try:
        parsed = parse_partial_date(value)
    except ValueError:
        m = re.match(r"\s*(\d{4})", value or "")
        parsed = (date(int(m.group(1)), 1, 1), DatePrecision.YEAR) if m else None
    return parsed or (None, DatePrecision.MONTH)
