import { ArrowRight, Check, ChevronRight, LoaderCircle, MapPin, Plus, Undo2 } from 'lucide-react'
import { useState } from 'react'
import { useNavigate } from 'react-router'

import { Button } from '@/components/ui/button'
import { api, describeError } from '@/lib/api'
import { seniorityLabel } from '@/lib/format'
import type { Fit, Listing } from '@/lib/types'
import { useResource } from '@/lib/useResource'
import { cn } from '@/lib/utils'
import { CompanyMark } from '@/v2/components/brand'
import { FitPill } from '@/v2/components/journey'
import { DemoBanner, DemoButton } from '@/v2/components/later'
import { ActionButton, LoadingStep, StepFooter, StepTitle } from '@/v2/candidate/steps'
import { useAction } from '@/v2/candidate/useAction'

/** How many fitting jobs show before "Show all". */
const FIRST = 6

const MODE: Record<string, string> = { onsite: 'On site', hybrid: 'Hybrid', remote: 'Remote' }

interface Data {
  listings: Listing[]
  fits: Record<string, Fit>
  connected: Set<string>
  /** The candidate's skills, to show which of a job's they have. */
  skills: Set<string>
}

async function load(name: string): Promise<Data> {
  const [board, fits, connections, review] = await Promise.all([
    api.board({ candidate: name, sort: 'fit' }),
    api.fits(name),
    api.connections(name),
    api.review(name),
  ])
  return {
    listings: board.listings.filter((l) => !l.filled_at),
    fits: Object.fromEntries(fits.map((f) => [f.job, f])),
    connected: new Set(connections.map((c) => c.job)),
    skills: new Set([...review.skills.filter((s) => s.keep).map((s) => s.name), ...review.add_skills.map((s) => s.name)]),
  }
}

/**
 * The ad's first paragraph, as plain text: what the job is, in a line or two. Skips
 * headings and the bold line naming the company and place, which the card shows.
 */
