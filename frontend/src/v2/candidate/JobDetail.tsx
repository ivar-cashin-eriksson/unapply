import { ArrowLeft, Check, Compass, MapPin, MessageCircleQuestion, TriangleAlert, Wallet } from 'lucide-react'
import { useState } from 'react'
import { Link, useParams } from 'react-router'

import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import { MessageThread } from '@/v2/components/activity'
import { CompanyMark } from '@/v2/components/brand'
import { FitMeter, JourneyTrack, RankPill, StageBadge } from '@/v2/components/journey'
import { EmptyState, Panel, Section } from '@/v2/components/layout'
import { LaterBadge, LaterPanel } from '@/v2/components/later'
import { COMPANY_QA, MESSAGES, jobById, type Job } from '@/v2/dummy'
import { STAGE_NEXT, type Stage } from '@/v2/journey'

/** One job: where it is in the journey, what to do now, and the conversation. */
export function JobDetail() {
  const { id } = useParams()
  // A fresh page per job, so one job's state never carries over to the next.
  return <JobView key={id} id={id} />
}

function JobView({ id }: { id?: string }) {
  const job = jobById(id)
  const [stage, setStage] = useState<Stage | undefined>(job?.stage)
  if (!job || !stage) {
    return (
      <EmptyState icon={Compass} title="We couldn't find that job">
        <Link to="/v2/candidate/jobs" className="underline">Back to your jobs</Link>
      </EmptyState>
    )
  }
  const filled = stage === 'outcome'

  return (
    <div className="space-y-8">
      <Link to="/v2/candidate/jobs" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="size-4" aria-hidden /> Jobs
      </Link>

      <div className="flex flex-wrap items-start gap-5">
        <CompanyMark name={job.company} size="lg" />
        <div className="min-w-0 flex-1 space-y-1">
          <h1 className="text-3xl font-semibold tracking-tight">{job.title}</h1>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-muted-foreground">
            <span>{job.company}</span>
            <span className="flex items-center gap-1"><MapPin className="size-4" aria-hidden /> {job.location} · {job.remote}</span>
            <span className="flex items-center gap-1"><Wallet className="size-4" aria-hidden /> {job.salary}</span>
          </div>
        </div>
        <div className="flex items-center gap-2">
          {job.rank && <RankPill {...job.rank} />}
          {stage !== 'seen' && <StageBadge stage={stage} outcome={job.outcome} />}
        </div>
      </div>

      <Panel>
        <JourneyTrack stage={stage === 'seen' ? 'opted_in' : stage} />
        {stage === 'seen' && <p className="mt-4 text-center text-sm text-muted-foreground">You haven't opted in yet.</p>}
      </Panel>

      <div className="grid gap-8 lg:grid-cols-[3fr_2fr]">
        <div className="space-y-8">
          <StageAction job={job} stage={stage} onOptIn={() => setStage('opted_in')} onWithdraw={() => setStage('seen')} />

          <Section title="About the job">
            <Panel>
              <p>{job.summary}</p>
              <p className="mt-3 text-sm text-muted-foreground">Posted {job.posted}. The full ad will show here.</p>
            </Panel>
          </Section>

          <Section title="Why it fits you">
            <Panel className="space-y-3">
              <FitMeter fit={job.fit} />
              <ul className="space-y-2">
                {job.fits.map((f) => (
                  <li key={f} className="flex items-start gap-2 text-sm">
                    <Check className="mt-0.5 size-4 shrink-0 text-accent-foreground" aria-hidden /> {f}
                  </li>
                ))}
              </ul>
            </Panel>
          </Section>

          {filled && job.gaps && (
            <Section title="What it asked for that you didn't have" link={{ to: '/v2/candidate/grow', label: 'Work on these in Grow' }}>
              <Panel className="space-y-2">
                {job.gaps.map((g) => (
                  <div key={g} className="flex items-start gap-2 text-sm">
                    <TriangleAlert className="mt-0.5 size-4 shrink-0 text-chart-3" aria-hidden /> {g}
                  </div>
                ))}
              </Panel>
            </Section>
          )}
        </div>

        <div className="space-y-8">
          <Section title="Messages">
            <Panel>
              <MessageThread messages={MESSAGES[job.id] ?? []} them={job.company} />
            </Panel>
          </Section>
          <AskCompany company={job.company} />
        </div>
      </div>
    </div>
  )
}

/** The one thing to do at this stage. */
function StageAction({ job, stage, onOptIn, onWithdraw }: { job: Job; stage: Stage; onOptIn: () => void; onWithdraw: () => void }) {
  const [sent, setSent] = useState(false)
  return (
    <Panel className="space-y-4 border-ring/40 bg-accent/30">
      <div>
        <div className="text-sm font-medium text-accent-foreground">What happens now</div>
        <p className="mt-1">{job.due && stage !== 'seen' ? `Due ${job.due}. ` : ''}{STAGE_NEXT[stage]}</p>
      </div>
      {stage === 'seen' && <Button onClick={onOptIn}>Opt in</Button>}
      {(stage === 'opted_in' || stage === 'ranked') && (
        <Button variant="outline" onClick={onWithdraw}>Withdraw</Button>
      )}
      {stage === 'revealed' && (
        <div className="flex flex-wrap gap-2">
          <Button>Yes, I'm interested</Button>
          <Button variant="outline">No thanks</Button>
        </div>
      )}
      {stage === 'material' &&
        (sent ? (
          <p className="flex items-center gap-2 text-sm font-medium"><Check className="size-4" aria-hidden /> Sent to {job.company}</p>
        ) : (
          <div className="space-y-2">
            <Textarea rows={5} placeholder={`What would you like ${job.company} to know?`} aria-label="Your material" />
            <div className="flex flex-wrap items-center gap-2">
              <Button onClick={() => setSent(true)}>Send</Button>
              <Button variant="outline">Attach CV</Button>
              <span className="flex items-center gap-2 text-sm text-muted-foreground">Writing help <LaterBadge /></span>
            </div>
          </div>
        ))}
      {stage === 'interview' && (
        <LaterPanel title="Interview prep" className="bg-card">
          Likely questions for this role, based on the rubric's must-haves, and a practice run with feedback.
        </LaterPanel>
      )}
    </Panel>
  )
}

/** Ask about the company: prepared answers until the real feature exists. */
function AskCompany({ company }: { company: string }) {
  const [open, setOpen] = useState<number | null>(null)
  return (
    <Section title={<span className="flex items-center gap-2">Ask about {company} <LaterBadge /></span>}>
      <Panel className="space-y-2">
        {COMPANY_QA.map((qa, i) => (
          <div key={qa.q}>
            <button
              type="button"
              onClick={() => setOpen(open === i ? null : i)}
              aria-expanded={open === i}
              className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-sm font-medium outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50"
            >
              <MessageCircleQuestion className="size-4 shrink-0 text-muted-foreground" aria-hidden />
              {qa.q}
            </button>
            {open === i && <p className="px-8 pb-2 text-sm text-muted-foreground">{qa.a}</p>}
          </div>
        ))}
      </Panel>
    </Section>
  )
}
