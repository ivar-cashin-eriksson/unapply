import { ArrowRight, Gauge, MessageSquare, Plus, Search, Sparkles } from 'lucide-react'
import { useEffect, useState, type ReactNode } from 'react'
import { Link } from 'react-router'

import { Button } from '@/components/ui/button'
import { useAccount } from '@/lib/account'
import { api, describeError } from '@/lib/api'
import type { CandidateSummary, Connection, Dashboard, Fit, Invitation, Listing, ReviewForm, SkillLevel } from '@/lib/types'
import { useResource } from '@/lib/useResource'
import { QuestionsCard } from '@/v2/candidate/Questions'
import { LoadingStep } from '@/v2/candidate/steps'
import { useAction } from '@/v2/candidate/useAction'
import { FeedItem } from '@/v2/components/activity'
import { CompanyMark } from '@/v2/components/brand'
import { LevelMeter } from '@/v2/components/level'
import { EmptyState, PageHeader, Panel, Section } from '@/v2/components/layout'
import { DemoBanner, DemoButton } from '@/v2/components/later'
import { Celebration, ListingCard, StageTrack } from '@/v2/components/listing'
import { SkillChip } from '@/v2/components/review'
import type { FeedKind } from '@/v2/dummy'
import { ago, closingSoon, rankCheer, stepOf } from '@/v2/listing'

/** How many lines "What's new" shows, jobs "Your jobs" lists, and new jobs. */
const NEWS = 6
const JOBS = 5
const NEW_JOBS = 3

interface HomeData {
  candidate: CandidateSummary
  connections: Connection[]
  invitations: Invitation[]
  listings: Listing[]
  fits: Record<string, Fit>
  review: ReviewForm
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
  return { candidate, connections, invitations, listings: board.listings, fits: Object.fromEntries(fits.map((f) => [f.job, f])), review, dashboard }
}

/* What the browser remembers per candidate: the last visit, jobs passed on, milestones celebrated. */
const KEY = { visit: 'visit', dismissed: 'dismissed', celebrated: 'celebrated' } as const
const storageKey = (name: string, what: keyof typeof KEY) => `unapply.v2.home.${KEY[what]}.${name}`
function readSet(name: string, what: 'dismissed' | 'celebrated'): Set<string> {
  try {
    return new Set(JSON.parse(localStorage.getItem(storageKey(name, what)) ?? '[]') as string[])
  } catch {
    return new Set()
  }
}
const writeSet = (name: string, what: 'dismissed' | 'celebrated', set: Set<string>) =>
  localStorage.setItem(storageKey(name, what), JSON.stringify([...set]))

const jobUrl = (job: string) => `/v2/candidate/jobs/${encodeURIComponent(job)}`
const at = (l: Listing | null, job: string) => (l ? `${l.title} at ${l.company}` : job)
const companyOf = (c: { listing: Listing | null }, fallback = 'The employer') => c.listing?.company ?? fallback

interface News {
  kind: FeedKind
  text: string
  when: string
  to: string
}

/**
 * What happened on the candidate's jobs, newest first: connecting, reveals, a request
 * to apply once answered, a good place in a ranking (never a number), jobs filled.
 * What waits for the candidate is in "Your turn" instead, not here as well.
 */
function news(connections: Connection[], invitations: Invitation[], fits: Record<string, Fit>): News[] {
  const found: News[] = []
  for (const c of connections) {
    const what = at(c.listing, c.job)
    const title = c.listing?.title ?? c.job
    const to = jobUrl(c.job)
    found.push({ kind: 'job', text: `You connected to ${what}`, when: c.connected_at, to })
    if (c.progress?.revealed_at) found.push({ kind: 'stage', text: `${companyOf(c)} revealed you for ${title}`, when: c.progress.revealed_at, to })
    if (c.progress?.requested_at && c.progress.answer) found.push({ kind: 'stage', text: `${companyOf(c)} asked you to apply for ${title}`, when: c.progress.requested_at, to })
    if (c.progress?.answer === 'applied' && c.progress.answered_at) found.push({ kind: 'stage', text: `You applied to ${what}`, when: c.progress.answered_at, to })
    const place = fits[c.job]?.place
    const cheer = place ? rankCheer(place.rank, place.of) : null
    if (place && cheer) found.push({ kind: 'rank', text: `${cheer} for ${what}!`, when: place.ranked_at, to })
    if (c.filled_at) found.push({ kind: 'filled', text: c.hired ? `You got the job: ${what}!` : `${what} has been filled`, when: c.filled_at, to })
  }
  for (const i of invitations) {
    if (i.invited_at && i.answer) found.push({ kind: 'stage', text: `${companyOf(i, 'An employer')} invited you to ${i.listing?.title ?? i.job}`, when: i.invited_at, to: jobUrl(i.job) })
  }
  return found.sort((a, b) => b.when.localeCompare(a.when))
}

