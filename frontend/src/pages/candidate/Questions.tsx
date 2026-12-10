import { BadgeCheck, Copy, MessagesSquare, Pencil, Send, Trash2, Wand2, X } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router'
import { toast } from 'sonner'

import { SkillBadge } from '@/components/CategoryColour'
import { LevelChip } from '@/components/LevelChips'
import { EmptyState, ErrorAlert, Loading, PageHeader, Working } from '@/components/states'
import { WhyDisabled } from '@/components/WhyDisabled'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { api, describeError } from '@/lib/api'
import type { AnsweredQuestion, Questions as QuestionsData } from '@/lib/types'
import { useResource } from '@/lib/useResource'
import { cn } from '@/lib/utils'
import { interviewed, TRANSPARENCY, useCandidate } from '@/pages/candidate/context'

/** Step 3: answer questions about skills the documents don't show enough of. */
export function Questions() {
  const { name, summary, refresh } = useCandidate()
  const loaded = useResource(() => api.questions(name), `${name}:${summary.history.length}`)
  const [answers, setAnswers] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState<'prepare' | 'send' | null>(null)
  const [error, setError] = useState<unknown>(null)
  const [none, setNone] = useState(false)
  const navigate = useNavigate()
  // A skill's warning sign on the Profile opens its question here.
  const [params] = useSearchParams()
  const linked = params.get('skill')
  const index = loaded.data?.waiting.findIndex((q) => q.skill === linked) ?? -1

  useEffect(() => {
    if (index < 0) return
    const field = document.getElementById(`answer-${index}`)
    field?.scrollIntoView?.({ block: 'center' })
    field?.focus({ preventScroll: true })
  }, [index])

  if (!summary.approved) {
    return (
      <EmptyState
        icon={BadgeCheck}
        title="Approve your profile first"
        action={
          <Button asChild>
            <Link to="../review">Review your profile</Link>
          </Button>
        }
      >
        Questions are about the skills you rated, so they come after your review.
      </EmptyState>
    )
  }
  if (!loaded.data) {
    return loaded.error ? <ErrorAlert error={loaded.error} /> : <Loading label="Loading your questions" />
  }
  const data: QuestionsData = loaded.data
  const filled = Object.values(answers).filter((a) => a.trim()).length

  async function prepare() {
    setBusy('prepare')
    setError(null)
    setNone(false)
    try {
      const prepared = await api.prepareQuestions(name)
      loaded.set(prepared)
      setNone(prepared.waiting.length === 0)
      await refresh()
    } catch (e) {
      setError(e)
    } finally {
      setBusy(null)
    }
  }

  async function send() {
    setBusy('send')
    setError(null)
    try {
      const result = await api.answer(name, { answers })
      if (result.answered === 0) {
        toast.info('Write at least one answer first.')
      } else {
        toast.success(`Thanks: ${result.answered} ${result.answered === 1 ? 'answer' : 'answers'} added to your profile.`)
        await refresh()
        navigate('../profile')
      }
    } catch (e) {
      setError(e)
    } finally {
      setBusy(null)
    }
  }

  async function discard() {
    try {
      await api.discardQuestions(name)
      await refresh()
    } catch (e) {
      toast.error(describeError(e))
    }
  }

  async function fillDemo() {
    try {
      setAnswers((await api.demoAnswers(name)).answers)
      toast.info("John's answers are filled in. Read them, then send.")
    } catch (e) {
      toast.error(describeError(e))
    }
  }

  if (data.waiting.length) {
    return (
      <>
        <PageHeader
          title="A few questions"
          actions={
            summary.demo && (
              <Button variant="outline" onClick={fillDemo}>
                <Wand2 aria-hidden /> Fill in John's answers
              </Button>
            )
          }
        >
          Specific answers help most: what you did, at roughly what scale, in which
          role and when. Skip any you'd rather not answer.
        </PageHeader>
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault()
            send()
          }}
        >
          {data.waiting.map((q, i) => (
            <Card key={q.skill} className={cn(i === index && 'ring-2 ring-primary/60')}>
              <CardHeader>
                <CardTitle className="flex flex-wrap items-center gap-2 text-base">
                  <span className="text-muted-foreground">{i + 1}.</span>
                  <SkillBadge skill={q.skill} category={q.category} />
                  {/* A skill theirs build on isn't rated itself: theirs are shown below. */}
                  <LevelChip level={q.level} none={q.builds_on.length ? undefined : 'Not rated'} />
                </CardTitle>
                <CardDescription>{q.why}</CardDescription>
                {q.builds_on.length > 0 && (
                  <ul aria-label={`Your skills that build on ${q.skill}`} className="flex flex-wrap gap-x-4 gap-y-2 pt-1">
                    {q.builds_on.map((s) => (
                      <li key={s.name} className="flex items-center gap-1.5">
                        <SkillBadge skill={s.name} category={s.category} />
                        <LevelChip level={s.level} none="Not rated" />
                      </li>
                    ))}
                  </ul>
                )}
              </CardHeader>
              <CardContent className="space-y-2">
                <Label htmlFor={`answer-${i}`} className="text-base leading-relaxed font-normal">
                  {q.text}
                </Label>
                <Textarea
                  id={`answer-${i}`}
                  rows={4}
                  value={answers[q.skill] ?? ''}
                  placeholder="Your answer"
                  onChange={(e) => setAnswers({ ...answers, [q.skill]: e.target.value })}
                />
              </CardContent>
            </Card>
          ))}
          <ErrorAlert error={error} title="Couldn't send your answers" />
          <div className="flex flex-wrap items-center gap-3">
            <WhyDisabled reason={filled === 0 && 'Answer at least one question first'}>
              <Button type="submit" size="lg" disabled={busy !== null || filled === 0}>
                <Send aria-hidden /> Send {filled || ''} {filled === 1 ? 'answer' : 'answers'}
              </Button>
            </WhyDisabled>
            <Button type="button" variant="ghost" onClick={discard} disabled={busy !== null}>
              <X aria-hidden /> Not now
            </Button>
            {busy === 'send' && <Working>Adding your answers…</Working>}
          </div>
          <p className="text-sm text-muted-foreground">
            Questions you leave empty are dropped. {TRANSPARENCY}
          </p>
        </form>
      </>
    )
  }

  return (
    <>
      <PageHeader title="A few questions">
        We ask about skills your documents say little about, and about skills yours
        build on that your profile doesn't list. Specific answers help most: what you did, at roughly what scale, in which role and when. Answers
        are kept as your own statements, next to the question.
      </PageHeader>
      <div className="space-y-6">
        <EmptyState
          icon={MessagesSquare}
          title={none ? 'No questions for now' : interviewed(summary) ? 'Want to add more?' : 'Ready when you are'}
          action={
            <Button onClick={prepare} disabled={busy !== null}>
              <MessagesSquare aria-hidden />
              {interviewed(summary) ? 'Ask me more questions' : 'Prepare my questions'}
            </Button>
          }
        >
          {none
            ? 'Your documents already cover the skills you rated.'
            : 'Up to eight short questions. It takes a moment to prepare them.'}
        </EmptyState>
        {busy === 'prepare' && <Working>Preparing your questions. This can take a minute.</Working>}
        <ErrorAlert error={error} title="Couldn't prepare questions" />
        <p className="text-sm text-muted-foreground">{TRANSPARENCY}</p>
        {data.answered.length > 0 && (
          <Answered
            data={data}
            onEdited={async (result) => {
              loaded.set(result)
              await refresh()
            }}
          />
        )}
        {data.earlier.length > 0 && (
          <Earlier
            data={data}
            onDeleted={async (result) => {
              loaded.set(result)
              await refresh()
            }}
          />
        )}
      </div>
    </>
  )
}

