"""What an employer sees of a ranked candidate, and what they ask for next.

The shortlist is anonymised: a candidate is shown by an alias made from their
profile id and the job's id together (an adjective and an animal or object, such as
"Cobalt Otter", unique within the job) and an abstract avatar drawn from it, never by
name. The same candidate is known by another alias on every other job, so two
employers can't link them. Every text from the profile goes through
`anonymise.redact`, as it does on the way to the LLM scorer. The employer sees what
the scorer saw: the headline, the roles, the quotes (once the employer reveals the
candidate) and, for each skill the rubric asks for, the candidate's own level and
the estimated level, so candidates can be compared on both. Awards and
certifications are shown only once the employer reveals the candidate: their names
are specific enough to identify someone. So are the candidate's notes about
themselves as a person, which are never used to rank.

For a rubric skill the candidate doesn't have, the employer sees an estimate
inferred from the skills it builds on (`infer_level`), marked as such. It is worked
out here, never stored, never used to rank and never shown to candidates.

From the shortlist, the employer reveals a candidate and then asks them to apply
(see `unapply.jobs.hiring`). Before that existed, both only recorded an `Intent`;
those are kept as history.
"""

from __future__ import annotations

import hashlib
from collections.abc import Iterable
from datetime import date, datetime
from enum import StrEnum
from uuid import UUID

from pydantic import BaseModel, Field

from unapply.jobs.board import skill_categories
from unapply.matching.anonymise import redact
from unapply.matching.baseline import held_experience, level
from unapply.matching.filters import ExperienceKind, experience_kind
from unapply.schemas import (
    AchievementKind,
    DatePrecision,
    PersonalKind,
    Profile,
    Rubric,
    SkillCategory,
    SkillLevel,
    SourceKind,
)
from unapply.taxonomy import Taxonomy, default_taxonomy

# Levels taken off the weakest parent skill in an inferred estimate: knowing the
# parts isn't the same as knowing the combination.
INFERRED_STEP = 1
# Share of the least sure parent's confidence an inferred estimate keeps.
INFERRED_CONFIDENCE_FACTOR = 0.5


class IntentKind(StrEnum):
    """What an employer asks for about a shortlisted candidate."""

    REVEAL = "reveal"
    REQUEST_APPLICATION = "request_application"


class Intent(BaseModel):
    """An early employer request about a candidate on a job's shortlist: history.

    Only the intent was recorded, before revealing and requesting applications
    were built (`unapply.jobs.hiring`), which replaced it. Kept as history; no
    longer made.

    Parameters
    ----------
    id : int or None
        Set by the database; None before it is stored.
    job_id : UUID
        The `Job.id` the candidate was shortlisted for.
    profile_id : UUID
        The candidate's profile, as the shortlist shows it.
    kind : IntentKind
        "reveal" or "request_application".
    recorded_at : datetime
        When it was asked for, local time.
    """

    id: int | None = None
    job_id: UUID
    profile_id: UUID
    kind: IntentKind
    recorded_at: datetime = Field(default_factory=datetime.now)


class SkillLevels(BaseModel):
    """A candidate's levels in one skill the rubric asks for.

    Parameters
    ----------
    skill : str
        The rubric's skill, canonical.
    own_level : SkillLevel or None
        The candidate's own level, if they gave one.
    estimated_level : SkillLevel or None
        The level their evidence supports, once estimated.
    confidence : float or None
        How sure the estimate is, from 0 to 1; None without an estimate.
    via : str or None
        The candidate's skill the levels come from when it isn't `skill` itself
        but one whose evidence counts for it through the taxonomy, such as "dbt"
        for "sql". None when the candidate has the skill itself, or no skill
        that counts for it (then there is no own level).
    inferred_from : list of str or None
        The skills this one builds on, sorted, when the estimated level and
        confidence are inferred from them because the candidate has neither the
        skill nor one that counts for it. None when nothing is inferred.
    """

    skill: str
    own_level: SkillLevel | None = None
    estimated_level: SkillLevel | None = None
    confidence: float | None = None
    via: str | None = None
    inferred_from: list[str] | None = None


