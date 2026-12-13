"""Request and response bodies of the API.

These are the API's own models, not the domain schemas in `unapply.schemas`: what a
candidate sends and sees is narrower than what is stored. Candidate responses never
carry the assessment (estimates, claim support or why a question was chosen).
"""

from __future__ import annotations

from datetime import date, datetime
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field

from unapply.jobs.ask import MAX_HISTORY, MAX_QUESTION_CHARS, Turn
from unapply.jobs.board import JobLink, Listing, ListingCounts
from unapply.jobs.hiring import (
    ApplicationFile,
    Contact,
    InvitationAnswer,
    Progress,
    Stage,
)
from unapply.jobs.messages import MAX_MESSAGE_CHARS, Message
from unapply.matching.filters import (
    ExperienceKind,
    experience_kind,
    years_of_experience,
)
from unapply.matching.shortlist import AnonymousCandidate, Intent
from unapply.schemas import (
    Achievement,
    AchievementKind,
    CriterionKind,
    CriterionScore,
    Evidence,
    Experience,
    Job,
    PersonalKind,
    PersonalNote,
    Preferences,
    Profile,
    Rubric,
    SkillCategory,
    SkillLevel,
    Source,
    WorkMode,
)

# The same names as workspace folders: lowercase letters, digits, "-" and "_".
NAME_PATTERN = r"^[a-z0-9][a-z0-9_-]{0,63}$"


class TaxonomySkillOut(BaseModel):
    """A skill unapply knows, to suggest as someone types.

    Parameters
    ----------
    name : str
        Canonical name, such as "pytorch".
    category : SkillCategory or None
        What kind of skill it is, if the taxonomy says.
    synonyms : list of str
        Other names for it, such as "torch".
    """

    name: str
    category: SkillCategory | None
    synonyms: list[str]


class NewCandidate(BaseModel):
    """A candidate to create.

    Parameters
    ----------
    name : str
        Lowercase letters, digits, "-" and "_", at most 64.
    github : str or None
        GitHub username whose public repositories are read at extraction.
    """

    name: str = Field(pattern=NAME_PATTERN)
    github: str | None = None


EMAIL_PATTERN = r"^[^@\s]+@[^@\s]+\.[^@\s]+$"


class Registration(BaseModel):
    """A candidate registering.

    Parameters
    ----------
    name : str
        Their username: lowercase letters, digits, "-" and "_", at most 64.
    email : str
        The email they sign in by.
    """

    model_config = ConfigDict(str_strip_whitespace=True)

    name: str = Field(pattern=NAME_PATTERN)
    email: str = Field(pattern=EMAIL_PATTERN, max_length=254)


class SignIn(BaseModel):
    """A candidate or an employer signing in.

    Parameters
    ----------
    email : str
        The email they registered with.
    """

    model_config = ConfigDict(str_strip_whitespace=True)

    email: str = Field(pattern=EMAIL_PATTERN, max_length=254)


class EmployerRegistration(BaseModel):
    """An employer registering their company.

    Parameters
    ----------
    company : str
        The company, at most 200 characters.
    name : str
        The name of the person registering, at most 200 characters.
    email : str
        The email they sign in by.
    """

    model_config = ConfigDict(str_strip_whitespace=True)

    company: str = Field(min_length=1, max_length=200)
    name: str = Field(min_length=1, max_length=200)
    email: str = Field(pattern=EMAIL_PATTERN, max_length=254)


class EmployerContact(BaseModel):
    """Who an employer's account is for, as they change it.

    Parameters
    ----------
    name : str
        Their name, at most 200 characters.
    email : str
        The email they sign in by.
    """

    model_config = ConfigDict(str_strip_whitespace=True)

    name: str = Field(min_length=1, max_length=200)
    email: str = Field(pattern=EMAIL_PATTERN, max_length=254)


class SignedIn(BaseModel):
    """Who signed in.

    Parameters
    ----------
    name : str
        The candidate's username.
    """

    name: str


class CandidateSettings(BaseModel):
    """Settings a candidate can change.

    Parameters
    ----------
    github : str or None
        GitHub username, or None to stop reading GitHub.
    """

    github: str | None = None


class MaterialFile(BaseModel):
    """An uploaded file.

    Parameters
    ----------
    name : str
        File name.
    size : int
        Size in bytes.
    """

    name: str
    size: int


