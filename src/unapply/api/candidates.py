"""Candidate routes: material, extraction, review, questions, answers and profile.

Everything here is what the candidate sees, so nothing returns the assessment: the
profile comes without estimates or claim support, and questions say why they are
asked in neutral words. The assessment runs in the background when questions are
prepared and answers are given; `unapply.api.internal` shows it.
"""

from __future__ import annotations

import logging
import shutil
from pathlib import Path

import yaml
from fastapi import APIRouter, HTTPException, Response, UploadFile, status

from unapply.api.deps import AllowAPI, Context, Ctx, download, may_call
from unapply.api.models import (
    AchievementEdit,
    AnsweredQuestion,
    AnswerResult,
    Answers,
    CandidateProfile,
    CandidateSettings,
    CandidateSummary,
    EditedAnswer,
    ExperienceEdit,
    Extraction,
    LostSkillView,
    MaterialFile,
    NewCandidate,
    PersonalNoteEdit,
    Question,
    Questions,
    Rebuild,
    RebuildChoice,
    ReviewForm,
    SkillEdit,
)
from unapply.app import demo, forms
from unapply.dashboard import Dashboard, dashboard
from unapply.estimation.claims import claim_support
from unapply.estimation.skills import estimate_skills, skills_without_estimate
from unapply.ingest.documents import SourceDocument, load_path
from unapply.ingest.extract import extract_profile
from unapply.ingest.github import cached_fetcher, fetch_github
from unapply.ingest.rebuild import carry_over, lost_skills
from unapply.interview.questions import (
    MAX_QUESTIONS,
    WHY,
    Reason,
    parent_questions,
    select_topics,
    write_questions,
)
from unapply.interview.sheet import (
    InterviewError,
    apply_interview_sheet,
    replace_answer,
)
from unapply.llm import LLMError, StructuredLLM
from unapply.matching.filters import experience_kind
from unapply.review import apply_review_sheet, export_review_sheet
from unapply.schemas import Profile
from unapply.taxonomy import default_taxonomy
from unapply.workspace import data_dir

log = logging.getLogger(__name__)

router = APIRouter(prefix="/candidates", tags=["candidates"])
demos = APIRouter(prefix="/demos", tags=["demos"])

# What can be uploaded: what `unapply.ingest.documents.load_path` reads, and zipped
# LinkedIn exports.
UPLOAD_SUFFIXES = {".pdf", ".md", ".txt", ".tex", ".yaml", ".yml", ".json", ".zip"}
MAX_UPLOAD_BYTES = 20 * 1024 * 1024


@router.post("", status_code=status.HTTP_201_CREATED)
def create_candidate(body: NewCandidate, ctx: Ctx) -> CandidateSummary:
    """Create a candidate without material or a profile."""
    try:
        ctx.repo.create_candidate(body.name, github=_blank(body.github))
    except ValueError as e:
        raise HTTPException(status.HTTP_409_CONFLICT, str(e)) from e
    return summary(ctx, body.name)


@router.get("")
def list_candidates(ctx: Ctx) -> list[str]:
    """List the candidates' names.

    The synthetic pool's candidates, stored for the shortlist demo, aren't listed:
    their profiles are finished fixtures, not journeys to continue.
    """
    return [
        n for n in ctx.repo.candidate_names() if not ctx.repo.settings(n).get("pool")
    ]


@router.get("/{name}")
def get_candidate(name: str, ctx: Ctx) -> CandidateSummary:
    """Show where a candidate is: material, profile, approval and questions."""
    return summary(ctx, name)


@router.patch("/{name}")
def update_candidate(name: str, body: CandidateSettings, ctx: Ctx) -> CandidateSummary:
    """Change a candidate's settings, such as their GitHub username."""
    settings = ctx.repo.settings(name)
    _not_demo(settings, "The demo's material is fixed, so the recordings fit it.")
    ctx.repo.save_settings(name, {**settings, "github": _blank(body.github)})
    return summary(ctx, name)


@router.get("/{name}/material")
def list_material(name: str, ctx: Ctx) -> list[MaterialFile]:
    """List the candidate's uploaded files."""
    ctx.repo.settings(name)  # 404 for an unknown candidate
    return _files(ctx.material(name))


