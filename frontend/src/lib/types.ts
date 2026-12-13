// The API's request and response bodies (src/unapply/api/models.py and the schemas
// in src/unapply/schemas/). Candidate types never carry the assessment: no
// estimates, no claim support.

export type SkillLevel = 1 | 2 | 3 | 4 | 5
export type SkillCategory =
  | 'technology'
  | 'method'
  | 'domain'
  | 'soft_skill'
  | 'language'
  | 'certification'
export type WorkMode = 'onsite' | 'hybrid' | 'remote'
export type CriterionKind = 'must_have' | 'nice_to_have'
export type SourceKind = 'cv' | 'linkedin' | 'github' | 'free_text' | 'interview'

/** What an employer knows a candidate by before a reveal: an alias and the number its avatar is drawn from. */
export interface Identity {
  alias: string
  avatar: number
}

export interface MaterialFile {
  name: string
  size: number
}

export interface CandidateSummary {
  name: string
  demo: boolean
  github: string | null
  material: MaterialFile[]
  has_profile: boolean
  approved: boolean
  questions_waiting: number
  history: string[]
}

export interface Source {
  id: string
  kind: SourceKind
  uri: string | null
  uploaded_at: string
}

export interface Evidence {
  id: string
  source_id: string
  quote: string
  locator: string | null
}

/** How much of a date is known (`unapply.schemas.DatePrecision`). */
export type DatePrecision = 'year' | 'month'

/** Work, education or a personal project (`unapply.matching.filters.ExperienceKind`). */
/** Only work counts towards years of experience. */
export type ExperienceKind = 'work' | 'student_job' | 'volunteering' | 'education' | 'project'

export interface Experience {
  id: string
  title: string
  organisation: string
  /** ISO date, "YYYY-MM-DD": the first day of the month, or of the year. */
  start: string | null
  end: string | null
  /** Whether `start` is known to the month or only to the year. */
  start_precision: DatePrecision
  end_precision: DatePrecision
  summary: string
  skills: string[]
  evidence_ids: string[]
  /** Told from the title and organisation; not stored. */
  kind: ExperienceKind
}

/** An award or a certification (`unapply.schemas.AchievementKind`). */
export type AchievementKind = 'award' | 'certification'

export interface Achievement {
  id: string
  kind: AchievementKind
  name: string
  issuer: string
  /** ISO date, "YYYY-MM-DD": the first day of the month, or of the year. */
  received: string | null
  received_precision: DatePrecision
  description: string
  evidence_ids: string[]
}

/** What a personal note is about (`unapply.schemas.PersonalKind`). */
export type PersonalKind = 'trait' | 'interest' | 'family' | 'other'

/** The candidate as a person, in their own words. Never used to rank; employers see it once they reveal them. */
export interface PersonalNote {
  id: string
  kind: PersonalKind
  text: string
}

export interface Preferences {
  locations: string[]
  work_modes: WorkMode[]
  salary_min: number | null
  salary_currency: string | null
  work_permits: string[]
  dealbreakers: string[]
}

export interface CandidateSkill {
  name: string
  category: SkillCategory | null
  self_level: SkillLevel | null
  evidence_ids: string[]
}

export interface CandidateProfile {
  id: string
  headline: string
  sources: Source[]
  evidence: Evidence[]
  experiences: Experience[]
  skills: CandidateSkill[]
  achievements: Achievement[]
  personal_notes: PersonalNote[]
  preferences: Preferences
  approved_by_candidate_at: string | null
  /** Years of work as the jobs' experience filter counts them; null if no dated work. */
  years_of_experience: number | null
}

export interface Extraction {
  profile: CandidateProfile
  rejected_quotes: number
  unsupported: string[]
}

