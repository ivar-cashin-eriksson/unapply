"""The candidate's review of their draft profile.

`export_review_sheet` writes a YAML sheet the candidate edits in any editor: their
own level per skill, what to remove, corrections and additions to experiences,
skills to add, their awards and certifications, notes about themselves as a person, and whether
they approve. `apply_review_sheet` checks the sheet and returns the reviewed
profile. Skills and experiences the candidate adds are recorded as their own
statements, in a source of kind `interview`, so they stay distinguishable from
evidence found in documents. A document the candidate attaches to an added skill, to
an experience or to an award or certification (`documents`, file names in their material) is recorded as evidence that names it,
from a source pointing to the file (see `ATTACHED`).
"""

from __future__ import annotations

import json
from datetime import date, datetime
from typing import Any

import yaml
from pydantic import BaseModel, ConfigDict, Field, ValidationError, field_validator

from unapply.dates import format_partial_date, parse_partial_date
from unapply.matching.filters import ExperienceKind, experience_kind
from unapply.schemas import (
    Achievement,
    AchievementKind,
    DatePrecision,
    Evidence,
    Experience,
    PersonalKind,
    PersonalNote,
    Preferences,
    Profile,
    Skill,
    SkillCategory,
    SkillLevel,
    Source,
    SourceKind,
)
from unapply.sheet_yaml import load_sheet
from unapply.taxonomy import canonical_skill, default_taxonomy, normalise_skill_name
from unapply.track_record import canonical_items

LEVELS = "1 aware, 2 basic, 3 working, 4 advanced, 5 expert"
CATEGORIES = ", ".join(c.value for c in SkillCategory)
PERSONAL_KINDS = ", ".join(k.value for k in PersonalKind)
# The longest personal note, in characters: a few sentences, not a cover letter.
MAX_PERSONAL_NOTE_CHARS = 500
# The locator of evidence that is a document the candidate attached in the review.
ATTACHED = "attached in the review"
# What to write so that `experience_kind` reads an added entry as the kind chosen.
KIND_HINTS = {
    ExperienceKind.WORK: (
        "a job's title can't name a degree or diploma, nor say it is a personal, "
        "side or hobby project"
    ),
    ExperienceKind.EDUCATION: (
        'name the degree in the title, such as "MSc Computer Science", '
        '"Bachelor\'s in Economics" or "Diploma in Nursing"'
    ),
    ExperienceKind.PROJECT: (
        'say "personal project" or "side project" in the title or organisation, '
        "and name no degree in the title"
    ),
}


class ReviewError(ValueError):
    """The review sheet can't be applied. The message says what to fix."""


class _Strict(BaseModel):
    model_config = ConfigDict(extra="forbid")


class _ExperienceRow(_Strict):
    # Empty for an experience the candidate adds.
    id: str | None = None
    keep: bool = True
    # Only for an added entry: checked against what its title reads as, not stored.
    kind: ExperienceKind | None = None
    title: str
    organisation: str = ""
    # YAML reads a bare year such as 2019 as a number.
    start: int | str | None = None
    end: int | str | None = None
    summary: str = ""
    # None (left out) leaves the role's track record as it is.
    track_record: list[str] | None = None
    documents: list[str] = Field(default_factory=list)


class _SkillRow(_Strict):
    name: str
    # Read so older sheets still apply, but ignored: a skill's category isn't the
    # candidate's to change.
    category: SkillCategory | None = None
    level: int | None = Field(default=None, ge=1, le=5)
    keep: bool = True


class _NewSkill(_Strict):
    name: str
    # Only for a skill the taxonomy doesn't know; the taxonomy's category wins.
    category: SkillCategory | None = None
    level: int | None = Field(default=None, ge=1, le=5)
    note: str
    documents: list[str] = Field(default_factory=list)

    @field_validator("note")
    @classmethod
    def _note_given(cls, v: str) -> str:
        if not v.strip():
            raise ValueError("say where you used the skill")
        return v


class _AchievementRow(_Strict):
    # Empty for an award or certification the candidate adds.
    id: str | None = None
    keep: bool = True
    kind: AchievementKind
    name: str
    issuer: str = ""
    received: int | str | None = None
    description: str = ""
    documents: list[str] = Field(default_factory=list)