@router.post("/{name}/material", status_code=status.HTTP_201_CREATED)
def upload_material(name: str, files: list[UploadFile], ctx: Ctx) -> list[MaterialFile]:
    """Upload files: a CV, other documents, a zipped LinkedIn data export.

    A file with the same name as an uploaded one replaces it. From a LinkedIn
    export only profile sections are read, never messages or connections.
    """
    settings = ctx.repo.settings(name)
    _not_demo(settings, "The demo's material is fixed, so the recordings fit it.")
    checked = []
    for f in files:
        filename = Path(f.filename or "").name
        if not filename or filename.startswith("."):
            raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "no file name")
        if Path(filename).suffix.lower() not in UPLOAD_SUFFIXES:
            raise HTTPException(
                status.HTTP_422_UNPROCESSABLE_CONTENT,
                f"{filename}: use one of {', '.join(sorted(UPLOAD_SUFFIXES))}",
            )
        content = f.file.read(MAX_UPLOAD_BYTES + 1)
        if len(content) > MAX_UPLOAD_BYTES:
            raise HTTPException(
                status.HTTP_413_CONTENT_TOO_LARGE,
                f"{filename} is over {MAX_UPLOAD_BYTES // 1024 // 1024} MB",
            )
        checked.append((filename, content))
    # Written only once every file is checked, so a refused upload adds nothing.
    folder = ctx.material(name)
    folder.mkdir(parents=True, exist_ok=True)
    for filename, content in checked:
        (folder / filename).write_bytes(content)
    return _files(folder)


@router.get("/{name}/material/{filename}")
def download_material(name: str, filename: str, ctx: Ctx) -> Response:
    """Download one of the candidate's uploaded files, as uploaded.

    Only a file directly in their own folder: a name with a path in it, such as
    "../other/cv.pdf", is refused (404) like a file that isn't there.
    """
    ctx.repo.settings(name)  # 404 for an unknown candidate
    path = _own_file(ctx, name, filename)
    return download(path.name, path.read_bytes())


@router.delete("/{name}/material/{filename}", status_code=status.HTTP_204_NO_CONTENT)
def delete_material(name: str, filename: str, ctx: Ctx) -> None:
    """Remove an uploaded file. The profile keeps what was extracted from it."""
    settings = ctx.repo.settings(name)
    _not_demo(settings, "The demo's material is fixed, so the recordings fit it.")
    _own_file(ctx, name, filename).unlink()


@router.post("/{name}/extract")
def extract(name: str, ctx: Ctx, allow_api: AllowAPI = False) -> Extraction:
    """Extract a draft profile from the material (a model call).

    Replaces the current profile, including the review and answers; earlier
    versions stay in the history, and notes the candidate wrote about themselves
    are kept. If the draft lacks skills the current profile has, nothing is
    replaced yet: it waits for the candidate to say which to keep (`/rebuild`).
    Every claim is backed by a quote found in the material.
    """
    settings = ctx.repo.settings(name)
    llm = ctx.model(settings, "extract", allow_api)  # Refuses before any work.
    documents = _documents(ctx, name, settings)
    if not documents:
        raise HTTPException(status.HTTP_409_CONFLICT, "Add some material first.")
    result = extract_profile(documents, llm)
    current = ctx.repo.profile(name)
    draft = result.profile
    waiting = bool(current and lost_skills(current, draft, documents))
    if waiting:
        ctx.repo.save_pending_draft(name, draft)
    else:
        draft = carry_over(current, draft) if current else draft
        _replace_profile(ctx, name, draft)
    return Extraction(
        profile=CandidateProfile.of(draft),
        rejected_quotes=len(result.rejected_quotes),
        unsupported=result.unsupported,
        rebuild_waiting=waiting,
    )


@router.get("/{name}/rebuild")
def get_rebuild(name: str, ctx: Ctx) -> Rebuild:
    """Say which skills the waiting draft would drop, and why (404 if none waits)."""
    current, draft = _waiting(ctx, name)
    documents = _documents(ctx, name, ctx.repo.settings(name))
    return Rebuild(
        lost=[
            LostSkillView(
                name=x.skill.name,
                category=x.skill.category,
                level=x.skill.self_level,
                reason=x.reason,
                evidence=forms.evidence_lines(current, x.skill.evidence_ids),
            )
            for x in lost_skills(current, draft, documents)
        ]
    )