export interface ExperienceEdit {
  /** Null for one the candidate adds. */
  id: string | null
  keep: boolean
  title: string
  organisation: string
  /** "YYYY" or "YYYY-MM", or null if unknown (for `end`: now or unknown). */
  start: string | null
  end: string | null
  summary: string
  /** "source: quote" lines; shown only. */
  evidence: string[]
  /** The profile's skills it shows, by name; shown only. Missing on one the candidate adds. */
  skills?: string[]
  /** Work, education or a project; the candidate can change it. Only work counts as experience. */
  kind: ExperienceKind
  /** What the role shows they have done, such as "people management". */
  track_record?: string[]
  /** Files in the candidate's material to attach as evidence when saved. */
  documents?: string[]
}

export interface SkillEdit {
  name: string
  category: SkillCategory | null
  level: SkillLevel | null
  keep: boolean
  evidence: string[]
  /** The nearest skills in the profile it builds on, by the taxonomy; it is listed under each. */
  parents?: string[]
}

/** A skill unapply knows, suggested as the candidate types. */
export interface TaxonomySkill {
  name: string
  category: SkillCategory | null
  /** Other names for it, such as "torch" for "pytorch". */
  synonyms: string[]
}

export interface NewSkill {
  name: string
  /** Only for a skill the taxonomy doesn't know; the app doesn't send it. */
  category?: SkillCategory | null
  level: SkillLevel | null
  note: string
  /** Files in the candidate's material to attach as evidence when saved. */
  documents?: string[]
}

export interface AchievementEdit {
  /** Null for one the candidate adds. */
  id: string | null
  keep: boolean
  kind: AchievementKind
  name: string
  issuer: string
  /** "YYYY" or "YYYY-MM", or null if not given. */
  received: string | null
  description: string
  /** "source: quote" lines; shown only. */
  evidence: string[]
  /** Files in the candidate's material to attach as evidence when saved. */
  documents?: string[]
}

export interface PersonalNoteEdit {
  /** Null for one the candidate adds. */
  id: string | null
  keep: boolean
  kind: PersonalKind
  /** A note left empty is dropped when saved. */
  text: string
  /** Quotes from the material behind a suggested note; ignored when saved. */
  evidence: string[]
}

export interface ReviewForm {
  approve: boolean
  headline: string
  preferences: Preferences
  experiences: ExperienceEdit[]
  skills: SkillEdit[]
  add_skills: NewSkill[]
  achievements: AchievementEdit[]
  /** Left out, the notes stay as they are. */
  personal_notes?: PersonalNoteEdit[]
}

export interface QuestionSkill {
  name: string
  category: SkillCategory | null
  /** The candidate's own rating. */
  level: SkillLevel | null
}

export interface Question {
  skill: string
  why: string
  text: string
  /** The skill's category in the candidate's profile. */
  category: SkillCategory | null
  /** The candidate's own rating; null if not rated or not in their profile. */
  level: SkillLevel | null
  /** For a skill theirs build on: the skills of theirs that do. */
  builds_on: QuestionSkill[]
}

export interface AnsweredQuestion {
  id: number
  skill: string
  text: string
  answer: string
  category: SkillCategory | null
  level: SkillLevel | null
}

export interface Questions {
  waiting: Question[]
  answered: AnsweredQuestion[]
}

export interface Answers {
  answers: Record<string, string>
}

/** A page the employer wants candidates to read; the app never fetches it. */
export interface JobLink {
  label: string
  url: string
}

/** A question to prepare for an interview, from the ad and your own profile. */
export interface PrepQuestion {
  question: string
  /** The skill the ad names that it is about; null for a general question. */
  skill: string | null
  why: string
  /** Your own roles to draw on, newest first. */
  experiences: string[]
}

export interface JobAd {
  ad: string
  company: string | null
  title: string | null
  /** How many people the job hires, 1 or more; shown to candidates. */
  vacancies: number
  /** The day the job closes, as an ISO date, shown to candidates; null for none. */
  closes_on?: string | null
  /** The highest yearly salary the job pays; searches skip those who want more. */
  salary_max?: number | null
  salary_currency?: string | null
  /** Pages for candidates to read before an interview, at most 8. */
  links?: JobLink[]
}

export interface JobSummary {
  name: string
  /** The employer account it belongs to, a company; null if none is known yet. */
  employer: string | null
  demo: boolean
  ad: JobAd
  has_rubric: boolean
  rubric_version: number | null
  approved: boolean
  history: string[]
  /** When the job was filled and closed for good; null while open. */
  filled_at: string | null
  /** The profiles hired. */
  hired: string[]
}