class AnonymousEvidence(BaseModel):
    """A quote from the candidate's material, with names and contacts removed.

    Parameters
    ----------
    id : UUID
        The `Evidence.id`, as cited by criterion scores.
    source : str
        Where it is from: "cv", "linkedin", "github", "free_text", or "candidate
        statement" for an interview answer.
    quote : str
        The quote, redacted.
    """

    id: UUID
    source: str
    quote: str


class TrackRecordFit(BaseModel):
    """Whether a candidate meets an experience or certification criterion.

    Shown to employers before a reveal, so it names no organisation, certificate,
    issuer or quote.

    Parameters
    ----------
    criterion_id : UUID
        The rubric's criterion.
    held : bool
        Whether a role shows the experience, or they have the certification. Not
        whether they have enough years.
    years : float or None
        Years across the roles that show it; None for certifications and for roles
        without dates.
    roles : int
        How many roles show it; 0 for certifications.
    """

    criterion_id: UUID
    held: bool
    years: float | None = None
    roles: int = 0


class AnonymousExperience(BaseModel):
    """A role, project or education, with names and contacts removed.

    Parameters
    ----------
    title : str
        Role or programme title.
    organisation : str
        Employer, client or institution.
    start : date or None
        When it started, if known.
    end : date or None
        When it ended; None means now or unknown.
    start_precision : DatePrecision
        Whether `start` is known to the month or only to the year.
    end_precision : DatePrecision
        The same for `end`.
    summary : str
        What the candidate did.
    kind : ExperienceKind
        Work, education or a personal project (see `experience_kind`).
    track_record : list of str
        What the role shows they have done (`unapply.track_record`).
    """

    title: str
    organisation: str
    start: date | None = None
    end: date | None = None
    start_precision: DatePrecision = DatePrecision.MONTH
    end_precision: DatePrecision = DatePrecision.MONTH
    summary: str = ""
    kind: ExperienceKind = ExperienceKind.WORK
    track_record: list[str] = Field(default_factory=list)


class AnonymousAchievement(BaseModel):
    """An award or a certification, with names and contacts removed.

    Parameters
    ----------
    kind : AchievementKind
        An award or a certification.
    name : str
        What it is called.
    issuer : str
        Who gave it.
    received : date or None
        When, if known.
    received_precision : DatePrecision
        Whether `received` is known to the month or only to the year.
    description : str
        What it was for.
    """

    kind: AchievementKind
    name: str
    issuer: str = ""
    received: date | None = None
    received_precision: DatePrecision = DatePrecision.MONTH
    description: str = ""


class AnonymousPersonalNote(BaseModel):
    """A note about the candidate as a person, with names and contacts removed.

    Parameters
    ----------
    kind : PersonalKind
        What it is about: a trait, an interest, family, or something else.
    text : str
        The note, in the candidate's words.
    """

    kind: PersonalKind
    text: str


class AnonymousCandidate(BaseModel):
    """A candidate as an employer sees them on a shortlist, before any reveal.

    Parameters
    ----------
    profile_id : UUID
        The candidate's profile, as in the ranking.
    alias : str
        What to call them, such as "Cobalt Otter", from the profile id.
    avatar : int
        The alias's number, for the frontend to draw their avatar from.
    headline : str
        One-line summary, redacted.
    experiences : list of AnonymousExperience
        Their roles, in profile order.
    evidence : list of AnonymousEvidence
        Every quote, so cited evidence can be shown; empty where quotes are
        hidden (on the shortlist, until the candidate is revealed). Role
        summaries are empty there too.
    skills : list of SkillLevels
        Levels in each skill the rubric asks for, in chart order
        (`chart_skills`).
    achievements : list of AnonymousAchievement
        Their awards and certifications; empty where quotes are hidden, like the
        role summaries.
    personal_notes : list of AnonymousPersonalNote
        What they wrote about themselves as a person; empty where quotes are
        hidden. Shown to people only, never used to rank.
    track_record : list of TrackRecordFit
        One per experience criterion and certification criterion, in rubric order
        (`track_record_fits`).
    """

    profile_id: UUID
    alias: str
    avatar: int
    headline: str
    experiences: list[AnonymousExperience]
    evidence: list[AnonymousEvidence]
    skills: list[SkillLevels]
    achievements: list[AnonymousAchievement] = Field(default_factory=list)
    personal_notes: list[AnonymousPersonalNote] = Field(default_factory=list)
    track_record: list[TrackRecordFit] = Field(default_factory=list)