class CandidateSummary(BaseModel):
    """Where a candidate is in their journey.

    Parameters
    ----------
    name : str
        The candidate.
    demo : bool
        Whether model answers are replayed from recordings (free).
    github : str or None
        GitHub username, if set.
    material : list of MaterialFile
        Uploaded files.
    has_profile : bool
        Whether a profile has been extracted.
    approved : bool
        Whether the candidate approved their current profile.
    questions_waiting : int
        Interview questions waiting for answers.
    history : list of str
        Steps taken so far, oldest first, such as ["extracted", "reviewed"].
    """

    name: str
    demo: bool
    github: str | None
    material: list[MaterialFile]
    has_profile: bool
    approved: bool
    questions_waiting: int
    history: list[str]


class CandidateSkill(BaseModel):
    """A skill as the candidate sees it: their own level, no estimate.

    Parameters
    ----------
    name : str
        Canonical lowercase name.
    category : SkillCategory or None
        What kind of skill it is, if known.
    self_level : SkillLevel or None
        The candidate's own level, if they gave one.
    evidence_ids : list of UUID
        Evidence that mentions the skill.
    """

    name: str
    category: SkillCategory | None = None
    self_level: SkillLevel | None = None
    evidence_ids: list[UUID] = Field(default_factory=list)


class CandidateExperience(Experience):
    """An experience entry as the candidate sees it, with its kind.

    Parameters
    ----------
    kind : ExperienceKind
        Work, education or a personal project: the stored kind, or the guess from
        the title and organisation if none is stored (see `experience_kind`).
    """

    kind: ExperienceKind = ExperienceKind.WORK


class CandidateProfile(BaseModel):
    """A profile as the candidate sees it, without the assessment.

    Parameters
    ----------
    id : UUID
        The profile's id.
    headline : str
        One-line summary.
    sources : list of Source
        What the profile was built from.
    evidence : list of Evidence
        Quotes from the sources.
    experiences : list of CandidateExperience
        Jobs, projects and education, each with its kind.
    skills : list of CandidateSkill
        Skills with the candidate's own levels.
    achievements : list of Achievement
        Awards and certifications.
    personal_notes : list of PersonalNote
        About the candidate as a person, in their own words. Never used to rank;
        employers see them only once they reveal the candidate.
    preferences : Preferences
        What the candidate wants from a job.
    approved_by_candidate_at : datetime or None
        When the candidate approved it; None for a draft.
    years_of_experience : float or None
        Years of work, counted as the jobs' "years of experience" filter counts
        them (`unapply.matching.filters.years_of_experience`): overlapping roles
        once, education and projects not at all. None if no work entry has a
        start date. Worked out from the candidate's own dates, not an assessment.
    """

    id: UUID
    headline: str
    sources: list[Source]
    evidence: list[Evidence]
    experiences: list[CandidateExperience]
    skills: list[CandidateSkill]
    achievements: list[Achievement] = Field(default_factory=list)
    personal_notes: list[PersonalNote] = Field(default_factory=list)
    preferences: Preferences
    approved_by_candidate_at: datetime | None
    years_of_experience: float | None = None

    @classmethod
    def of(cls, profile: Profile) -> CandidateProfile:
        """Build the candidate's view of a full profile.

        Parameters
        ----------
        profile : Profile
            The full profile, possibly with estimates and claim support.

        Returns
        -------
        CandidateProfile
            The same profile without them.
        """
        data = profile.model_dump(
            exclude={"claim_support": True, "skills": {"__all__": {"estimate"}}}
        )
        for x, entry in zip(profile.experiences, data["experiences"], strict=True):
            entry["kind"] = experience_kind(x)
        data["years_of_experience"] = years_of_experience(profile)
        return cls.model_validate(data)


class Extraction(BaseModel):
    """What a profile extraction found.

    Parameters
    ----------
    profile : CandidateProfile
        The draft profile, to review next.
    rejected_quotes : int
        Quotes the model gave that aren't in the material, and were discarded.
    unsupported : list of str
        Items dropped because no quote backed them.
    """

    profile: CandidateProfile
    rejected_quotes: int
    unsupported: list[str]