/** Whether a job is filled, and who could be or was hired. */
export interface FillState {
  filled_at: string | null
  /** Everyone revealed on the job. */
  candidates: { profile_id: string; name: string; hired: boolean }[]
}

/** Who registered a company, and the email they sign in by (no passwords yet). */
export interface EmployerAccount {
  company: string
  name: string
  email: string
  created_at: string
}

/** What a demo job's made-up candidates did when played (`api.playCandidates`). */
export interface DemoAnswers {
  applied: number
  replied: number
}

/** An employer account: a company and its jobs. */
export interface Employer {
  name: string
  jobs: string[]
  /** Those of `jobs` that are filled, and so closed for good. */
  filled: string[]
}

export interface HardFilters {
  locations: string[]
  work_modes: WorkMode[]
  required_work_permits: string[]
  min_years_experience: number | null
}

export interface Criterion {
  id: string
  kind: CriterionKind
  description: string
  skill: string | null
  min_level: SkillLevel | null
  /** Instead of a skill: something done, judged by whether and for how long. */
  experience?: string | null
  min_years?: number | null
  weight: number
  source_quote: string | null
}

export interface Rubric {
  version: number
  hard_filters: HardFilters
  criteria: Criterion[]
  approved_at: string | null
}

export interface Job {
  id: string
  company: string
  title: string
  ad_text: string
  rubric: Rubric
  reveal_quota: number
  vacancies: number
  created_at: string
}

export interface RubricExtraction {
  job: Job
  dropped: string[]
}

export interface CriterionEdit {
  id: string | null
  keep: boolean
  kind: CriterionKind
  description: string
  skill: string | null
  min_level: SkillLevel | null
  experience?: string | null
  min_years?: number | null
  /** 1 (minor) to 5 (essential). */
  weight: number
}

export interface RubricForm {
  approve: boolean
  company: string
  title: string
  hard_filters: HardFilters
  criteria: CriterionEdit[]
}

// Matching and the employer's shortlist (src/unapply/api/models.py and
// src/unapply/matching/shortlist.py). Employers see candidates anonymised: an
// alias, never a name. Unlike candidate types, these carry estimated levels.

export type Scorer = 'baseline' | 'llm'
export type IntentKind = 'reveal' | 'request_application'

export interface CriterionScore {
  criterion_id: string
  /** 0 to 1. */
  score: number
  rationale: string
  evidence_ids: string[]
}

export interface HardFilterCheck {
  name: 'location' | 'work_mode' | 'work_permit' | 'min_years_experience'
  outcome: 'pass' | 'fail' | 'unknown'
  reason: string
}

export interface RankedCandidate {
  rank: number
  /** Weighted mean of the criterion scores, 0 to 1; sets the rank. Failed filters are scored too, and rank last. */
  total: number
  /** The baseline's total on own levels only; null if the profile changed since the match. */
  own_total: number | null
  /** The baseline's total on estimated levels only; null like `own_total`. */
  estimated_total: number | null
  profile_id: string
  match_id: string
  passed_hard_filters: boolean
  /** Null if the profile changed since the match. */
  hard_filters: HardFilterCheck[] | null
  criterion_scores: CriterionScore[]
  model: string
  scored_at: string
  problems: string[]
}

export interface Ranking {
  job: string
  rubric_version: number
  scorer: Scorer
  candidates: RankedCandidate[]
}

export interface SkillLevels {
  skill: string
  own_level: SkillLevel | null
  estimated_level: SkillLevel | null
  confidence: number | null
  /** The candidate's related skill the levels come from, such as "dbt" for "sql". */
  via: string | null
  /** Skills the estimate is inferred from, when the candidate doesn't have this one. */
  inferred_from: string[] | null
}

export interface AnonymousEvidence {
  id: string
  /** "cv", "linkedin", "github", "free_text" or "candidate statement". */
  source: string
  quote: string
}