class _PersonalRow(_Strict):
    # Empty for a note the candidate adds.
    id: str | None = None
    keep: bool = True
    kind: PersonalKind = PersonalKind.OTHER
    text: str = ""


class _Sheet(_Strict):
    profile: str
    approve: bool = False
    headline: str
    preferences: Preferences
    experiences: list[_ExperienceRow] = Field(default_factory=list)
    skills: list[_SkillRow] = Field(default_factory=list)
    add_skills: list[_NewSkill] | None = None
    achievements: list[_AchievementRow] | None = None
    personal_notes: list[_PersonalRow] | None = None


def export_review_sheet(profile: Profile) -> str:
    """Write a profile as a YAML review sheet for the candidate to edit.

    Parameters
    ----------
    profile : Profile
        The profile to review, usually a fresh draft.

    Returns
    -------
    str
        The sheet, with instructions and each item's evidence as YAML comments.
    """
    quotes = _quotes_by_id(profile)
    out = [
        "# Review your profile.",
        "#",
        f"# skills: set `level` to your own level ({LEVELS}), or leave it empty.",
        "#   Set `keep: false` on anything that is wrong. Evidence is shown for",
        "#   reference: lines starting with # are ignored.",
        "# experiences: correct anything, dates as YYYY or YYYY-MM. `track_record`",
        "#   lists what the role shows you have done, such as people management.",
        "#   Add one without an `id`: `title` is required, `kind` (work, education or",
        "#   project) and `documents` (files in your material) are optional.",
        "# achievements: your awards and certifications. Add one without an `id`;",
        "#   `kind` is award or certification, `received` YYYY or YYYY-MM.",
        "# personal_notes: you as a person, in your own words: traits, interests,",
        f"#   family or anything else (`kind`: {PERSONAL_KINDS}). Employers see",
        "#   them only once they reveal you, and they are never used to rank you.",
        "#   Some may be suggested from your material, shown with their quotes.",
        "# add_skills: skills that are missing. Give each a `note` saying where you",
        "#   used it; notes are kept as your own statements. A skill's category is",
        "#   unapply's: give a `category` only for a skill it doesn't know.",
        "# approve: set to true when the profile is right. Employers only see",
        "#   approved profiles.",
        "",
        f"profile: {profile.id}",
        "approve: false",
        f"headline: {_s(profile.headline)}",
        "",
        "preferences:",
    ]
    for key, value in profile.preferences.model_dump(mode="json").items():
        out.append(f"  {key}: {json.dumps(value, ensure_ascii=False)}")

    out += ["", "experiences:"]
    for x in profile.experiences:
        out += [
            f"  - id: {x.id}",
            "    keep: true",
            f"    title: {_s(x.title)}",
            f"    organisation: {_s(x.organisation)}",
            f"    start: {_d(x.start, x.start_precision)}",
            f"    end: {_d(x.end, x.end_precision)}",
            f"    summary: {_s(x.summary)}",
            f"    track_record: {json.dumps(x.track_record, ensure_ascii=False)}",
        ]
        out += [f"    # {q}" for q in _evidence_lines(x.evidence_ids, quotes)]
    out += _achievement_lines(profile, quotes)
    out += _personal_lines(profile)

    out += ["", "skills:"]
    for s in profile.skills:
        out += [
            f"  - name: {_s(s.name)}",
            f"    # category: {s.category.value if s.category else 'none'}",
            f"    level: {int(s.self_level) if s.self_level else ''}",
            "    keep: true",
        ]
        out += [f"    # {q}" for q in _evidence_lines(s.evidence_ids, quotes)]

    out += [
        "",
        f"# Categories: {CATEGORIES}.",
        "add_skills:",
        "  # - name: matlab",
        "  #   category: technology",
        "  #   level: 3",
        "  #   note: Used for signal processing coursework at KTH, 2016-2018.",
        "",
    ]
    return "\n".join(out)


