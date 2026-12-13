import { Briefcase, Plus } from 'lucide-react'

import { ErrorAlert, Loading } from '@/components/states'
import { Button } from '@/components/ui/button'
import { day } from '@/lib/format'
import { useResource } from '@/lib/useResource'
import { JobCard } from '@/v2/components/hiring'
import { EmptyState, PageHeader, Section } from '@/v2/components/layout'
import { jobPage, loadJobs, useEmployer, usePostJob, type EmployerJob } from '@/v2/employer/context'
import { count, jobStatus, jobTitle } from '@/v2/hiring'

const vacancyLine = (j: EmployerJob) => (j.summary.ad.vacancies === 1 ? '1 vacancy' : `${j.summary.ad.vacancies} vacancies`)

/** Every job of the company: on the board, drafts, and filled ones, which stay listed. */
export function EmployerJobs() {
  const { company } = useEmployer()
  const jobs = useResource(() => loadJobs(company), company)
  const post = usePostJob(company)
  if (jobs.error) return <ErrorAlert error={jobs.error} title="Couldn't load your jobs" />
  if (!jobs.data) return <Loading />
  const by = (status: ReturnType<typeof jobStatus>) => jobs.data!.filter((j) => jobStatus(j.summary) === status)
  const [live, drafts, filled] = [by('live'), by('draft'), by('filled')]
  return (
    <div className="space-y-10">
      <PageHeader
        title="Your jobs"
        description={jobs.data.length ? `${count(live.length, 'job')} on the board${drafts.length ? `, ${count(drafts.length, 'draft')}` : ''}.` : undefined}
        actions={
          <Button onClick={() => void post.post()} disabled={post.busy}>
            <Plus aria-hidden /> Post a job
          </Button>
        }
      />
      {post.error && (
        <p role="alert" className="text-sm text-destructive">
          {post.error}
        </p>
      )}
      {jobs.data.length === 0 && (
        <EmptyState icon={Briefcase} title="No jobs yet">
          Post one: candidates it fits connect in one click, and you get them ranked, with why.
        </EmptyState>
      )}
      {live.length > 0 && (
        <Section title="On the board">
          <ul className="grid gap-3 md:grid-cols-2">
            {live.map((j) => (
              <JobCard
                key={j.summary.name}
                title={jobTitle(j.summary)}
                status="live"
                counts={j.overview?.counts}
                to={jobPage(j.summary.name)}
                detail={vacancyLine(j)}
                note={j.overview && j.overview.connected > j.overview.matched ? `${count(j.overview.connected - j.overview.matched, 'candidate')} to rank` : undefined}
              />
            ))}
          </ul>
        </Section>
      )}
      {drafts.length > 0 && (
        <Section title="Drafts" description="Not on the board until you approve their rubric.">
          <ul className="grid gap-3 md:grid-cols-2">
            {drafts.map((j) => (
              <JobCard
                key={j.summary.name}
                title={jobTitle(j.summary)}
                status="draft"
                to={`/v2/employer/setup/${j.summary.has_rubric ? 'rubric' : 'job'}?job=${encodeURIComponent(j.summary.name)}&new=1`}
                detail={j.summary.has_rubric ? 'Rubric drafted: check and approve it' : 'Ad ready: draft its rubric'}
              />
            ))}
          </ul>
        </Section>
      )}
      {filled.length > 0 && (
        <Section title="Filled" description="Off the board for good. Their candidates and messages stay here.">
          <ul className="grid gap-3 md:grid-cols-2">
            {filled.map((j) => (
              <JobCard
                key={j.summary.name}
                title={jobTitle(j.summary)}
                status="filled"
                counts={j.overview?.counts}
                to={jobPage(j.summary.name)}
                detail={`Filled ${day(j.summary.filled_at!)} · ${count(j.summary.hired.length, 'hire')}`}
              />
            ))}
          </ul>
        </Section>
      )}
    </div>
  )
}