function lead(ad: string): string {
  const paragraph = ad
    .split(/\n\s*\n/)
    .map((p) => p.trim())
    .find((p) => p && !p.startsWith('#') && !p.startsWith('**'))
  return (paragraph ?? '').replace(/[*_`>#-]+/g, '').replace(/\s+/g, ' ').trim()
}

/**
 * The last step of setting up: the jobs on the board that fit, best first, to connect
 * to. Connecting is applying, in one click: the job may rank the profile without the
 * candidate's name, and the employer may reveal them. At least one, so Home has
 * something to follow from the start.
 */
export function ConnectJobs({ name, back, next }: { name: string; back: string; next: string }) {
  const navigate = useNavigate()
  const data = useResource(() => load(name), name)
  const [connected, setConnected] = useState<Set<string> | null>(null)
  const [pending, setPending] = useState<string | null>(null)
  const [showAll, setShowAll] = useState(false)
  const [showMissed, setShowMissed] = useState(false)
  const { busy, error, run } = useAction()

  const mine = connected ?? data.data?.connected ?? new Set<string>()
  const toggle = (job: string) =>
    run(async () => {
      setPending(job)
      try {
        const now = new Set(mine)
        if (mine.has(job)) {
          await api.withdraw(name, job)
          now.delete(job)
        } else {
          await api.connect(name, job)
          now.add(job)
        }
        setConnected(now)
      } finally {
        setPending(null)
      }
    })
  const fillBoard = () =>
    run(async () => {
      await api.createBoardDemo()
      await data.reload()
    })

  const footer = (
    <StepFooter
      back={back}
      error={error}
      status={mine.size ? `Connected to ${mine.size} ${mine.size === 1 ? 'job' : 'jobs'}` : 'Connect to at least one job to finish.'}
    >
      <ActionButton onClick={() => navigate(next)} busy={false} busyLabel="" disabled={mine.size === 0}>
        Finish <ArrowRight aria-hidden />
      </ActionButton>
    </StepFooter>
  )
  const title = (
    <StepTitle title="Jobs that fit you">
      Connect to the ones you like: that's your application, in one click. The employer ranks your profile without your
      name, and reveals you if they want to talk.
    </StepTitle>
  )

  if (data.error || !data.data)
    return (
      <div className="space-y-6">
        {title}
        {data.error ? <p role="alert" className="text-destructive">{describeError(data.error)}</p> : <LoadingStep label="Finding jobs that fit" />}
        {footer}
      </div>
    )

  const { listings, fits, skills } = data.data
  // Best fit first (the board's order); jobs asking for something the candidate
  // doesn't have or want go last, out of the way.
  const fitting = listings.filter((l) => !fits[l.name]?.missed.length)
  const missed = listings.filter((l) => fits[l.name]?.missed.length)
  const shown = showAll ? fitting : fitting.slice(0, FIRST)

  const card = (l: Listing) => {
    const fit = fits[l.name]
    const on = mine.has(l.name)
    const have = l.skills.filter((s) => skills.has(s))
    return (
      <li
        key={l.name}
        className={cn('flex flex-col gap-3 rounded-xl border bg-card p-4 sm:flex-row sm:items-start', on && 'border-ring bg-accent/20')}
      >
        <CompanyMark name={l.company} />
        <div className="min-w-0 flex-1 space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="font-heading font-semibold leading-snug">{l.title}</h2>
            {fit?.band && <FitPill band={fit.band} />}
          </div>
          <p className="flex flex-wrap items-center gap-x-1.5 text-sm text-muted-foreground">
            {l.company} · <MapPin className="size-3.5" aria-hidden /> {[l.locations.join(', '), l.work_modes.map((m) => MODE[m] ?? m).join(' or '), seniorityLabel(l.seniority)].filter(Boolean).join(' · ')}
          </p>
          {lead(l.ad) && <p className="line-clamp-2 text-sm">{lead(l.ad)}</p>}
          {have.length > 0 && (
            <p className="text-xs text-muted-foreground">
              <span className="font-medium text-foreground">You have {have.length} of the {l.skills.length} skills it names:</span>{' '}
              {have.slice(0, 4).join(', ')}
              {have.length > 4 ? ', …' : ''}
            </p>
          )}
          {fit?.missed.length ? <p className="text-xs text-destructive">{fit.missed.map((m) => m.label).join(' · ')}</p> : null}
        </div>
        <Button
          variant={on ? 'secondary' : 'default'}
          onClick={() => toggle(l.name)}
          disabled={busy}
          aria-label={on ? `Withdraw from ${l.title} at ${l.company}` : `Connect to ${l.title} at ${l.company}`}
          className="shrink-0 self-start"
        >
          {pending === l.name ? <LoaderCircle className="animate-spin" aria-hidden /> : on ? <Check aria-hidden /> : <Plus aria-hidden />}
          {on ? 'Connected' : 'Connect'}
          {on && <Undo2 className="ml-1 opacity-60" aria-hidden />}
        </Button>
      </li>
    )
  }

  return (
    <div className="space-y-6">
      {title}
      {listings.length === 0 ? (
        <DemoBanner action={<DemoButton onClick={fillBoard} disabled={busy}>Put the demo jobs on the board</DemoButton>}>
          The board is empty. The demo has eleven invented jobs to try it with.
        </DemoBanner>
      ) : (
        <>
          <ul className="space-y-3" aria-label="Jobs that fit you">
            {shown.map(card)}
          </ul>
          {fitting.length > FIRST && (
            <Button variant="ghost" size="sm" onClick={() => setShowAll(!showAll)}>
              {showAll ? 'Show fewer' : `Show all ${fitting.length}`}
            </Button>
          )}
          {fitting.length === 0 && <p className="text-sm text-muted-foreground">No job on the board fits your preferences yet.</p>}
          {missed.length > 0 && (
            <div className="space-y-3">
              <button
                type="button"
                onClick={() => setShowMissed(!showMissed)}
                aria-expanded={showMissed}
                className="flex items-center gap-1.5 text-sm text-muted-foreground outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50"
              >
                <ChevronRight className={cn('size-4 transition-transform', showMissed && 'rotate-90')} aria-hidden />
                {missed.length} more that ask for something you don't have or want
              </button>
              {showMissed && (
                <ul className="space-y-3" aria-label="Jobs that ask for something you don't have or want">
                  {missed.map(card)}
                </ul>
              )}
            </div>
          )}
        </>
      )}
      {footer}
    </div>
  )
}
