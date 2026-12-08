"""The baseline scorer: scores criteria in plain code, without a model.

It is fully deterministic and free, so it is the reference the LLM scorer is
compared with, and a fallback. For each criterion that names a skill it finds the
candidate's skill, or skills whose evidence counts for it through the taxonomy
("dbt" for "sql"), and scores:

    score = level fit x evidence factor (x RELATED_FACTOR for a related skill)

- **Level fit** compares the candidate's level with the criterion's `min_level`
  (WORKING if it sets none): `min(1, level / min_level) ** 2`. The level blends the
  estimate and the candidate's own level by the estimate's confidence, so a sure
  estimate counts and an unsure one leaves room for the candidate's word.
- **Evidence factor** counts the quotes from the candidate's documents behind the
  skill: none (only their own statements) 0.5, one 0.9, two or more 1.

A certification the candidate lists (an `Achievement` of kind certification) counts
too when its name maps to the criterion's skill, or to a skill whose evidence counts
for it: as a skill at CERTIFICATION_LEVEL (working), whatever `levels` is, since a
certificate shows a passed exam rather than how well the candidate does the work.
Its evidence factor counts the quotes behind the entry, so one the candidate typed in
themselves counts for half. The reason doesn't name the certification or its issuer,
which employers see only once they reveal the candidate. The skill or the certification that scores higher wins.

A criterion that names an **experience** instead (`unapply.track_record`: "people
management", "banking") is scored on the roles whose `track_record` has it, or an item
that counts for it ("e-commerce" for "retail"):

    score = fit x evidence factor

where fit is 1 when no `min_years` is asked, otherwise `min(1, years / min_years)`
(years being the union of those roles' dates), and the evidence factor counts the
document quotes behind those roles.

Each score comes with a reason in plain sentences, which employers read on the
shortlist: the levels, what the job asks for and the quotes behind it, not the
arithmetic above.

Criteria that name neither are not scored: the baseline can't read them. `Match.total` then averages over the others.

With neither the skill, a related one nor a certification, a level **inferred** from
the skills it builds on (`levels.infer_level`: pyspark from python and spark) counts
for INFERRED_FACTOR, with the evidence factor of the least backed of those skills.
It is inferred from estimates, so `levels="own"` never counts it: the job board's
fit band, which candidates see, rests on their own levels alone.

With `levels="own"` or `levels="estimated"` it uses only one of the two levels, so
the shortlist can show a candidate's score on their own rating beside their score
on the estimate from their evidence (`own_and_estimated`).
"""

from __future__ import annotations

from dataclasses import dataclass
from datetime import date
from uuid import UUID

from unapply.matching.filters import years_spanned
from unapply.matching.levels import (
    LEVELS,
    Levels,
    infer_level,
    inferred_parents,
    level,
    skill_evidence,
)
from unapply.matching.scoring import ScoringResult
from unapply.schemas import (
    Achievement,
    AchievementKind,
    Criterion,
    CriterionScore,
    Experience,
    Profile,
    Rubric,
    Skill,
    SkillLevel,
    SourceKind,
)
from unapply.taxonomy import Taxonomy, default_taxonomy
from unapply.track_record import canonical as canonical_experience
from unapply.track_record import counts_for

BASELINE_MODEL = "baseline-v1"
# The level asked for when a criterion sets none: "experience with X".
DEFAULT_MIN_LEVEL = SkillLevel.WORKING
# Evidence factor by number of document quotes: 0, 1, 2 or more.
EVIDENCE_FACTORS = (0.5, 0.9, 1.0)
# Evidence for a related skill ("dbt" for "sql") counts for less than direct evidence.
RELATED_FACTOR = 0.75
# An inferred level is a guess with no evidence for the skill itself, so it counts
# for less than a related skill.
INFERRED_FACTOR = 0.5
# The level a certification counts as for its skill: it shows a passed exam, so it
# meets "experience with X" but not "advanced X" on its own.
CERTIFICATION_LEVEL = SkillLevel.WORKING


