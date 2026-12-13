import { useNavigate, useOutletContext } from 'react-router'

import { api } from '@/lib/api'
import type { EmployerThread, JobSummary, Overview } from '@/lib/types'
import { useAction } from '@/v2/useAction'

/** What every employer page gets from its frame: the company, and a way to recount unread messages. */
export interface EmployerContext {
  company: string
  refreshUnread: () => void
}

export const useEmployer = () => useOutletContext<EmployerContext>()

/** The address of a job's page, at a tab, or of one of its candidates. */
export const jobPage = (job: string, tab?: string) => `/v2/employer/jobs/${encodeURIComponent(job)}${tab ? `?tab=${tab}` : ''}`
export const candidatePage = (job: string, profileId: string) => `/v2/employer/jobs/${encodeURIComponent(job)}/candidates/${encodeURIComponent(profileId)}`

/**
 * Post a new job: for now the demo ad, with the demo candidates connected, then on
 * through its setup (ad, rubric, post) from the job step.
 */
export function usePostJob(company: string) {
  const navigate = useNavigate()
  const { busy, error, run } = useAction()
  const post = () =>
    run(async () => {
      const job = await api.createDemoJob(company, true)
      navigate(`/v2/employer/setup/job?job=${encodeURIComponent(job.name)}&new=1`)
    })
  return { post, busy, error }
}

export interface EmployerJob {
  summary: JobSummary
  /** Its candidates in aggregate; null for a draft. Reading it records nothing in the audit log. */
  overview: Overview | null
}

/** The company's jobs, newest first, each with its candidates in aggregate. */
export async function loadJobs(company: string): Promise<EmployerJob[]> {
  const summaries = await Promise.all((await api.jobs(company)).map((n) => api.job(n)))
  const overviews = await Promise.all(summaries.map((s) => (s.approved || s.filled_at ? api.overview(s.name, 'baseline').catch(() => null) : null)))
  return summaries.map((summary, i) => ({ summary, overview: overviews[i] })).reverse()
}

/** Up to two initials of a name, for an avatar. */
export const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join('')

/** Where a thread is read in full: the candidate's page, or Find for someone found and not connected. */
export const threadUrl = (t: EmployerThread) => (t.found ? jobPage(t.job, 'find') : `${candidatePage(t.job, t.profile_id)}#messages`)
