// A small typed client for the unapply API, served under /api (see vite.config.ts).
//
// Paid model calls are never allowed from here: no request adds `allow_api`. Demos
// replay recorded answers, and a server whose operator switched paid calls on
// (UNAPPLY_ALLOW_API_CALLS=1) allows them for everyone.

import type {
  Answers,
  AskOptions,
  Board,
  BoardDemo,
  BoardQuery,
  CandidateAnswer,
  CandidateJobs,
  CandidateProfile,
  CandidateSummary,
  CandidateThread,
  EmployerThread,
  Connection,
  Contact,
  CVDraft,
  Dashboard,
  DemoAnswers,
  Discoverability,
  DiscoveryCriteria,
  Employer,
  EmployerAccount,
  EmployerProgress,
  FillState,
  Extraction,
  Fit,
  Identity,
  Invitation,
  JobAd,
  JobSummary,
  Listing,
  MaterialFile,
  Message,
  Overview,
  Questions,
  Ranking,
  ReviewForm,
  Rubric,
  RubricExtraction,
  RubricForm,
  Scorer,
  SearchQuery,
  SearchResults,
  Shortlist,
  ShortlistDemo,
  TaxonomySkill,
  Thread,
  Turn,
  PrepQuestion,
} from '@/lib/types'

export const BASE = '/api'

const UNREACHABLE = "Can't reach the server. Is `uv run unapply api` running?"

/** An error answer from the API, with its status and the API's message. */
export class ApiError extends Error {
  status: number
  detail: string

  constructor(status: number, detail: string) {
    super(detail)
    this.name = 'ApiError'
    this.status = status
    this.detail = detail
  }

  /** Whether the server refused a paid model call. */
  get paidCallRefused(): boolean {
    return this.status === 403
  }
}

interface ValidationError {
  loc?: unknown[]
  msg?: string
}

/** Turn FastAPI's error body (a message, or a list of validation errors) into text. */
export function errorDetail(body: unknown, fallback: string): string {
  if (body && typeof body === 'object' && 'detail' in body) {
    const detail = (body as { detail: unknown }).detail
    if (typeof detail === 'string') return detail
    if (Array.isArray(detail)) {
      return (detail as ValidationError[])
        .map((d) => {
          // The first part of the location is "body", which says nothing.
          const where = Array.isArray(d.loc) ? d.loc.slice(1).join(' › ') : ''
          return where ? `${where}: ${d.msg}` : String(d.msg ?? d)
        })
        .join('; ')
    }
  }
  return fallback
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  let response: Response
  try {
    response = await fetch(BASE + path, init)
  } catch {
    throw new ApiError(0, UNREACHABLE)
  }
  if (!response.ok) {
    let body: unknown = null
    try {
      body = await response.json()
    } catch {
      // Not JSON, such as the dev server's proxy error when the API is down.
    }
    const fallback =
      response.status >= 500 && body === null
        ? UNREACHABLE
        : `${response.status} ${response.statusText}`
    throw new ApiError(response.status, errorDetail(body, fallback))
  }
  if (response.status === 204) return undefined as T
  return (await response.json()) as T
}