interface Milestone {
  id: string
  title: string
  text: string
}

/** Milestones worth a banner, most important first: a job won, revealed, a top place. */
function milestones(connections: Connection[], fits: Record<string, Fit>): Milestone[] {
  const found: Milestone[] = []
  for (const c of connections.filter((c) => c.hired)) found.push({ id: `hired-${c.job}`, title: 'You got the job!', text: `${at(c.listing, c.job)}. Congratulations.` })
  // Being asked to apply is in the headline and "Your turn" already; the reveal before it is the moment.
  for (const c of connections.filter((c) => c.progress?.revealed_at && !c.filled_at))
    found.push({ id: `revealed-${c.job}`, title: `${companyOf(c)} revealed you!`, text: `Out of everyone connected to ${c.listing?.title ?? c.job}, they want to know who you are.` })
  for (const c of connections.filter((c) => !c.filled_at)) {
    const place = fits[c.job]?.place
    const cheer = place ? rankCheer(place.rank, place.of) : null
    if (cheer) found.push({ id: `rank-${c.job}-${cheer}`, title: `${cheer}!`, text: `For ${at(c.listing, c.job)}.` })
  }
  return found
}

/** The page's opening line: the most important thing, or how things stand. */
function summary(asked: Connection[], invited: Invitation[], connections: Connection[], fits: Record<string, Fit>): string {
  const won = connections.find((c) => c.hired)
  if (won) return `You got the job at ${companyOf(won)}. Congratulations!`
  const parts: string[] = []
  if (asked[0]) parts.push(`${companyOf(asked[0])} wants you to apply${asked.length > 1 ? `, and ${asked.length - 1} more` : ''}`)
  if (invited[0]) parts.push(`${companyOf(invited[0], 'An employer')} invites you to connect`)
  const top = connections
    .filter((c) => !c.filled_at)
    .map((c) => ({ c, place: fits[c.job]?.place }))
    .filter(({ place }) => place && rankCheer(place.rank, place.of))
    .sort((a, b) => a.place!.rank / a.place!.of - b.place!.rank / b.place!.of)[0]
  if (top) {
    const cheer = rankCheer(top.place!.rank, top.place!.of)!.replace("You're", parts.length ? "you're" : "You're")
    parts.push(`${cheer} ${asked[0]?.job === top.c.job ? 'there' : `at ${companyOf(top.c)}`}`)
  }
  if (parts.length) return parts.join(', and ').replace(/^./, (c) => c.toUpperCase()) + '.'
  const open = connections.filter((c) => !c.filled_at).length
  return open
    ? `All quiet for now. ${open} ${open === 1 ? 'employer has' : 'employers have'} your profile.`
    : 'Connect to a job that fits to get started.'
}

/**
 * Home: what needs the candidate now, what happened, where each job stands, a skill
 * to rate, new jobs that fit and questions. A rank is never a number here: a good
 * place is news, and the Jobs pages show it on the job.
 */
