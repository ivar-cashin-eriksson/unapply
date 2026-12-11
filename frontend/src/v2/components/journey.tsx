import { Check, MapPin } from 'lucide-react'
import type { ReactNode } from 'react'
import { Link } from 'react-router'

import type { FitBand } from '@/lib/types'
import { cn } from '@/lib/utils'
import { CompanyMark } from '@/v2/components/brand'
import type { Job, Outcome } from '@/v2/dummy'
import { JOURNEY, STAGE_LABEL, YOUR_TURN, type Stage } from '@/v2/journey'

const OUTCOME_LABEL: Record<Outcome, string> = {
  offer: 'Offer',
  not_this_time: 'Not this time',
  withdrawn: 'Withdrawn',
}

/** A job's stage, highlighted when it is the candidate's turn. */
export function StageBadge({ stage, outcome }: { stage: Stage; outcome?: Outcome }) {
  const turn = YOUR_TURN.has(stage)
  return (
    <span
      className={cn(
        'inline-flex h-6 shrink-0 items-center gap-1.5 rounded-full px-2.5 text-xs font-medium whitespace-nowrap',
        turn && 'bg-accent text-accent-foreground',
        !turn && stage !== 'outcome' && 'bg-secondary text-secondary-foreground',
        stage === 'outcome' && outcome === 'offer' && 'bg-accent text-accent-foreground',
        stage === 'outcome' && outcome !== 'offer' && 'border text-muted-foreground',
      )}
    >
      {turn && <span aria-hidden className="size-1.5 rounded-full bg-ring" />}
      {stage === 'outcome' && outcome ? OUTCOME_LABEL[outcome] : STAGE_LABEL[stage]}
    </span>
  )
}

/** Where one job is in the journey: done stages ticked, the current one marked. */
export function JourneyTrack({ stage }: { stage: Stage }) {
  const current = JOURNEY.indexOf(stage)
  return (
    <ol className="flex w-full items-start" aria-label="Job journey">
      {JOURNEY.map((s, i) => {
        const done = i < current
        const here = i === current
        return (
          <li key={s} className="relative flex flex-1 flex-col items-center gap-2 text-center" aria-current={here ? 'step' : undefined}>
            {i > 0 && (
              <span
                aria-hidden
                className={cn('absolute top-3 right-1/2 h-0.5 w-full -translate-y-1/2', done || here ? 'bg-ring' : 'bg-border')}
              />
            )}
            <span
              className={cn(
                'relative z-10 flex size-6 items-center justify-center rounded-full border-2 bg-card text-xs',
                done && 'border-ring bg-ring text-primary-foreground',
                here && 'border-ring ring-4 ring-ring/20',
                !done && !here && 'border-border',
              )}
            >
              {done && <Check className="size-3.5" aria-hidden />}
            </span>
            <span className={cn('text-xs', here ? 'font-semibold' : 'text-muted-foreground')}>{STAGE_LABEL[s]}</span>
          </li>
        )
      })}
    </ol>
  )
}

/** How many jobs are at each stage, as one row. */
export function JourneyCounts({ counts }: { counts: Partial<Record<Stage, number>> }) {
  return (
    <ol className="grid grid-cols-3 gap-2 sm:grid-cols-6">
      {JOURNEY.map((s) => (
        <li
          key={s}
          className={cn('rounded-lg border p-3', YOUR_TURN.has(s) && (counts[s] ?? 0) > 0 && 'border-ring/50 bg-accent/50')}
        >
          <div className="font-heading text-2xl font-semibold tabular-nums">{counts[s] ?? 0}</div>
          <div className="text-xs text-muted-foreground">{STAGE_LABEL[s]}</div>
        </li>
      ))}
    </ol>
  )
}

/** How good a fit a job is, as a short bar and a percentage. */
export function FitMeter({ fit, className }: { fit: number; className?: string }) {
  return (
    <div className={cn('flex items-center gap-2', className)} title="How good a fit we think this job is">
      <div className="h-1.5 w-16 overflow-hidden rounded-full bg-muted">
        <div className="h-full rounded-full bg-ring" style={{ width: `${fit}%` }} />
      </div>
      <span className="text-xs font-medium tabular-nums">{fit}% fit</span>
    </div>
  )
}

const BAND: Record<FitBand, { label: string; className: string }> = {
  strong: { label: 'Strong fit', className: 'bg-accent text-accent-foreground' },
  good: { label: 'Good fit', className: 'bg-secondary text-secondary-foreground' },
  partial: { label: 'Partial fit', className: 'border text-muted-foreground' },
  low: { label: 'Low fit', className: 'border border-dashed text-muted-foreground' },
}

/**
 * How well a real job on the board fits, as a coarse band. Worked out from the
 * candidate's own levels and the skills the ad names; never a score.
 */
export function FitPill({ band }: { band: FitBand }) {
  return (
    <span
      title="From your own skill levels and the skills the ad asks for"
      className={cn('inline-flex h-5 shrink-0 items-center rounded-full px-2 text-xs font-medium whitespace-nowrap', BAND[band].className)}
    >
      {BAND[band].label}
    </span>
  )
}

/** The candidate's rank among the opted-in candidates. */
export function RankPill({ position, of }: { position: number; of: number }) {
  return (
    <span className="inline-flex h-6 items-center rounded-full border px-2.5 font-mono text-xs tabular-nums">
      #{position} <span className="ml-1 text-muted-foreground">of {of}</span>
    </span>
  )
}

/** A job in a list: who, what, where, how good a fit, and its stage. */
export function JobCard({ job, action, showStage = true }: { job: Job; action?: ReactNode; showStage?: boolean }) {
  return (
    <div className="flex flex-wrap items-center gap-4 rounded-xl border bg-card p-4 transition-colors hover:border-ring/60">
      <CompanyMark name={job.company} />
      <div className="min-w-0 flex-1">
        <Link
          to={`/v2/candidate/jobs/${job.id}`}
          className="font-medium outline-none hover:underline focus-visible:underline"
        >
          {job.title}
        </Link>
        <div className="flex flex-wrap items-center gap-x-3 text-sm text-muted-foreground">
          <span>{job.company}</span>
          <span className="flex items-center gap-1">
            <MapPin className="size-3.5" aria-hidden />
            {job.location} · {job.remote}
          </span>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        {job.rank && job.stage !== 'outcome' && <RankPill {...job.rank} />}
        {!job.rank && <FitMeter fit={job.fit} />}
        {showStage && job.stage !== 'seen' && <StageBadge stage={job.stage} outcome={job.outcome} />}
        {action}
      </div>
    </div>
  )
}
