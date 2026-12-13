import { ArrowRight, CalendarPlus, ChevronDown, Clock, Search, SearchX, Sparkles, type LucideIcon } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { Link, useSearchParams } from 'react-router'

import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { useAccount } from '@/lib/account'
import { api, describeError } from '@/lib/api'
import type { BoardSort, Connection, Fit, Invitation, ReviewForm, WorkMode } from '@/lib/types'
import { useResource } from '@/lib/useResource'
import { LoadingStep } from '@/v2/components/steps'
import { useAction } from '@/v2/useAction'
import { ToggleTiles } from '@/v2/components/choices'
import { WORK_MODES, type Tone } from '@/v2/components/kinds'
import { EmptyState, PageHeader, Panel, Section } from '@/v2/components/layout'
import { DemoBanner, DemoButton } from '@/v2/components/later'
import { JobRow, ListingCard, TurnRow } from '@/v2/components/listing'
import { KindPicker } from '@/v2/components/review'
import { closingSoon, jobUrl, recall, remember } from '@/v2/listing'
import { JobAgent } from '@/v2/candidate/JobAgent'

interface Mine {
  connections: Connection[]
  invitations: Invitation[]
  fits: Record<string, Fit>
  review: ReviewForm
}

async function loadMine(name: string): Promise<Mine> {
  const [connections, invitations, fits, review] = await Promise.all([api.connections(name), api.invitations(name), api.fits(name), api.review(name)])
  return { connections, invitations, fits: Object.fromEntries(fits.map((f) => [f.job, f])), review }
}

/** Jobs: the ones the candidate is connected to, by where they stand, finding new ones, and the job agent. */
export function Jobs() {
  const name = useAccount('candidate')!
  const [params, setParams] = useSearchParams()
  const tab = ['find', 'agent'].includes(params.get('tab') ?? '') ? params.get('tab')! : 'mine'
  const mine = useResource(() => loadMine(name), name)

  const open = mine.data?.connections.filter((c) => !c.filled_at && c.progress?.answer !== 'declined').length
  return (
    <div>
      <PageHeader title="Jobs" description="Connecting is your application: one click, no letters. You write only when an employer asks you to apply." />
      {mine.error ? (
        <p role="alert" className="text-destructive">
          {describeError(mine.error)}
        </p>
      ) : !mine.data ? (
        <LoadingStep />
      ) : (
        <Tabs value={tab} onValueChange={(v) => setParams(v === 'mine' ? {} : { tab: v })}>
          <TabsList>
            <TabsTrigger value="mine">Your jobs{open ? ` (${open})` : ''}</TabsTrigger>
            <TabsTrigger value="find">Find jobs</TabsTrigger>
            <TabsTrigger value="agent">Job agent</TabsTrigger>
          </TabsList>
          <TabsContent value="mine" className="mt-6">
            <YourJobs name={name} data={mine.data} reload={mine.reload} onFind={() => setParams({ tab: 'find' })} />
          </TabsContent>
          <TabsContent value="find" className="mt-6">
            <FindJobs name={name} data={mine.data} reload={mine.reload} />
          </TabsContent>
          <TabsContent value="agent" className="mt-6">
            <JobAgent name={name} />
          </TabsContent>
        </Tabs>
      )}
    </div>
  )
}