def _achievement_lines(profile: Profile, quotes: dict) -> list[str]:
    """Write the sheet's `achievements` section, with an example to copy."""
    out = ["", "achievements:"]
    for a in profile.achievements:
        out += [
            f"  - id: {a.id}",
            "    keep: true",
            f"    kind: {a.kind.value}",
            f"    name: {_s(a.name)}",
            f"    issuer: {_s(a.issuer)}",
            f"    received: {_d(a.received, a.received_precision)}",
            f"    description: {_s(a.description)}",
        ]
        out += [f"    # {q}" for q in _evidence_lines(a.evidence_ids, quotes)]
    out += [
        "  # - kind: certification",
        '  #   name: "AWS Certified Solutions Architect - Associate"',
        '  #   issuer: "Amazon Web Services"',
        '  #   received: "2021-05"',
        '  #   description: ""',
    ]
    return out


def _personal_lines(profile: Profile) -> list[str]:
    """Write the sheet's `personal_notes` section, with an example to copy."""
    out = ["", "personal_notes:"]
    for n in profile.personal_notes:
        out += [
            f"  - id: {n.id}",
            "    keep: true",
            f"    kind: {n.kind.value}",
            f"    text: {_s(n.text)}",
        ]
        out += [f"    # {' '.join(q.split())}" for q in n.quotes]
    out += ["  # - kind: interest", '  #   text: "I bake sourdough at weekends."']
    return out


def apply_review_sheet(profile: Profile, sheet_text: str) -> Profile:
    """Apply an edited review sheet to the profile it was exported from.

    Parameters
    ----------
    profile : Profile
        The profile the sheet was exported from.
    sheet_text : str
        The edited sheet.

    Returns
    -------
    Profile
        A new profile with the candidate's levels, removals, corrections and added
        skills and experiences. An experience row without an `id` adds an entry,
        backed by the candidate's own statement (see `_experiences`). Skill categories aren't the candidate's to change: a kept skill
        keeps its category, and an added one takes the taxonomy's, or the sheet's
        only if the taxonomy doesn't know the skill. It is approved, with the current time, if the sheet says
        `approve: true`; otherwise any earlier approval is cleared. A sheet
        without `achievements` leaves the awards and certifications as they are;
        with it, they are the ones listed and kept, in that order; the same goes
        for `personal_notes`, where a note left empty is dropped. Evidence no
        longer referenced is dropped; every source is kept. Skill names are
        canonical (see `unapply.taxonomy`): skills that turn out to be synonyms are
        merged, and an added skill that is a synonym of a kept one is refused.
        Documents attached to an added skill, an experience or an award or
        certification
        become evidence for it (see `ATTACHED`); the caller checks the files exist.

    Raises
    ------
    ReviewError
        If the sheet isn't valid YAML, is for another profile, or has invalid
        values, unknown items, duplicate items, an award without a name, an added
        experience without a title, one that ends before it starts, or one whose
        `kind` doesn't match its title.
    """
    sheet = _parse(sheet_text)
    if sheet.profile != str(profile.id):
        raise ReviewError(
            f"this sheet is for profile {sheet.profile}, not {profile.id}"
        )

    # Rows are matched to the profile's skills by the names the sheet was written
    # with; the taxonomy's canonical names are applied after that, below.
    skills = {normalise_skill_name(s.name): s for s in profile.skills}
    names = [normalise_skill_name(r.name) for r in sheet.skills]
    duplicates = sorted({n for n in names if names.count(n) > 1})
    if duplicates:
        raise ReviewError(f"skills listed more than once: {duplicates}")
    # Rows deleted from the sheet count as removed, like keep: false.
    rows = dict(zip(names, sheet.skills, strict=True))
    unknown = [name for name in rows if name not in skills]
    if unknown:
        raise ReviewError(
            f"unknown skills: {unknown}. Skill names can't be changed; "
            "remove the skill and add it under add_skills instead."
        )
    new_skills = _merged(
        [
            skills[name].model_copy(
                update={
                    "self_level": SkillLevel(row.level) if row.level else None,
                }
            )
            for name, row in rows.items()
            if row.keep
        ]
    )

    sources = list(profile.sources)
    evidence = list(profile.evidence)
    attach = _Attacher(sources, evidence)
    statement = _Statement(sources, evidence)
    experiences = _experiences(profile, sheet.experiences, statement, attach)
    if sheet.add_skills:
        taxonomy = default_taxonomy()
        kept = {s.name for s in new_skills}
        for new in sheet.add_skills:
            name = canonical_skill(new.name)
            if name in kept:
                raise ReviewError(f"{name!r} is already in skills; set its level there")
            kept.add(name)
            note = statement(new.note.strip())
            new_skills.append(
                Skill(
                    name=name,
                    category=known.category
                    if (known := taxonomy.get(name)) and known.category
                    else new.category,
                    self_level=SkillLevel(new.level) if new.level else None,
                    evidence_ids=[note.id, *attach(new.documents)],
                )
            )

    achievements = (
        _achievements(profile, sheet.achievements or [], attach)
        if "achievements" in sheet.model_fields_set
        else list(profile.achievements)
    )

    personal_notes = (
        _personal_notes(profile, sheet.personal_notes or [])
        if "personal_notes" in sheet.model_fields_set
        else list(profile.personal_notes)
    )

    return _pruned(
        profile.model_copy(
            update={
                "headline": sheet.headline,
                "preferences": sheet.preferences,
                "experiences": experiences,
                "skills": sorted(new_skills, key=lambda s: s.name),
                "achievements": achievements,
                "personal_notes": personal_notes,
                "sources": sources,
                "evidence": evidence,
                "approved_by_candidate_at": datetime.now() if sheet.approve else None,
            }
        )
    )