@router.post("/{name}/rebuild")
def apply_rebuild(name: str, body: RebuildChoice, ctx: Ctx) -> CandidateProfile:
    """Make the waiting draft the profile, keeping the lost skills chosen.

    The draft is unapproved, to be reviewed. A name in `keep` that isn't one of
    the lost skills is refused (422), and nothing changes.
    """
    current, draft = _waiting(ctx, name)
    documents = _documents(ctx, name, ctx.repo.settings(name))
    lost = {x.skill.name for x in lost_skills(current, draft, documents)}
    if unknown := sorted(set(body.keep) - lost):
        raise HTTPException(
            status.HTTP_422_UNPROCESSABLE_CONTENT,
            f"not skills the new draft drops: {', '.join(unknown)}",
        )
    profile = carry_over(
        current,
        draft,
        documents,
        keep=body.keep,
        files=[f.name for f in _files(ctx.material(name))],
    )
    _replace_profile(ctx, name, profile)
    return CandidateProfile.of(profile)


@router.delete("/{name}/rebuild", status_code=status.HTTP_204_NO_CONTENT)
def discard_rebuild(name: str, ctx: Ctx) -> None:
    """Drop the waiting draft and keep the current profile as it is."""
    ctx.repo.save_pending_draft(name, None)


@router.get("/{name}/review")
def get_review(name: str, ctx: Ctx) -> ReviewForm:
    """Read the review form: the profile to check, rate and approve.

    Each skill and experience comes with the quotes behind it.
    """
    return review_form(_need_profile(ctx, name))


@router.put("/{name}/review")
def save_review(name: str, body: ReviewForm, ctx: Ctx) -> CandidateProfile:
    """Save the candidate's review: levels, corrections, removals, additions.

    Every skill and experience of the profile must be in the form; set `keep`
    to false to remove one. Skill names are mapped to their canonical names, so
    synonyms merge. Employers only see approved profiles. Documents attached to
    an added skill, an experience or an award or certification must be uploaded to the
    candidate's material first (422 otherwise).
    """
    profile = _need_profile(ctx, name)
    attached = [f for s in body.add_skills for f in s.documents]
    attached += [f for a in body.achievements for f in a.documents]
    attached += [f for x in body.experiences for f in x.documents]
    for filename in attached:
        try:
            _own_file(ctx, name, filename)
        except HTTPException as e:
            raise HTTPException(
                status.HTTP_422_UNPROCESSABLE_CONTENT,
                f"{filename!r} isn't in your material; upload it first",
            ) from e
    reviewed = apply_review_sheet(profile, review_sheet(profile, body))
    # Levels may have changed, so findings are recomputed (no model call).
    if any(s.estimate for s in reviewed.skills):
        reviewed = reviewed.model_copy(
            update={"claim_support": claim_support(reviewed)}
        )
    ctx.repo.save_profile(name, reviewed, "reviewed")
    return CandidateProfile.of(reviewed)


@router.get("/{name}/questions")
def get_questions(name: str, ctx: Ctx) -> Questions:
    """List the questions waiting for answers and those answered before."""
    return questions(ctx, name)


@router.post("/{name}/questions")
def prepare_questions(name: str, ctx: Ctx, allow_api: AllowAPI = False) -> Questions:
    """Prepare questions about skills the documents say little about (model calls).

    Needs an approved profile. Up to 8 questions, never about a skill asked
    about before; none if the documents cover what the candidate rated. Then,
    up to 8 in all, questions about skills the candidate's skills build on but
    that aren't in their profile (templates, no model call).
    """
    profile = _need_profile(ctx, name)
    if profile.approved_by_candidate_at is None:
        raise HTTPException(status.HTTP_409_CONFLICT, "Approve your profile first.")
    if ctx.repo.pending_questions(name):
        raise HTTPException(
            status.HTTP_409_CONFLICT,
            "Answer or discard the waiting questions first.",
        )
    settings = ctx.repo.settings(name)
    # Both models are picked first, so a refused request changes nothing.
    estimator = ctx.model(settings, "estimate", allow_api, profile)
    writer = ctx.model(settings, "questions", allow_api)
    missing = skills_without_estimate(profile)
    if missing or profile.claim_support is None:
        profile = assess(profile, estimator, missing)
        ctx.repo.save_profile(name, profile, "assessed")
    topics = select_topics(profile, MAX_QUESTIONS)
    written = write_questions(profile, topics, writer) if topics else []
    # Then skills theirs build on but that they don't list, from the taxonomy.
    written += parent_questions(profile, MAX_QUESTIONS - len(written))
    if written:
        ctx.repo.save_pending_questions(
            name,
            [
                {"skill": q.skill, "reason": q.reason.value, "text": q.text}
                for q in written
            ],
        )
    return questions(ctx, name)


