import { Check, LoaderCircle, MapPin, PartyPopper, Plus, Undo2 } from 'lucide-react'

import { Button } from '@/components/ui/button'
import { seniorityLabel } from '@/lib/format'
import type { Fit, Listing } from '@/lib/types'
import { cn } from '@/lib/utils'
import { CompanyMark } from '@/v2/components/brand'
import { FitPill } from '@/v2/components/journey'
import { lead, WORK_MODE_LABEL } from '@/v2/listing'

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
      <Button
        variant={connected ? 'secondary' : 'default'}
        onClick={onToggle}
        disabled={disabled}
        aria-label={connected ? `Withdraw from ${l.title} at ${l.company}` : `Connect to ${l.title} at ${l.company}`}
        className="shrink-0 self-start"
      >
        {pending ? <LoaderCircle className="animate-spin" aria-hidden /> : connected ? <Check aria-hidden /> : <Plus aria-hidden />}
        {connected ? 'Connected' : 'Connect'}
        {connected && <Undo2 className="ml-1 opacity-60" aria-hidden />}
      </Button>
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
