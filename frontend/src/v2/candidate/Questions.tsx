import { CircleCheck } from 'lucide-react'
import { useState } from 'react'

import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { api, describeError } from '@/lib/api'
import type { Listing, Questions as QuestionList } from '@/lib/types'
import { useResource } from '@/lib/useResource'
import { Panel, Section } from '@/v2/components/layout'
import { DemoBanner, DemoButton } from '@/v2/components/later'
import { ActionButton, LoadingStep } from '@/v2/candidate/steps'
import { useAction } from '@/v2/candidate/useAction'

/** How many questions show before "Show more". */
const FIRST = 2

/** Questions being loaded, by candidate, so loading twice at once prepares them once. */
const loadingQuestions = new Map<string, Promise<QuestionList>>()

/**
 * The candidate's questions: those waiting, or new ones prepared if none have been.
 *
 * Preparing questions changes them, so it must not run twice; React runs a page's
 * loading twice in development, so both runs share one request.
 */
function loadQuestions(name: string): Promise<QuestionList> {
  let loading = loadingQuestions.get(name)
  if (!loading) {
    loading = (async () => {
      const now = await api.questions(name)
      return now.waiting.length > 0 || now.answered.length > 0 ? now : api.prepareQuestions(name)
    })().finally(() => loadingQuestions.delete(name))
    loadingQuestions.set(name, loading)
  }
  return loading
}

/**
 * Questions about the biggest gaps in the profile, on Home: answered any time, never
 * in the way of setting up. Each says which of the candidate's `jobs` asks for the
 * skill, when one does. Shows nothing once none are waiting.
 */
export function QuestionsCard({ name, jobs = [] }: { name: string; jobs?: Listing[] }) {
  const questions = useResource(() => loadQuestions(name), name)
  const [answers, setAnswers] = useState<Record<string, string>>({})
  const [sent, setSent] = useState(0)
  const [all, setAll] = useState(false)
  const { busy, error, run } = useAction()

  const waiting = questions.data?.waiting ?? []
  const given = Object.fromEntries(Object.entries(answers).filter(([, a]) => a.trim()))
  const count = Object.keys(given).length
  /** Why answer: the candidate's jobs that name the skill, or the question's own reason. */
  const why = (skill: string, own: string) => {
    const asking = jobs.filter((l) => l.skills.includes(skill)).map((l) => l.company)
    if (asking.length === 0) return own
    const who = asking.length <= 2 ? asking.join(' and ') : `${asking.slice(0, 2).join(', ')} and ${asking.length - 2} more of your jobs`
    return `${who} ${asking.length === 1 ? 'asks' : 'ask'} for ${skill}. ${own}`
  }
  // The first few, and any with an answer; the rest one click away, so Home stays short.
  const shown = all ? waiting : waiting.filter((q, i) => i < FIRST || answers[q.skill])
  const hidden = waiting.length - shown.length

  const send = () =>
    run(async () => {
      await api.answer(name, { answers: given })
      setSent(count)
      setAnswers({})
      await questions.reload()
    })
  const fillJohns = () =>
    run(async () => {
      const johns = (await api.demoAnswers(name)).answers
      if (Object.keys(johns).length === 0) {
        throw new Error("John has no answers to these questions. Fill in John's review when checking your profile to get his.")
      }
      setAnswers(johns)
    })

  if (questions.error) {
    return (
      <Section title="A few questions">
        <p role="alert" className="text-sm text-destructive">
          {describeError(questions.error)}
        </p>
      </Section>
    )
  }
  if (!questions.data) return <LoadingStep label="Preparing your questions" />
  if (waiting.length === 0) {
    return sent > 0 ? (
      <Panel className="flex items-center gap-2 text-sm" role="status">
        <CircleCheck className="size-4 text-accent-foreground" aria-hidden />
        Thanks: your answers are in your profile.
      </Panel>
    ) : null
  }

  return (
    <Section title="A few questions" description="They fill the biggest gaps in your profile. Answer the ones you like, when you like.">
      <div className="space-y-4">
        <DemoBanner action={<DemoButton onClick={fillJohns} disabled={busy}>Fill in John's answers</DemoButton>}>
          Answers John gave before, to try the rest of the app.
        </DemoBanner>
        <Panel className="space-y-5">
          {shown.map((q) => (
            <div key={q.skill} className="space-y-2">
              <Label htmlFor={`q-${q.skill}`} className="block leading-snug">
                {q.text}
              </Label>
              <p className="text-xs text-muted-foreground">{why(q.skill, q.why)}</p>
              <Textarea
                id={`q-${q.skill}`}
                rows={3}
                value={answers[q.skill] ?? ''}
                onChange={(e) => setAnswers({ ...answers, [q.skill]: e.target.value })}
              />
            </div>
          ))}
          {hidden > 0 && (
            <Button variant="ghost" size="sm" onClick={() => setAll(true)}>
              Show {hidden} more {hidden === 1 ? 'question' : 'questions'}
            </Button>
          )}
          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}
          <div className="flex items-center justify-end gap-3">
            {count === 0 && <span className="text-sm text-muted-foreground">Write an answer to send it.</span>}
            <ActionButton onClick={send} busy={busy} busyLabel="Sending" disabled={busy || count === 0} size="default">
              {count === 1 ? 'Send 1 answer' : count > 1 ? `Send ${count} answers` : 'Send answers'}
            </ActionButton>
          </div>
        </Panel>
      </div>
    </Section>
  )
}