/** Answers the profile no longer holds, kept until the candidate deletes them. */
function Earlier({ data, onDeleted }: { data: QuestionsData; onDeleted: (result: QuestionsData) => Promise<void> }) {
  const { name } = useCandidate()
  const [error, setError] = useState<unknown>(null)

  async function remove(q: AnsweredQuestion) {
    setError(null)
    try {
      const result = await api.deleteAnswer(name, q.id)
      toast.success('Answer deleted.')
      await onDeleted(result)
    } catch (e) {
      setError(e)
    }
  }

  async function copy(q: AnsweredQuestion) {
    try {
      await navigator.clipboard.writeText(q.answer)
      toast.success('Answer copied.')
    } catch {
      toast.error("Couldn't copy. Select the text and copy it instead.")
    }
  }

  return (
    <details className="space-y-3">
      <summary className="cursor-pointer text-lg font-semibold">Earlier answers, not in your profile ({data.earlier.length})</summary>
      <p className="text-sm text-muted-foreground">
        You gave these before, but your profile no longer holds them, for example after it was extracted again. They are still stored
        until you delete them.
      </p>
      <ErrorAlert error={error} title="Couldn't delete the answer" />
      {data.earlier.map((q) => (
        <Card key={q.id} className="py-0">
          <CardContent className="space-y-2 p-5">
            <div className="flex items-center justify-between gap-2">
              <SkillBadge skill={q.skill} category={q.category} />
              <div className="flex gap-1">
                <Button variant="ghost" size="sm" aria-label={`Copy your earlier answer about ${q.skill}`} onClick={() => copy(q)}>
                  <Copy aria-hidden /> Copy
                </Button>
                <Button variant="ghost" size="sm" aria-label={`Delete your earlier answer about ${q.skill}`} onClick={() => remove(q)}>
                  <Trash2 aria-hidden /> Delete
                </Button>
              </div>
            </div>
            <p className="text-sm text-muted-foreground">{q.text}</p>
            <p className="whitespace-pre-line">{q.answer}</p>
          </CardContent>
        </Card>
      ))}
    </details>
  )
}