function json<T>(method: string, path: string, body?: unknown): Promise<T> {
  return request<T>(path, {
    method,
    headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
}

const forEmployer = (employer?: string) =>
  employer === undefined ? '' : `?${new URLSearchParams({ employer })}`
const c = (name: string) => `/candidates/${encodeURIComponent(name)}`
const j = (name: string) => `/jobs/${encodeURIComponent(name)}`

/** The query string of a candidate search; nothing for an empty one. */
function searchParams(query: SearchQuery): string {
  const params = new URLSearchParams()
  for (const [key, value] of Object.entries(query)) {
    if (value !== undefined && value !== '') params.set(key, String(value))
  }
  const text = params.toString()
  return text ? `?${text}` : ''
}

export const api = {
  // Candidates
  candidates: () => json<string[]>('GET', '/candidates'),
  createCandidate: (name: string, github: string | null) =>
    json<CandidateSummary>('POST', '/candidates', { name, github }),
  createDemoCandidate: () => json<CandidateSummary>('POST', '/demos/candidate'),
  /** Register a candidate: for now a John Doe demo under their username and email. */
  registerCandidate: (name: string, email: string) =>
    json<CandidateSummary>('POST', '/accounts/candidates', { name, email }),
  /** Sign a candidate in by email (no passwords yet). Returns their username. */
  signInCandidate: (email: string) => json<{ name: string }>('POST', '/accounts/sign-in', { email }),
  candidate: (name: string) => json<CandidateSummary>('GET', c(name)),
  /** Register an employer: their company, their name and the email they sign in by. */
  registerEmployer: (company: string, name: string, email: string) =>
    json<EmployerAccount>('POST', '/accounts/employers', { company, name, email }),
  /** Sign an employer in by email (no passwords yet). Returns their account. */
  signInEmployer: (email: string) => json<EmployerAccount>('POST', '/accounts/employers/sign-in', { email }),
  /** A company's account; not found for a company nobody registered, such as a demo company. */
  employerAccount: (company: string) =>
    json<EmployerAccount>('GET', `/accounts/employers/${encodeURIComponent(company)}`),
  saveEmployerAccount: (company: string, contact: { name: string; email: string }) =>
    json<EmployerAccount>('PUT', `/accounts/employers/${encodeURIComponent(company)}`, contact),
  setGithub: (name: string, github: string | null) =>
    json<CandidateSummary>('PATCH', c(name), { github }),
  upload: (name: string, files: File[]) => {
    const body = new FormData()
    for (const f of files) body.append('files', f, f.name)
    return request<MaterialFile[]>(`${c(name)}/material`, { method: 'POST', body })
  },
  /** Where the candidate downloads one of their own uploaded files. */
  materialFileUrl: (name: string, file: string) => `${BASE}${c(name)}/material/${encodeURIComponent(file)}`,
  removeFile: (name: string, file: string) =>
    json<void>('DELETE', `${c(name)}/material/${encodeURIComponent(file)}`),
  extract: (name: string) => json<Extraction>('POST', `${c(name)}/extract`),
  review: (name: string) => json<ReviewForm>('GET', `${c(name)}/review`),
  /** The alias and avatar of the candidate's example of how employers see them: from the profile, with no job. */
  identity: (name: string) => json<Identity>('GET', `${c(name)}/identity`),
  saveReview: (name: string, form: ReviewForm) =>
    json<CandidateProfile>('PUT', `${c(name)}/review`, form),
  skills: () => json<TaxonomySkill[]>('GET', '/skills'),
  /** The known things done that a job can ask for. */
  trackRecord: () => json<string[]>('GET', '/track-record'),
  demoReview: (name: string) => json<ReviewForm>('GET', `${c(name)}/demo/review`),
  questions: (name: string) => json<Questions>('GET', `${c(name)}/questions`),
  prepareQuestions: (name: string) => json<Questions>('POST', `${c(name)}/questions`),
  discardQuestions: (name: string) => json<void>('DELETE', `${c(name)}/questions`),
  answer: (name: string, answers: Answers) =>
    json<{ answered: number }>('POST', `${c(name)}/answers`, answers),
  editAnswer: (name: string, id: number, answer: string) =>
    json<Questions>('PUT', `${c(name)}/answers/${id}`, { answer }),
  demoAnswers: (name: string) => json<Answers>('GET', `${c(name)}/demo/answers`),
  profile: (name: string) => json<CandidateProfile>('GET', `${c(name)}/profile`),
  dashboard: (name: string) => json<Dashboard>('GET', `${c(name)}/dashboard`),
  candidateJobs: (name: string) => json<CandidateJobs>('GET', `${c(name)}/jobs`),

  // Jobs
  /** All jobs, or one employer's (a company, compared without case). */
  jobs: (employer?: string) =>
    json<string[]>('GET', employer === undefined ? '/jobs' : `/jobs?${new URLSearchParams({ employer })}`),
  /** The employer accounts: each company with a job, and its jobs. */
  employers: () => json<Employer[]>('GET', '/employers'),
  createJob: (name: string, ad: string, employer: string | null = null) =>
    json<JobSummary>('POST', '/jobs', { name, ad, employer }),
  /**
   * The Fjord Grocery demo job, for the signed-in company or else for Fjord Grocery.
   * With `pool`, the 12 synthetic demo candidates come too, connected to it.
   */
  createDemoJob: (employer?: string, pool = false) =>
    json<JobSummary>('POST', `/demos/job${forEmployer(employer)}${pool ? `${employer === undefined ? '?' : '&'}pool=true` : ''}`),
  job: (name: string) => json<JobSummary>('GET', j(name)),
  setAd: (name: string, ad: JobAd) => json<JobSummary>('PUT', `${j(name)}/ad`, ad),
  extractRubric: (name: string) =>
    json<RubricExtraction>('POST', `${j(name)}/extract`),
  rubric: (name: string) => json<Rubric>('GET', `${j(name)}/rubric`),
  saveRubric: (name: string, form: RubricForm) =>
    json<Rubric>('PUT', `${j(name)}/rubric`, form),

  // Matching and the shortlist
  createShortlistDemo: (employer?: string) =>
    json<ShortlistDemo>('POST', `/demos/shortlist${forEmployer(employer)}`),
  match: (name: string, scorer: Scorer) =>
    json<Ranking>('POST', `${j(name)}/match?scorer=${scorer}`),
  shortlist: (name: string, scorer: Scorer) =>
    json<Shortlist>('GET', `${j(name)}/shortlist?scorer=${scorer}`),
  overview: (name: string, scorer: Scorer) =>
    json<Overview>('GET', `${j(name)}/overview?scorer=${scorer}`),
  // The employer's steps on a candidate: reveal, then request an application
  reveal: (name: string, profileId: string) =>
    json<EmployerProgress>('POST', `${j(name)}/candidates/${encodeURIComponent(profileId)}/reveal`),
  requestApplication: (name: string, profileId: string) =>
    json<EmployerProgress>(
      'POST',
      `${j(name)}/candidates/${encodeURIComponent(profileId)}/request-application`,
    ),
  /** Have a demo job's made-up candidates answer: apply when asked, write back. Free. */
  playCandidates: (name: string) => json<DemoAnswers>('POST', `/demos/jobs/${encodeURIComponent(name)}/answers`),
  /** Take a candidate off the shortlist, at any step; they stay connected. */
  declineCandidate: (name: string, profileId: string) =>
    json<EmployerProgress>('POST', `${j(name)}/candidates/${encodeURIComponent(profileId)}/decline`),
  undoDeclineCandidate: (name: string, profileId: string) =>
    json<EmployerProgress>('DELETE', `${j(name)}/candidates/${encodeURIComponent(profileId)}/decline`),
  /** Where the employer downloads a file of a candidate's application. */
  applicationFileUrl: (name: string, profileId: string, fileId: number) =>
    `${BASE}${j(name)}/candidates/${encodeURIComponent(profileId)}/files/${fileId}`,

  // Hiring: close a job for good, naming who was hired
  fillState: (name: string) => json<FillState>('GET', `${j(name)}/fill`),
  fillJob: (name: string, hired: string[]) => json<FillState>('POST', `${j(name)}/fill`, { hired }),

  // Finding candidates who let employers find them, and their side of it
  search: (name: string, query: SearchQuery, ranked: boolean) =>
    json<SearchResults>(
      ranked ? 'POST' : 'GET',
      `${j(name)}/search${ranked ? '/rank' : ''}${searchParams(query)}`,
    ),
  discoverability: (name: string) => json<Discoverability>('GET', `${c(name)}/discoverability`),
  saveDiscoverability: (name: string, criteria: DiscoveryCriteria) =>
    json<Discoverability>('PUT', `${c(name)}/discoverability`, criteria),
  stopDiscoverability: (name: string) => json<Discoverability>('DELETE', `${c(name)}/discoverability`),
  invitations: (name: string) => json<Invitation[]>('GET', `${c(name)}/invitations`),
  declineInvitation: (name: string, job: string) =>
    json<Invitation>('POST', `${c(name)}/invitations/${encodeURIComponent(job)}/decline`),

  // The job board: listings (never the rubric), and the candidate's connections
  board: (query: BoardQuery = {}) => {
    const params = new URLSearchParams()
    for (const [key, value] of Object.entries(query)) {
      if (Array.isArray(value)) for (const v of value) params.append(key, v)
      else if (value) params.set(key, String(value))
    }
    const qs = params.toString()
    return json<Board>('GET', qs ? `/board?${qs}` : '/board')
  },
  listing: (job: string) => json<Listing>('GET', `/board/${encodeURIComponent(job)}`),
  createBoardDemo: () => json<BoardDemo>('POST', '/demos/board'),
  connections: (name: string) => json<Connection[]>('GET', `${c(name)}/connections`),
  connect: (name: string, job: string) =>
    json<Connection>('PUT', `${c(name)}/connections/${encodeURIComponent(job)}`),
  withdraw: (name: string, job: string) =>
    json<void>('DELETE', `${c(name)}/connections/${encodeURIComponent(job)}`),
  // How well the candidate fits each job: a band from their own levels, missed filters, place
  fits: (name: string) => json<Fit[]>('GET', `${c(name)}/fit`),
  fit: (name: string, job: string) => json<Fit>('GET', `${c(name)}/fit/${encodeURIComponent(job)}`),
  prep: (name: string, job: string) => json<PrepQuestion[]>('GET', `${c(name)}/prep/${encodeURIComponent(job)}`),
  // Applying when an employer asks, and what an employer sees once they reveal you
  apply: (name: string, job: string, letter: string, files: File[]) => {
    const body = new FormData()
    body.append('letter', letter)
    for (const f of files) body.append('files', f, f.name)
    return request<Connection>(`${c(name)}/applications/${encodeURIComponent(job)}`, { method: 'POST', body })
  },
  /** A CV draft to edit; `tailored` has a model suit it to the ad (demos replay for free). */
  cvDraft: (name: string, job: string, tailored: boolean) =>
    json<CVDraft>('POST', `${c(name)}/applications/${encodeURIComponent(job)}/cv-draft?tailored=${tailored}`),
  decline: (name: string, job: string) =>
    json<Connection>('POST', `${c(name)}/applications/${encodeURIComponent(job)}/decline`),
  ownApplicationFileUrl: (name: string, job: string, fileId: number) =>
    `${BASE}${c(name)}/applications/${encodeURIComponent(job)}/files/${fileId}`,
  contact: (name: string) => json<Contact>('GET', `${c(name)}/contact`),
  saveContact: (name: string, contact: Contact) => json<Contact>('PUT', `${c(name)}/contact`, contact),
  // Messages once an employer reveals a candidate: one thread per candidate and job
  employerThreads: (company: string) =>
    json<EmployerThread[]>('GET', `/employers/${encodeURIComponent(company)}/messages`),
  employerThread: (name: string, profileId: string) => json<Thread>('GET', employerThread(name, profileId)),
  employerSend: (name: string, profileId: string, text: string) =>
    json<Message>('POST', employerThread(name, profileId), { text }),
  employerRead: (name: string, profileId: string) => json<Thread>('POST', `${employerThread(name, profileId)}/read`),
  candidateThreads: (name: string) => json<CandidateThread[]>('GET', `${c(name)}/messages`),
  candidateThread: (name: string, job: string) =>
    json<Thread>('GET', `${c(name)}/messages/${encodeURIComponent(job)}`),
  candidateSend: (name: string, job: string, text: string) =>
    json<Message>('POST', `${c(name)}/messages/${encodeURIComponent(job)}`, { text }),
  candidateRead: (name: string, job: string) =>
    json<Thread>('POST', `${c(name)}/messages/${encodeURIComponent(job)}/read`),
  // Questions about a revealed candidate, answered by a model from their material.
  // Never with allow_api: demo questions replay; others are refused unless the
  // server allows paid calls. Nothing is stored, so the page sends the history.
  askOptions: (name: string, profileId: string) => json<AskOptions>('GET', ask(name, profileId)),
  ask: (name: string, profileId: string, question: string, history: Turn[]) =>
    json<CandidateAnswer>('POST', ask(name, profileId), { question, history }),
}

function ask(name: string, profileId: string): string {
  return `${j(name)}/candidates/${encodeURIComponent(profileId)}/ask`
}

function employerThread(name: string, profileId: string): string {
  return `${j(name)}/candidates/${encodeURIComponent(profileId)}/messages`
}

/** A message for an error, saying what to do about a refused paid call. */
export function describeError(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.paidCallRefused) {
      return (
        'This step needs a paid model call, and paid calls are off on this ' +
        'server. Try the demo, which replays recorded answers for free.'
      )
    }
    return error.detail
  }
  return error instanceof Error ? error.message : String(error)
}