/** The candidate's jobs: what waits for them, those still open, and those that ended. */
function YourJobs({ name, data, reload, onFind }: { name: string; data: Mine; reload: () => Promise<void>; onFind: () => void }) {
  const { busy, error, run } = useAction()
  const { connections, invitations, fits } = data
  const company = (c: { listing: { company: string } | null }, fallback: string) => c.listing?.company ?? fallback

  const asked = connections.filter((c) => !c.filled_at && c.progress?.requested_at && !c.progress.answer)
  const invited = invitations.filter((i) => !i.answer && i.invited_at && !i.filled_at)
  const ended = (c: Connection) => Boolean(c.filled_at) || c.progress?.answer === 'declined'
  // Furthest along first, then newest.
  const step = (c: Connection) => (c.progress?.answer === 'applied' ? 3 : c.progress?.requested_at ? 2 : c.progress?.revealed_at ? 1 : 0)
  const open = connections
    .filter((c) => !ended(c))
    .sort((a, b) => step(b) - step(a) || b.connected_at.localeCompare(a.connected_at))
  const closed = connections.filter(ended).sort((a, b) => (b.filled_at ?? b.connected_at).localeCompare(a.filled_at ?? a.connected_at))

  const answer = (job: string, yes: boolean) =>
    run(async () => {
      if (yes) await api.connect(name, job)
      else await api.declineInvitation(name, job)
      await reload()
    })

  if (connections.length === 0 && invited.length === 0) {
    return (
      <EmptyState icon={Search} title="No jobs yet">
        <span className="block">Connect to a job that fits you: that's your application.</span>
        <Button className="mt-4" onClick={onFind}>
          Find jobs <ArrowRight aria-hidden />
        </Button>
      </EmptyState>
    )
  }
  return (
    <div className="space-y-10">
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      {asked.length + invited.length > 0 && (
        <Section title="Your turn" description="Employers waiting to hear from you.">
          <ul className="space-y-2">
            {asked.map((c) => (
              <TurnRow key={c.job} company={company(c, c.job)} title={`${company(c, 'The employer')} asked you to apply`} detail={c.listing?.title ?? c.job}>
                <Button asChild>
                  <Link to={jobUrl(c.job)}>
                    Apply <ArrowRight aria-hidden />
                  </Link>
                </Button>
              </TurnRow>
            ))}
            {invited.map((i) => (
              <TurnRow key={i.job} company={company(i, i.job)} title={`${company(i, 'An employer')} found you and invites you`} detail={i.listing?.title ?? i.job}>
                <Button variant="ghost" onClick={() => answer(i.job, false)} disabled={busy}>
                  Not for me
                </Button>
                <Button onClick={() => answer(i.job, true)} disabled={busy}>
                  Connect
                </Button>
              </TurnRow>
            ))}
          </ul>
        </Section>
      )}
      {open.length > 0 && (
        <Section title="Open" description="Employers rank everyone connected; a good place shows here, never a number.">
          <Panel className="p-0">
            <ul className="divide-y" aria-label="Open jobs">
              {open.map((c) => (
                <JobRow key={c.job} connection={c} fit={fits[c.job]} to={jobUrl(c.job)} />
              ))}
            </ul>
          </Panel>
        </Section>
      )}
      {closed.length > 0 && (
        <Section title="Closed" description="Filled, or a request you declined. Nothing disappears.">
          <Panel className="p-0">
            <ul className="divide-y" aria-label="Closed jobs">
              {closed.map((c) => (
                <JobRow key={c.job} connection={c} fit={fits[c.job]} to={jobUrl(c.job)} />
              ))}
            </ul>
          </Panel>
        </Section>
      )}
    </div>
  )
}

const SORTS: { value: BoardSort; label: string; icon: LucideIcon; tone: Tone }[] = [
  { value: 'fit', label: 'Best fit', icon: Sparkles, tone: 'chart-3' },
  { value: 'newest', label: 'Newest', icon: CalendarPlus, tone: 'chart-2' },
  { value: 'closing', label: 'Closing soon', icon: Clock, tone: 'chart-5' },
]

/** How many jobs show before "Show all". */
const FIRST = 10

/**
 * The board: every open job, searched, sorted and filtered by work mode. Jobs whose
 * requirements the candidate doesn't meet, and jobs they passed on, are folded away.
 */