class ExperienceEdit(BaseModel):
    """One experience in the review form.

    Parameters
    ----------
    id : str or None
        The experience's id, as given by the form; None for one the candidate adds.
    keep : bool
        False removes it.
    title : str
        Role or programme title.
    organisation : str
        Employer, client or institution.
    start : str or None
        "YYYY" or "YYYY-MM", or None if unknown.
    end : str or None
        "YYYY" or "YYYY-MM"; None means now or unknown.
    summary : str
        What the candidate did.
    evidence : list of str
        The quotes behind it, as "source: quote" lines. Shown only; ignored when
        the form is sent back.
    skills : list of str
        The profile's skills this experience shows, by their names in the form.
        Shown only; ignored when the form is sent back.
    kind : ExperienceKind or None
        Work, education or a personal project. The form is sent with each entry's
        kind (see `experience_kind`), and what comes back is stored. None leaves
        an existing entry's as it is, and an added one's to be guessed.
    track_record : list of str or None
        What the role shows they have done (`unapply.track_record`). Sent back, it
        replaces the role's list; None leaves it as it is.
    documents : list of str
        Files in the candidate's material to attach to it as evidence when the
        review is saved. Documents attached before are in `evidence`.
    """

    id: str | None = None
    keep: bool = True
    title: str
    organisation: str
    start: str | None = None
    end: str | None = None
    summary: str = ""
    evidence: list[str] = Field(default_factory=list)
    skills: list[str] = Field(default_factory=list)
    kind: ExperienceKind | None = None
    track_record: list[str] | None = None
    documents: list[str] = Field(default_factory=list)


class SkillEdit(BaseModel):
    """One skill in the review form.

    Parameters
    ----------
    name : str
        The skill's name in the profile.
    category : SkillCategory or None
        What kind of skill it is. Shown only; ignored when the form is sent back,
        since a skill's category isn't the candidate's to change.
    level : int or None
        The candidate's own level, 1 (aware) to 5 (expert), or None for no level.
    keep : bool
        False removes it.
    evidence : list of str
        The quotes behind it, as "source: quote" lines. Shown only; ignored when
        the form is sent back.
    parents : list of str
        The nearest skills in the profile it builds on, by the taxonomy
        (`Taxonomy.nearest_parents`), such as ["python"] for "pytorch": the form
        lists it under each. From the taxonomy, not stored; ignored when the form
        is sent back.
    """

    name: str
    category: SkillCategory | None = None
    level: int | None = Field(default=None, ge=1, le=5)
    keep: bool = True
    evidence: list[str] = Field(default_factory=list)
    parents: list[str] = Field(default_factory=list)


class NewSkill(BaseModel):
    """A skill the candidate adds, kept as their own statement.

    Parameters
    ----------
    name : str
        The skill.
    category : SkillCategory or None
        What kind of skill it is. The taxonomy's category wins; this one is used
        only for a skill the taxonomy doesn't know. The web app doesn't send it.
    level : int or None
        The candidate's own level, 1 to 5, if they give one.
    note : str
        Where they used it. Required.
    documents : list of str
        Files in the candidate's material that back it, attached as evidence when
        the review is saved.
    """

    name: str
    category: SkillCategory | None = None
    level: int | None = Field(default=None, ge=1, le=5)
    note: str
    documents: list[str] = Field(default_factory=list)


class AchievementEdit(BaseModel):
    """An award or a certification in the review form.

    Parameters
    ----------
    id : str or None
        The entry's id, as given by the form; None for one the candidate adds.
    keep : bool
        False removes it.
    kind : AchievementKind
        An award or a certification.
    name : str
        What it is called. Required.
    issuer : str
        Who gave it.
    received : str or None
        "YYYY" or "YYYY-MM", or None if not given.
    description : str
        What it was for.
    evidence : list of str
        The quotes behind it, as "source: quote" lines. Shown only; ignored when
        the form is sent back.
    documents : list of str
        Files in the candidate's material to attach to it as evidence when the
        review is saved. Documents attached before are in `evidence`.
    """

    id: str | None = None
    keep: bool = True
    kind: AchievementKind
    name: str
    issuer: str = ""
    received: str | None = None
    description: str = ""
    evidence: list[str] = Field(default_factory=list)
    documents: list[str] = Field(default_factory=list)


class PersonalNoteEdit(BaseModel):
    """A note about the candidate as a person in the review form.

    Parameters
    ----------
    id : str or None
        The note's id, as given by the form; None for one the candidate adds.
    keep : bool
        False removes it.
    kind : PersonalKind
        What it is about: a trait, an interest, family, or something else.
    text : str
        The note, in the candidate's words. A note left empty is dropped.
    evidence : list of str
        Quotes from the material behind a suggested note. Read-only: ignored when
        saved.
    """

    id: str | None = None
    keep: bool = True
    kind: PersonalKind = PersonalKind.OTHER
    text: str = ""
    evidence: list[str] = Field(default_factory=list)


