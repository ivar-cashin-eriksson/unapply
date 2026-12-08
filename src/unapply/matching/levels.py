"""Which level a candidate has in a skill, held or inferred.

Shared by the baseline scorer, the LLM scorer and the employer's shortlist, so a
candidate's rank agrees with the levels shown beside it.

A level comes from the candidate's skill itself, or from one whose evidence counts
for it through the taxonomy ("dbt" for "sql"). With neither, it can be **inferred**
from the skills it builds on (`infer_level`: pyspark from python and spark). An
inferred level is worked out when needed, never stored and never shown to
candidates.
"""

from __future__ import annotations

from typing import Literal
from uuid import UUID

from pydantic import BaseModel

from unapply.schemas import Profile, Skill, SkillLevel
from unapply.taxonomy import Taxonomy, default_taxonomy

# Levels taken off the weakest parent skill in an inferred estimate: knowing the
# parts isn't the same as knowing the combination.
INFERRED_STEP = 1
# Share of the least sure parent's confidence an inferred estimate keeps.
INFERRED_CONFIDENCE_FACTOR = 0.5


# Which levels the baseline uses: both, blended by the estimate's confidence, or one.
Levels = Literal["blend", "own", "estimated"]
LEVELS: tuple[Levels, ...] = ("blend", "own", "estimated")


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


def level(skill: Skill, levels: Levels = "blend") -> float:
    """Work out the level the baseline uses for a skill.

    Parameters
    ----------
    skill : Skill
        The candidate's skill.
    levels : {"blend", "own", "estimated"}, optional
        Which levels to use, by default both.

    Returns
    -------
    float
        From 1 to 5. "blend": the estimate and the candidate's own level weighted
        by the estimate's confidence, either alone if only one is there. "own"
        or "estimated": only that level. 1 (aware) if the level used is missing.
    """
    own = int(skill.self_level) if skill.self_level else None
    if levels == "own":
        return float(own or SkillLevel.AWARE)
    if levels == "estimated":
        return float(int(skill.estimate.level) if skill.estimate else SkillLevel.AWARE)
    if skill.estimate is None:
        return float(own or SkillLevel.AWARE)
    estimated = int(skill.estimate.level)
    if own is None:
        return float(estimated)
    c = skill.estimate.confidence
    return c * estimated + (1 - c) * own


def held_skill(profile: Profile, wanted: str, taxonomy: Taxonomy) -> Skill | None:
    """Find the skill in a profile that stands for a canonical skill.

    Parameters
    ----------
    profile : Profile
        The candidate's profile.
    wanted : str
        The skill asked for, canonical.
    taxonomy : Taxonomy
        For synonyms and related skills.

    Returns
    -------
    Skill or None
        The skill itself if they have it; otherwise the one with the highest level
        among those whose evidence counts for it; None if they have neither.
    """
    related = taxonomy.supporting(wanted)
    direct = [s for s in profile.skills if taxonomy.canonical(s.name) == wanted]
    others = [s for s in profile.skills if taxonomy.canonical(s.name) in related]
    return direct[0] if direct else max(others, key=level, default=None)


def _held_levels(profile: Profile, wanted: str, taxonomy: Taxonomy) -> SkillLevels:
    """Take the levels of a canonical skill from the candidate's own skills only."""
    found = held_skill(profile, wanted, taxonomy)
    if found is None:
        return SkillLevels(skill=wanted)
    direct = taxonomy.canonical(found.name) == wanted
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


def inferred_parents(
    profile: Profile, inferred: SkillLevels, taxonomy: Taxonomy | None = None
) -> list[Skill]:
    """List the candidate's skills that an inferred level rests on.

    Parameters
    ----------
    profile : Profile
        The candidate's profile.
    inferred : SkillLevels
        As returned by `infer_level` for this profile.
    taxonomy : Taxonomy or None, optional
        The one it was inferred with, by default `default_taxonomy()`.

    Returns
    -------
    list of Skill
        For each skill in `inferred_from`, the one in the profile that stands for it
        (`held_skill`); empty if nothing is inferred.
    """
    taxonomy = taxonomy or default_taxonomy()
    held = (held_skill(profile, p, taxonomy) for p in inferred.inferred_from or [])
    return [s for s in held if s is not None]


def skill_evidence(skill: Skill) -> list[UUID]:
    """List the evidence behind a skill and behind its estimate.

    Parameters
    ----------
    skill : Skill
        The candidate's skill.

    Returns
    -------
    list of UUID
        `Evidence.id`s, each once, the skill's own first.
    """
    ids = list(skill.evidence_ids)
    if skill.estimate:
        ids += [i for i in skill.estimate.evidence_ids if i not in ids]
    return ids
