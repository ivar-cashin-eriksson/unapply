import { ArrowLeft, ArrowRight, FileText, Info, LoaderCircle } from 'lucide-react'
import { useState, type FormEvent, type ReactNode } from 'react'
import { Link, Navigate, useNavigate, useParams } from 'react-router'

import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { signIn, useAccount } from '@/lib/account'
import { api, describeError } from '@/lib/api'
import type { ExperienceEdit, Questions as QuestionList, ReviewForm, SkillLevel } from '@/lib/types'
import { useResource } from '@/lib/useResource'
import { Logo, ThemeToggle } from '@/v2/components/brand'
import { Panel } from '@/v2/components/layout'
import { LaterPanel } from '@/v2/components/later'
import { LevelHelp, LevelMeter } from '@/v2/components/level'
import { ClaimItem } from '@/v2/components/profile'
import { Stepper } from '@/v2/components/setup'

const STEPS = [
  { path: 'account', label: 'Account' },
  { path: 'material', label: 'Material' },
  { path: 'review', label: 'Review profile' },
  { path: 'questions', label: 'Questions' },
] as const

type StepPath = (typeof STEPS)[number]['path']

const stepUrl = (path: StepPath) => `/v2/candidate/setup/${path}`

/**
 * Creating an account, once: register, see the material, approve the profile, answer
 * questions. Every step works on the real candidate in the database. For now every
 * candidate is a John Doe demo: John's material, and recorded answers instead of
 * paid model calls.
 */
export function Setup() {
  const { step } = useParams()
  const name = useAccount('candidate')
  const index = STEPS.findIndex((s) => s.path === step)
  if (index < 0) return <Navigate to={stepUrl('account')} replace />
  // Every step after registering needs to know who the candidate is.
  if (step !== 'account' && !name) return <Navigate to={stepUrl('account')} replace />

  return (
    <div className="min-h-svh">
      <header className="mx-auto flex h-16 max-w-3xl items-center justify-between px-6">
        <Logo />
        <ThemeToggle />
      </header>
      <main id="main" className="mx-auto max-w-3xl space-y-8 px-6 py-8">
        <Stepper steps={STEPS.map((s) => s.label)} current={index} />
        {step === 'account' && <Account />}
        {step === 'material' && <Material name={name!} />}
        {step === 'review' && <Review name={name!} />}
        {step === 'questions' && <Questions name={name!} />}
      </main>
    </div>
  )
}

function StepTitle({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="space-y-1">
      <h1 className="text-3xl font-semibold tracking-tight">{title}</h1>
      <p className="text-muted-foreground">{children}</p>
    </div>
  )
}

/** The bar under each step: back, an error if the last action failed, and the way on. */
function StepFooter({
  back,
  error,
  children,
}: {
  back: string
  error?: string
  children: ReactNode
}) {
  return (
    <div className="space-y-3 border-t pt-6">
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      <div className="flex items-center justify-between">
        <Button asChild variant="ghost">
          <Link to={back}>
            <ArrowLeft aria-hidden /> Back
          </Link>
        </Button>
        <div className="flex gap-2">{children}</div>
      </div>
    </div>
  )
}

/** A button that shows it is working while `busy`. */
function ActionButton({ busy, busyLabel, children, ...props }: { busy: boolean; busyLabel: string } & React.ComponentProps<typeof Button>) {
  return (
    <Button size="lg" disabled={busy} {...props}>
      {busy ? (
        <>
          <LoaderCircle className="animate-spin" aria-hidden /> {busyLabel}
        </>
      ) : (
        children
      )}
    </Button>
  )
}

/** Run an action, keeping track of whether it is running and how it failed. */
function useAction() {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string>()
  const run = async (action: () => Promise<void>) => {
    setBusy(true)
    setError(undefined)
    try {
      await action()
    } catch (e) {
      setError(describeError(e))
    } finally {
      setBusy(false)
    }
  }
  return { busy, error, run }
}

