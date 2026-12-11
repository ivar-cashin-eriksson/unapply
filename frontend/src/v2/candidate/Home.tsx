import { ArrowRight, Gauge, MessageSquare, Search, Sparkles } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { Link } from 'react-router'

import { Button } from '@/components/ui/button'
import { useAccount } from '@/lib/account'
import { api, describeError } from '@/lib/api'
import type { CandidateSummary, Connection, Dashboard, Fit, Invitation, Listing } from '@/lib/types'
import { useResource } from '@/lib/useResource'
import { QuestionsCard } from '@/v2/candidate/Questions'
import { LoadingStep } from '@/v2/candidate/steps'
import { useAction } from '@/v2/candidate/useAction'
import { FeedItem } from '@/v2/components/activity'
import { CompanyMark } from '@/v2/components/brand'
import { EmptyState, PageHeader, Panel, Section } from '@/v2/components/layout'
import { DemoBanner, DemoButton } from '@/v2/components/later'
import { ListingCard } from '@/v2/components/listing'
import { CategoryDot } from '@/v2/components/review'
import type { FeedKind } from '@/v2/dummy'
import { ago, rankCheer } from '@/v2/listing'

/** How many lines "What's new" shows, and how many new jobs. */
const NEWS = 6
const NEW_JOBS = 3

interface HomeData {
  candidate: CandidateSummary
  connections: Connection[]
  invitations: Invitation[]
  listings: Listing[]
  fits: Record<string, Fit>
  skills: Set<string>
  dashboard: Dashboard
}

async function load(name: string): Promise<HomeData> {
  const [candidate, connections, invitations, board, fits, review, dashboard] = await Promise.all([
    api.candidate(name),
    api.connections(name),
    api.invitations(name),
    api.board({ candidate: name, sort: 'fit' }),
    api.fits(name),
    api.review(name),
    api.dashboard(name),
  ])
  return {
    candidate,
    connections,
    invitations,
    listings: board.listings,
    fits: Object.fromEntries(fits.map((f) => [f.job, f])),
    skills: new Set([...review.skills.filter((s) => s.keep).map((s) => s.name), ...review.add_skills.map((s) => s.name)]),
    dashboard,
  }
}

const jobUrl = (job: string) => `/v2/candidate/jobs/${encodeURIComponent(job)}`
const at = (l: Listing | null, job: string) => (l ? `${l.title} at ${l.company}` : job)

interface News {
  kind: FeedKind
  text: string
  when: string
  to: string
}

/**
 * What happened on the candidate's jobs, newest first, from what the API records:
 * connecting, reveals, requests to apply, a good place in a ranking (never a number,
 * and only when it's good), and jobs filled.
 */
function news(connections: Connection[], invitations: Invitation[], fits: Record<string, Fit>): News[] {
  const found: News[] = []
  for (const c of connections) {
    const what = at(c.listing, c.job)
    const company = c.listing?.company ?? 'The employer'
    const title = c.listing?.title ?? c.job
    const to = jobUrl(c.job)
    found.push({ kind: 'job', text: `You connected to ${what}`, when: c.connected_at, to })
    if (c.progress?.revealed_at) found.push({ kind: 'stage', text: `${company} revealed you for ${title}`, when: c.progress.revealed_at, to })
    if (c.progress?.requested_at) found.push({ kind: 'stage', text: `${company} asked you to apply for ${title}`, when: c.progress.requested_at, to })
    if (c.progress?.answer === 'applied' && c.progress.answered_at) found.push({ kind: 'stage', text: `You applied to ${what}`, when: c.progress.answered_at, to })
    const place = fits[c.job]?.place
    const cheer = place ? rankCheer(place.rank, place.of) : null
    if (place && cheer) found.push({ kind: 'rank', text: `${cheer} for ${what}!`, when: place.ranked_at, to })
    if (c.filled_at) found.push({ kind: 'filled', text: c.hired ? `You got the job: ${what}!` : `${what} has been filled`, when: c.filled_at, to })
  }
  for (const i of invitations) {
    if (i.invited_at)
      found.push({ kind: 'stage', text: `${i.listing?.company ?? 'An employer'} found you and invites you to ${i.listing?.title ?? i.job}`, when: i.invited_at, to: jobUrl(i.job) })
  }
  return found.sort((a, b) => b.when.localeCompare(a.when))
}

/**
 * Home: what needs the candidate now, what happened on their jobs, new jobs that fit,
 * and how to improve their chances. Ranks are never numbers here; a good place shows
 * as news, and the Jobs pages show it on the job.
 */