@router.delete("/{name}/questions", status_code=status.HTTP_204_NO_CONTENT)
def discard_questions(name: str, ctx: Ctx) -> None:
    """Discard the questions waiting for answers. Answered ones are kept."""
    ctx.repo.save_pending_questions(name, None)


@router.post("/{name}/answers")
def answer_questions(
    name: str, body: Answers, ctx: Ctx, allow_api: AllowAPI = False
) -> AnswerResult:
    """Answer the waiting questions.

    Answers become the candidate's own statements in the profile, each next to its
    question. Questions left unanswered are discarded, unless nothing was
    answered: then nothing changes. The assessment of the answered skills is updated
    in the background when model calls are allowed (always in a demo); otherwise
    the answers are saved and it is updated the next time questions are prepared.
    """
    profile = _need_profile(ctx, name)
    waiting = ctx.repo.pending_questions(name)
    if not waiting:
        raise HTTPException(status.HTTP_409_CONFLICT, "No questions are waiting.")
    unknown = sorted(set(body.answers) - {q["skill"] for q in waiting})
    if unknown:
        raise HTTPException(
            status.HTTP_422_UNPROCESSABLE_CONTENT,
            f"no waiting question about: {', '.join(unknown)}",
        )
    updated, n = apply_interview_sheet(
        profile, forms.interview_sheet(profile, waiting, body.answers)
    )
    if not n:
        return AnswerResult(answered=0)
    ctx.repo.record_answers(name, body.answers)
    ctx.repo.save_pending_questions(name, None)
    ctx.repo.save_profile(name, updated, "interviewed")
    _assess_answers(ctx, name, updated, allow_api)
    return AnswerResult(answered=n)


@router.put("/{name}/answers/{question_id}")
def edit_answer(
    name: str,
    question_id: int,
    body: EditedAnswer,
    ctx: Ctx,
    allow_api: AllowAPI = False,
) -> Questions:
    """Change an answer given before.

    The new text replaces the old one in the profile, next to the same question.
    The assessment of that skill is updated as after answering. Sending the same
    text changes nothing.
    """
    profile = _need_profile(ctx, name)
    answer = body.answer.strip()
    if not answer:
        raise HTTPException(
            status.HTTP_422_UNPROCESSABLE_CONTENT, "The answer can't be empty."
        )
    answered = {q["id"]: q for q in ctx.repo.answered_questions(name)}
    old = answered.get(question_id)
    if old is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "No such answer.")
    if answer == old["answer"]:
        return questions(ctx, name)
    try:
        updated = replace_answer(
            profile, old["skill"], old["text"], old["answer"], answer
        )
    except InterviewError as e:
        raise HTTPException(
            status.HTTP_409_CONFLICT, "This answer is no longer in your profile."
        ) from e
    ctx.repo.edit_answer(name, question_id, answer)
    ctx.repo.save_profile(name, updated, "interviewed")
    _assess_answers(ctx, name, updated, allow_api)
    return questions(ctx, name)


@router.get("/{name}/profile")
def get_profile(name: str, ctx: Ctx) -> CandidateProfile:
    """Show the profile as the candidate sees it, without the assessment.

    This is also what the candidate downloads. The assessment is part of their
    data too and is provided on a data access request.
    """
    profile = ctx.repo.profile(name)
    if profile is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "No profile yet.")
    return CandidateProfile.of(profile)