class _Statement:
    """Record the candidate's own words as evidence, in one source per sheet.

    Adds to `sources` and `evidence` in place. The source is made at the first
    statement, so a sheet that adds nothing leaves no empty source.
    """

    def __init__(self, sources: list[Source], evidence: list[Evidence]) -> None:
        self.sources = sources
        self.evidence = evidence
        self.source: Source | None = None

    def __call__(self, quote: str) -> Evidence:
        """Return new evidence quoting `quote`."""
        if self.source is None:
            self.source = Source(kind=SourceKind.INTERVIEW, uri="review sheet")
            self.sources.append(self.source)
        e = Evidence(source_id=self.source.id, quote=quote)
        self.evidence.append(e)
        return e


class _Attacher:
    """Turn attached documents into evidence, one source per file.

    Adds to `sources` and `evidence` in place. A file that already has a source
    (attached before, or to another entry) reuses it; a file already attached to
    the same entry adds nothing.
    """

    def __init__(self, sources: list[Source], evidence: list[Evidence]) -> None:
        self.sources = sources
        self.evidence = evidence

    def __call__(self, filenames: list[str], have: list | None = None) -> list:
        """Return the ids of new evidence for `filenames`, not already in `have`."""
        ids = []
        for filename in dict.fromkeys(f.strip() for f in filenames if f.strip()):
            source = next((s for s in self.sources if s.uri == filename), None)
            if source is None:
                source = Source(kind=SourceKind.FREE_TEXT, uri=filename)
                self.sources.append(source)
            attached = {
                e.id
                for e in self.evidence
                if e.source_id == source.id and e.locator == ATTACHED
            }
            if attached & set(have or []):
                continue
            e = Evidence(
                source_id=source.id,
                quote=f"Attached document: {filename}",
                locator=ATTACHED,
            )
            self.evidence.append(e)
            ids.append(e.id)
        return ids


def _experiences(
    profile: Profile,
    rows: list[_ExperienceRow],
    statement: _Statement,
    attach: _Attacher,
) -> list[Experience]:
    """Apply the sheet's experiences: edits, removals and new ones.

    A row with an `id` edits that entry and keeps its evidence; one without adds an
    entry, whose evidence is the candidate's own statement of it. Attached documents
    are added to either.
    """
    known = {str(x.id): x for x in profile.experiences}
    ids = [row.id for row in rows if row.id]
    unknown = [i for i in ids if i not in known]
    if unknown:
        raise ReviewError(f"unknown experience ids: {unknown}")
    duplicates = sorted({i for i in ids if ids.count(i) > 1})
    if duplicates:
        raise ReviewError(f"experiences listed more than once: {duplicates}")
    result = []
    for row in rows:
        if not row.keep:
            continue
        # Only an added entry may leave it out: here it would silently blank it.
        if row.id and "organisation" not in row.model_fields_set:
            raise ReviewError(f"give {row.title} its organisation, even if empty")
        title = row.title if row.id else row.title.strip()
        if not row.id and not title:
            raise ReviewError("give each experience a title")
        start, start_precision = _parse_date(row.start, f"start of {title}")
        end, end_precision = _parse_date(row.end, f"end of {title}")
        fields = {
            "title": title,
            "organisation": row.organisation,
            "start": start,
            "end": end,
            "start_precision": start_precision,
            "end_precision": end_precision,
            "summary": row.summary,
        }
        if row.id:
            x = known[row.id]
            record = x.track_record if row.track_record is None else row.track_record
            fields |= {
                "skills": sorted({canonical_skill(s) for s in x.skills}),
                "track_record": canonical_items(record),
            }
            # model_copy doesn't validate, so check the edited dates here, as for a new entry.
            try:
                Experience(**(x.model_dump() | fields))
            except ValidationError:
                raise ReviewError(f"{title} ends before it starts") from None
            fields["evidence_ids"] = x.evidence_ids + attach(
                row.documents, x.evidence_ids
            )
            result.append(x.model_copy(update=fields))
        else:
            fields["organisation"] = row.organisation.strip()
            fields["summary"] = row.summary.strip()
            fields["track_record"] = canonical_items(row.track_record or [])
            result.append(_new_experience(fields, row, statement, attach))
    return result