class ReviewForm(BaseModel):
    """The candidate's review of their profile, as read and as sent back.

    The same checks apply as for the review sheet (`unapply.review`).

    Parameters
    ----------
    approve : bool
        Whether the candidate approves the profile.
    headline : str
        One-line summary.
    preferences : Preferences
        What the candidate wants from a job.
    experiences : list of ExperienceEdit
        Every experience in the profile, edited or removed.
    skills : list of SkillEdit
        Every skill in the profile, with levels set, edited or removed.
    add_skills : list of NewSkill
        Skills to add.
    achievements : list of AchievementEdit
        Every award and certification to keep, edit or remove, and new ones.
    personal_notes : list of PersonalNoteEdit or None
        Every note about the candidate as a person to keep, edit or remove, and
        new ones. None (left out) leaves the notes as they are.
    """

    approve: bool = False
    headline: str = ""
    preferences: Preferences = Field(default_factory=Preferences)
    experiences: list[ExperienceEdit] = Field(default_factory=list)
    skills: list[SkillEdit] = Field(default_factory=list)
    add_skills: list[NewSkill] = Field(default_factory=list)
    achievements: list[AchievementEdit] = Field(default_factory=list)
    personal_notes: list[PersonalNoteEdit] | None = None


class QuestionSkill(BaseModel):
    """A skill of the candidate's that a question's skill is underneath.

    Parameters
    ----------
    name : str
        The skill's name in the candidate's profile.
    category : SkillCategory or None
        Its category; None if it has none.
    level : SkillLevel or None
        The candidate's own rating, 1 to 5; None if they haven't rated it.
    """

    name: str
    category: SkillCategory | None = None
    level: SkillLevel | None = None


class Question(BaseModel):
    """An interview question waiting for an answer.

    Parameters
    ----------
    skill : str
        The skill it asks about.
    why : str
        Why it is asked, in neutral words.
    text : str
        The question.
    category : SkillCategory or None
        The skill's category in the candidate's profile, to colour it as
        everywhere else; None if it has none.
    level : SkillLevel or None
        The candidate's own rating of the skill, 1 to 5; None if it isn't in
        their profile or they haven't rated it.
    builds_on : list of QuestionSkill
        For a question about a skill theirs build on, the skills of theirs that
        do, sorted by name; empty for other questions.
    """

    skill: str
    why: str
    text: str
    category: SkillCategory | None = None
    level: SkillLevel | None = None
    builds_on: list[QuestionSkill] = Field(default_factory=list)


class AnsweredQuestion(BaseModel):
    """A question the candidate answered.

    Parameters
    ----------
    id : int
        Identifies the answer, to edit it.
    skill : str
        The skill it asked about.
    text : str
        The question.
    answer : str
        The candidate's answer.
    category : SkillCategory or None
        The skill's category in the candidate's profile; None if it has none.
    level : SkillLevel or None
        The candidate's own rating of the skill, 1 to 5; None if it isn't in
        their profile or they haven't rated it.
    """

    id: int
    skill: str
    text: str
    answer: str
    category: SkillCategory | None = None
    level: SkillLevel | None = None


class Questions(BaseModel):
    """The candidate's interview questions.

    Parameters
    ----------
    waiting : list of Question
        Questions waiting for answers.
    answered : list of AnsweredQuestion
        Questions answered before, oldest first.
    """

    waiting: list[Question]
    answered: list[AnsweredQuestion]


class Answers(BaseModel):
    """Answers to the waiting questions.

    Parameters
    ----------
    answers : dict of str to str
        Skill name to answer. Questions without an answer, or with an empty one,
        are skipped and stay waiting until new questions are prepared.
    """

    answers: dict[str, str]


class EditedAnswer(BaseModel):
    """A new answer to a question answered before.

    Parameters
    ----------
    answer : str
        The answer that replaces the earlier one; not blank.
    """

    answer: str


class AnswerResult(BaseModel):
    """What happened to the answers.

    Parameters
    ----------
    answered : int
        How many answers were added to the profile.
    """

    answered: int


class NewJob(BaseModel):
    """A job to create, before its rubric is extracted.

    Parameters
    ----------
    name : str
        Lowercase letters, digits, "-" and "_", at most 64.
    ad : str
        The job ad as it would be posted. May be set later.
    company : str or None
        Company name; read from the ad if None.
    title : str or None
        Job title; read from the ad if None.
    employer : str or None
        The employer account creating it, a company; the job then belongs to it
        whatever company the ad names. None leaves it to the ad's company.
    """

    name: str = Field(pattern=NAME_PATTERN)
    ad: str = ""
    company: str | None = None
    title: str | None = None
    employer: str | None = Field(default=None, max_length=200)


