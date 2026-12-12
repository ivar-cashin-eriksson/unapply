import {
  ArrowLeft,
  Check,
  Clock,
  Compass,
  Download,
  FileText,
  LoaderCircle,
  Mail,
  MapPin,
  MessagesSquare,
  Paperclip,
  Plus,
  Send,
  Sparkles,
  TriangleAlert,
  Undo2,
  X,
} from 'lucide-react'
import { useId, useState, type ReactNode } from 'react'
import { Link, useParams } from 'react-router'

import { AdText } from '@/components/AdText'
import { Button, buttonVariants } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { useAccount } from '@/lib/account'
import { api, describeError } from '@/lib/api'
import { seniorityLabel } from '@/lib/format'
import type { Connection, Fit, Invitation, Listing, PrepQuestion, ReviewForm } from '@/lib/types'
import { useResource } from '@/lib/useResource'
import { cn } from '@/lib/utils'
import { LoadingStep } from '@/v2/candidate/steps'
import { useAction } from '@/v2/candidate/useAction'
import { MessageThread } from '@/v2/components/activity'
import { CompanyMark } from '@/v2/components/brand'
import { FitPill } from '@/v2/components/journey'
import { EmptyState, Panel, Section } from '@/v2/components/layout'
import { ConnectionTrack, JobPill, RankCheer } from '@/v2/components/listing'
import { SkillChip } from '@/v2/components/review'
import { closesLabel, daysUntil, placeLine, rankCheer } from '@/v2/listing'

interface JobData {
  listing: Listing
  fit: Fit
  connection: Connection | null
  invitation: Invitation | null
  review: ReviewForm
}

async function load(name: string, job: string): Promise<JobData> {
  const [listing, fit, connections, invitations, review] = await Promise.all([
    api.listing(job),
    api.fit(name, job),
    api.connections(name),
    api.invitations(name),
    api.review(name),
  ])
  return {
    listing,
    fit,
    connection: connections.find((c) => c.job === job) ?? null,
    // Once connected, the invitation has done its work: the connection says the rest.
    invitation: invitations.find((i) => i.job === job && i.answer !== 'connected') ?? null,
    review,
  }
}

const day = (iso: string) => new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })

/** One job: where the candidate stands, what to do now, the ad, the fit and the conversation. */
export function JobDetail() {
  const { id = '' } = useParams()
  // A fresh page per job, so one job's state never carries over to the next.
  return <JobView key={id} job={id} />
}

function JobView({ job }: { job: string }) {
  const name = useAccount('candidate')!
  const data = useResource(() => load(name, job), `${name}:${job}`)
  const [now] = useState(() => new Date())

  const back = (
    <Link to="/v2/candidate/jobs" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
      <ArrowLeft className="size-4" aria-hidden /> Jobs
    </Link>
  )
  if (data.error)
    return (
      <div className="space-y-8">
        {back}
        <EmptyState icon={Compass} title="We couldn't open that job">
          {describeError(data.error)}
        </EmptyState>
      </div>
    )
  if (!data.data)
    return (
      <div className="space-y-8">
        {back}
        <LoadingStep />
      </div>
    )

  const { listing: l, fit, connection: c, invitation, review } = data.data
  const cheer = c && !c.filled_at && fit.place ? rankCheer(fit.place.rank, fit.place.of) : null
  const left = l.closes_on && !l.filled_at ? daysUntil(l.closes_on, now) : null
  const revealed = Boolean(c?.progress?.revealed_at || invitation)
  const skills = new Set([...review.skills.filter((s) => s.keep).map((s) => s.name), ...review.add_skills.map((s) => s.name)])

  return (
    <div className="space-y-8">
      {back}

      <header className="flex flex-wrap items-start gap-5">
        <CompanyMark name={l.company} size="lg" />
        <div className="min-w-0 flex-1 space-y-2">
          <h1 className="text-3xl font-semibold tracking-tight">{l.title}</h1>
          <p className="flex flex-wrap items-center gap-x-1.5 gap-y-1 text-muted-foreground">
            {l.company} · <MapPin className="size-4" aria-hidden /> {[placeLine(l), seniorityLabel(l.seniority)].filter(Boolean).join(' · ')}
          </p>
          <div className="flex flex-wrap items-center gap-2">
            {fit.band && <FitPill band={fit.band} />}
            {cheer && <RankCheer>{cheer}</RankCheer>}
            {left !== null && left >= 0 && left <= 7 && (
              <JobPill tone="closing" icon={Clock}>
                {closesLabel(left)}
              </JobPill>
            )}
            {l.demo && <span className="text-xs text-muted-foreground">A demo job: the company is invented.</span>}
          </div>
        </div>
      </header>

      {c && (
        <Panel>
          <ConnectionTrack connection={c} />
        </Panel>
      )}

      <div className="grid gap-8 lg:grid-cols-[3fr_2fr]">
        <div className="min-w-0 space-y-8">
          <NextStep name={name} data={data.data} reload={data.reload} />
          <Section title="About the job">
            <Panel>
              <AdText text={l.ad} title={l.title} />
            </Panel>
          </Section>
        </div>

        <aside className="min-w-0 space-y-8" aria-label="About you and this job">
          {revealed && (
            <Section title={<span className="flex items-center gap-2"><MessagesSquare className="size-4 text-accent-foreground" aria-hidden /> Messages</span>}>
              <Panel>
                <MessageThread
                  them={l.company}
                  threadKey={`${name}:${job}`}
                  load={() => api.candidateThread(name, job)}
                  markRead={() => api.candidateRead(name, job)}
                  send={(text) => api.candidateSend(name, job, text)}
                />
              </Panel>
            </Section>
          )}
          <HowYouFit listing={l} fit={fit} connection={c} skills={skills} cheer={cheer} />
          <AtAGlance listing={l} />
          {c && !l.filled_at && <Prepare name={name} listing={l} />}
        </aside>
      </div>
    </div>
  )
}

