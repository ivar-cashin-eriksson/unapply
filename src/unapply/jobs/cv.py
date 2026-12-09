"""Draft a CV for a candidate who was asked to apply, from their reviewed profile.

Two drafts, both Markdown the candidate edits before sending:

- `draft_cv` fills a plain template with the profile. Free and the same every time.
- `tailor_cv` asks a model to write a summary and bullets suited to the job ad, and
  to order the skills by what the ad asks for. The model gets the candidate's own
  material and the ad as the job board shows it; never the rubric, the estimated
  levels, the claim support, the preferences or the "About you" notes. Names,
  titles, dates and the other facts are written from the profile, not by the model.
  Every bullet must cite the candidate's quotes, or it is dropped.

Skills are named only by default. With `levels`, the candidate's own level names go
after the skills that have one ("python (Advanced)"); estimated levels are never listed.
Contact details are added here and never sent to a model.
"""

from __future__ import annotations

from datetime import date
from importlib import resources
from pathlib import Path
from typing import Any
from uuid import UUID
from xml.sax.saxutils import escape, quoteattr

from pydantic import BaseModel, Field

from unapply.app.demo import FIXTURE, FIXTURES
from unapply.dates import format_partial_date
from unapply.jobs.hiring import Contact
from unapply.llm import StructuredLLM
from unapply.matching.anonymise import redact
from unapply.schemas import AchievementKind, Experience, Profile, SkillCategory


class CVDraft(BaseModel):
    """A drafted CV.

    Parameters
    ----------
    markdown : str
        The CV.
    model : str or None
        The model (or replay of a recording) that wrote the tailored parts; None
        for the plain template.
    problems : list of str
        What was wrong with the model's answer and dropped.
    """

    markdown: str
    model: str | None = None
    problems: list[str] = Field(default_factory=list)


# The schema the model answers in. Its field descriptions are sent to the model,
# so they are written as instructions.


class ModelBullet(BaseModel):
    """One line about what the candidate did in a role."""

    text: str = Field(
        description="One sentence about what the candidate did, saying no more than "
        "the cited quotes do."
    )
    evidence: list[str] = Field(
        description="Ids of the quotes it rests on, such as 'E3'. At least one."
    )


class ModelRole(BaseModel):
    """The bullets for one of the candidate's roles."""

    role: str = Field(description="The role's id, such as 'R1'.")
    bullets: list[ModelBullet] = Field(
        description="Up to five, the most relevant to the job first."
    )


class ModelCV(BaseModel):
    """The parts of the CV the model writes."""

    summary: str = Field(
        description="Two or three sentences at the top of the CV, written as the "
        "candidate would, without 'I' and without their name."
    )
    roles: list[ModelRole] = Field(
        description="Bullets for the roles that have something to say."
    )
    skills: list[str] = Field(
        description="The candidate's skill names, exactly as given, the most "
        "relevant to the job first."
    )


def draft_cv(profile: Profile, contact: Contact, levels: bool = False) -> CVDraft:
    """Fill the plain CV template from a profile.

    Parameters
    ----------
    profile : Profile
        The candidate's reviewed profile.
    contact : Contact
        Their name and contact details, for the top of the CV.
    levels : bool, optional
        Add the candidate's own level to the skills that have one.

    Returns
    -------
    CVDraft
        The CV, with each role's own summary.
    """
    bullets = {x.id: [x.summary] for x in profile.experiences if x.summary.strip()}
    skills = [s.name for s in profile.skills]
    return CVDraft(
        markdown=_render(profile, contact, profile.headline, bullets, skills, levels)
    )