class JobAd(BaseModel):
    """A job ad to extract a rubric from.

    Parameters
    ----------
    ad : str
        The job ad as it would be posted.
    company : str or None
        Company name; read from the ad if None.
    title : str or None
        Job title; read from the ad if None.
    vacancies : int
        How many people the job hires, 1 or more; shown to candidates.
    closes_on : date or None
        The day the job closes, shown to candidates; None for no closing date.
    salary_max : int or None
        The highest yearly gross salary the job pays, in `salary_currency`. Not
        shown to candidates; a search doesn't find those who want more.
    salary_currency : str or None
        ISO 4217 code of `salary_max`, such as "DKK".
    links : list of JobLink
        Pages for candidates to read before an interview, at most 8; shown on the
        listing.
    """

    ad: str
    company: str | None = None
    title: str | None = None
    vacancies: int = Field(default=1, ge=1, le=1000)
    closes_on: date | None = None
    salary_max: int | None = Field(default=None, ge=0)
    salary_currency: str | None = Field(default=None, max_length=3)
    links: list[JobLink] = Field(default_factory=list, max_length=8)


class JobSummary(BaseModel):
    """Where a job is: its ad and rubric.

    Parameters
    ----------
    name : str
        The job.
    employer : str or None
        The employer account it belongs to, a company; None if none is known
        yet (see `unapply.jobs.employers`).
    demo : bool
        Whether model answers are replayed from recordings (free).
    ad : JobAd
        The ad, as extracted or as last set.
    has_rubric : bool
        Whether a rubric has been extracted.
    rubric_version : int or None
        The current rubric version, if any.
    approved : bool
        Whether the recruiter approved the current rubric version.
    history : list of str
        Steps taken so far, oldest first, such as ["extracted", "rubric"].
    filled_at : datetime or None
        When the employer hired and closed the job for good; None while open.
    hired : list of UUID
        The profiles hired, as the employer revealed them.
    """

    name: str
    employer: str | None
    demo: bool
    ad: JobAd
    has_rubric: bool
    rubric_version: int | None
    approved: bool
    history: list[str]
    filled_at: datetime | None = None
    hired: list[UUID] = Field(default_factory=list)


class RubricExtraction(BaseModel):
    """What a rubric extraction found.

    Parameters
    ----------
    job : Job
        The job with its draft rubric.
    dropped : list of str
        Criteria dropped because their quote isn't in the ad or they repeat
        another.
    """

    job: Job
    dropped: list[str]


class FiltersEdit(BaseModel):
    """Hard filters in the rubric form.

    Parameters
    ----------
    locations : list of str
        Where the job is; empty means anywhere.
    work_modes : list of WorkMode
        Work modes offered; empty means any.
    required_work_permits : list of str
        Country codes, or "EU", the candidate must be allowed to work in.
    min_years_experience : int or None
        Fewest years of relevant experience, 0 to 50, or None for no minimum.
    """

    locations: list[str] = Field(default_factory=list)
    work_modes: list[WorkMode] = Field(default_factory=list)
    required_work_permits: list[str] = Field(default_factory=list)
    min_years_experience: int | None = Field(default=None, ge=0, le=50)


class CriterionEdit(BaseModel):
    """One criterion in the rubric form.

    Parameters
    ----------
    id : str or None
        The criterion's id; None for a new criterion.
    keep : bool
        False removes it.
    kind : CriterionKind
        Must-have or nice-to-have.
    description : str
        What is asked for.
    skill : str or None
        The skill it maps to, if one.
    min_level : int or None
        Lowest acceptable level, 1 to 5, or None.
    experience : str or None
        Instead of a skill, a track record item (`unapply.track_record`).
    min_years : float or None
        Fewest years of `experience`, 0 to 50, or None.
    weight : int
        1 (minor) to 5 (essential).
    """

    id: str | None = None
    keep: bool = True
    kind: CriterionKind
    description: str
    skill: str | None = None
    min_level: int | None = Field(default=None, ge=1, le=5)
    experience: str | None = None
    min_years: float | None = Field(default=None, ge=0, le=50)
    weight: int = Field(default=3, ge=1, le=5)


class RubricForm(BaseModel):
    """The recruiter's edit of a rubric. Any change raises its version.

    The same checks apply as for the rubric sheet (`unapply.jobs.sheet`).

    Parameters
    ----------
    approve : bool
        Whether the recruiter approves the rubric.
    company : str
        Company name.
    title : str
        Job title.
    hard_filters : FiltersEdit
        Pass/fail requirements.
    criteria : list of CriterionEdit
        Every criterion to keep or remove, and new ones without an id.
    """

    approve: bool = False
    company: str
    title: str
    hard_filters: FiltersEdit = Field(default_factory=FiltersEdit)
    criteria: list[CriterionEdit] = Field(default_factory=list)


