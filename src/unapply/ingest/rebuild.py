"""Building a profile again without dropping anything silently.

A new extraction only knows the material. `carry_over` brings over what the candidate
said that no material can bring back (notes about themselves), and the skills they
choose to keep of those the new draft no longer has (`lost_skills`).
"""

from __future__ import annotations

from collections.abc import Collection, Sequence
from dataclasses import dataclass
from enum import StrEnum
from uuid import UUID

from unapply.ingest.documents import SourceDocument
from unapply.ingest.extract import normalise_quote
from unapply.review import ATTACHED
from unapply.schemas import Evidence, Profile, Skill, Source, SourceKind
from unapply.taxonomy import canonical_skill

# Recorded as the candidate's own statement for a kept skill nothing else backs.
KEPT_STATEMENT = "I kept this skill although my profile, built again, didn't have it."


class LossReason(StrEnum):
    """Why a new draft lacking a skill matters."""

    OWN = "own"  # It never came from the material: added or answered by hand
    STILL_QUOTED = (
        "still_quoted"  # The material still has a quote; extraction missed it
    )
    UNSUPPORTED = "unsupported"  # None of its quotes are in the material any more


@dataclass(frozen=True)
class LostSkill:
    """A skill the current profile has and a new draft doesn't.

    Parameters
    ----------
    skill : Skill
        The skill as it is in the current profile.
    reason : LossReason
        Where it came from, and whether the material still shows it.
    """

    skill: Skill
    reason: LossReason


def lost_skills(
    current: Profile, draft: Profile, documents: Sequence[SourceDocument]
) -> list[LostSkill]:
    """List the current profile's skills that the draft doesn't have.

    Parameters
    ----------
    current : Profile
        The profile the candidate has now.
    draft : Profile
        The profile built again.
    documents : sequence of SourceDocument
        The material as it is now.

    Returns
    -------
    list of LostSkill
        One per skill, in the current profile's order. Names are compared by their
        canonical names, so a synonym isn't lost.
    """
    kept = {canonical_skill(s.name) for s in draft.skills}
    texts = [normalise_quote(d.text) for d in documents]
    evidence = {e.id: e for e in current.evidence}
    kinds = {s.id: s.kind for s in current.sources}
    lost = []
    for s in current.skills:
        if canonical_skill(s.name) in kept:
            continue
        quotes = [
            normalise_quote(e.quote)
            for e in (evidence[i] for i in s.evidence_ids)
            if e.locator != ATTACHED and kinds[e.source_id] != SourceKind.INTERVIEW
        ]
        if not quotes:
            reason = LossReason.OWN
        elif any(q in text for q in quotes for text in texts):
            reason = LossReason.STILL_QUOTED
        else:
            reason = LossReason.UNSUPPORTED
        lost.append(LostSkill(s, reason))
    return lost


def carry_over(
    current: Profile,
    draft: Profile,
    documents: Sequence[SourceDocument] = (),
    *,
    keep: Collection[str] = (),
    files: Collection[str] = (),
) -> Profile:
    """Add to a draft what the candidate keeps from their current profile.

    Notes the candidate wrote (those without `quotes`) are always kept, and a note
    the draft suggests with the same text (ignoring case and spacing) is dropped. A
    suggested note, edited or not, has quotes and is not carried over: the new draft
    suggests from the material afresh.

    A skill both profiles have keeps the candidate's level (unless the draft has one)
    and their own statements and answers; its estimate is made again from the new
    evidence.

    A kept skill keeps the candidate's level and loses its estimate. Of its evidence
    it keeps their own statements and answers, documents attached to it that are
    still in `files`, and quotes still found in `documents`. If nothing is left, it
    is backed by `KEPT_STATEMENT`, as the candidate's own statement.

    Parameters
    ----------
    current : Profile
        The profile the candidate has now.
    draft : Profile
        The profile built again.
    documents : sequence of SourceDocument, optional
        The material as it is now; needed only to keep skills.
    keep : collection of str, optional
        Names of skills in `current` to keep, though the draft lacks them.
    files : collection of str, optional
        Names of the files in the candidate's material.

    Returns
    -------
    Profile
        The draft with what is carried over, still unapproved.
    """
    own = [n for n in current.personal_notes if not n.quotes]
    written = {_text(n.text) for n in own}
    notes = [n for n in draft.personal_notes if _text(n.text) not in written] + own

    carried = _Carrier(current, draft, documents, files)
    kept = {canonical_skill(n) for n in keep}
    have = {canonical_skill(s.name) for s in draft.skills}
    own_skills = {canonical_skill(s.name): s for s in current.skills}
    skills = [
        _with_own(s, own_skills.get(canonical_skill(s.name)), carried)
        for s in draft.skills
    ]
    for s in current.skills:
        name = canonical_skill(s.name)
        if name not in kept or name in have:
            continue
        have.add(name)
        skills.append(
            s.model_copy(
                update={"name": name, "estimate": None, "evidence_ids": carried(s)}
            )
        )

    return Profile.model_validate(
        draft.model_copy(
            update={
                "personal_notes": notes,
                "skills": sorted(skills, key=lambda s: s.name),
                "sources": carried.sources,
                "evidence": carried.evidence,
            }
        ).model_dump()
    )