export interface AnonymousExperience {
  title: string
  organisation: string
  start: string | null
  end: string | null
  start_precision: DatePrecision
  end_precision: DatePrecision
  summary: string
  kind: ExperienceKind
  track_record?: string[]
}

/** Whether a candidate meets an experience or certification criterion. */
export interface TrackRecordFit {
  criterion_id: string
  held: boolean
  years: number | null
  roles: number
}

export interface AnonymousAchievement {
  kind: AchievementKind
  name: string
  issuer: string
  received: string | null
  received_precision: DatePrecision
  description: string
}

export interface AnonymousCandidate {
  profile_id: string
  /** Such as "Cobalt Otter": from the profile id, unique on the job. */
  alias: string
  /** The alias's number, to draw the avatar from (`lib/avatar`). */
  avatar: number
  headline: string
  /** Role summaries are empty until the candidate is revealed. */
  experiences: AnonymousExperience[]
  /** Empty until the candidate is revealed: quotes stay hidden till then. */
  evidence: AnonymousEvidence[]
  /** One per rubric skill, in `Shortlist.skills` order. */
  skills: SkillLevels[]
  /** Awards and certifications; empty until revealed. */
  achievements: AnonymousAchievement[]
  /** What they wrote about themselves as a person; empty until revealed, never used to rank. */
  personal_notes: { kind: PersonalKind; text: string }[]
  track_record?: TrackRecordFit[]
}

/** How far a connected candidate got on a job, in order. */
export type Stage = 'connected' | 'revealed' | 'requested' | 'applied' | 'declined'

export interface ApplicationFile {
  id: number
  name: string
  size: number
  uploaded_at: string
}

/** A shortlisted candidate's progress, as the employer sees it: no names. */
export interface EmployerProgress {
  profile_id: string
  stage: Stage
  revealed_at: string | null
  requested_at: string | null
  answered_at: string | null
  /** The application, once sent. */
  letter: string
  files: ApplicationFile[]
  /** Messages from the candidate the employer hasn't read. */
  unread_messages: number
  /**
   * When the employer declined the candidate, taking them off the shortlist; null if not. Apart from
   * `stage`, whose "declined" is the candidate declining to apply.
   */
  declined_at: string | null
}

/** Who a candidate is: shown to an employer only once they reveal them. */
export interface Contact {
  name: string
  email: string | null
  phone: string | null
}

export interface ShortlistCandidate extends AnonymousCandidate {
  progress: EmployerProgress
  /** Null until revealed. */
  contact: Contact | null
}

/** How far a job's candidates got. */
export interface ListingCounts {
  connected: number
  revealed: number
  /** Asked to apply, whatever they answered. */
  requested: number
  applied: number
}

/** A candidate's own progress on a job, with their application. */
export interface Progress {
  candidate: string
  job: string
  stage: Stage
  revealed_at: string | null
  requested_at: string | null
  answer: 'applied' | 'declined' | null
  answered_at: string | null
  letter: string
  files: ApplicationFile[]
}

export interface Intent {
  id: number
  job_id: string
  profile_id: string
  kind: IntentKind
  recorded_at: string
}

export interface Shortlist {
  ranking: Ranking
  /** The rubric version ranked against. */
  rubric: Rubric
  skills: string[]
  candidates: ShortlistCandidate[]
  /** The early reveal and application requests, which revealed no one: history. */
  intents: Intent[]
  reveal_quota: number
  counts: ListingCounts
  vacancies: number
  /** The category of each of `skills` that has one; the others count as "Other". */
  skill_categories: Partial<Record<string, SkillCategory>>
}

export interface ShortlistDemo {
  name: string
  candidates: number
}

// The job board

export type Seniority = 'junior' | 'mid' | 'senior' | 'lead'

