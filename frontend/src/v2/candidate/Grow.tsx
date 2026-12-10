import { ArrowRight, Briefcase, Users } from 'lucide-react'
import { Link } from 'react-router'

import { Button } from '@/components/ui/button'
import { PageHeader, Panel, Section, StatTile } from '@/v2/components/layout'
import { LaterBadge, LaterPanel } from '@/v2/components/later'
import { CROWD, JOBS, LEARN, NUMBERS } from '@/v2/dummy'

/** Grow: the gaps found in your jobs, what to learn, and how. One story, in order. */
export function Grow() {
  const filled = JOBS.filter((j) => j.stage === 'outcome' && j.gaps)
  const total = (k: 'opted' | 'revealed' | 'interviews' | 'offers') => NUMBERS.reduce((a, m) => a + m[k], 0)
  const max = Math.max(...NUMBERS.map((m) => m.opted))

  return (
    <div className="space-y-10">
      <PageHeader title="Grow" description="What's holding you back, what to learn next, and how to learn it." />

      <Section title="1. Gaps" description="From jobs that have been filled, and against the crowd: never against one person.">
        <div className="grid gap-4 md:grid-cols-2">
          <Panel className="space-y-3">
            <div className="flex items-center gap-2 font-medium"><Briefcase className="size-4" aria-hidden /> From filled jobs</div>
            {filled.map((j) => (
              <div key={j.id} className="space-y-1">
                <Link to={`/v2/candidate/jobs/${j.id}`} className="text-sm font-medium hover:underline">
                  {j.title}, {j.company}
                </Link>
                <ul className="list-disc space-y-0.5 pl-5 text-sm text-muted-foreground">
                  {j.gaps!.map((g) => <li key={g}>{g}</li>)}
                </ul>
              </div>
            ))}
          </Panel>
          <Panel className="space-y-3">
            <div className="flex items-center gap-2 font-medium"><Users className="size-4" aria-hidden /> Against the crowd</div>
            {CROWD.map((c) => (
              <div key={c.text} className="flex items-start justify-between gap-3 text-sm">
                <span>{c.text}</span>
                <span className="shrink-0 rounded-full bg-secondary px-2 py-0.5 text-xs font-medium">{c.you}</span>
              </div>
            ))}
          </Panel>
        </div>
      </Section>

      <Section title="2. What to learn" description="Ranked by how many of your jobs it would help with.">
        <ol className="space-y-2">
          {LEARN.map((l, i) => (
            <li key={l.skill} className="flex flex-wrap items-center gap-4 rounded-xl border bg-card p-4">
              <span className="flex size-8 items-center justify-center rounded-full bg-accent font-heading font-semibold text-accent-foreground">{i + 1}</span>
              <div className="min-w-0 flex-1">
                <div className="font-medium">{l.skill}</div>
                <div className="text-sm text-muted-foreground">{l.why}</div>
              </div>
              <span className="text-sm text-muted-foreground">Helps with {l.jobs} jobs</span>
            </li>
          ))}
        </ol>
      </Section>

      <Section title="3. How to learn it">
        <div className="grid gap-4 md:grid-cols-3">
          <Panel className="flex flex-col gap-3">
            <div className="font-medium">You may already have it</div>
            <p className="flex-1 text-sm text-muted-foreground">Answer a question or rate yourself, and the gap may close without learning anything new.</p>
            <Button asChild variant="outline" className="self-start">
              <Link to="/v2/candidate/profile">Update your profile <ArrowRight aria-hidden /></Link>
            </Button>
          </Panel>
          <LaterPanel title="Courses">Hand-picked courses for each skill, from learning platforms we partner with.</LaterPanel>
          <LaterPanel title="Talk it through">A chat to plan how to learn a skill, and where to start this week.</LaterPanel>
        </div>
      </Section>

      <Section title="Your numbers" description="The last six months.">
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          <StatTile label="Opted in" value={total('opted')} />
          <StatTile label="Revealed" value={total('revealed')} hint={`${Math.round((100 * total('revealed')) / total('opted'))}% of opt-ins`} />
          <StatTile label="Interviews" value={total('interviews')} />
          <StatTile label="Offers" value={total('offers')} />
        </div>
        <Panel>
          <div className="mb-4 flex items-center justify-between">
            <div className="text-sm font-medium">Jobs opted in to, per month</div>
            <span className="flex items-center gap-2 text-xs text-muted-foreground">Real charts <LaterBadge /></span>
          </div>
          <div className="flex h-36 items-end gap-3" role="img" aria-label={NUMBERS.map((m) => `${m.month}: ${m.opted}`).join(', ')}>
            {NUMBERS.map((m) => (
              <div key={m.month} className="flex flex-1 flex-col items-center gap-1">
                <span className="text-xs tabular-nums text-muted-foreground">{m.opted}</span>
                <div className="w-full max-w-10 rounded-t-md bg-chart-1" style={{ height: `${(m.opted / max) * 100}px` }} />
                <span className="text-xs text-muted-foreground">{m.month}</span>
              </div>
            ))}
          </div>
        </Panel>
      </Section>
    </div>
  )
}