class Assessment(BaseModel):
    """The internal assessment of a candidate. Never shown to the candidate.

    Parameters
    ----------
    profile : Profile
        The full profile, with estimates and claim support.
    summary : str or None
        Claim support as counts, such as "3 overclaims, 4 unverified, ...", or None
        before it is computed.
    not_estimated : list of str
        Skills without an estimate yet.
    """

    profile: Profile
    summary: str | None
    not_estimated: list[str]


class HardFilterCheck(BaseModel):
    """One hard filter's outcome for a candidate.

    Parameters
    ----------
    name : str
        "location", "work_mode", "work_permit" or "min_years_experience".
    outcome : str
        "pass", "fail" or "unknown" (the profile doesn't say; not excluded).
    reason : str
        Why, in plain language.
    """

    name: str
    outcome: str
    reason: str


class RankedCandidate(BaseModel):
    """One anonymised candidate in a job's ranking.

    Parameters
    ----------
    rank : int
        1 for the best; equal totals share a rank.
    total : float
        Weighted mean of the criterion scores, from 0 to 1; it sets the rank.
        Candidates who failed a hard filter are scored too, and ranked after
        everyone who passed.
    own_total : float or None
        The baseline's total on the candidate's own levels only ("Own rating"),
        or None if the profile has changed since the match.
    estimated_total : float or None
        The baseline's total on the estimated levels only ("Estimated from
        evidence"), or None like `own_total`.
    profile_id : UUID
        The candidate's profile. Candidates are anonymised: no name.
    match_id : UUID
        The stored match.
    passed_hard_filters : bool
        Whether no hard filter failed.
    hard_filters : list of HardFilterCheck or None
        Each filter's outcome, or None if the profile has changed since the match.
    criterion_scores : list of CriterionScore
        Per-criterion scores with reasons and cited evidence.
    model : str
        The scorer, such as "baseline-v1", or the model that scored.
    scored_at : datetime
        When the match was scored.
    problems : list of str
        What the scorer couldn't score or had to correct; only right after
        matching.
    """

    rank: int
    total: float
    own_total: float | None = None
    estimated_total: float | None = None
    profile_id: UUID
    match_id: UUID
    passed_hard_filters: bool
    hard_filters: list[HardFilterCheck] | None
    criterion_scores: list[CriterionScore]
    model: str
    scored_at: datetime
    problems: list[str] = Field(default_factory=list)


class Ranking(BaseModel):
    """A job's candidates, ranked against one rubric version.

    Parameters
    ----------
    job : str
        The job's name.
    rubric_version : int
        The rubric version scored against.
    scorer : str
        "baseline" or "llm".
    candidates : list of RankedCandidate
        Best first; candidates who failed a hard filter last.
    """

    job: str
    rubric_version: int
    scorer: str
    candidates: list[RankedCandidate]


class Shortlist(BaseModel):
    """A job's anonymised shortlist: the ranking and who is on it.

    Parameters
    ----------
    ranking : Ranking
        The candidates, best first, with their criterion scores.
    rubric : Rubric
        The rubric version they were ranked against, for the criteria's words.
    skills : list of str
        The skills the rubric asks for, canonical and in chart order (grouped by
        category, related skills together): what candidates are compared on.
    candidates : list of ShortlistCandidate
        Each ranked candidate's alias, roles and levels, how far they got, and
        once revealed who they are and their quotes, in ranking order. A
        candidate whose profile was replaced since the match is left out.
    intents : list of Intent
        The early reveal and application requests, which only recorded intent:
        kept as history, oldest first.
    reveal_quota : int
        How many candidates the employer may reveal for this job.
    counts : ListingCounts
        How many candidates connected, were revealed, were asked to apply and
        applied.
    vacancies : int
        How many people the job hires.
    skill_categories : dict of str to SkillCategory
        The taxonomy's category of each skill the rubric's criteria name that has
        one, certifications included, which `skills` leaves out.
    """

    ranking: Ranking
    rubric: Rubric
    skills: list[str]
    candidates: list[ShortlistCandidate]
    intents: list[Intent]
    reveal_quota: int
    counts: ListingCounts
    vacancies: int
    skill_categories: dict[str, SkillCategory] = Field(default_factory=dict)


class EmployerProgress(BaseModel):
    """How far a shortlisted candidate got, as their employer sees it.

    Parameters
    ----------
    profile_id : UUID
        The candidate, as the shortlist shows them.
    stage : Stage
        Connected, revealed, requested (asked to apply, waiting), applied or
        declined.
    revealed_at, requested_at, answered_at : datetime or None
        When each step happened.
    letter : str
        Their application's text, once they applied.
    files : list of ApplicationFile
        Their application's files, once they applied.
    unread_messages : int
        Messages from the candidate the employer hasn't read; 0 before a reveal.
    declined_at : datetime or None
        When the employer declined the candidate, taking them off the shortlist;
        None if they haven't. Apart from `stage`, whose "declined" is the
        candidate declining to apply.
    """

    profile_id: UUID
    stage: Stage = Stage.CONNECTED
    revealed_at: datetime | None = None
    requested_at: datetime | None = None
    answered_at: datetime | None = None
    letter: str = ""
    files: list[ApplicationFile] = Field(default_factory=list)
    unread_messages: int = 0
    declined_at: datetime | None = None