/** A job as candidates see it: the ad and its vacancies, never the rubric. */
export interface Listing {
  name: string
  company: string
  title: string
  ad: string
  vacancies: number
  /** Pages the employer wants candidates to read. */
  links?: JobLink[]
  locations: string[]
  work_modes: WorkMode[]
  /** Work permits the ad asks for, as ISO country codes or "EU"; empty means none. */
  work_permits: string[]
  seniority: Seniority
  /** The taxonomy's skills the ad names, never the rubric's. */
  skills: string[]
  /** The category of each of `skills` that has one; the others count as "Other". */
  skill_categories: Partial<Record<string, SkillCategory>>
  /** Skills filtered by that the ad doesn't name itself, with the subskills it names instead. */
  skills_via?: Record<string, string[]>
  posted_at: string
  /** The day the job closes, as an ISO date; null if the employer set none. */
  closes_on: string | null
  /** When the employer hired and closed the job for good; null while open. */
  filled_at: string | null
  demo: boolean
  counts: ListingCounts | null
}

export interface Board {
  listings: Listing[]
  /** Listings on the board before filtering. */
  total: number
  locations: string[]
  work_modes: WorkMode[]
  seniorities: Seniority[]
  work_permits: string[]
  /** Every number of vacancies on the board, smallest first. */
  vacancies: number[]
  /** The skills the ads name, and the skills those build on. */
  skills: string[]
  /** The category of each of `skills` that has one. */
  skill_categories: Partial<Record<string, SkillCategory>>
}

export interface BoardQuery {
  q?: string
  location?: string
  work_mode?: WorkMode
  seniority?: Seniority
  /** Jobs open to someone with this permit: asking for none, or only for ones it covers. */
  work_permit?: string
  /** Jobs hiring at least this many. */
  min_vacancies?: number
  /** Jobs whose ad names every one of these skills, by any name the taxonomy knows. */
  skill?: string[]
  /** The candidate whose fit `fit` and `sort: 'fit'` use; needed for either. */
  candidate?: string
  fit?: FitFilter
  sort?: BoardSort
  /** Sort the other way; ties stay newest first. */
  reverse?: boolean
}

/** The board's fit filter: one band, or the jobs with a requirement the candidate doesn't meet. */
export type FitFilter = FitBand | 'not_met'

/**
 * The board's order, each in its natural direction: newest first, closing soonest
 * first, best fit first, fewest connected first, most vacancies first. Ties are
 * newest first; jobs with nothing to sort by go last.
 */
export type BoardSort = 'newest' | 'closing' | 'fit' | 'applicants' | 'vacancies'

/** A job the candidate connected their profile to: their consent for it. */
export interface Connection {
  /** When the position was filled; null while open. */
  filled_at: string | null
  /** Whether you were one of those hired. */
  hired: boolean
  job: string
  connected_at: string
  listing: Listing | null
  stage: Stage
  /** Null until the employer reveals the candidate. */
  progress: Progress | null
  /** Messages from the employer the candidate hasn't read. */
  unread_messages: number
}

/** Who wrote a message. */
export type Sender = 'candidate' | 'employer'

/** One message between an employer and a candidate they revealed. */
export interface Message {
  id: number
  sender: Sender
  text: string
  sent_at: string
  /** When the other side read it; null while unread. */
  read_at: string | null
}

/** The messages between a revealed candidate and a job's employer, oldest first. */
export interface Thread {
  messages: Message[]
  /** Messages from the other side that whoever asked hasn't read. */
  unread: number
}

/** One of an employer's threads, with the job and the revealed candidate. */
export interface EmployerThread extends Thread {
  job: string
  title: string | null
  profile_id: string
  /** The candidate's name, as the shortlist shows it once revealed. */
  name: string
  revealed_at: string
  /** Found in a search and not connected: on the Find step, not the shortlist. */
  found: boolean
  /** Whether the first message will be the invitation to connect. */
  invitation_pending: boolean
}

/** One of a candidate's threads, with the job it is about: also their export. */
export interface CandidateThread extends Thread {
  job: string
  /** Null if the job is no longer on the board. */
  company: string | null
  title: string | null
  revealed_at: string
}

/** The longest message the API takes, in characters. */
export const MAX_MESSAGE_CHARS = 5000

/** How well the candidate fits a job, from their own levels only. */
export type FitBand = 'strong' | 'good' | 'partial' | 'low'