/** The one thing to do now, or what happens next, for where the candidate stands. */
function NextStep({ name, data, reload }: { name: string; data: JobData; reload: () => Promise<void> }) {
  const { busy, error, run } = useAction()
  const { listing: l, fit, connection: c, invitation } = data
  const p = c?.progress
  const change = (fn: () => Promise<unknown>) =>
    run(async () => {
      await fn()
      await reload()
    })
  const failed = error && (
    <p role="alert" className="text-sm text-destructive">
      {error}
    </p>
  )

  if (c?.hired)
    return (
      <Step tone="win" title="You got the job!">
        {l.company} hired you{c.filled_at ? ` on ${day(c.filled_at)}` : ''}. Congratulations.
      </Step>
    )
  if (l.filled_at && !(p?.answer === 'applied'))
    return (
      <Step title="This job has been filled">
        {l.company} hired someone else{` on ${day(l.filled_at)}`}. It stays here, with what it asked for, so you can see what to work on.
      </Step>
    )
  if (p?.answer === 'applied') return <Applied name={name} connection={c!} company={l.company} filled={Boolean(l.filled_at)} />
  if (p?.answer === 'declined')
    return (
      <Step title="You declined">
        {l.company} asked you to apply{p.answered_at ? `, and you declined on ${day(p.answered_at)}` : ''}.
      </Step>
    )
  if (p?.requested_at) return <Apply name={name} connection={c!} company={l.company} reload={reload} />
  if (p?.revealed_at)
    return (
      <Step tone="good" title={`${l.company} revealed you`}>
        Out of everyone connected, they want to know who you are. They can write to you now, and may ask you to apply.
      </Step>
    )
  if (c)
    return (
      <Step
        title="You're connected"
        action={
          <Button variant="outline" onClick={() => change(() => api.withdraw(name, l.name))} disabled={busy}>
            <Undo2 aria-hidden /> Withdraw
          </Button>
        }
      >
        {l.company} ranks everyone connected by their profiles alone, without names. If they want to know who you are, they reveal you, and
        you'll see it here.
        {failed}
      </Step>
    )
  if (invitation && !invitation.answer)
    return (
      <Step
        tone="good"
        title={`${l.company} found you and invites you`}
        action={
          <>
            <Button variant="ghost" onClick={() => change(() => api.declineInvitation(name, l.name))} disabled={busy}>
              Not for me
            </Button>
            <Button onClick={() => change(() => api.connect(name, l.name))} disabled={busy}>
              <Plus aria-hidden /> Connect
            </Button>
          </>
        }
      >
        They saw your profile, without your name, and would like you to connect.
        {failed}
      </Step>
    )
  return (
    <Step
      title="Connect to apply"
      action={
        <Button onClick={() => change(() => api.connect(name, l.name))} disabled={busy}>
          {busy ? <LoaderCircle className="animate-spin" aria-hidden /> : <Plus aria-hidden />} Connect
        </Button>
      }
    >
      One click is your application. {l.company} ranks everyone connected by their profiles, without names; you write nothing until they ask.
      {fit.missed.length > 0 && (
        <span className="mt-2 flex items-start gap-2 text-sm text-destructive">
          <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
          You can still connect, but you'll rank after everyone who meets {fit.missed.map((m) => m.label.toLowerCase()).join(' and ')}.
        </span>
      )}
      {failed}
    </Step>
  )
}