@router.get("/{name}/dashboard")
def get_dashboard(name: str, ctx: Ctx) -> Dashboard:
    """Sum up the candidate's own profile: skills by area, comparisons and tips.

    Own levels and counts of quotes from the candidate's material only, never the
    assessment. Other candidates' own levels are shown in aggregate, over at
    least five of them. Tips name skills the jobs on the board ask for and skills
    that follow from the candidate's, never a job's rubric. No model is called.
    """
    try:
        return dashboard(ctx.repo, name)
    except ValueError as e:
        raise HTTPException(
            status.HTTP_409_CONFLICT, "Extract a profile from your material first."
        ) from e


@router.get("/{name}/demo/review")
def demo_review(name: str, ctx: Ctx) -> ReviewForm:
    """John Doe's review, filled in and approved. Only for demo candidates."""
    _need_demo(ctx, name)
    profile = _need_profile(ctx, name)
    return _form(profile, yaml.safe_load(demo.john_review_sheet(profile)))


@router.get("/{name}/demo/answers")
def demo_answers(name: str, ctx: Ctx) -> Answers:
    """John Doe's answers to the waiting questions. Only for demo candidates."""
    _need_demo(ctx, name)
    john = demo.john_answers()
    waiting = ctx.repo.pending_questions(name) or []
    return Answers(
        answers={q["skill"]: john[q["skill"]] for q in waiting if q["skill"] in john}
    )


@demos.post("/candidate", status_code=status.HTTP_201_CREATED)
def create_demo_candidate(ctx: Ctx) -> CandidateSummary:
    """Create a John Doe demo candidate, which replays recorded answers for free.

    Named "john-doe-demo", or "john-doe-demo-2" and so on if taken. Its material is
    John's and can't change, so the recordings fit it.
    """
    if not demo.available():
        raise HTTPException(status.HTTP_404_NOT_FOUND, "The demo isn't installed.")
    name = free_name(ctx.repo.candidate_names(), "john-doe-demo")
    ctx.repo.create_candidate(name, demo=True)
    folder = ctx.material(name)
    folder.mkdir(parents=True, exist_ok=True)
    for f in (demo.FIXTURE / "material").iterdir():
        shutil.copy(f, folder / f.name)
    return summary(ctx, name)


def summary(ctx: Context, name: str) -> CandidateSummary:
    """Describe where a candidate is.

    Parameters
    ----------
    ctx : Context
        The app's context.
    name : str
        The candidate.

    Returns
    -------
    CandidateSummary
        Material, profile, approval, questions and history.

    Raises
    ------
    NotFound
        If there is no such candidate.
    """
    settings = ctx.repo.settings(name)
    profile = ctx.repo.profile(name)
    return CandidateSummary(
        name=name,
        demo=bool(settings.get("demo")),
        github=settings.get("github"),
        material=_files(ctx.material(name)),
        has_profile=profile is not None,
        approved=bool(profile and profile.approved_by_candidate_at),
        questions_waiting=len(ctx.repo.pending_questions(name) or []),
        history=ctx.repo.history(name),
        rebuild_waiting=ctx.repo.pending_draft(name) is not None,
    )


def questions(ctx: Context, name: str) -> Questions:
    """List a candidate's waiting and answered questions, in neutral words.

    Parameters
    ----------
    ctx : Context
        The app's context.
    name : str
        The candidate.

    Returns
    -------
    Questions
        Waiting questions say why they are asked as the candidate is told
        (`unapply.interview.questions.WHY`), never the finding behind it.
    """
    profile = ctx.repo.profile(name)
    taxonomy = default_taxonomy()
    # A question can be about a skill not in the profile yet (`parent_questions`).
    category = {s.name: s.category for s in taxonomy.skills if s.category}
    category |= {s.name: s.category for s in profile.skills} if profile else {}
    return Questions(
        waiting=[
            Question(
                skill=q["skill"],
                why=WHY[Reason(q["reason"])],
                text=q["text"],
                category=category.get(q["skill"]),
            )
            for q in ctx.repo.pending_questions(name) or []
        ],
        answered=[
            AnsweredQuestion(
                id=q["id"],
                skill=q["skill"],
                text=q["text"],
                answer=q["answer"],
                category=category.get(q["skill"]),
            )
            for q in ctx.repo.answered_questions(name)
        ],
    )


