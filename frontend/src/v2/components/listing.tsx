import { Check, Clock, LoaderCircle, MapPin, PartyPopper, Plus, Undo2, X } from 'lucide-react'
import type { ReactNode } from 'react'

import { Button } from '@/components/ui/button'
import { seniorityLabel } from '@/lib/format'
import type { Fit, Listing } from '@/lib/types'
import { cn } from '@/lib/utils'
import { CompanyMark } from '@/v2/components/brand'
import { FitPill } from '@/v2/components/journey'
import { closesLabel, lead, STEPS, stepOf, WORK_MODE_LABEL } from '@/v2/listing'

/**
 * A real job on the board, to connect to in one click: who, what, where, how well
 * it fits, the start of the ad, and which of its skills the candidate has.
 */
export function ListingCard({
  listing: l,
  fit,
  skills,
  connected,
  pending,
  disabled,
  onToggle,
  isNew,
  closesIn,
  onDismiss,
}: {
  listing: Listing
  fit?: Fit
  /** The candidate's skills, to show which of the job's they have. */
  skills: Set<string>
  connected: boolean
  /** Connecting or withdrawing right now. */
  pending?: boolean
  disabled?: boolean
  onToggle: () => void
  /** Posted since the candidate's last visit. */
  isNew?: boolean
  /** Days left, for a job that fits well and closes soon (see `closingSoon`). */
  closesIn?: number | null
  /** Hide the job from now on: "Not for me". */
  onDismiss?: () => void
}) {
  const have = l.skills.filter((s) => skills.has(s))
  const where = [l.locations.join(', '), l.work_modes.map((m) => WORK_MODE_LABEL[m] ?? m).join(' or '), seniorityLabel(l.seniority)]
  return (
    <li className={cn('flex flex-col gap-3 rounded-xl border bg-card p-4 sm:flex-row sm:items-start', connected && 'border-ring bg-accent/20')}>
      <CompanyMark name={l.company} />
      <div className="min-w-0 flex-1 space-y-1.5">
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="font-heading font-semibold leading-snug">{l.title}</h3>
          {fit?.band && <FitPill band={fit.band} />}
          {isNew && <span className="inline-flex h-5 items-center rounded-full bg-chart-2/15 px-2 text-xs font-semibold text-chart-2">New</span>}
          {closesIn != null && (
            <span className="inline-flex h-5 items-center gap-1 rounded-full bg-chart-5/15 px-2 text-xs font-semibold text-chart-5">
              <Clock className="size-3" aria-hidden /> {closesLabel(closesIn)}
            </span>
          )}
        </div>
        <p className="flex flex-wrap items-center gap-x-1.5 text-sm text-muted-foreground">
          {l.company} · <MapPin className="size-3.5" aria-hidden /> {where.filter(Boolean).join(' · ')}
        </p>
        {lead(l.ad) && <p className="line-clamp-2 text-sm">{lead(l.ad)}</p>}
        {have.length > 0 && (
          <p className="text-xs text-muted-foreground">
            <span className="font-medium text-foreground">
              You have {have.length} of the {l.skills.length} skills it names:
            </span>{' '}
            {have.slice(0, 4).join(', ')}
            {have.length > 4 ? ', …' : ''}
          </p>
        )}
        {fit?.missed.length ? <p className="text-xs text-destructive">{fit.missed.map((m) => m.label).join(' · ')}</p> : null}
      </div>
      <div className="flex shrink-0 items-start gap-1 self-start">
        {onDismiss && !connected && (
          <Button variant="ghost" onClick={onDismiss} aria-label={`Not for me: ${l.title} at ${l.company}`} title="Not for me">
            <X aria-hidden />
          </Button>
        )}
        <Button
          variant={connected ? 'secondary' : 'default'}
          onClick={onToggle}
          disabled={disabled}
          aria-label={connected ? `Withdraw from ${l.title} at ${l.company}` : `Connect to ${l.title} at ${l.company}`}
        >
          {pending ? <LoaderCircle className="animate-spin" aria-hidden /> : connected ? <Check aria-hidden /> : <Plus aria-hidden />}
          {connected ? 'Connected' : 'Connect'}
          {connected && <Undo2 className="ml-1 opacity-60" aria-hidden />}
        </Button>
      </div>
    </li>
  )
}

/** A celebration of a good place in a job's ranking (see `rankCheer`): never a number. */
export function RankCheer({ children }: { children: string }) {
  return (
    <span className="inline-flex h-6 shrink-0 items-center gap-1.5 rounded-full bg-chart-3/15 px-2.5 text-xs font-semibold whitespace-nowrap text-chart-3 ring-1 ring-chart-3/30">
      <PartyPopper className="size-3.5" aria-hidden />
      {children}!
    </span>
  )
}

/**
 * How far a connection got, as four small steps: Connected, Revealed, Asked to
 * apply, Applied. A declined request ends at the third step, marked declined. No rank.
 */
export function StageTrack({ progress, label }: { progress: Parameters<typeof stepOf>[0]; label: string }) {
  const { step, declined } = stepOf(progress)
  return (
    <ol className="flex items-center gap-1" aria-label={`${label}: ${declined ? 'declined' : STEPS[step]}`}>
      {STEPS.map((s, i) => (
        <li key={s} className="flex items-center gap-1" aria-current={i === step ? 'step' : undefined}>
          {i > 0 && <span aria-hidden className={cn('h-0.5 w-4 rounded-full sm:w-6', i <= step ? 'bg-ring' : 'bg-border')} />}
          <span
            title={s}
            className={cn(
              'size-2.5 rounded-full border-2',
              i < step && 'border-ring bg-ring',
              i === step && (declined ? 'border-destructive bg-destructive' : 'border-ring bg-ring ring-3 ring-ring/25'),
              i > step && 'border-border',
            )}
          />
        </li>
      ))}
      <li className="ml-2 text-xs font-medium whitespace-nowrap">{declined ? 'Declined' : STEPS[step]}</li>
    </ol>
  )
}

/**
 * A big, once-only banner for a milestone: the first reveal, being asked to apply, a
 * top place, a job won. Dismissed for good with its button.
 */
export function Celebration({ title, children, onDismiss }: { title: string; children: ReactNode; onDismiss: () => void }) {
  return (
    <section
      aria-label={title}
      className="relative overflow-hidden rounded-2xl border border-chart-3/40 bg-[linear-gradient(120deg,color-mix(in_oklab,var(--chart-3)_22%,transparent),color-mix(in_oklab,var(--chart-2)_16%,transparent))] p-6"
    >
      <div className="relative flex flex-wrap items-center gap-4">
        <span className="grid size-12 shrink-0 place-items-center rounded-full bg-chart-3/20 text-chart-3">
          <PartyPopper className="size-6" aria-hidden />
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="font-heading text-2xl font-semibold tracking-tight">{title}</h2>
          <p className="text-muted-foreground">{children}</p>
        </div>
        <Button onClick={onDismiss}>Nice!</Button>
      </div>
    </section>
  )
}