def _new_experience(
    fields: dict, row: _ExperienceRow, statement: _Statement, attach: _Attacher
) -> Experience:
    """Build an added experience, checking its dates and the kind chosen for it."""
    try:
        entry = Experience(**fields)
    except ValidationError:
        raise ReviewError(f"{fields['title']} ends before it starts") from None
    if row.kind and experience_kind(entry) != row.kind:
        raise ReviewError(
            f"{entry.title!r} doesn't read as {row.kind.value}: {KIND_HINTS[row.kind]}"
        )
    quote = entry.title
    if entry.organisation:
        quote += f" at {entry.organisation}"
    start = format_partial_date(entry.start, entry.start_precision)
    end = format_partial_date(entry.end, entry.end_precision)
    if start and end:
        quote += f", {start} to {end}"
    elif start or end:
        quote += f", from {start}" if start else f", until {end}"
    if entry.summary:
        quote += f": {entry.summary}"
    ids = [statement(quote).id, *attach(row.documents)]
    return entry.model_copy(update={"evidence_ids": ids})


def _achievements(
    profile: Profile, rows: list[_AchievementRow], attach: _Attacher
) -> list[Achievement]:
    """Apply the sheet's awards and certifications: edits, removals and new ones.

    A row with an `id` edits that entry and keeps its evidence; one without adds a
    new entry, whose only evidence is the documents attached to it, if any: it is
    the candidate's own statement. Attached documents are added to either.
    """
    known = {str(a.id): a for a in profile.achievements}
    ids = [row.id for row in rows if row.id]
    unknown = [i for i in ids if i not in known]
    if unknown:
        raise ReviewError(f"unknown achievement ids: {unknown}")
    duplicates = sorted({i for i in ids if ids.count(i) > 1})
    if duplicates:
        raise ReviewError(f"achievements listed more than once: {duplicates}")
    result = []
    for row in rows:
        if not row.keep:
            continue
        name = row.name.strip()
        if not name:
            raise ReviewError(f"give each {row.kind.value} a name")
        received, precision = _parse_date(row.received, f"date of {name}")
        fields = {
            "kind": row.kind,
            "name": name,
            "issuer": row.issuer.strip(),
            "received": received,
            "received_precision": precision,
            "description": row.description.strip(),
        }
        have = known[row.id].evidence_ids if row.id else []
        fields["evidence_ids"] = have + attach(row.documents, have)
        if row.id:
            result.append(known[row.id].model_copy(update=fields))
        else:
            result.append(Achievement(**fields))
    return result


def _personal_notes(profile: Profile, rows: list[_PersonalRow]) -> list[PersonalNote]:
    """Apply the sheet's personal notes: edits, removals and new ones.

    A row with an `id` edits that note; one without adds a note. Notes left empty
    are dropped: they say nothing.
    """
    known = {str(n.id): n for n in profile.personal_notes}
    ids = [row.id for row in rows if row.id]
    unknown = [i for i in ids if i not in known]
    if unknown:
        raise ReviewError(f"unknown personal note ids: {unknown}")
    duplicates = sorted({i for i in ids if ids.count(i) > 1})
    if duplicates:
        raise ReviewError(f"personal notes listed more than once: {duplicates}")
    result = []
    for row in rows:
        text = row.text.strip()
        if not row.keep or not text:
            continue
        if len(text) > MAX_PERSONAL_NOTE_CHARS:
            raise ReviewError(f"keep each note to {MAX_PERSONAL_NOTE_CHARS} characters")
        fields = {"kind": row.kind, "text": text}
        if row.id:
            result.append(known[row.id].model_copy(update=fields))
        else:
            result.append(PersonalNote(**fields))
    return result