/** A highlighted panel: what happens now, and the action, if any. */
function Step({ title, children, action, tone }: { title: string; children: ReactNode; action?: ReactNode; tone?: 'good' | 'win' }) {
  return (
    <Panel
      role="region"
      aria-label="What happens now"
      className={cn('space-y-3', tone === 'win' ? 'border-chart-3/50 bg-chart-3/10' : 'border-ring/40 bg-accent/30')}
    >
      <div>
        <div className="text-xs font-semibold tracking-wide text-accent-foreground uppercase">What happens now</div>
        <h2 className="mt-1 text-lg font-semibold">{title}</h2>
        <div className="mt-1 text-sm text-muted-foreground">{children}</div>
      </div>
      {action && <div className="flex flex-wrap gap-2">{action}</div>}
    </Panel>
  )
}

/** The employer asked the candidate to apply: a letter, files, a drafted CV, or decline. */
function Apply({ name, connection: c, company, reload }: { name: string; connection: Connection; company: string; reload: () => Promise<void> }) {
  const [letter, setLetter] = useState('')
  const [files, setFiles] = useState<File[]>([])
  // The drafted CV being edited, sent as CV.md; null while there is none.
  const [cv, setCv] = useState<string | null>(null)
  const [drafting, setDrafting] = useState<'plain' | 'tailored' | null>(null)
  const [draftError, setDraftError] = useState<string | null>(null)
  const { busy, error, run } = useAction()
  const letterId = useId()
  const filesId = useId()
  const cvId = useId()

  const attached = cv?.trim() ? [...files, new File([cv], 'CV.md', { type: 'text/markdown' })] : files
  const empty = !letter.trim() && attached.length === 0
  const draft = async (kind: 'plain' | 'tailored') => {
    setDrafting(kind)
    setDraftError(null)
    try {
      setCv((await api.cvDraft(name, c.job, kind === 'tailored')).markdown)
    } catch (e) {
      setDraftError(describeError(e))
    } finally {
      setDrafting(null)
    }
  }
  const answer = (choice: 'apply' | 'decline') =>
    run(async () => {
      if (choice === 'apply') await api.apply(name, c.job, letter, attached)
      else await api.decline(name, c.job)
      await reload()
    })

  return (
    <Panel role="region" aria-label="Asked to apply" className="space-y-5 border-ring bg-accent/30 ring-3 ring-ring/15">
      <div>
        <div className="flex items-center gap-2 text-xs font-semibold tracking-wide text-accent-foreground uppercase">
          <Mail className="size-3.5" aria-hidden /> Your turn
        </div>
        <h2 className="mt-1 text-lg font-semibold">{company} asks you to apply</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          They revealed you and would like your application{c.progress?.requested_at ? ` (asked on ${day(c.progress.requested_at)})` : ''}. Write
          a short letter, add files such as your CV, or both.
        </p>
      </div>
      <div className="space-y-1.5">
        <Label htmlFor={letterId}>Cover letter</Label>
        <Textarea id={letterId} value={letter} rows={6} placeholder={`Dear ${company}, …`} onChange={(e) => setLetter(e.target.value)} className="bg-card" />
      </div>
      <div className="space-y-1.5">
        <p className="text-sm font-medium">Files</p>
        <div className="flex flex-wrap items-center gap-2">
          {files.map((f) => (
            <span key={f.name} className="inline-flex items-center gap-1.5 rounded-full border bg-card py-0.5 pr-1 pl-3 text-xs font-medium">
              <FileText className="size-3.5 text-muted-foreground" aria-hidden /> {f.name}
              <Button variant="ghost" size="icon-xs" className="rounded-full" aria-label={`Remove ${f.name}`} onClick={() => setFiles(files.filter((x) => x !== f))}>
                <X aria-hidden />
              </Button>
            </span>
          ))}
          <label htmlFor={filesId} className={cn(buttonVariants({ variant: 'outline', size: 'sm' }), 'cursor-pointer has-[:focus-visible]:ring-3 has-[:focus-visible]:ring-ring/50')}>
            <Paperclip aria-hidden /> {files.length ? 'Add more' : 'Add files'}
            <input
              id={filesId}
              type="file"
              multiple
              accept=".pdf,.md,.txt,.docx,.odt,.rtf"
              className="sr-only"
              onChange={(e) => {
                const added = [...(e.target.files ?? [])].filter((f) => !files.some((x) => x.name === f.name))
                setFiles([...files, ...added])
                e.target.value = ''
              }}
            />
          </label>
        </div>
        <p className="text-xs text-muted-foreground">PDF, Word, Markdown or text; up to 5 files of 10 MB.</p>
      </div>
      <div className="space-y-2 rounded-xl border bg-card p-4">
        {cv === null ? (
          <>
            <p className="text-sm font-medium">No CV at hand?</p>
            <p className="text-xs text-muted-foreground">Draft one from your profile, then edit it here. "For this job" suits it to the ad.</p>
            <div className="flex flex-wrap gap-2">
              <Button variant="outline" size="sm" disabled={drafting !== null} onClick={() => draft('plain')}>
                {drafting === 'plain' ? <LoaderCircle className="animate-spin" aria-hidden /> : <FileText aria-hidden />}
                Draft a CV
              </Button>
              <Button variant="outline" size="sm" disabled={drafting !== null} onClick={() => draft('tailored')}>
                {drafting === 'tailored' ? <LoaderCircle className="animate-spin" aria-hidden /> : <Sparkles aria-hidden />}
                Draft one for this job
              </Button>
            </div>
            {draftError && (
              <p role="alert" className="text-xs text-destructive">
                {draftError}
              </p>
            )}
          </>
        ) : (
          <>
            <Label htmlFor={cvId}>Your CV draft</Label>
            <Textarea id={cvId} value={cv} rows={14} className="max-h-96 font-mono text-xs" onChange={(e) => setCv(e.target.value)} />
            <p className="text-xs text-muted-foreground">Check every line: it's your CV. It's sent as CV.md with your application, and not saved before.</p>
            <Button variant="ghost" size="sm" onClick={() => setCv(null)}>
              <X aria-hidden /> Discard the draft
            </Button>
          </>
        )}
      </div>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <Button onClick={() => answer('apply')} disabled={busy || empty}>
          {busy ? <LoaderCircle className="animate-spin" aria-hidden /> : <Send aria-hidden />} Send my application
        </Button>
        <Button variant="outline" onClick={() => answer('decline')} disabled={busy}>
          <X aria-hidden /> Decline
        </Button>
        {empty && <span className="text-sm text-muted-foreground">Write a letter or add a file first.</span>}
      </div>
    </Panel>
  )
}