# Words for aliases: neutral colours, textures, weather and patterns, then animals and
# everyday objects. None is a person's name (so "Amber", "Robin" or "Jade" are left
# out), none judges the person ("Swift", "Clever") or hints at a body, age, gender or
# skin colour ("Tiny", "Old", "Ivory", "Walrus"). 48 x 40 = 1920 aliases.
ADJECTIVES = (
    "Azure", "Cobalt", "Cinnabar", "Crimson", "Cyan", "Inky", "Lilac", "Teal",
    "Mustard", "Cerulean", "Magenta", "Minty", "Navy", "Plum", "Turquoise",
    "Vermilion", "Chartreuse", "Aqua", "Cloudy", "Foggy", "Frosty", "Breezy",
    "Starry", "Lunar", "Solar", "Polar", "Mossy", "Leafy", "Pebbled", "Velvet",
    "Woolly", "Glassy", "Marble", "Granite", "Quartz", "Cedar", "Birch", "Spruce",
    "Striped", "Spotted", "Dotted", "Checkered", "Spiral", "Zigzag", "Wavy",
    "Tidal", "Rainy", "Snowy",
)  # fmt: skip
NOUNS = (
    "Otter", "Heron", "Badger", "Puffin", "Lynx", "Kestrel", "Gecko", "Ibis",
    "Marmot", "Narwhal", "Pelican", "Tapir", "Toucan", "Wombat", "Yak", "Zebra",
    "Beaver", "Bison", "Dolphin", "Falcon", "Ferret", "Koala", "Lemur", "Moose",
    "Newt", "Octopus", "Panda", "Quokka", "Salmon", "Seal", "Kettle", "Lantern",
    "Compass", "Anchor", "Comet", "Pebble", "Acorn", "Teapot", "Kite", "Glacier",
)  # fmt: skip
ALIASES = len(ADJECTIVES) * len(NOUNS)


class Identity(BaseModel):
    """What an employer knows a candidate by before a reveal.

    Parameters
    ----------
    alias : str
        An adjective and an animal or object, such as "Cobalt Otter".
    avatar : int
        The alias's number, from 0 to `ALIASES` - 1, from which the frontend draws
        the candidate's abstract avatar, so two aliases never share one.
    """

    alias: str
    avatar: int


def _identity(index: int) -> Identity:
    """Name the alias with a number."""
    adjective, noun = divmod(index, len(NOUNS))
    return Identity(alias=f"{ADJECTIVES[adjective]} {NOUNS[noun]}", avatar=index)


def _index(profile_id: UUID, job_id: UUID | None) -> int:
    """Pick a candidate's preferred alias number on a job from both ids.

    With no job, from the profile id alone: the identity a candidate is shown as an
    example of how employers see them.
    """
    job = job_id.bytes if job_id is not None else b""
    digest = hashlib.sha256(job + profile_id.bytes).digest()
    return int.from_bytes(digest[:8], "big") % ALIASES


def identity(profile_id: UUID, job_id: UUID | None) -> Identity:
    """Make a candidate's alias and avatar on a job from the two ids alone.

    Parameters
    ----------
    profile_id : UUID
        The candidate's profile.
    job_id : UUID or None
        The job (`Job.id`); None for the example the candidate sees of how
        employers see them, made the same way from the profile id alone.

    Returns
    -------
    Identity
        The same for as long as the profile and the job are, and unrelated to the
        candidate's identity on any other job. Two candidates can share it; use
        `identities` for everyone on a job, which never gives one twice.
    """
    return _identity(_index(profile_id, job_id))