export function Home() {
  const name = useAccount('candidate')!
  const data = useResource(() => load(name), name)
  const [connected, setConnected] = useState<Set<string> | null>(null)
  const [pending, setPending] = useState<string | null>(null)
  const { busy, error, run } = useAction()

  const [today] = useState(() => new Date().toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' }))
  const header = <PageHeader eyebrow={today} title={`Hi ${name}`} description="Here's what's happening with your jobs." />

  if (data.error || !data.data)
    return (
      <div className="space-y-10">
        {header}
        {data.error ? <p role="alert" className="text-destructive">{describeError(data.error)}</p> : <LoadingStep />}
      </div>
    )

  const { candidate, connections, invitations, listings, fits, skills, dashboard } = data.data
  const mine = connected ?? new Set(connections.map((c) => c.job))
  const open = connections.filter((c) => !c.filled_at)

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
  const answerInvitation = (job: string, yes: boolean) =>
    run(async () => {
      if (yes) await api.connect(name, job)
      else await api.declineInvitation(name, job)
      setConnected(null)
      await data.reload()
    })
  // The demo has no employers at work: this does what they would, for real, with the
  // free baseline scorer. Every job connected to is ranked; the best placed reveals
  // the candidate and asks them to apply, the next reveals them.
  const playEmployers = () =>
    run(async () => {
      for (const c of open) await api.match(c.job, 'baseline')
      const [profile, placed] = await Promise.all([api.profile(name), api.fits(name)])
      const share = (f: Fit) => f.place!.rank / f.place!.of
      const best = placed.filter((f) => f.place && open.some((c) => c.job === f.job)).sort((a, b) => share(a) - share(b))
      if (best[0]) {
        await api.reveal(best[0].job, profile.id)
        await api.requestApplication(best[0].job, profile.id)
      }
      if (best[1]) await api.reveal(best[1].job, profile.id)
      setConnected(null)
      await data.reload()
    })

  /* Your turn: asked to apply, invited, or messages waiting. */
  const asked = open.filter((c) => c.stage === 'requested' && !c.progress?.answer)
  const invited = invitations.filter((i) => !i.answer && i.invited_at && !i.filled_at)
  const unread = connections.filter((c) => c.unread_messages > 0)
  const turns = asked.length + invited.length + unread.length

  const counts = [
    { label: 'Connected', n: open.length },
    { label: 'Revealed', n: open.filter((c) => c.progress?.revealed_at).length },
    { label: 'Asked to apply', n: open.filter((c) => c.progress?.requested_at).length },
    { label: 'Applied', n: open.filter((c) => c.progress?.answer === 'applied').length },
  ]
  const latest = news(connections, invitations, fits).slice(0, NEWS)
  // Jobs that fit and that the candidate hadn't connected to when the page loaded;
  // one connected here stays, marked connected, until the next visit.
  const before = new Set(connections.map((c) => c.job))
  const fresh = listings.filter((l) => !l.filled_at && !before.has(l.name) && !fits[l.name]?.missed.length).slice(0, NEW_JOBS)
  const unrated = dashboard.skills - dashboard.rated

  return (
    <div className="space-y-10">
      {header}

      {candidate.demo && open.length > 0 && (
        <DemoBanner action={<DemoButton onClick={playEmployers} disabled={busy}>Play the employers</DemoButton>}>
          No real employers yet: rank the jobs you're connected to, and have the best placed reveal you and ask you to
          apply.
        </DemoBanner>
      )}
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}

      {turns > 0 && (
        <Section title="Your turn" description="Employers waiting to hear from you.">
          <ul className="space-y-2">
            {asked.map((c) => (
              <TurnRow key={`a-${c.job}`} company={c.listing?.company ?? c.job} title={`${c.listing?.company ?? 'The employer'} asked you to apply`} detail={c.listing?.title ?? c.job}>
                <Button asChild>
                  <Link to={jobUrl(c.job)}>
                    Apply <ArrowRight aria-hidden />
                  </Link>
                </Button>
              </TurnRow>
            ))}
            {invited.map((i) => (
              <TurnRow key={`i-${i.job}`} company={i.listing?.company ?? i.job} title={`${i.listing?.company ?? 'An employer'} found you and invites you`} detail={i.listing?.title ?? i.job}>
                <Button variant="ghost" onClick={() => answerInvitation(i.job, false)} disabled={busy}>
                  Not for me
                </Button>
                <Button onClick={() => answerInvitation(i.job, true)} disabled={busy}>
                  Connect
                </Button>
              </TurnRow>
            ))}
            {unread.map((c) => (
              <TurnRow
                key={`m-${c.job}`}
                company={c.listing?.company ?? c.job}
                title={`${c.unread_messages} new ${c.unread_messages === 1 ? 'message' : 'messages'} from ${c.listing?.company ?? 'the employer'}`}
                detail={c.listing?.title ?? c.job}
              >
                <Button asChild variant="outline">
                  <Link to={jobUrl(c.job)}>
                    <MessageSquare aria-hidden /> Read
                  </Link>
                </Button>
              </TurnRow>
            ))}
          </ul>
        </Section>
      )}

      <div className="grid gap-10 lg:grid-cols-[3fr_2fr]">
        <Section title="What's new">
          {latest.length === 0 ? (
            <EmptyState icon={Sparkles} title="Nothing new yet">
              We'll show it here when an employer ranks or reveals you.
            </EmptyState>
          ) : (
            <Panel className="p-2">
              {latest.map((n) => (
                <FeedItem key={`${n.kind}-${n.text}`} kind={n.kind} text={n.text} when={ago(n.when)} to={n.to} />
              ))}
            </Panel>
          )}
        </Section>

        <div className="space-y-10">
          <Section title="Your jobs" link={{ to: '/v2/candidate/jobs', label: 'All your jobs' }}>
            <ol className="grid grid-cols-2 gap-2" aria-label="Your jobs by stage">
              {counts.map((c) => (
                <li key={c.label} className="rounded-lg border bg-card p-3">
                  <div className="font-heading text-2xl font-semibold tabular-nums">{c.n}</div>
                  <div className="text-xs text-muted-foreground">{c.label}</div>
                </li>
              ))}
            </ol>
          </Section>

          {(unrated > 0 || dashboard.in_demand.length > 0) && (
            <Section title="Improve your chances" link={{ to: '/v2/candidate/profile', label: 'Your profile' }}>
              <ul className="space-y-2">
                {unrated > 0 && (
                  <li className="flex items-start gap-3 rounded-xl border bg-card p-4">
                    <Gauge className="mt-0.5 size-5 shrink-0 text-accent-foreground" aria-hidden />
                    <span className="text-sm">
                      <span className="block font-medium">
                        Rate {unrated} more {unrated === 1 ? 'skill' : 'skills'}
                      </span>
                      <span className="text-muted-foreground">Jobs rank you on your own levels; a skill without one counts for little.</span>
                    </span>
                  </li>
                )}
                {dashboard.in_demand.length > 0 && (
                  <li className="flex items-start gap-3 rounded-xl border bg-card p-4">
                    <Search className="mt-0.5 size-5 shrink-0 text-accent-foreground" aria-hidden />
                    <span className="min-w-0 text-sm">
                      <span className="block font-medium">Skills jobs ask for that you don't list</span>
                      <span className="text-muted-foreground">Add any you have.</span>
                      <span className="mt-2 flex flex-wrap gap-1.5">
                        {dashboard.in_demand.slice(0, 6).map((s) => (
                          <span key={s} className="inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-xs">
                            <CategoryDot category={dashboard.skill_categories[s] ?? null} />
                            {s}
                          </span>
                        ))}
                      </span>
                    </span>
                  </li>
                )}
              </ul>
            </Section>
          )}
        </div>
      </div>

      {fresh.length > 0 && (
        <Section title="New jobs that fit" description="Connect in one click: that's your application." link={{ to: '/v2/candidate/jobs?tab=find', label: 'Find more' }}>
          <ul className="space-y-3" aria-label="New jobs that fit">
            {fresh.map((l) => (
              <ListingCard
                key={l.name}
                listing={l}
                fit={fits[l.name]}
                skills={skills}
                connected={mine.has(l.name)}
                pending={pending === l.name}
                disabled={busy}
                onToggle={() => toggle(l.name)}
              />
            ))}
          </ul>
        </Section>
      )}

      <QuestionsCard name={name} />
    </div>
  )
}

/** One thing waiting for the candidate: who, what, and what to do. */
function TurnRow({ company, title, detail, children }: { company: string; title: string; detail: string; children: ReactNode }) {
  return (
    <li className="flex flex-wrap items-center gap-4 rounded-xl border border-ring/40 bg-card p-4">
      <CompanyMark name={company} />
      <div className="min-w-0 flex-1">
        <div className="font-medium">{title}</div>
        <div className="text-sm text-muted-foreground">{detail}</div>
      </div>
      <div className="flex gap-2">{children}</div>
    </li>
  )
}