function FindJobs({ name, data, reload }: { name: string; data: Mine; reload: () => Promise<void> }) {
  const [sort, setSort] = useState<BoardSort>('fit')
  const board = useResource(() => api.board({ candidate: name, sort }), `${name}:${sort}`)
  const [query, setQuery] = useState('')
  const [modes, setModes] = useState<WorkMode[]>([])
  const [all, setAll] = useState(false)
  const [others, setOthers] = useState(false)
  const [dismissed, setDismissed] = useState(() => recall(name, 'dismissed'))
  const [showPassed, setShowPassed] = useState(false)
  const [connected, setConnected] = useState<Set<string> | null>(null)
  const [pending, setPending] = useState<string | null>(null)
  const [now] = useState(() => new Date())
  const { busy, error, run } = useAction()

  const { fits, review } = data
  const mine = connected ?? new Set(data.connections.map((c) => c.job))
  const skills = new Set([...review.skills.filter((s) => s.keep).map((s) => s.name), ...review.add_skills.map((s) => s.name)])

  const toggle = (job: string) =>
    run(async () => {
      setPending(job)
      try {
        const next = new Set(mine)
        if (mine.has(job)) {
          await api.withdraw(name, job)
          next.delete(job)
        } else {
          await api.connect(name, job)
          next.add(job)
        }
        setConnected(next)
        await reload()
      } finally {
        setPending(null)
      }
    })
  const pass = (job: string) => {
    const next = new Set(dismissed).add(job)
    setDismissed(next)
    remember(name, 'dismissed', next)
  }
  const bringBack = () => {
    setDismissed(new Set())
    remember(name, 'dismissed', new Set())
  }
  const addDemoJobs = () =>
    run(async () => {
      await api.createBoardDemo()
      await Promise.all([board.reload(), reload()])
    })

  const toolbar = (
    <div className="space-y-3">
      <div className="relative max-w-xl">
        <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
        <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Title, company, place or skill" aria-label="Search jobs" className="h-10 pl-9" />
      </div>
      <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-medium text-muted-foreground">Sort</span>
          <KindPicker label="Sort by" options={SORTS} value={sort} onChange={setSort} />
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-medium text-muted-foreground">Work mode</span>
          <ToggleTiles label="Work modes" options={WORK_MODES} value={modes} onChange={setModes} />
        </div>
      </div>
    </div>
  )

  if (board.error)
    return (
      <p role="alert" className="text-destructive">
        {describeError(board.error)}
      </p>
    )
  if (!board.data) return <div className="space-y-6">{toolbar}<LoadingStep /></div>

  const words = query.toLowerCase().split(/\s+/).filter(Boolean)
  const matches = board.data.listings
    .filter((l) => !l.filled_at)
    .filter((l) => modes.length === 0 || l.work_modes.length === 0 || l.work_modes.some((m) => modes.includes(m)))
    .filter((l) => {
      const text = `${l.title} ${l.company} ${l.locations.join(' ')} ${l.skills.join(' ')}`.toLowerCase()
      return words.every((w) => text.includes(w))
    })
  const passed = matches.filter((l) => dismissed.has(l.name) && !mine.has(l.name))
  const kept = matches.filter((l) => !passed.includes(l))
  const fitting = kept.filter((l) => !fits[l.name]?.missed.length)
  const rest = kept.filter((l) => fits[l.name]?.missed.length)
  const shown = all ? fitting : fitting.slice(0, FIRST)

  const card = (l: (typeof matches)[number], dismissable: boolean) => (
    <ListingCard
      key={l.name}
      listing={l}
      fit={fits[l.name]}
      skills={skills}
      connected={mine.has(l.name)}
      pending={pending === l.name}
      disabled={busy}
      onToggle={() => toggle(l.name)}
      closesIn={closingSoon(l.closes_on, fits[l.name]?.band, mine.has(l.name), now)}
      onDismiss={dismissable ? () => pass(l.name) : undefined}
      to={jobUrl(l.name)}
    />
  )

  return (
    <div className="space-y-6">
      {toolbar}
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      {board.data.listings.length === 0 ? (
        <DemoBanner action={<DemoButton onClick={addDemoJobs} disabled={busy}>Put the demo jobs on the board</DemoButton>}>
          The board is empty: no employer has posted a job yet.
        </DemoBanner>
      ) : matches.length === 0 ? (
        <EmptyState icon={SearchX} title="No jobs match">
          Try other words, or another work mode.
        </EmptyState>
      ) : (
        <>
          <p className="text-sm text-muted-foreground" role="status">
            {fitting.length === 1 ? '1 job fits you' : `${fitting.length} jobs fit you`}
            {rest.length > 0 && `, and ${rest.length} more ask for something you don't have or want`}.
          </p>
          {shown.length > 0 && (
            <ul className="space-y-3" aria-label="Jobs that fit you">
              {shown.map((l) => card(l, true))}
            </ul>
          )}
          {fitting.length > shown.length && (
            <Button variant="outline" onClick={() => setAll(true)}>
              Show all {fitting.length}
            </Button>
          )}
          {rest.length > 0 && (
            <Fold open={others} onToggle={() => setOthers(!others)} label={`${rest.length} more that ask for something you don't have or want`}>
              <ul className="space-y-3" aria-label="Jobs that ask for something you don't have or want">
                {rest.map((l) => card(l, true))}
              </ul>
            </Fold>
          )}
          {passed.length > 0 && (
            <Fold open={showPassed} onToggle={() => setShowPassed(!showPassed)} label={`${passed.length} you passed on`}>
              <ul className="space-y-3" aria-label="Jobs you passed on">
                {passed.map((l) => card(l, false))}
              </ul>
              <Button variant="ghost" size="sm" onClick={bringBack}>
                Bring them all back
              </Button>
            </Fold>
          )}
        </>
      )}
    </div>
  )
}

/** A folded list: a quiet button that opens it. */
function Fold({ open, onToggle, label, children }: { open: boolean; onToggle: () => void; label: string; children: ReactNode }) {
  return (
    <div className="space-y-3">
      <Button variant="ghost" onClick={onToggle} aria-expanded={open} className="-ml-2 text-muted-foreground">
        <ChevronDown className={open ? 'rotate-180 transition-transform' : 'transition-transform'} aria-hidden /> {label}
      </Button>
      {open && children}
    </div>
  )
}
