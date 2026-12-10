"""Interview preparation: questions a candidate might be asked, and might ask.

Written without a model, from what the candidate can already see: the skills the ad
names (`Listing.skills`) and the candidate's own profile (their own levels and
experiences). Never the rubric, which is hidden from candidates, and never the
estimated levels or claim support, which are the assessment. So the questions say
nothing about what the job scores or how the candidate was judged. The same goes for
the questions to ask them: they come from what the ad leaves open and from the
candidate's own preferences.
"""

from __future__ import annotations

from pydantic import BaseModel

from unapply.jobs.board import Listing
from unapply.jobs.cv import recency
from unapply.matching.filters import experience_kind
from unapply.schemas import (
    Experience,
    ExperienceKind,
    Profile,
    SkillCategory,
    SkillLevel,
)
from unapply.taxonomy import Taxonomy, default_taxonomy

MAX_QUESTIONS = 8
"""The most questions given, general ones included."""

MIN_NEW = 2
"""Places kept for skills the candidate doesn't list, when there are many others."""

MAX_ASK = 4
"""The most questions suggested for the candidate to ask."""

MAX_ROLES = 3
"""The most roles one question points to."""


class PrepQuestion(BaseModel):
    """A question to prepare an answer to.

    Parameters
    ----------
    question : str
        The question, as an interviewer might ask it.
    skill : str or None
        The skill the ad names that it is about; None for a general question.
    why : str
        Why it might be asked, in plain words.
    experiences : list of str
        The candidate's own roles to draw on, newest first.
    """

    question: str
    skill: str | None = None
    why: str
    experiences: list[str] = []


def prep_questions(
    profile: Profile, listing: Listing, taxonomy: Taxonomy | None = None
) -> list[PrepQuestion]:
    """Write the questions a candidate might prepare for a job.

    First the skills the ad names that the candidate has, then those their profile
    doesn't list, then two general questions. A skill counts as theirs if they list
    it, or used it in a role, or have a subskill of it (see `Taxonomy.supporting`).
    Spoken languages are left out, and so are soft skills the candidate doesn't
    list.

    Parameters
    ----------
    profile : Profile
        The candidate's profile; only skill names, the candidate's own levels and
        experiences are read.
    listing : Listing
        The job as the candidate sees it.
    taxonomy : Taxonomy or None, optional
        To match skill names, by default `default_taxonomy()`.

    Returns
    -------
    list of PrepQuestion
        At most `MAX_QUESTIONS`, with skills in the order the ad names them.
    """
    tax = taxonomy or default_taxonomy()
    roles = sorted(profile.experiences, key=recency, reverse=True)
    own = {tax.canonical(s.name): s.self_level for s in profile.skills}
    used = {tax.canonical(s) for x in roles for s in x.skills}
    held: list[PrepQuestion] = []
    new: list[PrepQuestion] = []
    for skill in listing.skills:
        category = listing.skill_categories.get(skill)
        if category == SkillCategory.LANGUAGE:
            continue
        counts = {skill} | tax.supporting(skill)
        mine = sorted(counts & (own.keys() | used), key=lambda s: (s != skill, s))
        if mine:
            where = [x for x in roles if counts & {tax.canonical(s) for s in x.skills}][
                :MAX_ROLES
            ]
            level = max((own.get(s) or 0 for s in mine), default=0)
            held.append(_held(skill, category, mine, where, level))
        elif category != SkillCategory.SOFT_SKILL:
            new.append(
                PrepQuestion(
                    question=f"The ad names {skill}: how would you get up to speed?",
                    skill=skill,
                    why=f"The ad names {skill}, and your profile doesn't list it.",
                )
            )
    general = _general(listing, roles)
    places = MAX_QUESTIONS - len(general)
    new = new[: max(MIN_NEW, places - len(held))]
    return held[: places - len(new)] + new + general