def identities(profile_ids: Iterable[UUID], job_id: UUID) -> dict[UUID, Identity]:
    """Give each of a job's candidates an alias and avatar no one else on it has.

    Parameters
    ----------
    profile_ids : iterable of UUID
        The job's candidates. Up to `ALIASES` of them.
    job_id : UUID
        The job (`Job.id`).

    Returns
    -------
    dict of UUID to Identity
        Each candidate's `identity`, unless a candidate with a lower profile id
        already has it; then the next free alias number after it. Each depends only
        on the profile ids, not on their order.

    Raises
    ------
    ValueError
        If there are more candidates than aliases.
    """
    ids = sorted(set(profile_ids))
    if len(ids) > ALIASES:
        raise ValueError(f"only {ALIASES} aliases for {len(ids)} candidates")
    taken: set[int] = set()
    found: dict[UUID, Identity] = {}
    for profile_id in ids:
        index = _index(profile_id, job_id)
        while index in taken:
            index = (index + 1) % ALIASES
        taken.add(index)
        found[profile_id] = _identity(index)
    return found


def alias(profile_id: UUID, job_id: UUID) -> str:
    """Make the name an employer knows a candidate by on a job before a reveal.

    Parameters
    ----------
    profile_id : UUID
        The candidate's profile.
    job_id : UUID
        The job (`Job.id`).

    Returns
    -------
    str
        `identity(profile_id, job_id).alias`, such as "Cobalt Otter". It says
        nothing about the person, and stays the same for as long as the profile and
        the job do.
    """
    return identity(profile_id, job_id).alias


def rubric_skills(rubric: Rubric, taxonomy: Taxonomy | None = None) -> list[str]:
    """List the skills a rubric's criteria ask for, once each.

    Parameters
    ----------
    rubric : Rubric
        The rubric.
    taxonomy : Taxonomy or None, optional
        To canonicalise the names, by default `default_taxonomy()`.

    Returns
    -------
    list of str
        Canonical names, in the order of the criteria; criteria without a skill
        are skipped.
    """
    taxonomy = taxonomy or default_taxonomy()
    skills: list[str] = []
    for c in rubric.criteria:
        if c.skill and (name := taxonomy.canonical(c.skill)) not in skills:
            skills.append(name)
    return skills


def rubric_categories(
    rubric: Rubric, taxonomy: Taxonomy | None = None
) -> dict[str, SkillCategory]:
    """Look up the category of every skill a rubric's criteria ask for.

    Certifications are included, although `chart_skills` leaves them out: they are
    still shown by name, in their category's colour.

    Parameters
    ----------
    rubric : Rubric
        The rubric.
    taxonomy : Taxonomy or None, optional
        Where to look, by default `default_taxonomy()`.

    Returns
    -------
    dict of str to SkillCategory
        Keyed both by canonical name and by the name as a criterion writes it,
        which may be a synonym; skills without a known category are left out.
    """
    taxonomy = taxonomy or default_taxonomy()
    written = [c.skill for c in rubric.criteria if c.skill]
    return skill_categories(rubric_skills(rubric, taxonomy) + written, taxonomy)


def chart_skills(rubric: Rubric, taxonomy: Taxonomy | None = None) -> list[str]:
    """List the skills a rubric asks for in the order of the shortlist's chart.

    Parameters
    ----------
    rubric : Rubric
        The rubric.
    taxonomy : Taxonomy or None, optional
        To canonicalise and relate the names, by default `default_taxonomy()`.

    Returns
    -------
    list of str
        `rubric_skills` without certifications, which are shown as held or not
        (`track_record_fits`), grouped by category with related skills together
        (`Taxonomy.chart_order`).
    """
    taxonomy = taxonomy or default_taxonomy()
    skills = [
        s for s in rubric_skills(rubric, taxonomy) if not is_certification(s, taxonomy)
    ]
    return taxonomy.chart_order(skills)


def is_certification(skill: str, taxonomy: Taxonomy) -> bool:
    """Say whether the taxonomy knows a skill as a certification.

    Parameters
    ----------
    skill : str
        Canonical name or synonym.
    taxonomy : Taxonomy
        The skill taxonomy.

    Returns
    -------
    bool
        True if its category is certification.
    """
    known = taxonomy.get(skill)
    return known is not None and known.category == SkillCategory.CERTIFICATION


