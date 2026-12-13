import { ArrowRight, Briefcase, FileText, ListOrdered, MessageSquare, PenLine, Plus } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router'

import { ErrorAlert, Loading } from '@/components/states'
import { Button } from '@/components/ui/button'
import { api } from '@/lib/api'
import type { EmployerAccount, EmployerThread } from '@/lib/types'
import { useResource } from '@/lib/useResource'
import { FeedItem } from '@/v2/components/activity'
import { Avatar } from '@/v2/components/brand'
import { JobCard } from '@/v2/components/hiring'
import { KindTile } from '@/v2/components/review'
import { EmptyState, PageHeader, Section } from '@/v2/components/layout'
import { TurnRow } from '@/v2/components/listing'
import { initials, jobPage, loadJobs, threadUrl, useEmployer, usePostJob, type EmployerJob } from '@/v2/employer/context'
import { count, jobStatus, jobTitle } from '@/v2/hiring'
import { ago } from '@/v2/listing'

async function loadHome(company: string) {
  const [jobs, threads, account] = await Promise.all([
    loadJobs(company),
    api.employerThreads(company),
    // A company with jobs and no account, tried from the sign-in page, has none.
    api.employerAccount(company).catch(() => null),
  ])
  return { jobs, threads, account }
}

function summarise(jobs: EmployerJob[], applied: number, unread: number): string {
  const live = jobs.filter((j) => jobStatus(j.summary) === 'live').length
  if (!jobs.length) return 'Post your first job, and get an explained shortlist instead of a pile of applications.'
  const parts = [live ? `${count(live, 'job')} on the board` : 'No jobs on the board']
  if (applied) parts.push(`${count(applied, 'application')} to read`)
  if (unread) parts.push(`${count(unread, 'unread message')}`)
  return `${parts.join(' · ')}.`
}

/**
 * The employer's Home: what waits for them (applications, messages, new candidates
 * to rank, drafts to post), their jobs on the board, and the latest messages.
 */
export function EmployerHome() {
  const { company } = useEmployer()
  const data = useResource(() => loadHome(company), company)
  const post = usePostJob(company)
  if (data.error) return <ErrorAlert error={data.error} title="Couldn't load your jobs" />
  if (!data.data) return <Loading />
  const { jobs, threads, account } = data.data
  return <HomeView company={company} jobs={jobs} threads={threads} account={account} post={post} />
}