class ShortlistCandidate(AnonymousCandidate):
    """A shortlisted candidate: anonymous until revealed.

    Until the employer reveals them, `evidence` is empty and so are the roles'
    summaries (which often repeat the material word for word), so no quote is
    shown: each criterion score still says how many quotes support it, by their
    ids.

    Parameters
    ----------
    progress : EmployerProgress
        How far they got on this job, and their application once sent.
    contact : Contact or None
        Their name and contact details, once revealed; None before.
    """

    progress: EmployerProgress
    contact: Contact | None = None


class FillForm(BaseModel):
    """Who was hired, to close a job for good.

    Parameters
    ----------
    hired : list of UUID
        The profile ids of the candidates hired, at least one, each revealed.
    """

    hired: list[UUID] = Field(min_length=1, max_length=1000)


class Hireable(BaseModel):
    """A revealed candidate the employer can mark as hired.

    Parameters
    ----------
    profile_id : UUID
        The profile revealed.
    name : str
        Their name, which the employer saw at the reveal.
    hired : bool
        Whether they were hired.
    """

    profile_id: UUID
    name: str
    hired: bool = False


class FillState(BaseModel):
    """Whether a job is filled, and who could be or was hired.

    Parameters
    ----------
    filled_at : datetime or None
        When the job was filled; None while open.
    candidates : list of Hireable
        Everyone revealed on the job, from the shortlist or a search, by name.
    """

    filled_at: datetime | None = None
    candidates: list[Hireable] = Field(default_factory=list)


class ContactForm(BaseModel):
    """The name and contact details an employer sees once they reveal a candidate.

    Parameters
    ----------
    name : str
        Full name.
    email : str or None
        Email address.
    phone : str or None
        Phone number.
    """

    name: str = Field(min_length=1, max_length=200)
    email: str | None = Field(default=None, max_length=200)
    phone: str | None = Field(default=None, max_length=50)


class ShortlistDemo(BaseModel):
    """The demo job made for the shortlist, with the synthetic pool.

    Parameters
    ----------
    name : str
        The job's name.
    candidates : int
        How many pool candidates are in the database, ready to match.
    """

    name: str
    candidates: int


class BoardDemo(BaseModel):
    """The demo jobs put on the job board.

    Parameters
    ----------
    jobs : list of str
        Their names, newest first.
    """

    jobs: list[str]


class DemoAnswers(BaseModel):
    """What a demo job's made-up candidates did when played.

    Parameters
    ----------
    applied : int
        How many applied, having been asked to.
    replied : int
        How many wrote back to the employer's last message.
    """

    applied: int
    replied: int


class Connection(BaseModel):
    """A job a candidate connected their profile to.

    Parameters
    ----------
    job : str
        The job's name.
    connected_at : datetime
        When the candidate connected, local time: their consent for this job.
    listing : Listing or None
        The job's listing, or None if it is no longer on the board.
    stage : Stage
        How far they got: connected, revealed, asked to apply (requested),
        applied or declined.
    progress : Progress or None
        When each step happened, and their application; None until revealed.
    unread_messages : int
        Messages from the employer the candidate hasn't read; 0 before a reveal.
    filled_at : datetime or None
        When the position was filled; None while open.
    hired : bool
        Whether the candidate was one of those hired.
    """

    job: str
    connected_at: datetime
    listing: Listing | None
    stage: Stage = Stage.CONNECTED
    progress: Progress | None = None
    unread_messages: int = 0
    filled_at: datetime | None = None
    hired: bool = False


class MessageForm(BaseModel):
    """A message to send in a thread.

    Parameters
    ----------
    text : str
        What to write; surrounding whitespace is removed.
    """

    text: str = Field(min_length=1, max_length=MAX_MESSAGE_CHARS + 100)


class Thread(BaseModel):
    """The messages between a revealed candidate and a job's employer.

    Parameters
    ----------
    messages : list of Message
        Oldest first.
    unread : int
        Messages from the other side that whoever asked hasn't read.
    """

    messages: list[Message]
    unread: int