class _Carrier:
    """Move a kept skill's evidence into the draft, with the sources it needs."""

    def __init__(
        self,
        current: Profile,
        draft: Profile,
        documents: Sequence[SourceDocument],
        files: Collection[str],
    ) -> None:
        self.sources = list(draft.sources)
        self.evidence = list(draft.evidence)
        self.old_evidence = {e.id: e for e in current.evidence}
        self.old_sources = {s.id: s for s in current.sources}
        self.documents = [(d, normalise_quote(d.text)) for d in documents]
        self.files = set(files)
        self.statement: Source | None = None

    def __call__(self, skill: Skill) -> list[UUID]:
        """Return the ids of the evidence the kept skill still has."""
        ids: list[UUID] = []
        for i in skill.evidence_ids:
            e = self.old_evidence[i]
            source = self.old_sources[e.source_id]
            if e.locator == ATTACHED:
                if source.uri not in self.files:
                    continue
            elif source.kind != SourceKind.INTERVIEW:
                source = self._found_in(e.quote)
                if source is None:
                    continue
            ids.append(self._add(e, self._source(source)))
        if not ids:
            if self.statement is None:
                self.statement = Source(kind=SourceKind.INTERVIEW, uri="review sheet")
            source = self._source(self.statement)
            e = Evidence(source_id=source.id, quote=KEPT_STATEMENT)
            ids.append(self._add(e, source))
        return list(dict.fromkeys(ids))

    def interview(self, skill: Skill) -> list[UUID]:
        """Return the ids of the candidate's statements and answers for a skill."""
        ids = []
        for i in skill.evidence_ids:
            e = self.old_evidence[i]
            source = self.old_sources[e.source_id]
            if source.kind == SourceKind.INTERVIEW and e.locator != ATTACHED:
                ids.append(self._add(e, self._source(source)))
        return ids

    def _found_in(self, quote: str) -> Source | None:
        wanted = normalise_quote(quote)
        return next((d.source for d, text in self.documents if wanted in text), None)

    def _source(self, source: Source) -> Source:
        """Return the draft's source for the same file or page, adding it if new."""
        for s in self.sources:
            if s.id == source.id or (
                source.kind != SourceKind.INTERVIEW
                and s.uri is not None
                and (s.kind, s.uri) == (source.kind, source.uri)
            ):
                return s
        self.sources.append(source)
        return source

    def _add(self, e: Evidence, source: Source) -> UUID:
        for other in self.evidence:
            if (other.source_id, other.quote, other.locator) == (
                source.id,
                e.quote,
                e.locator,
            ):
                return other.id
        self.evidence.append(e.model_copy(update={"source_id": source.id}))
        return e.id


def _with_own(draft: Skill, current: Skill | None, carried: _Carrier) -> Skill:
    """Give a skill of the new draft the candidate's level, statements and answers."""
    if current is None:
        return draft
    ids = list(dict.fromkeys(draft.evidence_ids + carried.interview(current)))
    level = draft.self_level if draft.self_level is not None else current.self_level
    return draft.model_copy(update={"self_level": level, "evidence_ids": ids})


def _text(note: str) -> str:
    return " ".join(note.split()).casefold()