/** What the candidate sent. */
function Applied({ name, connection: c, company, filled }: { name: string; connection: Connection; company: string; filled: boolean }) {
  const p = c.progress!
  return (
    <Step title="You applied">
      <span className="block">
        Sent to {company}
        {p.answered_at ? ` on ${day(p.answered_at)}` : ''}.{filled ? ` ${company} has filled the job since.` : ' They answer here, in the messages.'}
      </span>
      {p.letter && <span className="mt-3 line-clamp-6 block whitespace-pre-wrap text-foreground">{p.letter}</span>}
      {p.files.length > 0 && (
        <span className="mt-3 flex flex-wrap gap-2" aria-label="Files sent">
          {p.files.map((f) => (
            <a
              key={f.id}
              href={api.ownApplicationFileUrl(name, c.job, f.id)}
              download={f.name}
              className="inline-flex items-center gap-1.5 rounded-full border bg-card px-3 py-1 text-xs font-medium text-foreground hover:bg-muted"
            >
              <Download className="size-3.5" aria-hidden /> {f.name}
            </a>
          ))}
        </span>
      )}
    </Step>
  )
}

/** How well the candidate fits: the band, the skills the ad names, what they miss, their place. */
function HowYouFit({
  listing: l,
  fit,
  connection: c,
  skills,
  cheer,
}: {
  listing: Listing
  fit: Fit
  connection: Connection | null
  skills: Set<string>
  cheer: string | null
}) {
  const have = l.skills.filter((s) => skills.has(s))
  return (
    <Section title="How you fit" link={{ to: '/v2/candidate/profile', label: 'Your profile' }}>
      <Panel className="space-y-4 text-sm">
        <div className="flex flex-wrap items-center gap-2">
          {fit.band ? <FitPill band={fit.band} /> : <span className="text-muted-foreground">Your fit shows once you have a profile.</span>}
          <span className="text-muted-foreground">From your own levels, against what the job asks for.</span>
        </div>
        {l.skills.length > 0 && (
          <div className="space-y-2">
            <p className="font-medium">
              You have {have.length} of the {l.skills.length} skills it names
            </p>
            <ul className="flex flex-wrap gap-1.5" aria-label="Skills the job names">
              {l.skills.map((s) => (
                <li key={s} className={cn(!skills.has(s) && 'opacity-55')}>
                  <SkillChip name={s} category={l.skill_categories[s] ?? null}>
                    {skills.has(s) ? <Check className="mr-1.5 size-3.5 text-accent-foreground" aria-label="you have it" /> : <span className="sr-only">(not in your profile)</span>}
                  </SkillChip>
                </li>
              ))}
            </ul>
          </div>
        )}
        {fit.missed.length > 0 && (
          <div className="space-y-1">
            <p className="font-medium">What it asks for that you don't have or want</p>
            <ul className="space-y-1">
              {fit.missed.map((m) => (
                <li key={m.filter} className="flex items-start gap-2 text-destructive">
                  <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden /> {m.label}
                </li>
              ))}
            </ul>
          </div>
        )}
        <p className="text-muted-foreground">
          {!c
            ? 'Connect to be ranked among everyone connected.'
            : cheer
              ? `${cheer}, in the ranking of ${day(fit.place!.ranked_at)}.`
              : fit.place
                ? `Ranked on ${day(fit.place.ranked_at)}. We show your place when it's a good one.`
                : 'Not ranked yet: your place shows once the employer ranks everyone connected.'}
        </p>
      </Panel>
    </Section>
  )
}

