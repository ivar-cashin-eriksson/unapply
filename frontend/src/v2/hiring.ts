/** Helpers for the employer's pages: where a job and its candidates stand. */

import { api } from '@/lib/api'
import type {
  Criterion,
  CriterionScore,
  EmployerProgress,
  JobAd,
  JobLink,
  JobSummary,
  Rubric,
  RubricForm,
} from '@/lib/types'

/** Where a job stands: a draft until its rubric is approved, then on the board until filled. */
export type JobStatus = 'draft' | 'live' | 'filled'

export function jobStatus(s: Pick<JobSummary, 'approved' | 'filled_at'>): JobStatus {
  if (s.filled_at) return 'filled'
  return s.approved ? 'live' : 'draft'
}

/** The title in an ad's first heading, if it has one. */
export function adTitle(ad: string): string | null {
  const m = /^#\s+(.+)$/m.exec(ad)
  return m ? m[1].trim() : null
}

/** A job's title: from the rubric, else the ad's heading, else its name. */
export function jobTitle(s: Pick<JobSummary, 'ad' | 'name'>): string {
  return s.ad.title ?? adTitle(s.ad.ad) ?? s.name
}

/** The employer's steps with a candidate, in order. */
export const HIRING_STEPS = ['Connected', 'Revealed', 'Asked to apply', 'Applied'] as const

/**
 * How far a candidate got: an index into HIRING_STEPS, and whether they declined to
 * apply when asked (which ends at the third step).
 */
export function hiringStep(stage: EmployerProgress['stage']): { step: number; declined: boolean } {
  switch (stage) {
    case 'connected':
      return { step: 0, declined: false }
    case 'revealed':
      return { step: 1, declined: false }
    case 'requested':
      return { step: 2, declined: false }
    case 'applied':
      return { step: 3, declined: false }
    case 'declined':
      return { step: 2, declined: true }
  }
}

/** A candidate as the employer may call them: their name once revealed, else their alias. */
export const nameOf = (c: { alias: string; contact: { name: string } | null }) => c.contact?.name ?? c.alias

/** Groups of candidates on a job, by where they stand. */
export type StageFilter = 'all' | 'new' | 'revealed' | 'asked' | 'applied'

export const STAGE_FILTERS: { value: StageFilter; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'new', label: 'Not revealed' },
  { value: 'revealed', label: 'Revealed' },
  { value: 'asked', label: 'Asked to apply' },
  { value: 'applied', label: 'Applied' },
]

export function inFilter(stage: EmployerProgress['stage'], filter: StageFilter): boolean {
  switch (filter) {
    case 'all':
      return true
    case 'new':
      return stage === 'connected'
    case 'revealed':
      return stage === 'revealed'
    case 'asked':
      return stage === 'requested' || stage === 'declined'
    case 'applied':
      return stage === 'applied'
  }
}

/** What a criterion asks for, in a word or two: its skill or experience, else its description. */
export const criterionName = (c: Pick<Criterion, 'skill' | 'experience' | 'description'>) => c.skill ?? c.experience ?? c.description

/** How well a criterion has to score to count as a strength, or as short of what a must-have asks. */
export const STRONG_SCORE = 0.8
export const SHORT_SCORE = 0.5

/**
 * What a candidate fits best and where they fall short, for one line on the
 * shortlist: the heaviest criteria scored at least STRONG_SCORE, and the must-haves
 * scored under SHORT_SCORE. Criteria the scorer couldn't read count as neither.
 */
export function strengths(criteria: Criterion[], scores: CriterionScore[], most = 3): { best: Criterion[]; short: Criterion[] } {
  const score = new Map(scores.map((s) => [s.criterion_id, s.score]))
  const heaviest = (a: Criterion, b: Criterion) => b.weight - a.weight || (score.get(b.id) ?? 0) - (score.get(a.id) ?? 0)
  const best = criteria.filter((c) => (score.get(c.id) ?? 0) >= STRONG_SCORE).sort(heaviest)
  const short = criteria.filter((c) => c.kind === 'must_have' && score.has(c.id) && score.get(c.id)! < SHORT_SCORE).sort(heaviest)
  return { best: best.slice(0, most), short: short.slice(0, 2) }
}

/** "3 candidates", "1 candidate". */
export const count = (n: number, thing: string, things = `${thing}s`) => `${n} ${n === 1 ? thing : things}`

/** The weights of a criterion, from 1 (minor) to 5 (essential). */
export const WEIGHTS = ['Minor', 'Small', 'Medium', 'Large', 'Essential'] as const

/** A rubric as the form that edits it: every criterion kept, weights 1 to 5. */
export function rubricForm(rubric: Rubric, summary: Pick<JobSummary, 'ad'>): RubricForm {
  return {
    approve: rubric.approved_at !== null,
    company: summary.ad.company ?? '',
    title: summary.ad.title ?? '',
    hard_filters: rubric.hard_filters,
    criteria: rubric.criteria.map((c) => ({
      id: c.id,
      keep: true,
      kind: c.kind,
      description: c.description,
      skill: c.skill,
      min_level: c.min_level,
      experience: c.experience ?? null,
      min_years: c.min_years ?? null,
      weight: Math.min(5, Math.max(1, Math.round(c.weight))),
    })),
  }
}

