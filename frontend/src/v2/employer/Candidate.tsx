import { ArrowLeft, ChevronLeft, ChevronRight, EyeOff, Mail, MessageCircleQuestion, Send, Undo2, X } from 'lucide-react'
import { useEffect, useState, type FormEvent } from 'react'
import { Link, useLocation, useParams } from 'react-router'

import { ErrorAlert, Loading } from '@/components/states'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { api } from '@/lib/api'
import { day } from '@/lib/format'
import { MAX_HISTORY, MAX_QUESTION_CHARS, type CandidateAnswer, type EmployerProgress, type JobSummary, type Shortlist } from '@/lib/types'
import { useResource } from '@/lib/useResource'
import { MessageThread } from '@/v2/components/activity'
import {
  AliasAvatar,
  ApplicationView,
  AskTurn,
  ContactLines,
  CriterionReason,
  FilterChecks,
  HiringSteps,
  RevealButton,
  RoleList,
  ScoreMeter,
} from '@/v2/components/hiring'
import { ACHIEVEMENT_KINDS, NOTE_KINDS } from '@/v2/components/kinds'
import { EmptyState, Panel, Section } from '@/v2/components/layout'
import { LevelMeter } from '@/v2/components/level'
import { DemoBanner } from '@/v2/components/later'
import { KindTile, SkillChip } from '@/v2/components/review'
import { candidatePage, jobPage, useEmployer } from '@/v2/employer/context'
import { jobTitle, nameOf } from '@/v2/hiring'
import { useAction } from '@/v2/useAction'

/** The job, and its shortlist: the candidate with their scores, and who comes before and after them. */
async function load(job: string): Promise<{ summary: JobSummary; shortlist: Shortlist }> {
  const [summary, shortlist] = await Promise.all([api.job(job), api.shortlist(job, 'baseline')])
  return { summary, shortlist }
}

/**
 * One candidate on a job, as the employer sees them: why they rank where they do,
 * criterion by criterion, and the next step. Anonymous until revealed; then their
 * name, contact details, quotes, roles, notes about themselves, messages and questions.
 */