def track_record_fits(
    profile: Profile,
    rubric: Rubric,
    taxonomy: Taxonomy | None = None,
    today: date | None = None,
) -> list[TrackRecordFit]:
    """Say which experience and certification criteria a candidate has.

    Parameters
    ----------
    profile : Profile
        The candidate's profile.
    rubric : Rubric
        The rubric.
    taxonomy : Taxonomy or None, optional
        By default `default_taxonomy()`.
    today : date or None, optional
        The date current roles run to, by default today.

    Returns
    -------
    list of TrackRecordFit
        In rubric order. A certification is held if they list it, or one that
        counts for it, as a certification or as a skill.
    """
    taxonomy = taxonomy or default_taxonomy()
    fits = []
    for c in rubric.criteria:
        if c.experience:
            found = held_experience(profile, c.experience, today)
            fits.append(
                TrackRecordFit(
                    criterion_id=c.id,
                    held=bool(found.roles),
                    years=None if found.years is None else round(found.years, 1),
                    roles=len(found.roles),
                )
            )
        elif c.skill and is_certification(c.skill, taxonomy):
            wanted = taxonomy.canonical(c.skill)
            names = {wanted, *taxonomy.supporting(wanted)}
            have = [s.name for s in profile.skills] + [
                a.name
                for a in profile.achievements
                if a.kind == AchievementKind.CERTIFICATION
            ]
            fits.append(
                TrackRecordFit(
                    criterion_id=c.id,
                    held=any(taxonomy.canonical(n) in names for n in have),
                )
            )
    return fits


def _held_levels(profile: Profile, wanted: str, taxonomy: Taxonomy) -> SkillLevels:
    """Take the levels of a canonical skill from the candidate's own skills only."""
    related = taxonomy.supporting(wanted)
    direct = [s for s in profile.skills if taxonomy.canonical(s.name) == wanted]
    others = [s for s in profile.skills if taxonomy.canonical(s.name) in related]
    found = direct[0] if direct else max(others, key=level, default=None)
    if found is None:
        return SkillLevels(skill=wanted)
    return SkillLevels(
        skill=wanted,
        own_level=found.self_level,
        estimated_level=found.estimate.level if found.estimate else None,
        confidence=found.estimate.confidence if found.estimate else None,
        via=None if direct else taxonomy.canonical(found.name),
    )


def infer_level(
    profile: Profile, skill: str, taxonomy: Taxonomy | None = None
) -> SkillLevels:
    """Estimate a skill from the skills it builds on, such as pyspark from spark.

    Only the skill's direct parents in the taxonomy count (`Taxonomy.parents`), and
    the candidate needs an estimated level in every one of them, from the parent
    itself or a skill that counts for it. Inferred levels are never built upon.

    Parameters
    ----------
    profile : Profile
        The candidate's profile, with estimates.
    skill : str
        The skill asked for, canonical or a synonym.
    taxonomy : Taxonomy or None, optional
        For synonyms and relations, by default `default_taxonomy()`.

    Returns
    -------
    SkillLevels
        The weakest parent's estimated level minus `INFERRED_STEP`, at least 1, with
        the lowest parent confidence times `INFERRED_CONFIDENCE_FACTOR` and the
        parents in `inferred_from`; no levels if the skill has no parents or one of
        them has no estimate. Never an own level.
    """
    taxonomy = taxonomy or default_taxonomy()
    wanted = taxonomy.canonical(skill)
    parents = taxonomy.parents(wanted)
    held = [_held_levels(profile, p, taxonomy) for p in parents]
    levels = [h.estimated_level for h in held if h.estimated_level is not None]
    confidences = [h.confidence for h in held if h.confidence is not None]
    if not parents or len(levels) < len(parents):
        return SkillLevels(skill=wanted)
    return SkillLevels(
        skill=wanted,
        estimated_level=SkillLevel(max(1, min(levels) - INFERRED_STEP)),
        confidence=min(confidences) * INFERRED_CONFIDENCE_FACTOR,
        inferred_from=parents,
    )