class BaselineScorer:
    """Score criteria from skill levels and evidence counts, without a model.

    Parameters
    ----------
    taxonomy : Taxonomy or None, optional
        For skills whose evidence counts for a criterion's skill, by default
        `default_taxonomy()`.
    levels : {"blend", "own", "estimated"}, optional
        Which levels to use (see `level`): by default both, blended by the
        estimate's confidence. Only "blend" is used for rankings; the others give
        the shortlist's own and estimated scores.
    today : date or None, optional
        The date current roles run to, for years of experience; by default today.
    """

    name = "baseline"
    model = BASELINE_MODEL

    def __init__(
        self,
        taxonomy: Taxonomy | None = None,
        levels: Levels = "blend",
        today: date | None = None,
    ) -> None:
        if levels not in LEVELS:
            raise ValueError(
                f"unknown levels {levels!r}; use one of {', '.join(LEVELS)}"
            )
        self.taxonomy = taxonomy or default_taxonomy()
        self.levels = levels
        self.today = today

    def score(self, profile: Profile, rubric: Rubric) -> ScoringResult:
        """Score every criterion that names a skill or an experience.

        Parameters
        ----------
        profile : Profile
            The candidate's profile.
        rubric : Rubric
            The rubric to score against.

        Returns
        -------
        ScoringResult
            One score per such criterion, in rubric order, and a problem
            for each criterion it couldn't score.
        """
        scores, problems = [], []
        for c in rubric.criteria:
            if c.experience:
                scores.append(self.score_experience(profile, c))
                continue
            if not c.skill:
                problems.append(
                    f"{c.description}: names no skill or experience, so the baseline "
                    "doesn't score it"
                )
                continue
            scores.append(self.score_criterion(profile, c))
        return ScoringResult(scores=scores, problems=problems)

    def score_criterion(self, profile: Profile, criterion: Criterion) -> CriterionScore:
        """Score one criterion that names a skill.

        Parameters
        ----------
        profile : Profile
            The candidate's profile.
        criterion : Criterion
            The criterion; its `skill` must be set.

        Returns
        -------
        CriterionScore
            The best score of the skill itself and the skills whose evidence counts
            for it, with the evidence it rests on. Without any, the score of an
            inferred level, if there is one.
        """
        wanted = self.taxonomy.canonical(criterion.skill or "")
        need = int(criterion.min_level or DEFAULT_MIN_LEVEL)
        related = self.taxonomy.supporting(wanted)
        documents = _document_evidence(profile)
        best: tuple[float, Skill, bool] | None = None
        for s in profile.skills:
            name = self.taxonomy.canonical(s.name)
            if name != wanted and name not in related:
                continue
            direct = name == wanted
            score = _fit(level(s, self.levels), need) * _evidence_factor(s, documents)
            if not direct:
                score *= RELATED_FACTOR
            # Ties go to the skill itself, then to the first in the profile.
            if (
                best is None
                or score > best[0]
                or (score == best[0] and direct > best[2])
            ):
                best = (score, s, direct)
        certified = self._best_certification(profile, wanted, need, documents)
        # A certification wins only if it scores higher than the best skill.
        if certified is not None and (best is None or certified[0] > best[0]):
            score, entry, direct = certified
            return CriterionScore(
                criterion_id=criterion.id,
                score=round(score, 2),
                rationale=_certification_rationale(
                    entry, wanted, need, direct, documents
                ),
                evidence_ids=list(entry.evidence_ids),
            )
        if best is None:
            if self.levels != "own":
                inferred = self._score_inferred(
                    profile, criterion, wanted, need, documents
                )
                if inferred is not None:
                    return inferred
            return CriterionScore(
                criterion_id=criterion.id,
                score=0.0,
                rationale=f"No {wanted} or related skill in the profile.",
            )
        score, skill, direct = best
        return CriterionScore(
            criterion_id=criterion.id,
            score=round(score, 2),
            rationale=_rationale(skill, wanted, need, direct, documents, self.levels),
            evidence_ids=skill_evidence(skill),
        )

    def score_experience(
        self, profile: Profile, criterion: Criterion
    ) -> CriterionScore:
        """Score one criterion that names a track record item.

        Parameters
        ----------
        profile : Profile
            The candidate's profile.
        criterion : Criterion
            The criterion; its `experience` must be set.

        Returns
        -------
        CriterionScore
            From the roles that show it. The reason gives years and the number of
            roles, never organisations, as employers see it before a reveal.
        """
        found = held_experience(profile, criterion.experience or "", self.today)
        if not found.roles:
            return CriterionScore(
                criterion_id=criterion.id,
                score=0.0,
                rationale=(
                    f"No role in their profile shows {criterion.experience} experience."
                ),
            )
        need = criterion.min_years
        fit = 1.0 if not need else min(1.0, (found.years or 0.0) / need)
        documents = _document_evidence(profile)
        ids = list(dict.fromkeys(i for x in found.roles for i in x.evidence_ids))
        n = sum(i in documents for i in ids)
        factor = EVIDENCE_FACTORS[min(n, len(EVIDENCE_FACTORS) - 1)]
        count = len(found.roles)
        roles = f"{count} role{'s' if count != 1 else ''}"
        item = criterion.experience
        if found.years is None:
            held = f"Has {item} experience in {roles}, with no dates given."
        else:
            years = _years(round(found.years, 1))
            held = f"Has about {years} of {item} experience, across {roles}."
        asked = f" The job asks for {_years(need)}." if need else ""
        return CriterionScore(
            criterion_id=criterion.id,
            score=round(fit * factor, 2),
            rationale=f"{held}{asked} {_quotes(n)}",
            evidence_ids=ids,
        )

    def _score_inferred(
        self,
        profile: Profile,
        criterion: Criterion,
        wanted: str,
        need: int,
        documents: set[UUID],
    ) -> CriterionScore | None:
        """Score a skill from the level inferred for it, or None if there is none."""
        inferred = infer_level(profile, wanted, self.taxonomy)
        if inferred.estimated_level is None:
            return None
        parents = inferred_parents(profile, inferred, self.taxonomy)
        score = (
            _fit(float(inferred.estimated_level), need)
            * min(_evidence_factor(s, documents) for s in parents)
            * INFERRED_FACTOR
        )
        return CriterionScore(
            criterion_id=criterion.id,
            score=round(score, 2),
            rationale=_inferred_rationale(
                wanted,
                int(inferred.estimated_level),
                inferred.inferred_from or [],
                need,
                min(sum(i in documents for i in skill_evidence(s)) for s in parents),
            ),
            evidence_ids=list(
                dict.fromkeys(i for s in parents for i in skill_evidence(s))
            ),
        )

    def _best_certification(
        self, profile: Profile, wanted: str, need: int, documents: set[UUID]
    ) -> tuple[float, Achievement, bool] | None:
        """Find the certification that scores highest for a skill, if any.

        Parameters
        ----------
        profile : Profile
            The candidate's profile.
        wanted : str
            The criterion's skill, canonical.
        need : int
            The level the criterion asks for.
        documents : set of UUID
            Evidence from the candidate's documents.

        Returns
        -------
        tuple of (float, Achievement, bool) or None
            The score, the certification and whether it is for the skill itself
            rather than a related one; None if no certification counts.
        """
        related = self.taxonomy.supporting(wanted)
        best: tuple[float, Achievement, bool] | None = None
        for a in profile.achievements:
            if a.kind != AchievementKind.CERTIFICATION:
                continue
            name = self.taxonomy.canonical(a.name)
            if name != wanted and name not in related:
                continue
            direct = name == wanted
            n = sum(i in documents for i in a.evidence_ids)
            score = (
                _fit(float(CERTIFICATION_LEVEL), need)
                * EVIDENCE_FACTORS[min(n, len(EVIDENCE_FACTORS) - 1)]
            )
            if not direct:
                score *= RELATED_FACTOR
            if (
                best is None
                or score > best[0]
                or (score == best[0] and direct > best[2])
            ):
                best = (score, a, direct)
        return best