/** A hard filter the candidate doesn't meet, named as the ad states it. */
export interface MissedFilter {
  filter: string
  /** Such as "Work permit: EU required". */
  label: string
}

/** The candidate's place in the job's latest ranking. */
export interface Place {
  rank: number
  /** How many connected candidates were ranked. */
  of: number
  ranked_at: string
}

/** How well the candidate fits a job: never a score, criterion or weight. */
export interface Fit {
  job: string
  /** Null if the candidate has no profile yet. */
  band: FitBand | null
  missed: MissedFilter[]
  connected: boolean
  /** Once connected and ranked; null before. */
  place: Place | null
}

/** A group of the other candidates on a job, by how far they got; the groups overlap. */
export type Group = 'revealed' | 'requested' | 'applied'

/** One skill on a group's chart: the candidate's own level and the group's median. */
export interface GroupSkill {
  skill: string
  /** Null where the candidate doesn't list it or gave no level. */
  own_level: SkillLevel | null
  /** The median of the group's own levels, 1 to 5, over at least `min_group` of them. */
  median: number
}

/** The candidate next to one group of others on a job, in aggregate: own levels only. */
export interface GroupComparison {
  group: Group
  /** The chart's skills: those the group lists most. */
  skills: GroupSkill[]
  /** Skills the candidate rated above the group's median. */
  higher: string[]
  /** Skills the candidate lists that few of the group do. */
  rare: string[]
  /** Skills common in the group that the profile doesn't list. */
  missing: string[]
  /** Common skills the candidate rated below the group's median. */
  lower: string[]
  /** The category of each skill in the four lists that has one; the others count as "Other". */
  skill_categories: Partial<Record<string, SkillCategory>>
}

/** A job the candidate is connected to, how far they got and their fit. */
export interface JobOutcome {
  /** When the position was filled; null while open. */
  filled_at: string | null
  /** Whether you were one of those hired. */
  hired: boolean
  job: string
  /** Null if the job is no longer on the board. */
  listing: Listing | null
  connected_at: string
  stage: Stage
  fit: Fit | null
  /** Each group of others with at least `min_group` of them, whatever the candidate's stage. */
  groups: GroupComparison[]
}

/** The candidate's jobs and their success rate (`GET /candidates/<name>/jobs`). */
export interface CandidateJobs {
  candidate: string
  /** Newest connection first. */
  jobs: JobOutcome[]
  connected: number
  revealed: number
  /** Asked to apply, whatever they answered. */
  requested: number
  applied: number
  /** From 0 to 1; null with no connections. */
  revealed_rate: number | null
  requested_rate: number | null
  min_group: number
}

export interface BoardDemo {
  /** The demo jobs on the board, newest first. */
  jobs: string[]
}

/** How the matched candidates did on one hard filter (`GET /jobs/<name>/overview`). */
export interface FilterCount {
  name: HardFilterCheck['name']
  passed: number
  failed: number
  /** The profile doesn't say: not excluded. */
  unknown: number
}

/** Candidates per tenth of a score from 0 to 1; the last bin includes 1. */
export interface Distribution {
  bins: number[]
  median: number | null
}

export interface RubricSkillCount {
  skill: string
  /** Candidates with the skill itself. */
  candidates: number
  /** Candidates without it, but with a skill that counts for it ("dbt" for "sql"). */
  related: number
}

export interface SkillCount {
  skill: string
  candidates: number
}

/** A job's candidates in aggregate: counts only, never one candidate. */
export interface Overview {
  job: string
  rubric_version: number
  scorer: Scorer
  connected: number
  matched: number
  passed_hard_filters: number
  /** Those failed most first. */
  filters: FilterCount[]
  totals: Distribution
  own: Distribution
  estimated: Distribution
  /** In rubric order. */
  rubric_skills: RubricSkillCount[]
  /** Skills outside the rubric, most common first. */
  other_skills: SkillCount[]
  counts: ListingCounts
  vacancies: number
  /** The category of each rubric and other skill that has one. */
  skill_categories: Partial<Record<string, SkillCategory>>
}