function Answered({ data, onEdited }: { data: QuestionsData; onEdited: (result: QuestionsData) => Promise<void> }) {
  return (
    <section aria-labelledby="answered-title" className="space-y-3">
      <h2 id="answered-title" className="text-lg font-semibold">
        Your answers
      </h2>
      {data.answered.map((q) => (
        <AnswerCard key={q.id} question={q} onEdited={onEdited} />
      ))}
    </section>
  )
}

/** One earlier answer, which the candidate can rewrite. */
function AnswerCard({
  question: q,
  onEdited,
}: {
  question: AnsweredQuestion
  onEdited: (result: QuestionsData) => Promise<void>
}) {
  const { name } = useCandidate()
  // The text being edited; null while the answer is only shown.
  const [draft, setDraft] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<unknown>(null)
  const unchanged = draft?.trim() === q.answer

  function close() {
    setDraft(null)
    setError(null)
  }

  async function save(answer: string) {
    setSaving(true)
    setError(null)
    try {
      const result = await api.editAnswer(name, q.id, answer)
      close()
      toast.success('Answer updated.')
      await onEdited(result)
    } catch (e) {
      setError(e)
    } finally {
      setSaving(false)
    }
  }

  return (
    <Card className="py-0">
      <CardContent className="space-y-2 p-5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <SkillBadge skill={q.skill} category={q.category} />
            <LevelChip level={q.level} />
          </div>
          {draft === null && (
            <Button variant="ghost" size="sm" aria-label={`Edit your answer about ${q.skill}`} onClick={() => setDraft(q.answer)}>
              <Pencil aria-hidden /> Edit
            </Button>
          )}
        </div>
        <p id={`question-${q.id}`} className="text-sm text-muted-foreground">
          {q.text}
        </p>
        {draft === null ? (
          <p className="whitespace-pre-line">{q.answer}</p>
        ) : (
          <form
            className="space-y-2"
            onSubmit={(e) => {
              e.preventDefault()
              save(draft)
            }}
          >
            <Textarea
              aria-labelledby={`question-${q.id}`}
              rows={4}
              autoFocus
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
            />
            <ErrorAlert error={error} title="Couldn't save your answer" />
            <div className="flex flex-wrap items-center gap-3">
              <WhyDisabled
                reason={(!draft.trim() && "An answer can't be empty") || (unchanged && 'Change the answer first')}
              >
                <Button type="submit" disabled={saving || unchanged || !draft.trim()}>
                  Save
                </Button>
              </WhyDisabled>
              <Button type="button" variant="ghost" onClick={close} disabled={saving}>
                Cancel
              </Button>
              {saving && <Working>Saving your answer…</Working>}
            </div>
          </form>
        )}
      </CardContent>
    </Card>
  )
}