export function EmployerCandidate() {
  const { job = '', id = '' } = useParams()
  const { refreshUnread } = useEmployer()
  const { hash } = useLocation()
  const data = useResource(() => load(job), job)
  const action = useAction()
  const loaded = !!data.data
  useEffect(() => {
    if (loaded && hash) document.getElementById(hash.slice(1))?.scrollIntoView({ block: 'start' })
  }, [loaded, hash, id])

  if (data.error) return <ErrorAlert error={data.error} title="Couldn't load the candidate" />
  if (!data.data) return <Loading />
  const { summary, shortlist: s } = data.data
  const title = jobTitle(summary)
  const back = (
    <Link to={jobPage(job)} className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
      <ArrowLeft className="size-4" aria-hidden /> Candidates for {title}
    </Link>
  )
  const c = s.candidates.find((x) => x.profile_id === id)
  const r = s.ranking.candidates.find((x) => x.profile_id === id)
  if (!c || !r)
    return (
      <div className="space-y-6">
        {back}
        <EmptyState icon={EyeOff} title="Not on this job's list">
          They may have withdrawn, or not been ranked on the current rubric yet.
        </EmptyState>
      </div>
    )

  const update = (progress: EmployerProgress) => {
    data.set({ summary, shortlist: { ...s, candidates: s.candidates.map((x) => (x.profile_id === id ? { ...x, progress } : x)) } })
  }
  const reveal = () =>
    action.run(async () => {
      await api.reveal(job, id)
      await data.reload()
    })
  const p = c.progress
  const revealed = p.revealed_at !== null
  const name = nameOf(c)
  const filled = !!summary.filled_at
  const left = s.reveal_quota - s.counts.revealed
  const order = s.candidates.filter((x) => !x.progress.declined_at)
  const at = order.findIndex((x) => x.profile_id === id)
  const prev = at > 0 ? order[at - 1] : null
  const next = at >= 0 && at < order.length - 1 ? order[at + 1] : null
  const quotes = new Map(c.evidence.map((e) => [e.id, e]))
  const fits = new Map((c.track_record ?? []).map((f) => [f.criterion_id, f]))
  const criteria = [...s.rubric.criteria].sort((a, b) => (a.kind === b.kind ? b.weight - a.weight : a.kind === 'must_have' ? -1 : 1))
  const scores = new Map(r.criterion_scores.map((x) => [x.criterion_id, x]))

  return (
    <div className="space-y-6">
      <nav className="flex flex-wrap items-center justify-between gap-3" aria-label="Candidates">
        {back}
        <div className="flex items-center gap-1">
          {prev && (
            <Button variant="ghost" size="sm" asChild>
              <Link to={candidatePage(job, prev.profile_id)} aria-label={`Previous: ${nameOf(prev)}`}>
                <ChevronLeft aria-hidden /> {nameOf(prev)}
              </Link>
            </Button>
          )}
          {next && (
            <Button variant="ghost" size="sm" asChild>
              <Link to={candidatePage(job, next.profile_id)} aria-label={`Next: ${nameOf(next)}`}>
                {nameOf(next)} <ChevronRight aria-hidden />
              </Link>
            </Button>
          )}
        </div>
      </nav>

      <Panel className="space-y-6">
        <div className="flex flex-wrap items-start gap-4">
          <AliasAvatar avatar={c.avatar} size="lg" />
          <div className="min-w-0 flex-1 space-y-1">
            <h1 className="text-3xl font-semibold tracking-tight">{name}</h1>
            <p className="text-muted-foreground">
              {revealed && <span>{c.alias} · </span>}
              {c.headline}
            </p>
          </div>
          <div className="w-full space-y-1 sm:w-56">
            <div className="flex items-baseline justify-between text-sm">
              <span className="text-muted-foreground">Score</span>
              <span className="font-mono text-muted-foreground tabular-nums">
                #{r.rank} of {s.ranking.candidates.length}
              </span>
            </div>
            <ScoreMeter value={r.total} label={`${name}: score`} />
            {!r.passed_hard_filters && <p className="text-xs text-destructive">Misses a requirement, so ranks after everyone who meets them all.</p>}
          </div>
        </div>
        <HiringSteps progress={p} hired={summary.hired.includes(id)} />
        {p.declined_at ? (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-muted px-4 py-3 text-sm">
            <span>You set them aside as not a fit on {day(p.declined_at)}. They aren't told.</span>
            {!filled && (
              <Button variant="outline" size="sm" disabled={action.busy} onClick={() => action.run(async () => update(await api.undoDeclineCandidate(job, id)))}>
                <Undo2 aria-hidden /> Undo
              </Button>
            )}
          </div>
        ) : (
          !filled && (
            <div className="flex flex-wrap items-center gap-3">
              {p.stage === 'connected' && <RevealButton name={c.alias} left={left} quota={s.reveal_quota} busy={action.busy} onReveal={reveal} size="default" />}
              {p.stage === 'revealed' && (
                <Button disabled={action.busy} onClick={() => action.run(async () => update(await api.requestApplication(job, id)))}>
                  <Mail aria-hidden /> Ask them to apply
                </Button>
              )}
              <span className="text-sm text-muted-foreground">
                {p.stage === 'connected' &&
                  (left > 0
                    ? `See who they are and message them. ${left} of ${s.reveal_quota} reveals left.`
                    : `All ${s.reveal_quota} reveals for this job are used.`)}
                {p.stage === 'revealed' && "They're asked for a letter and files, if they want the job."}
                {p.stage === 'requested' && `Asked to apply on ${day(p.requested_at!)}. Waiting for their answer.`}
                {p.stage === 'applied' && `Applied on ${day(p.answered_at!)}.`}
                {p.stage === 'declined' && `They declined to apply on ${day(p.answered_at!)}.`}
              </span>
              <Button
                variant="ghost"
                className="ml-auto"
                disabled={action.busy}
                onClick={() => action.run(async () => update(await api.declineCandidate(job, id)))}
                title="Set them aside. They aren't told, and you can undo it."
              >
                <X aria-hidden /> Not a fit
              </Button>
            </div>
          )
        )}
        {action.error && (
          <p role="alert" className="text-sm text-destructive">
            {action.error}
          </p>
        )}
      </Panel>

      <div className="grid grid-cols-1 gap-8 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="min-w-0 space-y-8">
          <Section title="Why they rank here" description={`Scored on your rubric, version ${s.rubric.version}: each criterion with its weight, and why.`}>
            <Panel className="py-1">
              <ul className="divide-y" aria-label="Criteria">
                {criteria.map((x) => (
                  <CriterionReason
                    key={x.id}
                    criterion={x}
                    category={x.skill ? (s.skill_categories[x.skill] ?? null) : null}
                    score={scores.get(x.id)}
                    quotes={quotes}
                    revealed={revealed}
                    fit={fits.get(x.id)}
                  />
                ))}
              </ul>
            </Panel>
          </Section>

          {c.skills.length > 0 && (
            <Section title="Skills your rubric asks for" description="Their own level, and the level their evidence supports. Inferred levels come from related skills.">
              <Panel>
                <ul className="divide-y" aria-label="Skills">
                  {c.skills.map((x) => (
                    <li key={x.skill} className="flex flex-wrap items-center justify-between gap-3 py-2.5 first:pt-0 last:pb-0">
                      <span className="space-y-0.5">
                        <SkillChip name={x.skill} category={s.skill_categories[x.skill] ?? null} />
                        {x.inferred_from && <span className="block text-xs text-muted-foreground">Inferred from {x.inferred_from.join(', ')}</span>}
                        {!x.inferred_from && x.via && <span className="block text-xs text-muted-foreground">Via {x.via}</span>}
                      </span>
                      {x.own_level || x.estimated_level ? (
                        <LevelMeter self={x.own_level} estimated={x.estimated_level ?? undefined} label={x.skill} who="Own" />
                      ) : (
                        <span className="text-sm text-muted-foreground">Not in their profile</span>
                      )}
                    </li>
                  ))}
                </ul>
              </Panel>
            </Section>
          )}

          <Section title="Experience" description={revealed ? undefined : 'What they did in each role shows once you reveal them.'}>
            <Panel>
              <RoleList experiences={c.experiences} />
            </Panel>
          </Section>

          {c.achievements.length > 0 && (
            <Section title="Awards and certifications" description={revealed ? undefined : 'What each was for shows once you reveal them.'}>
              <Panel>
                <ul className="space-y-3">
                  {c.achievements.map((a, i) => {
                    const look = ACHIEVEMENT_KINDS[a.kind]
                    return (
                      <li key={i} className="flex gap-3">
                        <KindTile icon={look.icon} tone={look.tone} small />
                        <div className="min-w-0">
                          <div className="text-sm font-medium">{a.name}</div>
                          <div className="text-xs text-muted-foreground">{[a.issuer, a.received?.slice(0, 4), look.label].filter(Boolean).join(' · ')}</div>
                          {a.description && <p className="text-sm text-muted-foreground">{a.description}</p>}
                        </div>
                      </li>
                    )
                  })}
                </ul>
              </Panel>
            </Section>
          )}

          {revealed ? (
            <>
              {c.personal_notes.length > 0 && (
                <Section title="In their own words" description="What they wrote about themselves. Never used to rank them.">
                  <Panel>
                    <ul className="space-y-3">
                      {c.personal_notes.map((n, i) => {
                        const look = NOTE_KINDS[n.kind]
                        return (
                          <li key={i} className="flex gap-3">
                            <KindTile icon={look.icon} tone={look.tone} small />
                            <p className="text-sm">{n.text}</p>
                          </li>
                        )
                      })}
                    </ul>
                  </Panel>
                </Section>
              )}
              <AskAbout job={job} id={id} name={name} />
            </>
          ) : (
            <Panel className="border-dashed bg-transparent">
              <p className="flex items-start gap-2 text-sm text-muted-foreground">
                <EyeOff className="mt-0.5 size-4 shrink-0" aria-hidden />
                Once you reveal them: their name and contact details, the quotes behind each score, what they did in each role, what each award was for, and what they wrote
                about themselves. And you can message them and ask questions about them.
              </p>
            </Panel>
          )}
        </div>

        <aside className="space-y-8">
          <Section title="Requirements">
            <Panel>
              <FilterChecks checks={r.hard_filters ?? []} />
            </Panel>
          </Section>
          {revealed && c.contact && (
            <Section title="Contact">
              <Panel>
                <ContactLines contact={c.contact} />
              </Panel>
            </Section>
          )}
          {p.stage === 'applied' && (
            <div id="application" className="scroll-mt-24">
              <Section title="Their application" description={p.answered_at ? `Sent ${day(p.answered_at)}` : undefined}>
                <Panel className="border-ring/40">
                  <ApplicationView letter={p.letter} files={p.files} fileUrl={(file) => api.applicationFileUrl(job, id, file)} />
                </Panel>
              </Section>
            </div>
          )}
          {revealed && (
            <div id="messages" className="scroll-mt-24">
              <Section title="Messages">
                <Panel>
                  <MessageThread
                    them={name}
                    me="employer"
                    threadKey={`${job}:${id}`}
                    load={() => api.employerThread(job, id)}
                    markRead={() => api.employerRead(job, id)}
                    send={(text) => api.employerSend(job, id, text)}
                    onRead={refreshUnread}
                    empty={`No messages yet. Write the first to ${name}: they see it on their Home, no email is sent.`}
                  />
                </Panel>
              </Section>
            </div>
          )}
        </aside>
      </div>
    </div>
  )
}