/** The facts of the job, in a list. */
function AtAGlance({ listing: l }: { listing: Listing }) {
  const rows: [string, ReactNode][] = [
    ['Vacancies', l.vacancies === 1 ? 'One person' : `${l.vacancies} people`],
    ['Seniority', seniorityLabel(l.seniority)],
    ['Work permit', l.work_permits.length ? l.work_permits.join(', ') : 'None asked for'],
    ['Posted', day(l.posted_at)],
  ]
  if (l.closes_on) rows.push(['Closes', day(l.closes_on)])
  if (l.counts) rows.push(['Connected', l.counts.connected === 1 ? '1 person' : `${l.counts.connected} people`])
  return (
    <Section title="At a glance">
      <Panel>
        <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-2 text-sm">
          {rows.map(([k, v]) => (
            <div key={k} className="contents">
              <dt className="text-muted-foreground">{k}</dt>
              <dd>{v}</dd>
            </div>
          ))}
        </dl>
      </Panel>
    </Section>
  )
}

/** Getting ready for an interview: questions from the ad and the profile, and the employer's links. */
function Prepare({ name, listing: l }: { name: string; listing: Listing }) {
  const questions = useResource(() => api.prep(name, l.name), `${name}:${l.name}`)
  const [open, setOpen] = useState<number | null>(0)
  const links = l.links ?? []
  const list: PrepQuestion[] = questions.data ?? []
  if (!links.length && questions.data && !list.length) return null
  return (
    <Section title="Prepare for an interview" description="Questions you might be asked, from the ad and your own profile.">
      <Panel className="space-y-4 p-2">
        {questions.error ? (
          <p role="alert" className="px-2 text-sm text-destructive">
            {describeError(questions.error)}
          </p>
        ) : null}
        {!questions.data && !questions.error && <p className="px-2 py-1 text-sm text-muted-foreground">Preparing the questions…</p>}
        {list.length > 0 && (
          <ul className="divide-y" aria-label="Questions you might be asked">
            {list.map((q, i) => (
              <li key={q.question}>
                <button
                  type="button"
                  onClick={() => setOpen(open === i ? null : i)}
                  aria-expanded={open === i}
                  className="flex w-full items-start gap-3 rounded-lg px-2 py-2.5 text-left text-sm outline-none hover:bg-muted/50 focus-visible:ring-3 focus-visible:ring-ring/50"
                >
                  <span className="mt-0.5 grid size-6 shrink-0 place-items-center rounded-full bg-accent text-xs font-semibold text-accent-foreground">{i + 1}</span>
                  <span className="flex-1 font-medium">{q.question}</span>
                </button>
                {open === i && (
                  <div className="space-y-2 px-2 pb-3 pl-11 text-xs text-muted-foreground">
                    {q.skill && <SkillChip name={q.skill} category={l.skill_categories[q.skill] ?? null} />}
                    <p>{q.why}</p>
                    {q.experiences.length > 0 && <p>Draw on: {q.experiences.join('; ')}</p>}
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
        {links.length > 0 && (
          <div className="space-y-1.5 px-2 pb-2 text-sm">
            <p className="font-medium">Read about {l.company}</p>
            <ul className="space-y-1">
              {links.map((x) => (
                <li key={x.url}>
                  <a href={x.url} target="_blank" rel="noopener noreferrer" className="text-accent-foreground underline-offset-4 hover:underline">
                    {x.label}
                  </a>
                </li>
              ))}
            </ul>
          </div>
        )}
      </Panel>
    </Section>
  )
}