/** The fields of a job that show on the board, as typed. */
export interface BoardDraft {
  vacancies: string
  closesOn: string
  salary: string
  currency: string
  links: JobLink[]
}

export const MAX_LINKS = 8

export function boardDraft(ad: JobAd): BoardDraft {
  return {
    vacancies: String(ad.vacancies),
    closesOn: ad.closes_on ?? '',
    salary: ad.salary_max == null ? '' : String(ad.salary_max),
    currency: ad.salary_currency ?? '',
    links: ad.links ?? [],
  }
}

/** Whether a link can be saved: a label and a web address. */
export function validLink({ label, url }: JobLink): boolean {
  if (!label.trim()) return false
  try {
    return ['http:', 'https:'].includes(new URL(url.trim()).protocol)
  } catch {
    return false
  }
}

/** What is wrong with the fields, in a sentence, or null when they can be saved. */
export function boardProblem(d: BoardDraft): string | null {
  const n = Number(d.vacancies)
  if (!Number.isInteger(n) || n < 1 || n > 1000) return 'Vacancies must be a whole number from 1 to 1000.'
  if (d.salary.trim() && !(Number.isInteger(Number(d.salary)) && Number(d.salary) >= 0)) return 'The salary must be a whole number.'
  if (d.currency.trim() && !/^[A-Za-z]{3}$/.test(d.currency.trim())) return 'The currency is three letters, such as DKK.'
  const links = d.links.filter((x) => x.label.trim() || x.url.trim())
  if (!links.every(validLink)) return 'Each link needs a label and an address starting with https://.'
  return null
}

/** The job's ad with the fields put in, for `api.setAd`; a demo's ad text stays as it is. */
export function withBoard(ad: JobAd, d: BoardDraft): JobAd {
  return {
    ...ad,
    vacancies: Number(d.vacancies),
    closes_on: d.closesOn || null,
    salary_max: d.salary.trim() ? Number(d.salary) : null,
    salary_currency: d.currency.trim() ? d.currency.trim().toUpperCase() : null,
    links: d.links.map((x) => ({ label: x.label.trim(), url: x.url.trim() })).filter((x) => x.label || x.url),
  }
}

/** Whether the fields differ from the ad as saved. */
export function boardChanged(ad: JobAd, d: BoardDraft): boolean {
  return JSON.stringify(boardDraft(withBoard(ad, d))) !== JSON.stringify(boardDraft(ad))
}

/**
 * The baseline scorer's bar for a skill criterion that sets no lowest level: working (3).
 * Mirrors `DEFAULT_MIN_LEVEL` in `unapply.matching.baseline`. A level above the bar adds
 * nothing to the score.
 */
export const DEFAULT_LEVEL = 3

/** What a job asks for in a skill, and whether its rubric says so (else the scorer's default). */
export interface Asked {
  level: number
  set: boolean
}

/** Per skill, in order: the highest lowest level the rubric's criteria set, or the scorer's default. */
export function asksFor(criteria: Criterion[], skills: string[]): Asked[] {
  return skills.map((skill) => {
    const set = criteria.filter((c) => c.skill === skill && c.min_level).map((c) => c.min_level as number)
    return set.length ? { level: Math.max(...set), set: true } : { level: DEFAULT_LEVEL, set: false }
  })
}

/** How many requirements (hard filters) a rubric sets. */
export function requirementCount(f: RubricForm['hard_filters']): number {
  return [f.locations.length, f.work_modes.length, f.required_work_permits.length, f.min_years_experience ? 1 : 0].filter(Boolean).length
}

/** The form as the API takes it: an experience criterion left unnamed names none. */
export function cleanForm(form: RubricForm): RubricForm {
  return {
    ...form,
    criteria: form.criteria.map((c) => (c.experience === '' ? { ...c, experience: null, min_years: null } : { ...c, skill: c.skill?.trim() || null })),
  }
}

/** What stops a rubric from being approved, in a sentence, or null. */
export function rubricProblem(form: RubricForm): string | null {
  const kept = form.criteria.filter((c) => c.keep)
  if (kept.length === 0) return 'Keep at least one criterion.'
  if (kept.some((c) => !c.description.trim())) return 'Every criterion needs to say what it asks for.'
  return null
}

/** The company's last job that isn't on the board yet, to carry on setting up; null if none. */
export async function unfinishedJob(company: string): Promise<JobSummary | null> {
  const summaries = await Promise.all((await api.jobs(company)).map((n) => api.job(n)))
  return summaries.reverse().find((s) => !s.approved && !s.filled_at) ?? null
}

/** Where an employer goes on signing in: on with setting up until a job is posted, else Home. */
export async function employerStart(company: string): Promise<string> {
  const summaries = await Promise.all((await api.jobs(company)).map((n) => api.job(n)))
  if (summaries.some((s) => s.approved || s.filled_at)) return '/v2/employer'
  const last = summaries.at(-1)
  if (!last) return '/v2/employer/setup/job'
  return `/v2/employer/setup/${last.has_rubric ? 'rubric' : 'job'}?job=${encodeURIComponent(last.name)}`
}