function Account() {
  const navigate = useNavigate()
  const [username, setUsername] = useState('')
  const [email, setEmail] = useState('')
  const { busy, error, run } = useAction()

  const submit = (e: FormEvent) => {
    e.preventDefault()
    void run(async () => {
      const candidate = await api.registerCandidate(username.trim(), email.trim())
      signIn('candidate', candidate.name)
      navigate(stepUrl('material'))
    })
  }

  return (
    <form onSubmit={submit} className="space-y-6">
      <StepTitle title="Create your account">Upload once, and stop writing applications nobody reads.</StepTitle>
      <Panel className="space-y-4">
        <div className="space-y-2">
          <Label htmlFor="username">Username</Label>
          <Input
            id="username"
            value={username}
            onChange={(e) => setUsername(e.target.value.toLowerCase())}
            placeholder="alex-lindqvist"
            autoComplete="username"
            pattern="[a-z0-9][a-z0-9_\-]{0,63}"
            title="Lowercase letters, digits, - and _"
            required
          />
          <p className="text-xs text-muted-foreground">Lowercase letters, digits, - and _.</p>
        </div>
        <div className="space-y-2">
          <Label htmlFor="email">Email</Label>
          <Input
            id="email"
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="alex@example.com"
            autoComplete="email"
            required
          />
          <p className="text-xs text-muted-foreground">You sign in with this.</p>
        </div>
      </Panel>
      <p className="text-sm text-muted-foreground">
        Already registered? <Link to="/v2/sign-in" className="font-medium text-foreground underline">Sign in</Link>
      </p>
      <StepFooter back="/v2" error={error}>
        <ActionButton type="submit" busy={busy} busyLabel="Creating your account">
          Create account <ArrowRight aria-hidden />
        </ActionButton>
      </StepFooter>
    </form>
  )
}

function formatSize(bytes: number) {
  return bytes < 1024 ? `${bytes} B` : `${Math.round(bytes / 1024)} kB`
}

function Material({ name }: { name: string }) {
  const navigate = useNavigate()
  const candidate = useResource(() => api.candidate(name), name)
  const { busy, error, run } = useAction()
  const built = candidate.data?.has_profile

  const build = () =>
    run(async () => {
      if (!built) await api.extract(name)
      navigate(stepUrl('review'))
    })

  return (
    <div className="space-y-6">
      <StepTitle title="Your material">The more we have, the better we can show what you can do. You can add more later.</StepTitle>
      <Panel className="flex gap-3 border-ring/40 bg-accent/30 text-sm">
        <Info className="mt-0.5 size-4 shrink-0 text-accent-foreground" aria-hidden />
        <p>
          This is a demo: your account uses John Doe's material, and recorded answers instead of paid model calls. Uploading
          your own files comes later.
        </p>
      </Panel>
      {candidate.error ? (
        <p role="alert" className="text-sm text-destructive">{describeError(candidate.error)}</p>
      ) : (
        <ul className="space-y-2" aria-label="Your files">
          {candidate.data?.material.map((f) => (
            <li key={f.name} className="flex items-center gap-3 rounded-lg border bg-card px-4 py-2.5 text-sm">
              <FileText className="size-4 text-muted-foreground" aria-hidden />
              <a href={api.materialFileUrl(name, f.name)} className="flex-1 font-medium hover:underline">
                {f.name}
              </a>
              <span className="text-xs text-muted-foreground">{formatSize(f.size)}</span>
            </li>
          ))}
        </ul>
      )}
      <LaterPanel title="Connect LinkedIn and GitHub">Read your LinkedIn export and public repositories as more material.</LaterPanel>
      <StepFooter back={stepUrl('account')} error={error}>
        <ActionButton onClick={build} busy={busy} busyLabel="Reading your material" disabled={!candidate.data}>
          {built ? 'Continue' : 'Build my profile'} <ArrowRight aria-hidden />
        </ActionButton>
      </StepFooter>
    </div>
  )
}

/** "2021 – 2024", "2022 – now" or "" from an experience's dates. */
function period(e: ExperienceEdit) {
  if (!e.start) return ''
  return `${e.start.slice(0, 4)} – ${e.end ? e.end.slice(0, 4) : 'now'}`
}

/** Evidence lines are "source: quote". */
function evidence(lines: string[]) {
  return lines.map((line) => {
    const at = line.indexOf(': ')
    return at < 0 ? { source: 'Evidence', quote: line } : { source: line.slice(0, at), quote: line.slice(at + 2) }
  })
}