function HomeView({
  company,
  jobs,
  threads,
  account,
  post,
}: {
  company: string
  jobs: EmployerJob[]
  threads: EmployerThread[]
  account: EmployerAccount | null
  post: ReturnType<typeof usePostJob>
}) {
  const [now] = useState(() => new Date())
  const today = now.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' })
  const first = account?.name.split(/\s+/)[0]
  const live = jobs.filter((j) => jobStatus(j.summary) === 'live')
  const drafts = jobs.filter((j) => jobStatus(j.summary) === 'draft')
  const withApplications = live.filter((j) => (j.overview?.counts.applied ?? 0) > 0)
  const toRank = live.filter((j) => j.overview && j.overview.connected > j.overview.matched)
  const unread = threads.filter((t) => t.unread > 0)
  const applied = withApplications.reduce((n, j) => n + j.overview!.counts.applied, 0)
  const unreadCount = unread.reduce((n, t) => n + t.unread, 0)
  const latest = threads
    .filter((t) => t.messages.length > 0)
    .sort((a, b) => b.messages.at(-1)!.sent_at.localeCompare(a.messages.at(-1)!.sent_at))
    .slice(0, 4)
  const turns = withApplications.length + toRank.length + unread.length + drafts.length

  return (
    <div className="space-y-10">
      <PageHeader
        eyebrow={today}
        title={first ? `Hi ${first}` : company}
        description={summarise(jobs, applied, unreadCount)}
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

      {turns > 0 && (
        <Section title="Your turn" description="What's waiting for you, most important first.">
          <ul className="space-y-2">
            {withApplications.map((j) => (
              <TurnRow
                key={`a-${j.summary.name}`}
                lead={<KindTile icon={FileText} tone="chart-3" />}
                title={`${count(j.overview!.counts.applied, 'candidate')} applied`}
                detail={jobTitle(j.summary)}
              >
                <Button asChild>
                  <Link to={`${jobPage(j.summary.name, 'candidates')}&stage=applied`}>
                    Read <ArrowRight aria-hidden />
                  </Link>
                </Button>
              </TurnRow>
            ))}
            {unread.map((t) => (
              <TurnRow
                key={`m-${t.job}-${t.profile_id}`}
                lead={<Avatar initials={initials(t.name)} />}
                title={`${t.name} wrote ${t.unread === 1 ? 'a message' : `${t.unread} messages`}`}
                detail={t.title ?? t.job}
              >
                <Button asChild variant="outline">
                  <Link to={threadUrl(t)}>
                    <MessageSquare aria-hidden /> Read
                  </Link>
                </Button>
              </TurnRow>
            ))}
            {toRank.map((j) => (
              <TurnRow
                key={`r-${j.summary.name}`}
                lead={<KindTile icon={ListOrdered} tone="chart-2" />}
                title={
                  j.overview!.matched === 0
                    ? `${count(j.overview!.connected, 'candidate')} connected`
                    : `${count(j.overview!.connected - j.overview!.matched, 'new candidate')} to rank`
                }
                detail={jobTitle(j.summary)}
              >
                <Button asChild variant="outline">
                  <Link to={jobPage(j.summary.name)}>Rank them</Link>
                </Button>
              </TurnRow>
            ))}
            {drafts.map((j) => (
              <TurnRow key={`d-${j.summary.name}`} lead={<KindTile icon={PenLine} tone="muted" />} title="Not posted yet" detail={jobTitle(j.summary)}>
                <Button asChild variant="outline">
                  <Link to={`/v2/employer/setup/${j.summary.has_rubric ? 'rubric' : 'job'}?job=${encodeURIComponent(j.summary.name)}&new=1`}>Finish posting</Link>
                </Button>
              </TurnRow>
            ))}
          </ul>
        </Section>
      )}

      <div className="grid gap-10 lg:grid-cols-[3fr_2fr]">
        <Section title="On the board" link={{ to: '/v2/employer/jobs', label: 'All your jobs' }}>
          {live.length === 0 ? (
            <EmptyState icon={Briefcase} title="No jobs on the board">
              Post one: candidates it fits connect in one click, and you get them ranked, with why.
            </EmptyState>
          ) : (
            <ul className="grid gap-3">
              {live.map((j) => (
                <JobCard
                  key={j.summary.name}
                  title={jobTitle(j.summary)}
                  status="live"
                  counts={j.overview?.counts}
                  to={jobPage(j.summary.name)}
                  detail={j.summary.ad.vacancies === 1 ? '1 vacancy' : `${j.summary.ad.vacancies} vacancies`}
                  note={
                    j.overview && j.overview.connected > j.overview.matched && j.overview.matched > 0
                      ? `${count(j.overview.connected - j.overview.matched, 'new candidate')} since you last ranked`
                      : undefined
                  }
                />
              ))}
            </ul>
          )}
        </Section>
        <Section title="Latest messages" link={{ to: '/v2/employer/messages', label: 'All messages' }}>
          {latest.length === 0 ? (
            <EmptyState icon={MessageSquare} title="No messages yet">
              Reveal a candidate to message them.
            </EmptyState>
          ) : (
            <ul className="space-y-1">
              {latest.map((t) => {
                const last = t.messages.at(-1)!
                return (
                  <li key={`${t.job}-${t.profile_id}`}>
                    <FeedItem
                      kind="message"
                      text={`${last.sender === 'employer' ? 'You' : t.name}: ${last.text.length > 80 ? `${last.text.slice(0, 80)}…` : last.text}`}
                      when={ago(last.sent_at, now)}
                      to={threadUrl(t)}
                    />
                  </li>
                )
              })}
            </ul>
          )}
        </Section>
      </div>
    </div>
  )
}
