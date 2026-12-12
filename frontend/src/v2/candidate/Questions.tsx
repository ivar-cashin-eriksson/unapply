import { ChevronDown, CircleCheck, MessageCircleQuestionMark } from 'lucide-react'
import { useState } from 'react'

import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import { api, describeError } from '@/lib/api'
import { cn } from '@/lib/utils'
import type { Listing, Question, Questions as QuestionList } from '@/lib/types'
import { useResource } from '@/lib/useResource'
import { Panel, Section } from '@/v2/components/layout'
import { DemoBanner, DemoButton } from '@/v2/components/later'
import { SkillChip } from '@/v2/components/review'
import { ActionButton, LoadingStep } from '@/v2/candidate/steps'
import { useAction } from '@/v2/candidate/useAction'

/** How many questions show before "Show more". */
const FIRST = 4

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

/** Who asks for a skill: the candidate's own jobs first, then jobs that fit them. */
function askers(skill: string, jobs: Listing[], fitting: Listing[]): { mine: string[]; fit: string[] } {
  const names = (among: Listing[]) => [...new Set(among.filter((l) => l.skills.includes(skill)).map((l) => l.company))]
  return { mine: names(jobs), fit: names(fitting) }
}

/** "Smørblomst Mejeri asks for it", "2 jobs that fit you ask for it", or the question's own reason. */
function whoAsks(q: Question, jobs: Listing[], fitting: Listing[]): string {
  const { mine, fit } = askers(q.skill, jobs, fitting)
  if (mine.length === 1) return `${mine[0]} asks for it`
  if (mine.length === 2) return `${mine[0]} and ${mine[1]} ask for it`
  if (mine.length > 2) return `${mine[0]} and ${mine.length - 1} more of your jobs ask for it`
  if (fit.length === 1) return `${fit[0]}, a job that fits you, asks for it`
  if (fit.length > 1) return `${fit.length} jobs that fit you ask for it`
  return q.why
}

/**
 * Questions about the biggest gaps in the profile, on Home: answered any time, never
 * in the way of setting up. One short row each, saying who asks for the skill (the
 * candidate's `jobs`, then `fitting` jobs on the board), those asked for first; the
 * question and the answer open below. Shows nothing once none are waiting.
 */
export function QuestionsCard({ name, jobs = [], fitting = [] }: { name: string; jobs?: Listing[]; fitting?: Listing[] }) {
  const questions = useResource(() => loadQuestions(name), name)
  const [answers, setAnswers] = useState<Record<string, string>>({})
  const [sent, setSent] = useState(0)
  const [all, setAll] = useState(false)
  const [open, setOpen] = useState<string | null>(null)
  const { busy, error, run } = useAction()

  // Those the candidate's jobs ask for first, then those jobs that fit ask for, each in the order given.
  const weight = (q: Question) => {
    const { mine, fit } = askers(q.skill, jobs, fitting)
    return mine.length ? 0 : fit.length ? 1 : 2
  }
  const waiting = (questions.data?.waiting ?? []).map((q, i) => ({ q, i })).sort((a, b) => weight(a.q) - weight(b.q) || a.i - b.i).map(({ q }) => q)
  const given = Object.fromEntries(Object.entries(answers).filter(([, a]) => a.trim()))
  const count = Object.keys(given).length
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
        <Panel className="space-y-4 p-2">
          <ul className="divide-y" aria-label="Questions">
            {shown.map((q) => {
              const here = open === q.skill
              const answer = answers[q.skill]?.trim()
              const line = answer ? `Your answer: ${answer}` : whoAsks(q, jobs, fitting)
              return (
                <li key={q.skill}>
                  <button
                    type="button"
                    onClick={() => setOpen(here ? null : q.skill)}
                    aria-expanded={here}
                    aria-controls={`q-${q.skill}`}
                    aria-label={`${q.skill}: ${line}`}
                    className="flex w-full items-center gap-3 rounded-lg px-2 py-2.5 text-left outline-none hover:bg-muted/50 focus-visible:ring-3 focus-visible:ring-ring/50"
                  >
                    <span className="grid size-8 shrink-0 place-items-center rounded-full bg-accent text-accent-foreground">
                      {answer ? <CircleCheck className="size-4" aria-hidden /> : <MessageCircleQuestionMark className="size-4" aria-hidden />}
                    </span>
                    <span className="flex min-w-0 flex-1 flex-wrap items-center gap-x-2 gap-y-1">
                      <SkillChip name={q.skill} category={q.category} />
                      <span className="truncate text-sm text-muted-foreground">{line}</span>
                    </span>
                    <ChevronDown className={cn('size-4 shrink-0 text-muted-foreground transition-transform', here && 'rotate-180')} aria-hidden />
                  </button>
                  {here && (
                    <div className="space-y-2 px-2 pb-3 sm:pl-13">
                      <label htmlFor={`q-${q.skill}`} className="block text-sm leading-snug">
                        {q.text}
                      </label>
                      <Textarea
                        id={`q-${q.skill}`}
                        rows={3}
                        autoFocus
                        value={answers[q.skill] ?? ''}
                        onChange={(e) => setAnswers({ ...answers, [q.skill]: e.target.value })}
                      />
                    </div>
                  )}
                </li>
              )
            })}
          </ul>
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
          <div className="flex items-center justify-end gap-3 px-2 pb-2">
            {count === 0 && <span className="text-sm text-muted-foreground">Open a question to answer it.</span>}
            <ActionButton onClick={send} busy={busy} busyLabel="Sending" disabled={busy || count === 0} size="default">
              {count === 1 ? 'Send 1 answer' : count > 1 ? `Send ${count} answers` : 'Send answers'}
            </ActionButton>
          </div>
        </Panel>
      </div>
    </Section>
  )
}