function Review({ name }: { name: string }) {
  const navigate = useNavigate()
  const review = useResource(() => api.review(name), name)
  const [levels, setLevels] = useState<Record<string, SkillLevel | null>>({})
  const { busy, error, run } = useAction()

  if (review.error) return <p role="alert" className="text-destructive">{describeError(review.error)}</p>
  if (!review.data) return <LoadingStep />
  const form = review.data
  const level = (skill: string, given: SkillLevel | null) => (skill in levels ? levels[skill] : given)
  const experiences = form.experiences.filter((e) => e.keep)
  const skills = form.skills.filter((s) => s.keep)

  const fillJohns = () =>
    run(async () => {
      review.set(await api.demoReview(name))
      setLevels({})
    })

  const approve = () =>
    run(async () => {
      const edited: ReviewForm = {
        ...form,
        approve: true,
        skills: form.skills.map((s) => ({ ...s, level: level(s.name, s.level) })),
      }
      await api.saveReview(name, edited)
      navigate(stepUrl('questions'))
    })

  return (
    <div className="space-y-8">
      <StepTitle title="Is this you?">
        This is what we built from your material. Open an experience to see the evidence, and set your level in each skill.
        Employers see nothing until you approve.
      </StepTitle>

      <Panel className="flex flex-wrap items-center gap-3 text-sm">
        <span className="flex-1">Demo: fill in the corrections John Doe makes, so his recorded interview fits.</span>
        <Button variant="outline" onClick={fillJohns} disabled={busy}>
          Fill in John's review
        </Button>
      </Panel>

      {form.headline && <p className="font-heading text-xl">{form.headline}</p>}

      <section className="space-y-4" aria-label="Experience">
        <h2 className="text-lg font-semibold">Experience</h2>
        {experiences.map((e) => (
          <div key={e.id ?? e.title} className="space-y-2">
            <div className="flex items-baseline justify-between gap-2">
              <div className="font-medium">
                {e.title}
                <span className="font-normal text-muted-foreground">, {e.organisation}</span>
              </div>
              <span className="shrink-0 text-sm text-muted-foreground">{period(e)}</span>
            </div>
            <ul>
              <ClaimItem claim={{ text: e.summary || e.title, evidence: evidence(e.evidence) }} />
            </ul>
          </div>
        ))}
      </section>

      <section className="space-y-3" aria-label="Skills">
        <h2 className="flex items-center gap-1 text-lg font-semibold">
          Your skills <LevelHelp />
        </h2>
        <Panel className="divide-y p-0">
          {skills.map((s) => (
            <div key={s.name} className="flex items-center justify-between gap-4 px-5 py-2.5">
              <span className="text-sm font-medium">{s.name}</span>
              <LevelMeter
                self={level(s.name, s.level)}
                label={s.name}
                onChange={(l) => setLevels({ ...levels, [s.name]: l })}
              />
            </div>
          ))}
        </Panel>
      </section>

      <StepFooter back={stepUrl('material')} error={error}>
        <ActionButton onClick={approve} busy={busy} busyLabel="Saving">
          Approve profile <ArrowRight aria-hidden />
        </ActionButton>
      </StepFooter>
    </div>
  )
}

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

function Questions({ name }: { name: string }) {
  const navigate = useNavigate()
  const questions = useResource(() => loadQuestions(name), name)
  const [answers, setAnswers] = useState<Record<string, string>>({})
  const { busy, error, run } = useAction()
  const done = () => navigate('/v2/candidate')

  if (questions.error) return <p role="alert" className="text-destructive">{describeError(questions.error)}</p>
  if (!questions.data) return <LoadingStep label="Preparing your questions" />
  const waiting = questions.data.waiting

  const finish = () =>
    run(async () => {
      const given = Object.fromEntries(Object.entries(answers).filter(([, a]) => a.trim()))
      if (Object.keys(given).length > 0) await api.answer(name, { answers: given })
      done()
    })
  const fillJohns = () =>
    run(async () => {
      const johns = (await api.demoAnswers(name)).answers
      if (Object.keys(johns).length === 0) {
        throw new Error("John has no answers to these questions. Fill in John's review on the previous step to get his.")
      }
      setAnswers(johns)
    })

  return (
    <div className="space-y-6">
      <StepTitle title="A few questions">
        These fill the biggest gaps in your profile. Skip them now and answer them any time from Home.
      </StepTitle>
      {waiting.length === 0 ? (
        <Panel className="text-sm text-muted-foreground">No questions are waiting. You're all set.</Panel>
      ) : (
        <>
          <Button variant="outline" onClick={fillJohns} disabled={busy}>
            Fill in John's answers
          </Button>
          {waiting.map((q) => (
            <div key={q.skill} className="space-y-2">
              <Label htmlFor={`q-${q.skill}`} className="block leading-snug">
                {q.text}
              </Label>
              <p className="text-xs text-muted-foreground">{q.why}</p>
              <Textarea
                id={`q-${q.skill}`}
                rows={3}
                value={answers[q.skill] ?? ''}
                onChange={(e) => setAnswers({ ...answers, [q.skill]: e.target.value })}
              />
            </div>
          ))}
        </>
      )}
      <StepFooter back={stepUrl('review')} error={error}>
        {waiting.length > 0 && (
          <Button variant="outline" size="lg" onClick={done}>
            Skip for now
          </Button>
        )}
        <ActionButton onClick={finish} busy={busy} busyLabel="Saving">
          Finish <ArrowRight aria-hidden />
        </ActionButton>
      </StepFooter>
    </div>
  )
}

function LoadingStep({ label = 'Loading' }: { label?: string }) {
  return (
    <div className="flex items-center gap-2 py-10 text-muted-foreground" role="status">
      <LoaderCircle className="size-5 animate-spin" aria-hidden /> {label}
    </div>
  )
}