class CandidateThread(Thread):
    """One of a candidate's threads, with the job it is about.

    Parameters
    ----------
    job : str
        The job's name.
    company : str or None
        The employer, from the job's listing; None if it is no longer on the board.
    title : str or None
        The job's title, likewise.
    revealed_at : datetime
        When the employer revealed the candidate, which started the thread.
    """

    job: str
    company: str | None = None
    title: str | None = None
    revealed_at: datetime


class EmployerThread(Thread):
    """One of an employer's threads, with the job and the revealed candidate.

    Parameters
    ----------
    job : str
        The job's name.
    title : str or None
        The job's title, if known.
    profile_id : UUID
        The profile revealed, which the job's message routes take.
    name : str
        The candidate's name, as the shortlist shows it once revealed.
    revealed_at : datetime
        When the employer revealed the candidate, which started the thread.
    found : bool
        Whether the employer found them in a search and they haven't connected, so
        they are on the job's Find step rather than its shortlist.
    invitation_pending : bool
        Whether the employer's first message will be the invitation to connect.
    """

    job: str
    title: str | None = None
    profile_id: UUID
    name: str
    revealed_at: datetime
    found: bool = False
    invitation_pending: bool = False


class QuestionForm(BaseModel):
    """A question about a revealed candidate, with the conversation so far.

    Parameters
    ----------
    question : str
        What the employer asks, in plain language.
    history : list of Turn
        Earlier questions and answers in the same conversation, oldest first, so
        follow-ups have their context. The server keeps no conversation: the page
        sends it each time.
    """

    question: str = Field(min_length=1, max_length=MAX_QUESTION_CHARS + 100)
    history: list[Turn] = Field(default_factory=list, max_length=MAX_HISTORY)


class AskOptions(BaseModel):
    """What an employer can ask about a revealed candidate for free.

    Parameters
    ----------
    suggested : list of str
        Demo questions with a recorded answer, which replay for free. Empty for
        everyone but demo candidates; any other question is a paid call.
    """

    suggested: list[str]


class FoundCandidate(AnonymousCandidate):
    """A candidate an employer's search found: anonymous until revealed.

    Parameters
    ----------
    progress : EmployerProgress
        "connected" stage before a reveal (they haven't connected), "revealed"
        after.
    contact : Contact or None
        Their name and contact details, once revealed; None before.
    rank : int or None
        Their place, if the search ranked against the rubric.
    total : float or None
        Their total on the rubric, from 0 to 1, likewise.
    invitation_answer : {"connected", "declined"} or None
        What they answered the invitation, if they did.
    invited_at : datetime or None
        When the employer first wrote to them.
    """

    progress: EmployerProgress
    contact: Contact | None = None
    rank: int | None = None
    total: float | None = None
    invited_at: datetime | None = None
    invitation_answer: InvitationAnswer | None = None


class SearchResults(BaseModel):
    """What a search for candidates found for a job.

    Parameters
    ----------
    candidates : list of FoundCandidate
        Not yet revealed, matching the search: best first if ranked, else by alias.
    revealed : list of FoundCandidate
        Revealed from a search and not connected, whatever the search, newest
        first.
    ranked : bool
        Whether they were ranked against the rubric.
    rubric : Rubric
        The job's rubric.
    skills : list of str
        The rubric's skills, in chart order.
    skill_categories : dict of str to SkillCategory
        The category of each skill the rubric's criteria name that has one,
        certifications included.
    reveal_quota : int
        How many reveals the job has.
    reveals_used : int
        How many are used, on the shortlist and here together.
    """

    candidates: list[FoundCandidate]
    revealed: list[FoundCandidate]
    ranked: bool
    rubric: Rubric
    skills: list[str]
    skill_categories: dict[str, SkillCategory] = Field(default_factory=dict)
    reveal_quota: int
    reveals_used: int


class Invitation(BaseModel):
    """An employer who found and revealed a candidate, and asks them to connect.

    Parameters
    ----------
    job : str
        The job's name.
    listing : Listing or None
        The job's listing, or None if it is no longer on the board.
    revealed_at : datetime
        When the employer revealed the candidate.
    invited_at : datetime or None
        When the employer first wrote; None if they haven't yet.
    answer : {"connected", "declined"} or None
        What the candidate answered, if they have.
    unread_messages : int
        Messages from the employer the candidate hasn't read.
    filled_at : datetime or None
        When the position was filled; None while open.
    hired : bool
        Whether the candidate was one of those hired.
    """

    job: str
    listing: Listing | None
    revealed_at: datetime
    invited_at: datetime | None = None
    answer: InvitationAnswer | None = None
    unread_messages: int = 0
    filled_at: datetime | None = None
    hired: bool = False
