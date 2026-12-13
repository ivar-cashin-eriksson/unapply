import { Check, Clock, LoaderCircle, MapPin, MessageSquare, PartyPopper, Plus, Undo2, X } from 'lucide-react'
import type { ReactNode } from 'react'
import { Link } from 'react-router'

import { Button } from '@/components/ui/button'
import { seniorityLabel } from '@/lib/format'
import type { Connection, Fit, FitBand, Listing } from '@/lib/types'
import { cn } from '@/lib/utils'
import { CompanyMark } from '@/v2/components/brand'
import { closesLabel, lead, placeLine, rankCheer, STEPS, stepOf, WORK_MODE_LABEL } from '@/v2/listing'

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

/** A small pill on a job: "New", "Closes in 3 days", "2 new messages". */
export function JobPill({ tone, icon: Icon, children }: { tone: 'new' | 'closing' | 'message'; icon?: typeof Clock; children: ReactNode }) {
  return (
    <span
      className={cn(
        'inline-flex h-5 items-center gap-1 rounded-full px-2 text-xs font-semibold whitespace-nowrap',
        tone === 'new' && 'bg-chart-2/15 text-chart-2',
        tone === 'closing' && 'bg-chart-5/15 text-chart-5',
        tone === 'message' && 'bg-primary text-primary-foreground',
      )}
    >
      {Icon && <Icon className="size-3" aria-hidden />}
      {children}
    </span>
  )
}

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
  to,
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
  /** The job's own page, linked from its title. */
  to?: string
}) {
  const have = l.skills.filter((s) => skills.has(s))
  const cheer = connected && fit?.place ? rankCheer(fit.place.rank, fit.place.of) : null
  const where = [l.locations.join(', '), l.work_modes.map((m) => WORK_MODE_LABEL[m] ?? m).join(' or '), seniorityLabel(l.seniority)]
  return (
    <li className={cn('flex flex-col gap-3 rounded-xl border bg-card p-4 sm:flex-row sm:items-start', connected && 'border-ring bg-accent/20')}>
      <CompanyMark name={l.company} />
      <div className="min-w-0 flex-1 space-y-1.5">
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="font-heading font-semibold leading-snug">
            {to ? (
              <Link to={to} className="rounded-sm outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/50">
                {l.title}
              </Link>
            ) : (
              l.title
            )}
          </h3>
          {fit?.band && <FitPill band={fit.band} />}
          {cheer && <RankCheer>{cheer}</RankCheer>}
          {isNew && <JobPill tone="new">New</JobPill>}
          {closesIn != null && (
            <JobPill tone="closing" icon={Clock}>
              {closesLabel(closesIn)}
            </JobPill>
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
 * A big banner for a milestone: the first reveal, being asked to apply, a top place,
 * a job won or filled. With `onDismiss`, once only: dismissed for good with its button.
 */
export function Celebration({ title, children, onDismiss }: { title: string; children: ReactNode; onDismiss?: () => void }) {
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
        {onDismiss && <Button onClick={onDismiss}>Nice!</Button>}
      </div>
    </section>
  )
}

/**
 * One thing waiting for you: who, what, and what to do. `company` draws its mark;
 * `lead` puts something else there, such as a candidate's avatar.
 */
export function TurnRow({
  company,
  lead,
  title,
  detail,
  children,
}: {
  company?: string
  lead?: ReactNode
  title: string
  detail: string
  children: ReactNode
}) {
  return (
    <li className="flex flex-wrap items-center gap-4 rounded-xl border border-ring/40 bg-card p-4">
      {lead ?? (company && <CompanyMark name={company} />)}
      <div className="min-w-0 flex-1">
        <div className="font-medium">{title}</div>
        <div className="text-sm text-muted-foreground">{detail}</div>
      </div>
      <div className="flex gap-2">{children}</div>
    </li>
  )
}

/** How a closed connection ended, in a word. */
function ending(c: Connection): string | null {
  if (c.hired) return 'You got the job'
  if (c.progress?.answer === 'declined') return 'You declined'
  if (c.filled_at) return 'Filled'
  return null
}

/**
 * One of the candidate's jobs, in a list: who, what, where, and how far it got. A
 * good place in the ranking shows as a cheer, never a number; unread messages too.
 */
export function JobRow({ connection: c, fit, to }: { connection: Connection; fit?: Fit; to: string }) {
  const l = c.listing
  const company = l?.company ?? c.job
  const title = l?.title ?? c.job
  const ended = ending(c)
  const cheer = !ended && fit?.place ? rankCheer(fit.place.rank, fit.place.of) : null
  return (
    <li className={cn('flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3', ended && !c.hired && 'opacity-75')}>
      <CompanyMark name={company} size="sm" />
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <Link to={to} className="truncate rounded-sm text-sm font-medium outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/50">
            {title}
          </Link>
          {cheer && <RankCheer>{cheer}</RankCheer>}
          {c.unread_messages > 0 && (
            <JobPill tone="message" icon={MessageSquare}>
              {c.unread_messages} new
            </JobPill>
          )}
        </div>
        <span className="block truncate text-xs text-muted-foreground">{[company, l ? placeLine(l) : ''].filter(Boolean).join(' · ')}</span>
      </div>
      {ended ? (
        c.hired ? (
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-chart-3">
            <PartyPopper className="size-3.5" aria-hidden /> {ended}
          </span>
        ) : (
          <span className="text-xs font-medium text-muted-foreground">{ended}</span>
        )
      ) : (
        <StageTrack progress={c.progress} label={`${title} at ${company}`} />
      )}
    </li>
  )
}

/**
 * Where a connection stands, large, for the job's own page: the four steps with the
 * day each was reached. A declined request ends at the third step, marked declined.
 */
export function ConnectionTrack({ connection: c }: { connection: Connection }) {
  const { step, declined } = stepOf(c.progress)
  const p = c.progress
  const day = (iso: string | null | undefined) => (iso ? new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }) : null)
  const dates = [day(c.connected_at), day(p?.revealed_at), day(p?.requested_at), p?.answer === 'applied' ? day(p.answered_at) : null]
  return (
    <ol className="flex w-full items-start" aria-label={`Where you are: ${declined ? 'declined' : STEPS[step]}`}>
      {STEPS.map((s, i) => {
        const done = i < step
        const here = i === step
        return (
          <li key={s} className="relative flex flex-1 flex-col items-center gap-1.5 text-center" aria-current={here ? 'step' : undefined}>
            {i > 0 && (
              <span aria-hidden className={cn('absolute top-3 right-1/2 h-0.5 w-full -translate-y-1/2', i <= step ? 'bg-ring' : 'bg-border')} />
            )}
            <span
              className={cn(
                'relative z-10 flex size-6 items-center justify-center rounded-full border-2 bg-card text-xs',
                done && 'border-ring bg-ring text-primary-foreground',
                here && (declined ? 'border-destructive bg-destructive text-white' : 'border-ring ring-4 ring-ring/20'),
                here && step === STEPS.length - 1 && !declined && 'bg-ring text-primary-foreground',
                !done && !here && 'border-border',
              )}
            >
              {(done || (here && step === STEPS.length - 1 && !declined)) && <Check className="size-3.5" aria-hidden />}
              {here && declined && <X className="size-3.5" aria-hidden />}
            </span>
            <span className={cn('text-xs', here ? 'font-semibold' : 'text-muted-foreground')}>{here && declined ? 'Declined' : s}</span>
            {dates[i] && (i <= step) && <span className="text-[11px] text-muted-foreground tabular-nums">{dates[i]}</span>}
          </li>
        )
      })}
    </ol>
  )
}
