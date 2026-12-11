import { ArrowRight, BookOpen, CircleHelp, Gauge, PartyPopper } from 'lucide-react'
import { Link } from 'react-router'

import { Button } from '@/components/ui/button'
import { useAccount } from '@/lib/account'
import { QuestionsCard } from '@/v2/candidate/Questions'
import { FeedItem } from '@/v2/components/activity'
import { CompanyMark } from '@/v2/components/brand'
import { RankPill, JourneyCounts, StageBadge } from '@/v2/components/journey'
import { EmptyState, PageHeader, Panel, Section } from '@/v2/components/layout'
import { FEED, JOBS, SUGGESTIONS } from '@/v2/dummy'
import { STAGE_NEXT, YOUR_TURN, type Stage } from '@/v2/journey'

const ACTION: Partial<Record<Stage, string>> = {
  revealed: 'Reply',
  material: 'Write it',
  interview: 'Prepare',
}

const SUGGESTION_ICON = { question: CircleHelp, rate: Gauge, learn: BookOpen }

/** Home: what needs you now, what changed, and how to improve your chances. */
export function Home() {
  const name = useAccount('candidate')
  const turn = JOBS.filter((j) => YOUR_TURN.has(j.stage))
  const counts: Partial<Record<Stage, number>> = {}
  for (const j of JOBS) counts[j.stage] = (counts[j.stage] ?? 0) + 1

  return (
    <div className="space-y-10">
      <PageHeader eyebrow="Wednesday 10 December" title={`Hi ${name}`} description="Here's what's happening with your jobs." />

      {name && <QuestionsCard name={name} />}

      <Section title="Your turn" description="Jobs waiting for you to act.">
        {turn.length === 0 ? (
          <EmptyState icon={PartyPopper} title="Nothing waiting for you">
            We'll let you know when an employer reveals you.
          </EmptyState>
        ) : (
          <div className="grid gap-4 md:grid-cols-3">
            {turn.map((job) => (
              <Panel key={job.id} className="flex flex-col gap-4 border-ring/40">
                <div className="flex items-start justify-between gap-3">
                  <CompanyMark name={job.company} />
                  <StageBadge stage={job.stage} />
                </div>
                <div className="flex-1">
                  <div className="font-heading text-lg font-semibold leading-snug">{job.title}</div>
                  <div className="text-sm text-muted-foreground">{job.company}</div>
                  <p className="mt-3 text-sm">{job.due ? `Due ${job.due}. ` : ''}{STAGE_NEXT[job.stage]}</p>
                </div>
                <div className="flex items-center justify-between gap-2">
                  {job.rank && <RankPill {...job.rank} />}
                  <Button asChild>
                    <Link to={`/v2/candidate/jobs/${job.id}`}>
                      {ACTION[job.stage]} <ArrowRight aria-hidden />
                    </Link>
                  </Button>
                </div>
              </Panel>
            ))}
          </div>
        )}
      </Section>

      <Section title="Your jobs" link={{ to: '/v2/candidate/jobs', label: 'All your jobs' }}>
        <JourneyCounts counts={counts} />
      </Section>

      <div className="grid gap-10 lg:grid-cols-[3fr_2fr]">
        <Section title="What's new">
          <Panel className="p-2">
            {FEED.map((f) => (
              <FeedItem key={f.text} kind={f.kind} text={f.text} when={f.when} to={f.jobId ? `/v2/candidate/jobs/${f.jobId}` : '/v2/candidate/jobs?tab=find'} />
            ))}
          </Panel>
        </Section>

        <Section title="Improve your profile" link={{ to: '/v2/candidate/grow', label: 'Grow' }}>
          <ul className="space-y-2">
            {SUGGESTIONS.map((s) => {
              const Icon = SUGGESTION_ICON[s.kind]
              return (
                <li key={s.text}>
                  <Link
                    to={s.kind === 'learn' ? '/v2/candidate/grow' : '/v2/candidate/profile'}
                    className="flex items-start gap-3 rounded-xl border bg-card p-4 outline-none transition-colors hover:border-ring/60 focus-visible:ring-3 focus-visible:ring-ring/50"
                  >
                    <Icon className="mt-0.5 size-5 shrink-0 text-accent-foreground" aria-hidden />
                    <span>
                      <span className="block text-sm font-medium">{s.text}</span>
                      <span className="block text-sm text-muted-foreground">{s.why}</span>
                    </span>
                  </Link>
                </li>
              )
            })}
          </ul>
        </Section>
      </div>
    </div>
  )
}