/**
 * Questions about a revealed candidate, answered by a model from their material
 * with the quotes it rests on. Nothing is stored. Suggested questions about a demo
 * candidate replay recorded answers; others need a paid call, which the server refuses.
 */
function AskAbout({ job, id, name }: { job: string; id: string; name: string }) {
  const options = useResource(() => api.askOptions(job, id), `${job}:${id}`)
  const [turns, setTurns] = useState<CandidateAnswer[]>([])
  const [question, setQuestion] = useState('')
  const { busy, error, run } = useAction()
  const asked = new Set(turns.map((t) => t.question))
  const suggested = (options.data?.suggested ?? []).filter((q) => !asked.has(q))
  const ask = (q: string) =>
    run(async () => {
      const history = turns.slice(-MAX_HISTORY).map((t) => ({ question: t.question, answer: t.answer }))
      const answer = await api.ask(job, id, q, history)
      setTurns((t) => [...t, answer])
      setQuestion('')
    })
  const submit = (e: FormEvent) => {
    e.preventDefault()
    if (question.trim()) void ask(question.trim())
  }
  return (
    <Section title="Ask about them" description={`A model answers from ${name}'s material, quoting it. Nothing is stored, and they aren't told.`}>
      <Panel className="space-y-4">
        {turns.length > 0 && (
          <ol className="space-y-4" aria-label="Questions and answers">
            {turns.map((t, i) => (
              <AskTurn key={i} question={t.question} answer={t.answer} answered={t.answered} evidence={t.evidence} />
            ))}
          </ol>
        )}
        {suggested.length > 0 && (
          <div className="space-y-2">
            <DemoBanner>These questions replay recorded answers, for free.</DemoBanner>
            <ul className="flex flex-wrap gap-2" aria-label="Suggested questions">
              {suggested.map((q) => (
                <li key={q}>
                  <Button variant="outline" size="sm" className="h-auto py-1.5 text-left whitespace-normal" disabled={busy} onClick={() => void ask(q)}>
                    <MessageCircleQuestion aria-hidden /> {q}
                  </Button>
                </li>
              ))}
            </ul>
          </div>
        )}
        <form onSubmit={submit} className="flex gap-2">
          <Input
            aria-label={`Your question about ${name}`}
            value={question}
            maxLength={MAX_QUESTION_CHARS}
            onChange={(e) => setQuestion(e.target.value)}
            placeholder="Have they led a team?"
          />
          <Button type="submit" disabled={busy || !question.trim()} aria-label="Ask">
            <Send aria-hidden />
          </Button>
        </form>
        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}
      </Panel>
    </Section>
  )
}