def tailor_cv(
    profile: Profile,
    contact: Contact,
    ad: str,
    llm: StructuredLLM,
    names: list[str] | None = None,
    levels: bool = False,
) -> CVDraft:
    """Draft a CV suited to a job ad, with one model call.

    Parameters
    ----------
    profile : Profile
        The candidate's reviewed profile.
    contact : Contact
        Their name and contact details. Added to the CV, never sent to the model.
    ad : str
        The job ad as candidates see it.
    llm : StructuredLLM
        The model, or a replay of its answer.
    names : list of str or None, optional
        More names to remove from everything sent, such as a GitHub username.
    levels : bool, optional
        Add the candidate's own level to the skills that have one, after the model
        has answered; the prompt is the same either way.

    Returns
    -------
    CVDraft
        The CV, and what was dropped from the model's answer.

    Raises
    ------
    LLMError
        If the model gives no usable answer.
    """
    prompt = render_cv_prompt(profile, ad, [contact.name, *(names or [])])
    system = resources.files(__package__).joinpath("prompts/draft_cv.md")
    answer = llm.parse(
        system=system.read_text(encoding="utf-8"), prompt=prompt, output_type=ModelCV
    )
    return _checked(profile, contact, answer, llm.model, levels)


def render_cv_prompt(profile: Profile, ad: str, names: list[str] | None = None) -> str:
    """Render the candidate's material and the job ad.

    Parameters
    ----------
    profile : Profile
        The candidate's profile.
    ad : str
        The job ad.
    names : list of str or None, optional
        Names to remove from every text from the profile.

    Returns
    -------
    str
        The prompt. Quotes have ids "E1", "E2"… in the profile's order of evidence,
        roles "R1", "R2"… in its order of experiences.
    """
    labels = _labels(profile)

    def text(value: str) -> str:
        return escape(" ".join(redact(value, names).split()))

    lines = ["<candidate>", f"<headline>{text(profile.headline)}</headline>", "<roles>"]
    for i, x in enumerate(profile.experiences, 1):
        cited = " ".join(labels[e] for e in x.evidence_ids if e in labels)
        lines.append(
            f'<role id="R{i}" when={quoteattr(_period(x))} '
            f"evidence={quoteattr(cited)}>"
            f"{text(x.title)}, {text(x.organisation)}. {text(x.summary)}</role>"
        )
    lines += ["</roles>", "<skills>"]
    lines += [f"<skill>{text(s.name)}</skill>" for s in profile.skills]
    lines += ["</skills>", "<evidence>"]
    for e in profile.evidence:
        lines.append(f'<quote id="{labels[e.id]}">{text(e.quote)}</quote>')
    lines += ["</evidence>", "</candidate>", "", "<job_ad>", escape(ad), "</job_ad>"]
    return "\n".join(lines)


def demo_cv_recording(settings: dict[str, Any], ad: str) -> Path | None:
    """Find the recorded tailored CV of a demo candidate for a demo job.

    Parameters
    ----------
    settings : dict
        The candidate's settings: `pool` names a candidate of the synthetic pool,
        `demo` without it is John Doe.
    ad : str
        The job's ad; matched against the ads in `tests/fixtures/jobs`.

    Returns
    -------
    Path or None
        `cv_<job folder>.json` in the candidate's fixture folder, or None if the
        candidate isn't a demo one or nothing is recorded for this ad.
    """
    if settings.get("pool"):
        folder = FIXTURES / "pool" / settings["pool"]
    elif settings.get("demo"):
        folder = FIXTURE
    else:
        return None
    for path in sorted(folder.glob("cv_*.json")):
        job = FIXTURES / "jobs" / path.stem.removeprefix("cv_") / "ad.md"
        if job.is_file() and job.read_text(encoding="utf-8").split() == ad.split():
            return path
    return None


def _labels(profile: Profile) -> dict[UUID, str]:
    return {e.id: f"E{i}" for i, e in enumerate(profile.evidence, 1)}