def _assess_answers(ctx: Context, name: str, profile: Profile, allow: bool) -> None:
    """Estimate the skills whose answers changed, if model calls are allowed."""
    settings = ctx.repo.settings(name)
    if not may_call(settings, allow):
        return
    try:
        estimator = ctx.model(settings, "estimate", allow, profile)
        assessed = assess(profile, estimator, skills_without_estimate(profile))
        ctx.repo.save_profile(name, assessed, "assessed")
    except LLMError:
        # The answers are saved; the assessment is updated next time.
        log.warning("assessment after answers failed for %s", name, exc_info=True)


def assess(profile: Profile, llm: StructuredLLM, names: set[str] | None) -> Profile:
    """Estimate skills and recompute claim support.

    Parameters
    ----------
    profile : Profile
        The profile.
    llm : StructuredLLM
        The model to estimate with.
    names : set of str or None
        Skills to estimate; None for every skill.

    Returns
    -------
    Profile
        The profile with the new estimates and claim support.
    """
    result = estimate_skills(profile, llm, names)
    return result.profile.model_copy(
        update={"claim_support": claim_support(result.profile)}
    )


def review_form(profile: Profile) -> ReviewForm:
    """Build the review form for a profile.

    Parameters
    ----------
    profile : Profile
        The profile to review.

    Returns
    -------
    ReviewForm
        Its headline, preferences, experiences and skills with their quotes, and
        whether it is approved.
    """
    form = _form(profile, yaml.safe_load(export_review_sheet(profile)))
    return form.model_copy(
        update={"approve": profile.approved_by_candidate_at is not None}
    )


def review_sheet(profile: Profile, form: ReviewForm) -> str:
    """Turn a review form into a review sheet, so the sheet's checks apply.

    Parameters
    ----------
    profile : Profile
        The profile reviewed.
    form : ReviewForm
        The candidate's review.

    Returns
    -------
    str
        A sheet for `unapply.review.apply_review_sheet`.
    """
    sheet = {
        "profile": str(profile.id),
        **form.model_dump(
            mode="json",
            exclude={
                "experiences": {"__all__": {"evidence"}},
                "skills": {"__all__": {"evidence", "parents"}},
                "achievements": {"__all__": {"evidence"}},
                "personal_notes": {"__all__": {"evidence"}},
            },
        ),
    }
    sheet["add_skills"] = sheet["add_skills"] or None
    if form.personal_notes is None:
        del sheet["personal_notes"]
    return yaml.safe_dump(sheet, allow_unicode=True, sort_keys=False)


def free_name(taken: list[str], name: str) -> str:
    """Return `name`, or `name-2`, `name-3` and so on, whichever isn't taken.

    Parameters
    ----------
    taken : list of str
        Names in use.
    name : str
        The name wanted.

    Returns
    -------
    str
        A free name.
    """
    free, n = name, 2
    while free in taken:
        free, n = f"{name}-{n}", n + 1
    return free