def ask_questions(
    profile: Profile | None, listing: Listing, taxonomy: Taxonomy | None = None
) -> list[PrepQuestion]:
    """Suggest questions the candidate could ask the employer.

    In order: a dealbreaker the candidate named, the work mode if the ad states
    none, how the team uses the first skill the ad names, and the set-up of the
    team (mentioning the number of openings when there are several). Only the
    listing and `Profile.preferences` are read: never the rubric, the assessment
    or the salary the job pays.

    Parameters
    ----------
    profile : Profile or None
        The candidate's profile; only their preferences are read.
    listing : Listing
        The job as the candidate sees it.
    taxonomy : Taxonomy or None, optional
        Unused for now; kept so it matches `prep_questions`.

    Returns
    -------
    list of PrepQuestion
        At most `MAX_ASK`. `experiences` is always empty.
    """
    found: list[PrepQuestion] = []
    prefs = profile.preferences if profile is not None else None
    if prefs is not None and prefs.dealbreakers:
        found.append(
            PrepQuestion(
                question=(
                    f"You rule out {prefs.dealbreakers[0]}: does this job involve it?"
                ),
                why="You named it as a dealbreaker, and the ad doesn't say.",
            )
        )
    if not listing.work_modes:
        wanted = prefs.work_modes if prefs is not None else []
        mine = " or ".join(m.value for m in wanted)
        found.append(
            PrepQuestion(
                question=(
                    "Is the work on-site, hybrid or remote"
                    + (f", and is {mine} possible?" if mine else "?")
                ),
                why="The ad doesn't state a work mode"
                + (f", and you prefer {mine}." if mine else "."),
            )
        )
    skill = next(
        (
            s
            for s in listing.skills
            if listing.skill_categories.get(s)
            not in (SkillCategory.LANGUAGE, SkillCategory.SOFT_SKILL)
        ),
        None,
    )
    if skill is not None:
        found.append(
            PrepQuestion(
                question=f"How does the team use {skill} day to day?",
                skill=skill,
                why=f"The ad names {skill}, but not what the work with it looks like.",
            )
        )
    if listing.vacancies > 1:
        found.append(
            PrepQuestion(
                question=(
                    f"The ad has {listing.vacancies} openings: how is the team set "
                    "up, and who would I work with?"
                ),
                why="The ad hires several people at once.",
            )
        )
    else:
        found.append(
            PrepQuestion(
                question="How is the team set up, and who would I work with?",
                why="The ad doesn't describe the team.",
            )
        )
    return found[:MAX_ASK]


def _held(
    skill: str,
    category: SkillCategory | None,
    mine: list[str],
    where: list[Experience],
    level: int,
) -> PrepQuestion:
    """Ask about a skill the candidate has, as `mine` names it in their profile."""
    if category == SkillCategory.SOFT_SKILL:
        question = f"Tell us about a time that showed your {skill}."
    elif category == SkillCategory.DOMAIN:
        question = f"Tell us about your experience with {skill}."
    elif level >= SkillLevel.ADVANCED:
        question = (
            f"Tell us about a time you used {skill}, and a hard problem you "
            "solved with it."
        )
    else:
        question = f"Tell us about a time you used {skill}."
    if skill in mine:
        why = f"The ad names {skill}, and it's in your profile."
    else:
        why = (
            f"The ad names {skill}, and your profile has {', '.join(mine)}, "
            "which builds on it."
        )
    return PrepQuestion(
        question=question,
        skill=skill,
        why=why,
        experiences=[_role(x) for x in where],
    )


def _general(listing: Listing, roles: list[Experience]) -> list[PrepQuestion]:
    """Ask why this company, and about the most recent job, if there is one."""
    found = [
        PrepQuestion(
            question=f"Why {listing.company}?",
            why="Most interviews ask why you want to work there.",
        )
    ]
    latest = next((x for x in roles if experience_kind(x) == ExperienceKind.WORK), None)
    if latest is not None:
        found.append(
            PrepQuestion(
                question=f"Walk us through your most recent role ({_role(latest)}).",
                why="Interviews often start from what you did last.",
                experiences=[_role(latest)],
            )
        )
    return found


def _role(x: Experience) -> str:
    return " at ".join(" ".join(p.split()) for p in (x.title, x.organisation) if p)