@dataclass(frozen=True)
class HeldExperience:
    """How a profile shows a track record item.

    Parameters
    ----------
    roles : list of Experience
        The roles that show it; empty if none does.
    years : float or None
        The union of their dates in years, overlaps counted once. None if none of
        them has a start date.
    """

    roles: list[Experience]
    years: float | None


def held_experience(
    profile: Profile, item: str, today: date | None = None
) -> HeldExperience:
    """Find the roles that show a track record item, and for how long.

    Parameters
    ----------
    profile : Profile
        The candidate's profile.
    item : str
        The item asked for; narrower items count too (`counts_for`).
    today : date or None, optional
        Where a role without an end runs to, by default today.

    Returns
    -------
    HeldExperience
        The roles and their years. A date known only to the year is taken as 1
        January, as the "years of experience" filter does.
    """
    names = counts_for(item)
    roles = [
        x
        for x in profile.experiences
        if names & {canonical_experience(i) for i in x.track_record}
    ]
    return HeldExperience(roles=roles, years=years_spanned(roles, today))


def _fit(level: float, need: int) -> float:
    return min(1.0, level / need) ** 2


def _document_evidence(profile: Profile) -> set[UUID]:
    """Evidence from the candidate's documents, not their own interview statements."""
    statements = {s.id for s in profile.sources if s.kind == SourceKind.INTERVIEW}
    return {e.id for e in profile.evidence if e.source_id not in statements}


def _evidence_factor(skill: Skill, documents: set[UUID]) -> float:
    n = sum(i in documents for i in skill_evidence(skill))
    return EVIDENCE_FACTORS[min(n, len(EVIDENCE_FACTORS) - 1)]


def _rationale(
    skill: Skill,
    wanted: str,
    need: int,
    direct: bool,
    documents: set[UUID],
    levels: Levels = "blend",
) -> str:
    """Say why a skill scores as it does, in sentences an employer can read."""
    own = int(skill.self_level) if skill.self_level else None
    estimated = int(skill.estimate.level) if skill.estimate else None
    if own and estimated:
        held = (
            f"Rates themselves {own} out of 5 in {skill.name}; "
            f"their material supports {estimated}."
        )
    elif own:
        held = (
            f"Rates themselves {own} out of 5 in {skill.name}; "
            "no level has been estimated from their material."
        )
    elif estimated:
        held = (
            f"Their material supports {estimated} out of 5 in {skill.name}; "
            "they haven't rated themselves."
        )
    else:
        held = f"Lists {skill.name} without a level, so it counts as 1 out of 5."
    only = {
        "blend": "",
        "own": " Scored on their own rating only.",
        "estimated": " Scored on the estimated level only.",
    }[levels]
    n = sum(i in documents for i in skill_evidence(skill))
    return f"{held} {_asked(wanted, need, direct)} {_quotes(n)}{only}"