def skill_levels(
    profile: Profile, skill: str, taxonomy: Taxonomy | None = None
) -> SkillLevels:
    """Find a candidate's own and estimated level in a skill.

    Parameters
    ----------
    profile : Profile
        The candidate's profile.
    skill : str
        The skill asked for, canonical or a synonym.
    taxonomy : Taxonomy or None, optional
        For synonyms and related skills, by default `default_taxonomy()`.

    Returns
    -------
    SkillLevels
        From the candidate's skill itself if they have it; otherwise from the skill
        whose evidence counts for it with the highest level (as the baseline scorer
        weighs own and estimated levels), named in `via`; otherwise an estimate
        inferred from the skills it builds on (`infer_level`), if it can be.
    """
    taxonomy = taxonomy or default_taxonomy()
    wanted = taxonomy.canonical(skill)
    held = _held_levels(profile, wanted, taxonomy)
    has_it = held.via is not None or any(
        taxonomy.canonical(s.name) == wanted for s in profile.skills
    )
    return held if has_it else infer_level(profile, wanted, taxonomy)


def anonymous_candidate(
    profile: Profile,
    rubric: Rubric,
    names: list[str] | None = None,
    taxonomy: Taxonomy | None = None,
    *,
    known_as: Identity,
    quotes: bool = True,
    today: date | None = None,
) -> AnonymousCandidate:
    """Build the employer's view of a candidate on a job's shortlist.

    Parameters
    ----------
    profile : Profile
        The candidate's profile, with estimates.
    rubric : Rubric
        The rubric they were ranked against; its skills are the ones compared.
    names : list of str or None, optional
        Names to remove from every text, such as the candidate's GitHub username.
    taxonomy : Taxonomy or None, optional
        For synonyms and related skills, by default `default_taxonomy()`.
    known_as : Identity
        Their alias and avatar on this job (see `identities`).
    quotes : bool, optional
        Whether to include their quotes, the summaries of their roles and what
        each award or certification was for, which often repeat the material
        word for word, and their notes about themselves as a person, which can
        identify them and invite bias; by default True. The shortlist leaves them
        out until the employer reveals the candidate. Awards and certifications
        themselves (name, issuer, date) are always included.
    today : date or None, optional
        The date current roles run to, for years of track record; by default today.

    Returns
    -------
    AnonymousCandidate
        No name, no contact details, no source file names, and no claim support.
    """
    taxonomy = taxonomy or default_taxonomy()
    kinds = {s.id: s.kind for s in profile.sources}

    def text(value: str) -> str:
        return redact(value, names)

    def source(evidence_source: UUID) -> str:
        kind = kinds.get(evidence_source)
        if kind is None:
            return "unknown"
        return "candidate statement" if kind == SourceKind.INTERVIEW else kind.value

    return AnonymousCandidate(
        profile_id=profile.id,
        alias=known_as.alias,
        avatar=known_as.avatar,
        headline=text(profile.headline),
        experiences=[
            AnonymousExperience(
                title=text(x.title),
                organisation=text(x.organisation),
                start=x.start,
                end=x.end,
                start_precision=x.start_precision,
                end_precision=x.end_precision,
                summary=text(x.summary) if quotes else "",
                kind=experience_kind(x),
                track_record=[text(i) for i in x.track_record],
            )
            for x in profile.experiences
        ],
        evidence=[
            AnonymousEvidence(id=e.id, source=source(e.source_id), quote=text(e.quote))
            for e in profile.evidence
        ]
        if quotes
        else [],
        skills=[
            skill_levels(profile, s, taxonomy) for s in chart_skills(rubric, taxonomy)
        ],
        achievements=[
            AnonymousAchievement(
                kind=a.kind,
                name=text(a.name),
                issuer=text(a.issuer),
                received=a.received,
                received_precision=a.received_precision,
                description=text(a.description) if quotes else "",
            )
            for a in profile.achievements
        ],
        personal_notes=[
            AnonymousPersonalNote(kind=n.kind, text=text(n.text))
            for n in profile.personal_notes
        ]
        if quotes
        else [],
        track_record=track_record_fits(profile, rubric, taxonomy, today),
    )