/** Other candidates' own levels in a skill, in aggregate (at least five of them). */
export interface Comparison {
  candidates: number
  /** How many gave each level: index 0 is level 1, index 4 is level 5. */
  levels: number[]
  median: number
}

/** One of the candidate's skills on their dashboard: own level and quote counts only. */
export interface DashboardSkill {
  name: string
  self_level: SkillLevel | null
  /** Quotes from their documents that mention it. */
  documents: number
  /** Their own statements about it: answers and review notes. */
  statements: number
  comparison: Comparison | null
  /** The candidate's skills that build on it, by the taxonomy. */
  subskills?: string[]
}

export interface DashboardArea {
  category: SkillCategory | null
  skills: DashboardSkill[]
}

export interface FollowingSkill {
  skill: string
  because: string[]
}

/** The candidate's overview of their own profile, never the assessment. */
export interface Dashboard {
  candidate: string
  approved: boolean
  skills: number
  rated: number
  documents: number
  statements: number
  areas: DashboardArea[]
  /** Other candidates compared with; 0 when fewer than `min_group`. */
  compared_with: number
  min_group: number
  in_demand: string[]
  /** The category of each of `in_demand` that has one; the others count as "Other". */
  skill_categories: Partial<Record<string, SkillCategory>>
  following: FollowingSkill[]
}

/** An earlier question about a revealed candidate and its answer, sent with the next. */
export interface Turn {
  question: string
  answer: string
}

/** A quote from a revealed candidate's material that an answer rests on. */
export interface CitedQuote {
  id: string
  /** "cv", "github", ..., or "candidate statement". */
  source: string
  quote: string
}

/** A model's answer to an employer's question about a revealed candidate. */
export interface CandidateAnswer {
  question: string
  answer: string
  /** Whether the candidate's material answers the question. */
  answered: boolean
  evidence: CitedQuote[]
  model: string
  /** What was wrong with the model's answer and dropped. */
  problems: string[]
  asked_at: string
}

/** The free demo questions about a revealed candidate; empty for anyone not a demo. */
export interface AskOptions {
  suggested: string[]
}

/** The longest question and the most earlier turns the API takes. */
export const MAX_QUESTION_CHARS = 500
export const MAX_HISTORY = 10

/** A drafted CV in Markdown, not stored anywhere; `model` is null for the plain template. */
export interface CVDraft {
  markdown: string
  model: string | null
  problems: string[]
}

/** Which jobs a candidate wants to be found for; an empty list means any. */
export interface DiscoveryCriteria {
  seniorities: Seniority[]
  locations: string[]
  work_modes: WorkMode[]
  skills: string[]
  title_words: string[]
  salary_min: number | null
  salary_currency: string | null
}

export interface Discoverability extends DiscoveryCriteria {
  on: boolean
  enabled_at: string | null
  disabled_at: string | null
}

export type InvitationAnswer = 'connected' | 'declined'

/** A candidate a search found: anonymous until revealed. */
export interface FoundCandidate extends AnonymousCandidate {
  progress: EmployerProgress
  contact: Contact | null
  /** Their place and total, when the search ranked against the rubric. */
  rank: number | null
  total: number | null
  invited_at: string | null
  invitation_answer: InvitationAnswer | null
}

export interface SearchResults {
  candidates: FoundCandidate[]
  /** Revealed from a search and not connected, whatever the search. */
  revealed: FoundCandidate[]
  ranked: boolean
  rubric: Rubric
  skills: string[]
  skill_categories: Record<string, SkillCategory>
  reveal_quota: number
  reveals_used: number
}

export interface SearchQuery {
  q?: string
  skill?: string
  min_level?: SkillLevel
  location?: string
  work_mode?: WorkMode
}

/** An employer who found and revealed a candidate, and asks them to connect. */
export interface Invitation {
  /** When the position was filled; null while open. */
  filled_at: string | null
  /** Whether you were one of those hired. */
  hired: boolean
  job: string
  listing: Listing | null
  revealed_at: string
  invited_at: string | null
  answer: InvitationAnswer | null
  unread_messages: number
}