def _certification_rationale(
    entry: Achievement, wanted: str, need: int, direct: bool, documents: set[UUID]
) -> str:
    """Say why a certification counts, without its name or issuer.

    Employers see the rationale on the shortlist, before they reveal the candidate,
    and a certification's name or issuer can identify someone (see
    `unapply.matching.shortlist`), so it is called by the criterion's skill.
    """
    n = sum(i in documents for i in entry.evidence_ids)
    subject = wanted if direct else "a related skill"
    return (
        f"Holds a certification in {subject}, which counts as level "
        f"{int(CERTIFICATION_LEVEL)} out of 5. {_asked(wanted, need, direct)} "
        f"{_quotes(n)}"
    )


def _inferred_rationale(
    wanted: str, inferred: int, parents: list[str], need: int, fewest: int
) -> str:
    """Say that a level is inferred and from what, in sentences for an employer.

    `fewest` is the number of document quotes behind the least backed parent.
    """
    names = " and ".join([", ".join(parents[:-1]), parents[-1]][len(parents) == 1 :])
    if not fewest:
        backing = "Their documents don't back all of what it is inferred from."
    else:
        backing = (
            f"At least {fewest} quote{'s' if fewest != 1 else ''} from their documents "
            f"back{'s' if fewest == 1 else ''} each skill it is inferred from."
        )
    return (
        f"No {wanted} in their profile; inferred as {inferred} out of 5 from {names}. "
        f"The job asks for {need}, and an inferred level counts for less. {backing}"
    )


def _asked(wanted: str, need: int, direct: bool) -> str:
    if direct:
        return f"The job asks for {need}."
    return f"The job asks for {need} in {wanted}, so a related skill counts for less."


def _quotes(n: int) -> str:
    if not n:
        return "No quotes from their documents back this."
    return f"Backed by {n} quote{'s' if n != 1 else ''} from their documents."


def _years(years: float) -> str:
    return f"{years:g} year{'' if years == 1 else 's'}"


def own_and_estimated(
    profile: Profile,
    rubric: Rubric,
    taxonomy: Taxonomy | None = None,
    today: date | None = None,
) -> tuple[float, float]:
    """Score a candidate with the baseline on their own levels, then on the estimate.

    Free and deterministic. Shown beside the ranking's total, which still sets the
    rank: how the candidate fits on their own rating, and on what their evidence
    supports.

    Parameters
    ----------
    profile : Profile
        The candidate's profile, with estimates.
    rubric : Rubric
        The rubric to score against.
    taxonomy : Taxonomy or None, optional
        By default `default_taxonomy()`.
    today : date or None, optional
        The date current roles run to, by default today.

    Returns
    -------
    tuple of float
        The own and the estimated total, each from 0 to 1 and rounded to 4
        places, weighted as `Match.total` is.
    """
    taxonomy = taxonomy or default_taxonomy()
    return (
        _total(BaselineScorer(taxonomy, "own", today).score(profile, rubric), rubric),
        _total(
            BaselineScorer(taxonomy, "estimated", today).score(profile, rubric),
            rubric,
        ),
    )


def own_total(
    profile: Profile,
    rubric: Rubric,
    taxonomy: Taxonomy | None = None,
    today: date | None = None,
) -> float:
    """Score a candidate with the baseline on their own levels only.

    Free and deterministic: the candidate's fit for a job as they rated
    themselves, for the job board's fit band (`unapply.jobs.fit`).

    Parameters
    ----------
    profile : Profile
        The candidate's profile. Estimates aren't used.
    rubric : Rubric
        The rubric to score against.
    taxonomy : Taxonomy or None, optional
        By default `default_taxonomy()`.
    today : date or None, optional
        The date current roles run to, by default today.

    Returns
    -------
    float
        The own total, from 0 to 1 and rounded to 4 places, weighted as
        `Match.total` is.
    """
    scorer = BaselineScorer(taxonomy or default_taxonomy(), "own", today)
    return _total(scorer.score(profile, rubric), rubric)


def _total(result: ScoringResult, rubric: Rubric) -> float:
    weights = {c.id: c.weight for c in rubric.criteria}
    scored = [(weights[s.criterion_id], s.score) for s in result.scores]
    weight = sum(w for w, _ in scored)
    return round(sum(w * s for w, s in scored) / weight, 4) if weight else 0.0