def _merged(skills: list[Skill]) -> list[Skill]:
    """Rename skills to their canonical names, merging those that become one.

    Two skills merge only in a profile extracted before the taxonomy knew they are
    the same, such as "sklearn" and "scikit-learn". The merged skill keeps all their
    evidence and the higher of the candidate's levels, and loses its estimate, so the
    skill is estimated again from the combined evidence.
    """
    merged: dict[str, Skill] = {}
    for s in skills:
        name = canonical_skill(s.name)
        first = merged.get(name)
        if first is None:
            merged[name] = s.model_copy(update={"name": name})
            continue
        levels = [x for x in (first.self_level, s.self_level) if x is not None]
        merged[name] = first.model_copy(
            update={
                "category": first.category or s.category,
                "self_level": max(levels) if levels else None,
                "evidence_ids": first.evidence_ids
                + [i for i in s.evidence_ids if i not in first.evidence_ids],
                "estimate": None,
            }
        )
    return list(merged.values())


def _parse(sheet_text: str) -> _Sheet:
    try:
        data: Any = load_sheet(sheet_text)
    except yaml.YAMLError as e:
        raise ReviewError(f"the sheet isn't valid YAML: {e}") from e
    if not isinstance(data, dict):
        raise ReviewError("the sheet is empty or not a mapping")
    try:
        return _Sheet.model_validate(data)
    except ValidationError as e:
        problems = "; ".join(
            f"{_where(data, err['loc'])}: {err['msg']}" for err in e.errors()
        )
        raise ReviewError(f"invalid values: {problems}") from e


def _where(data: dict, loc: tuple) -> str:
    """Name the item an error is in, e.g. 'skills "python" level', not 'skills.120'."""
    parts = [str(p) for p in loc]
    if len(loc) >= 2 and isinstance(loc[1], int):
        items = data.get(loc[0]) or []
        item = items[loc[1]] if loc[1] < len(items) else None
        label = (
            (item.get("name") or item.get("title")) if isinstance(item, dict) else None
        )
        if label:
            parts[1] = json.dumps(label, ensure_ascii=False)
    return " ".join(parts)


def _pruned(profile: Profile) -> Profile:
    """Drop evidence nothing refers to any more.

    Sources are kept even when unused: they record what the profile was built from.
    """
    used = {i for x in profile.experiences for i in x.evidence_ids}
    used |= {i for s in profile.skills for i in s.evidence_ids}
    used |= {i for s in profile.skills if s.estimate for i in s.estimate.evidence_ids}
    used |= {i for a in profile.achievements for i in a.evidence_ids}
    evidence = [e for e in profile.evidence if e.id in used]
    return Profile.model_validate(
        profile.model_copy(update={"evidence": evidence}).model_dump()
    )


def _quotes_by_id(profile: Profile) -> dict:
    kinds = {s.id: s.kind.value for s in profile.sources}
    return {e.id: f"{kinds[e.source_id]}: {e.quote}" for e in profile.evidence}


def _evidence_lines(ids: list, quotes: dict) -> list[str]:
    return [" ".join(quotes[i].split()) for i in ids if i in quotes]


def _s(value: str) -> str:
    """Quote a string as YAML, on one line."""
    return json.dumps(value, ensure_ascii=False)


def _d(value: date | None, precision: DatePrecision) -> str:
    """Write a date as 'YYYY' or as a quoted 'YYYY-MM', as precise as it is known."""
    text = format_partial_date(value, precision)
    return f'"{text}"' if "-" in text else text


def _parse_date(
    value: str | int | None, what: str
) -> tuple[date | None, DatePrecision]:
    """Read a sheet date and its precision; an empty date is unknown."""
    try:
        parsed = parse_partial_date(value)
    except ValueError:
        raise ReviewError(f"{what}: {value!r} isn't YYYY or YYYY-MM") from None
    return parsed or (None, DatePrecision.MONTH)