export function Home() {
  const name = useAccount('candidate')!
  const data = useResource(() => load(name), name)
  const [connected, setConnected] = useState<Set<string> | null>(null)
  const [form, setForm] = useState<ReviewForm | null>(null)
  const [pending, setPending] = useState<string | null>(null)
  const { busy, error, run } = useAction()
  const [now] = useState(() => new Date())
  // The visit before this one, to mark jobs posted since; this visit is remembered for the next.
  const [lastVisit] = useState(() => localStorage.getItem(storageKey(name, 'visit')))
  useEffect(() => localStorage.setItem(storageKey(name, 'visit'), now.toISOString()), [name, now])
  const [dismissed, setDismissed] = useState(() => readSet(name, 'dismissed'))
  const [celebrated, setCelebrated] = useState(() => readSet(name, 'celebrated'))
  const [added, setAdded] = useState<string[]>([])

  const today = now.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' })
  if (data.error || !data.data)
    return (
      <div className="space-y-10">
        <PageHeader eyebrow={today} title={`Hi ${name}`} description="Here's what's happening with your jobs." />
        {data.error ? <p role="alert" className="text-destructive">{describeError(data.error)}</p> : <LoadingStep />}
      </div>
    )

  const { candidate, connections, invitations, listings, fits, dashboard } = data.data
  const review = form ?? data.data.review
  const mine = connected ?? new Set(connections.map((c) => c.job))
  const open = connections.filter((c) => !c.filled_at)
  const jobs = open.map((c) => c.listing).filter((l) => l !== null)

  /* Changes. */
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
      } finally {
        setPending(null)
      }
    })
  const dismiss = (job: string) => {
    const next = new Set(dismissed).add(job)
    setDismissed(next)
    writeSet(name, 'dismissed', next)
  }
  const celebrate = (id: string) => {
    const next = new Set(celebrated).add(id)
    setCelebrated(next)
    writeSet(name, 'celebrated', next)
  }
  const answerInvitation = (job: string, yes: boolean) =>
    run(async () => {
      if (yes) await api.connect(name, job)
      else await api.declineInvitation(name, job)
      setConnected(null)
      await data.reload()
    })
  /** Save a change to the profile (the review form, approved again), then read it back. */
  const saveProfile = (changed: ReviewForm) =>
    run(async () => {
      setForm(changed)
      await api.saveReview(name, { ...changed, approve: true })
      setForm(await api.review(name))
    })
  const rate = (skill: string, level: SkillLevel) =>
    saveProfile({
      ...review,
      skills: review.skills.map((s) => (s.name === skill ? { ...s, level } : s)),
      add_skills: review.add_skills.map((s) => (s.name === skill ? { ...s, level } : s)),
    })
  const addSkill = (skill: string) => {
    setAdded([...added, skill])
    return saveProfile({ ...review, add_skills: [...review.add_skills, { name: skill, level: null, note: 'Added from Home.' }] })
  }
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

  /* What the page shows. */
  const asked = open.filter((c) => c.stage === 'requested' && !c.progress?.answer)
  const invited = invitations.filter((i) => !i.answer && i.invited_at && !i.filled_at)
  const unread = connections.filter((c) => c.unread_messages > 0)
  const latest = news(connections, invitations, fits).slice(0, NEWS)
  const milestone = milestones(connections, fits).find((m) => !celebrated.has(m.id))
  const revealedAny = connections.some((c) => c.progress?.revealed_at)

  // Your jobs: furthest along first, then newest.
  const byStage = [...open].sort((a, b) => stepOf(b.progress).step - stepOf(a.progress).step || b.connected_at.localeCompare(a.connected_at))

  // A skill to rate: the one the candidate's jobs ask for most, then the board.
  const named = (skill: string, among: Listing[]) => among.filter((l) => l.skills.includes(skill)).length
  const unrated = [...review.skills.filter((s) => s.keep && !s.level).map((s) => s.name), ...review.add_skills.filter((s) => !s.level).map((s) => s.name)].sort(
    (a, b) => named(b, jobs) - named(a, jobs) || named(b, listings) - named(a, listings) || a.localeCompare(b),
  )
  const listed = new Set([...review.skills.map((s) => s.name), ...review.add_skills.map((s) => s.name)])
  // Skills added here stay in their card, to rate right there, until the next visit.
  const wanted = dashboard.in_demand.filter((s) => !listed.has(s) || added.includes(s)).sort((a, b) => named(b, jobs) - named(a, jobs)).slice(0, 5)
  const queue = unrated.filter((s) => !added.includes(s))
  const levelOf = (skill: string) => (review.skills.find((s) => s.name === skill) ?? review.add_skills.find((s) => s.name === skill))?.level ?? null
  const categoryOf = (skill: string) => review.skills.find((s) => s.name === skill)?.category ?? dashboard.skill_categories[skill] ?? null

  // New jobs that fit: not connected to on arrival, not passed on, posted since the last visit first.
  const before = new Set(connections.map((c) => c.job))
  const isNew = (l: Listing) => lastVisit !== null && l.posted_at > lastVisit
  const fresh = listings
    .filter((l) => !l.filled_at && !before.has(l.name) && !dismissed.has(l.name) && !fits[l.name]?.missed.length)
    .sort((a, b) => Number(isNew(b)) - Number(isNew(a)))
    .slice(0, NEW_JOBS)

  return (
    <div className="space-y-10">
      <PageHeader eyebrow={today} title={`Hi ${name}`} description={summary(asked, invited, connections, fits)} />

      {milestone && (
        <Celebration title={milestone.title} onDismiss={() => celebrate(milestone.id)}>
          {milestone.text}
        </Celebration>
      )}

      {candidate.demo && open.length > 0 && !revealedAny && (
        <DemoBanner action={<DemoButton onClick={playEmployers} disabled={busy}>Play the employers</DemoButton>}>
          No real employers yet: rank the jobs you're connected to, and have the best placed reveal you and ask you to apply.
        </DemoBanner>
      )}
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}

      {asked.length + invited.length + unread.length > 0 && (
        <Section title="Your turn" description="Employers waiting to hear from you.">
          <ul className="space-y-2">
            {asked.map((c) => (
              <TurnRow key={`a-${c.job}`} company={companyOf(c)} title={`${companyOf(c)} asked you to apply`} detail={c.listing?.title ?? c.job}>
                <Button asChild>
                  <Link to={jobUrl(c.job)}>
                    Apply <ArrowRight aria-hidden />
                  </Link>
                </Button>
              </TurnRow>
            ))}
            {invited.map((i) => (
              <TurnRow key={`i-${i.job}`} company={companyOf(i, i.job)} title={`${companyOf(i, 'An employer')} found you and invites you`} detail={i.listing?.title ?? i.job}>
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
                company={companyOf(c)}
                title={`${c.unread_messages} new ${c.unread_messages === 1 ? 'message' : 'messages'} from ${companyOf(c, 'the employer')}`}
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
        <div className="space-y-10">
          <Section title="Your jobs" link={{ to: '/v2/candidate/jobs', label: 'All your jobs' }}>
            {byStage.length === 0 ? (
              <EmptyState icon={Search} title="No jobs yet">
                Connect to a job below: that's your application.
              </EmptyState>
            ) : (
              <Panel className="divide-y p-0">
                <ul aria-label="Your jobs">
                  {byStage.slice(0, JOBS).map((c) => (
                    <li key={c.job} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3">
                      <CompanyMark name={companyOf(c, c.job)} size="sm" />
                      <Link to={jobUrl(c.job)} className="min-w-0 flex-1 outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/50">
                        <span className="block truncate text-sm font-medium">{c.listing?.title ?? c.job}</span>
                        <span className="block truncate text-xs text-muted-foreground">{companyOf(c, '')}</span>
                      </Link>
                      <StageTrack progress={c.progress} label={at(c.listing, c.job)} />
                    </li>
                  ))}
                </ul>
                {byStage.length > JOBS && <p className="px-4 py-2 text-sm text-muted-foreground">And {byStage.length - JOBS} more.</p>}
              </Panel>
            )}
          </Section>

          <Section title="What's new">
            {latest.length === 0 ? (
              <EmptyState icon={Sparkles} title="Nothing new yet">
                We'll show it here when an employer ranks or reveals you.
              </EmptyState>
            ) : (
              <Panel className="p-2">
                {latest.map((n) => (
                  <FeedItem key={`${n.kind}-${n.text}`} kind={n.kind} text={n.text} when={ago(n.when, now)} to={n.to} />
                ))}
              </Panel>
            )}
          </Section>
        </div>

        {(unrated.length > 0 || wanted.length > 0) && (
          <Section title="Improve your chances" link={{ to: '/v2/candidate/profile', label: 'Your profile' }}>
            <ul className="space-y-2">
              {queue[0] && (
                <li className="space-y-3 rounded-xl border bg-card p-4">
                  <div className="flex items-start gap-3">
                    <Gauge className="mt-0.5 size-5 shrink-0 text-accent-foreground" aria-hidden />
                    <span className="text-sm">
                      <span className="flex flex-wrap items-center gap-1.5 font-medium">
                        How good are you at{" "}
                        <span className="whitespace-nowrap">
                          <SkillChip name={queue[0]} category={categoryOf(queue[0])} />?
                        </span>
                      </span>
                      <span className="mt-1 block text-muted-foreground">
                        {named(queue[0], jobs) > 0
                          ? `${named(queue[0], jobs)} of your jobs ask for it. Jobs rank you on your own levels.`
                          : 'Jobs rank you on your own levels; a skill without one counts for little.'}
                      </span>
                    </span>
                  </div>
                  <LevelMeter key={queue[0]} self={null} label={queue[0]} onChange={(level) => rate(queue[0], level)} />
                  <p className="text-xs text-muted-foreground">
                    {queue.length > 1 ? `${queue.length - 1} more to rate. ` : ''}
                    <Link to="/v2/candidate/profile" className="font-medium text-foreground underline">
                      Rate them all on your profile
                    </Link>
                  </p>
                </li>
              )}
              {wanted.length > 0 && (
                <li className="flex items-start gap-3 rounded-xl border bg-card p-4">
                  <Search className="mt-0.5 size-5 shrink-0 text-accent-foreground" aria-hidden />
                  <span className="min-w-0 flex-1 text-sm">
                    <span className="block font-medium">Skills jobs ask for that you don't list</span>
                    <span className="text-muted-foreground">Add the ones you have, and say how good you are.</span>
                    <ul className="mt-2 space-y-1.5" aria-label="Skills jobs ask for that you don't list">
                      {wanted.map((s) => (
                        <li key={s} className="flex min-h-7 flex-wrap items-center gap-2">
                          <SkillChip name={s} category={categoryOf(s)} />
                          {added.includes(s) ? (
                            <>
                              <span className="flex-1 text-xs text-muted-foreground">{levelOf(s) ? 'Added' : 'Added: rate it'}</span>
                              <LevelMeter size="compact" self={levelOf(s)} label={s} onChange={(level) => rate(s, level)} />
                            </>
                          ) : (
                            <>
                              <span className="flex-1 text-xs text-muted-foreground">{named(s, jobs) > 0 && `${named(s, jobs)} of your jobs`}</span>
                              <Button variant="outline" size="xs" onClick={() => addSkill(s)} disabled={busy} aria-label={`I have ${s}`}>
                                <Plus aria-hidden /> I have this
                              </Button>
                            </>
                          )}
                        </li>
                      ))}
                    </ul>
                  </span>
                </li>
              )}
            </ul>
          </Section>
        )}
      </div>

      {fresh.length > 0 && (
        <Section title="New jobs that fit" description="Connect in one click: that's your application." link={{ to: '/v2/candidate/jobs?tab=find', label: 'Find more' }}>
          <ul className="space-y-3" aria-label="New jobs that fit">
            {fresh.map((l) => (
              <ListingCard
                key={l.name}
                listing={l}
                fit={fits[l.name]}
                skills={listed}
                connected={mine.has(l.name)}
                pending={pending === l.name}
                disabled={busy}
                onToggle={() => toggle(l.name)}
                isNew={isNew(l)}
                closesIn={closingSoon(l.closes_on, fits[l.name]?.band, mine.has(l.name), now)}
                onDismiss={() => dismiss(l.name)}
              />
            ))}
          </ul>
        </Section>
      )}

      <QuestionsCard
        name={name}
        jobs={jobs}
        fitting={listings.filter((l) => !l.filled_at && !mine.has(l.name) && (fits[l.name]?.band === 'strong' || fits[l.name]?.band === 'good'))}
      />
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