def _form(profile: Profile, sheet: dict) -> ReviewForm:
    """Read a parsed review sheet into a form, with each item's quotes."""
    experiences = {str(x.id): x for x in profile.experiences}
    skills = {s.name: s for s in profile.skills}
    achievements = {str(a.id): a for a in profile.achievements}
    notes = {str(n.id): n for n in profile.personal_notes}
    taxonomy = default_taxonomy()
    # Parents are found by canonical name and shown by the name in the sheet.
    by_canonical = {
        taxonomy.canonical(s["name"]): s["name"] for s in sheet.get("skills") or []
    }
    return ReviewForm(
        approve=bool(sheet.get("approve")),
        headline=sheet.get("headline") or "",
        preferences=sheet["preferences"],
        experiences=[
            ExperienceEdit(
                id=x["id"],
                keep=x["keep"],
                title=x["title"] or "",
                organisation=x["organisation"] or "",
                start=_date(x["start"]),
                end=_date(x["end"]),
                summary=x["summary"] or "",
                evidence=forms.evidence_lines(
                    profile, experiences[x["id"]].evidence_ids
                ),
                kind=experience_kind(experiences[x["id"]]),
                track_record=x.get("track_record") or [],
            )
            for x in sheet.get("experiences") or []
        ],
        skills=[
            SkillEdit(
                name=s["name"],
                category=skills[s["name"]].category,
                level=s["level"] or None,
                keep=s["keep"],
                evidence=forms.evidence_lines(profile, skills[s["name"]].evidence_ids),
                parents=[
                    by_canonical[p]
                    for p in taxonomy.nearest_parents(s["name"], set(by_canonical))
                ],
            )
            for s in sheet.get("skills") or []
        ],
        add_skills=sheet.get("add_skills") or [],
        achievements=[
            AchievementEdit(
                id=a["id"],
                keep=a["keep"],
                kind=a["kind"],
                name=a["name"] or "",
                issuer=a["issuer"] or "",
                received=_date(a["received"]),
                description=a["description"] or "",
                evidence=forms.evidence_lines(
                    profile, achievements[a["id"]].evidence_ids
                )
                if a.get("id") in achievements
                else [],
            )
            for a in sheet.get("achievements") or []
        ],
        personal_notes=[
            PersonalNoteEdit(
                id=n["id"],
                keep=n["keep"],
                kind=n["kind"],
                text=n["text"],
                # Labelled "source: quote", like other evidence lines.
                evidence=[
                    f"material: {' '.join(q.split())}" for q in notes[n["id"]].quotes
                ]
                if n.get("id") in notes
                else [],
            )
            for n in sheet.get("personal_notes") or []
        ],
    )


def _documents(ctx: Context, name: str, settings: dict) -> list[SourceDocument]:
    """Load the candidate's material: their files and, if set, their GitHub."""
    folder = ctx.material(name)
    # Each upload is the candidate's choice, so each is read, even a README; they
    # leave a file out by removing it.
    files = sorted(folder.iterdir()) if folder.exists() else []
    documents = [d for f in files if f.is_file() for d in load_path(f)]
    if github := settings.get("github"):
        fetch = cached_fetcher(data_dir() / ".cache" / "github")
        documents.append(fetch_github(github, fetch=fetch))
    return documents


def _replace_profile(ctx: Context, name: str, draft: Profile) -> None:
    """Make a freshly built draft the profile, dropping what belonged to the old."""
    ctx.repo.save_profile(name, draft, "extracted")
    ctx.repo.save_pending_questions(name, None)
    ctx.repo.save_pending_draft(name, None)


def _waiting(ctx: Context, name: str) -> tuple[Profile, Profile]:
    """Find the current profile and the draft waiting to replace it, or 404."""
    current, draft = ctx.repo.profile(name), ctx.repo.pending_draft(name)
    if current is None or draft is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "No new draft is waiting.")
    return current, draft


def _date(value: int | str | None) -> str | None:
    """Read a sheet date, which YAML reads as a number (2019) or text ("2019-08")."""
    return None if value in (None, "") else str(value)


def _files(folder: Path) -> list[MaterialFile]:
    if not folder.exists():
        return []
    return [
        MaterialFile(name=f.name, size=f.stat().st_size)
        for f in sorted(folder.iterdir())
        if f.is_file()
    ]


def _own_file(ctx: Context, name: str, filename: str) -> Path:
    """Find a file directly in the candidate's material folder, or 404.

    `filename` comes from the URL, so it may hold a path; only a bare name that
    stays in the folder is accepted.
    """
    folder = ctx.material(name).resolve()
    path = (folder / filename).resolve()
    if (
        Path(filename).name != filename
        or filename.startswith(".")
        or path.parent != folder
        or not path.is_file()
    ):
        raise HTTPException(status.HTTP_404_NOT_FOUND, f"no file {filename!r}")
    return path


def _need_profile(ctx: Context, name: str) -> Profile:
    profile = ctx.repo.profile(name)
    if profile is None:
        raise HTTPException(
            status.HTTP_409_CONFLICT, "Extract a profile from your material first."
        )
    return profile


def _need_demo(ctx: Context, name: str) -> None:
    if not ctx.repo.settings(name).get("demo"):
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Not a demo candidate.")


def _not_demo(settings: dict, why: str) -> None:
    if settings.get("demo"):
        raise HTTPException(status.HTTP_409_CONFLICT, why)


def _blank(value: str | None) -> str | None:
    return (value or "").strip() or None