def _checked(
    profile: Profile,
    contact: Contact,
    answer: ModelCV,
    model: str,
    levels: bool = False,
) -> CVDraft:
    """Keep what in the model's answer rests on the profile, and render it."""
    ids = {label: i for i, label in _labels(profile).items()}
    roles = {f"R{i}": x for i, x in enumerate(profile.experiences, 1)}
    owner = {e: x.id for x in profile.experiences for e in x.evidence_ids}
    problems = []
    bullets: dict[UUID, list[str]] = {}
    for given in answer.roles:
        role = roles.get(given.role)
        if role is None:
            problems.append(f"wrote about {given.role!r}, which isn't a role; dropped")
            continue
        for bullet in given.bullets:
            # A quote from another role would move work between employers.
            backed = any(
                e in ids and owner.get(ids[e], role.id) == role.id
                for e in bullet.evidence
            )
            if backed:
                bullets.setdefault(role.id, []).append(bullet.text)
            else:
                problems.append(
                    f"dropped a line under {given.role} that cites none of the "
                    f"role's or the general quotes: {bullet.text!r}"
                )
    for x in profile.experiences:
        if x.id not in bullets and x.summary.strip():
            bullets[x.id] = [x.summary]
    own = {s.name.casefold(): s.name for s in profile.skills}
    unknown = [s for s in answer.skills if s.casefold() not in own]
    if unknown:
        problems.append(f"listed {unknown}, which aren't the candidate's; dropped")
    # Relevant first, then the rest: the model orders, it doesn't leave skills out.
    ordered = [own[s.casefold()] for s in answer.skills if s.casefold() in own]
    skills = list(dict.fromkeys([*ordered, *own.values()]))
    summary = answer.summary.strip() or profile.headline
    return CVDraft(
        markdown=_render(profile, contact, summary, bullets, skills, levels),
        model=model,
        problems=problems,
    )


def _render(
    profile: Profile,
    contact: Contact,
    summary: str,
    bullets: dict[UUID, list[str]],
    skills: list[str],
    levels: bool = False,
) -> str:
    """Write the CV; texts are put on one line, so they can't add headings."""
    own = {s.name: s.self_level for s in profile.skills} if levels else {}

    def named(skill: str) -> str:
        level = own.get(skill)
        return skill if level is None else f"{skill} ({level.name.title()})"

    blocks = [f"# {_line(contact.name)}"]
    details = " · ".join(_line(d) for d in (contact.email, contact.phone) if d)
    if details:
        blocks.append(details)
    if summary.strip():
        blocks.append(_line(summary))
    if profile.experiences:
        blocks.append("## Experience and education")
        # Newest first; entries without dates last, in the profile's order.
        for x in sorted(profile.experiences, key=recency, reverse=True):
            blocks.append(f"### {_line(x.title)}, {_line(x.organisation)}")
            if period := _period(x):
                blocks.append(period)
            if lines := bullets.get(x.id):
                blocks.append("\n".join(f"- {_line(b)}" for b in lines))
    languages = {s.name for s in profile.skills if s.category == SkillCategory.LANGUAGE}
    for heading, listed in (
        ("Skills", [s for s in skills if s not in languages]),
        ("Languages", [s for s in skills if s in languages]),
    ):
        if listed:
            texts = [named(s) for s in listed]
            if heading == "Languages":
                texts = [t.title() for t in texts]
            blocks += [f"## {heading}", ", ".join(_line(t) for t in texts)]
    for kind, heading in (
        (AchievementKind.CERTIFICATION, "Certifications"),
        (AchievementKind.AWARD, "Awards"),
    ):
        entries = []
        for a in profile.achievements:
            if a.kind != kind:
                continue
            when = format_partial_date(a.received, a.received_precision)
            parts = [_line(p) for p in (a.name, a.issuer, when) if p]
            entries.append(f"- {', '.join(parts)}")
        if entries:
            blocks += [f"## {heading}", "\n".join(entries)]
    return "\n\n".join(blocks) + "\n"


def recency(x: Experience) -> tuple[bool, date, date]:
    """Sort key for experiences: later ones are greater, current ones greatest.

    Parameters
    ----------
    x : Experience
        The entry.

    Returns
    -------
    tuple of (bool, date, date)
        Whether it is dated at all, then its end and start.
    """
    # An entry with a start but no end is current.
    start = x.start or date.min
    end = x.end or (date.max if x.start else date.min)
    return (x.start is not None or x.end is not None, end, start)


def _period(x: Experience) -> str:
    start = format_partial_date(x.start, x.start_precision)
    end = format_partial_date(x.end, x.end_precision)
    if start:
        return f"{start} to {end or 'present'}"
    return end


def _line(text: str) -> str:
    return " ".join(text.split())
