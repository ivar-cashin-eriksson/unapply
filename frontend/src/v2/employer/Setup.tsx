import { ArrowLeft, ArrowRight, FileText, PartyPopper, Users } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { Link, Navigate, useNavigate, useParams, useSearchParams } from 'react-router'

import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { signIn, useAccount } from '@/lib/account'
import { api, describeError } from '@/lib/api'
import type { JobSummary, Rubric, TaxonomySkill } from '@/lib/types'
import { useResource } from '@/lib/useResource'
import { Logo, ThemeToggle } from '@/v2/components/brand'
import { AdPanel, BoardPreview } from '@/v2/components/hiring'
import { Panel } from '@/v2/components/layout'
import { DemoBanner, LaterPanel } from '@/v2/components/later'
import { Stepper } from '@/v2/components/setup'
import { ActionButton, LoadingStep, StepFooter, StepTitle } from '@/v2/components/steps'
import { BoardFields } from '@/v2/employer/BoardFields'
import { RubricEditor } from '@/v2/employer/RubricEditor'
import { boardChanged, boardDraft, boardProblem, cleanForm, count, jobTitle, rubricForm, rubricProblem, unfinishedJob, withBoard } from '@/v2/hiring'
import { useAction } from '@/v2/useAction'
import { useSide } from '@/v2/useSide'

const STEPS = [
  { path: 'account', label: 'Account' },
  { path: 'job', label: 'Job ad' },
  { path: 'rubric', label: 'Rubric' },
  { path: 'live', label: 'Post' },
] as const

type StepPath = (typeof STEPS)[number]['path']

/** A step's address, carrying the job and whether it is a later job (`fresh`). */
function stepUrl(path: StepPath, job?: string | null, fresh?: boolean) {
  const params = new URLSearchParams()
  if (job) params.set('job', job)
  if (fresh) params.set('new', '1')
  const query = params.toString()
  return `/v2/employer/setup/${path}${query ? `?${query}` : ''}`
}

/** The demo job, for the company, with the demo candidates connected to it. */
const newDemoJob = (company: string) => api.createDemoJob(company, true)

/**
 * Setting up as an employer, once: register the company, then post a first job: its
 * ad and what shows on the board, the rubric drafted from it, approved, and on the
 * board. A later job (`?new=1`, from Jobs) takes the same steps without the account.
 * For now every job is the Fjord Grocery demo ad, whose rubric is a recording, so
 * nothing makes a paid model call; 12 made-up candidates connect to it.
 */
export function EmployerSetup() {
  useSide('employer')
  const { step } = useParams()
  const company = useAccount('employer')
  const [params] = useSearchParams()
  const job = params.get('job')
  const fresh = params.get('new') === '1'
  const index = STEPS.findIndex((s) => s.path === step)
  if (index < 0) return <Navigate to={stepUrl('account')} replace />
  if (step !== 'account' && !company) return <Navigate to={stepUrl('account')} replace />
  if ((step === 'rubric' || step === 'live') && !job) return <Navigate to={stepUrl('job', null, fresh)} replace />
  const steps = fresh ? STEPS.slice(1) : STEPS

  return (
    <div data-side="employer" className="min-h-svh">
      <header className="mx-auto flex h-16 max-w-3xl items-center justify-between px-6">
        <Logo side="employer" to={company ? '/v2/employer' : '/v2'} />
        <ThemeToggle />
      </header>
      <main id="main" className="mx-auto max-w-3xl space-y-8 px-6 pt-8 pb-28">
        {fresh && (
          <Link to="/v2/employer/jobs" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
            <ArrowLeft className="size-4" aria-hidden /> Your jobs
          </Link>
        )}
        <Stepper steps={steps.map((s) => s.label)} current={steps.findIndex((s) => s.path === step)} />
        {step === 'account' && <Account />}
        {step === 'job' && (job ? <JobStep key={job} job={job} fresh={fresh} /> : <StartJob company={company!} fresh={fresh} />)}
        {step === 'rubric' && <RubricStep key={job} job={job!} fresh={fresh} />}
        {step === 'live' && <LiveStep key={job} job={job!} fresh={fresh} />}
      </main>
    </div>
  )
}

function Account() {
  const navigate = useNavigate()
  const [company, setCompany] = useState('')
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const { busy, error, run } = useAction()

  const submit = (e: FormEvent) => {
    e.preventDefault()
    void run(async () => {
      const account = await api.registerEmployer(company.trim(), name.trim(), email.trim())
      signIn('employer', account.company)
      // The first job starts at once; if it can't, the next step offers it again.
      const job = await newDemoJob(account.company).then(
        (j) => j.name,
        () => null,
      )
      navigate(stepUrl('job', job))
    })
  }

  return (
    <form onSubmit={submit} className="space-y-6">
      <StepTitle title="Create your employer account">
        Post a job once, and get a short, explained shortlist instead of a pile of applications.
      </StepTitle>
      <Panel className="space-y-4">
        <div className="space-y-2">
          <Label htmlFor="company">Company</Label>
          <Input id="company" value={company} onChange={(e) => setCompany(e.target.value)} placeholder="Acme ApS" autoComplete="organization" maxLength={200} required />
        </div>
        <div className="space-y-2">
          <Label htmlFor="your-name">Your name</Label>
          <Input id="your-name" value={name} onChange={(e) => setName(e.target.value)} placeholder="Robin Berg" autoComplete="name" maxLength={200} required />
          <p className="text-xs text-muted-foreground">Candidates you reveal see who they are talking to.</p>
        </div>
        <div className="space-y-2">
          <Label htmlFor="work-email">Work email</Label>
          <Input
            id="work-email"
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="robin@acme.dk"
            autoComplete="email"
            required
          />
          <p className="text-xs text-muted-foreground">You sign in with this.</p>
        </div>
      </Panel>
      <p className="text-sm text-muted-foreground">
        Already registered?{' '}
        <Link to="/v2/employer/sign-in" className="font-medium text-foreground underline">
          Sign in
        </Link>
      </p>
      <StepFooter back="/v2" error={error}>
        <ActionButton type="submit" busy={busy} busyLabel="Creating your account">
          Create account <ArrowRight aria-hidden />
        </ActionButton>
      </StepFooter>
    </form>
  )
}

/** Without a job named: carry on with an unfinished one, or start one from the demo ad. */
function StartJob({ company, fresh }: { company: string; fresh: boolean }) {
  const navigate = useNavigate()
  const unfinished = useResource(() => (fresh ? Promise.resolve(null) : unfinishedJob(company)), `${company}:${fresh}`)
  const { busy, error, run } = useAction()
  if (unfinished.data) return <Navigate to={stepUrl(unfinished.data.has_rubric ? 'rubric' : 'job', unfinished.data.name, fresh)} replace />
  if (unfinished.loading) return <LoadingStep />
  const start = () =>
    run(async () => {
      const job = await newDemoJob(company)
      navigate(stepUrl('job', job.name, fresh), { replace: true })
    })
  return (
    <div className="space-y-6">
      <StepTitle title={fresh ? 'A new job' : 'Your first job'}>Candidates read the ad on the job board. You check what they're ranked on next.</StepTitle>
      <DemoBanner>Every job uses the Fjord Grocery demo ad for now, so its rubric is a free recording instead of a paid model call.</DemoBanner>
      <Panel className="flex flex-wrap items-center gap-4">
        <span className="grid size-10 place-items-center rounded-lg bg-accent text-accent-foreground">
          <FileText className="size-5" aria-hidden />
        </span>
        <div className="min-w-0 flex-1">
          <div className="font-medium">Senior Data Scientist, Pricing and Forecasting</div>
          <div className="text-sm text-muted-foreground">Fjord Grocery's ad, with a recorded rubric</div>
        </div>
        <Button onClick={start} disabled={busy}>
          Use the demo ad <ArrowRight aria-hidden />
        </Button>
      </Panel>
      <LaterPanel title="Paste your own ad">We read it and draft the rubric for you to check. It takes a paid model call, so it's off in the demo.</LaterPanel>
      <StepFooter back={fresh ? '/v2/employer/jobs' : '/v2'} error={error ?? (unfinished.error ? describeError(unfinished.error) : undefined)}>
        {null}
      </StepFooter>
    </div>
  )
}

function JobStep({ job, fresh }: { job: string; fresh: boolean }) {
  const summary = useResource(() => api.job(job), job)
  if (summary.error) return <p role="alert" className="text-sm text-destructive">{describeError(summary.error)}</p>
  if (!summary.data) return <LoadingStep />
  return <JobForm summary={summary.data} fresh={fresh} />
}

function JobForm({ summary, fresh }: { summary: JobSummary; fresh: boolean }) {
  const navigate = useNavigate()
  const [draft, setDraft] = useState(() => boardDraft(summary.ad))
  const { busy, error, run } = useAction()
  const problem = boardProblem(draft)
  const go = () =>
    run(async () => {
      if (boardChanged(summary.ad, draft)) await api.setAd(summary.name, withBoard(summary.ad, draft))
      if (!summary.has_rubric) await api.extractRubric(summary.name)
      navigate(stepUrl('rubric', summary.name, fresh))
    })
  return (
    <div className="space-y-6">
      <StepTitle title={fresh ? 'A new job' : 'Your first job'}>Candidates read the ad on the job board. You check what they're ranked on next.</StepTitle>
      {summary.demo && <DemoBanner>Every job uses the Fjord Grocery demo ad for now, so its rubric is a free recording instead of a paid model call.</DemoBanner>}
      <AdPanel ad={summary.ad.ad} title={jobTitle(summary)} />
      <section aria-labelledby="board-title" className="space-y-3">
        <div>
          <h2 id="board-title" className="text-lg font-semibold tracking-tight">
            On the job board
          </h2>
          <p className="text-sm text-muted-foreground">You can change these any time, also once candidates have connected.</p>
        </div>
        <Panel>
          <BoardFields value={draft} onChange={setDraft} />
        </Panel>
      </section>
      <StepFooter back={fresh ? '/v2/employer/jobs' : '/v2'} status={problem ?? undefined} error={error}>
        <ActionButton onClick={go} busy={busy} busyLabel="Reading the ad" disabled={!!problem}>
          {summary.has_rubric ? 'Continue' : 'Draft the rubric'} <ArrowRight aria-hidden />
        </ActionButton>
      </StepFooter>
    </div>
  )
}

function RubricStep({ job, fresh }: { job: string; fresh: boolean }) {
  const summary = useResource(() => api.job(job), `job:${job}`)
  const rubric = useResource(() => api.rubric(job), `rubric:${job}`)
  // For suggestions and colours only: without them, skills are typed and "Other".
  const known = useResource(() => api.skills(), 'skills').data ?? []
  const experiences = useResource(() => api.trackRecord(), 'track-record').data ?? []
  if (summary.data && !summary.data.has_rubric) return <Navigate to={stepUrl('job', job, fresh)} replace />
  const failed = summary.error ?? rubric.error
  if (failed) return <p role="alert" className="text-sm text-destructive">{describeError(failed)}</p>
  if (!summary.data || !rubric.data) return <LoadingStep label="Loading the rubric" />
  return <RubricForm summary={summary.data} rubric={rubric.data} known={known} experiences={experiences} fresh={fresh} />
}

function RubricForm({
  summary,
  rubric,
  known,
  experiences,
  fresh,
}: {
  summary: JobSummary
  rubric: Rubric
  known: TaxonomySkill[]
  experiences: string[]
  fresh: boolean
}) {
  const navigate = useNavigate()
  const [form, setForm] = useState(() => rubricForm(rubric, summary))
  const { busy, error, run } = useAction()
  const problem = rubricProblem(form)
  const kept = form.criteria.filter((c) => c.keep)
  const approve = () =>
    run(async () => {
      await api.saveRubric(summary.name, { ...cleanForm(form), approve: true })
      navigate(stepUrl('live', summary.name, fresh))
    })
  return (
    <div className="space-y-6">
      <StepTitle title="Check what candidates are ranked on">
        We drafted it from your ad, and each criterion quotes the line it comes from. Candidates never see it.
      </StepTitle>
      <RubricEditor form={form} onChange={setForm} quotes={new Map(rubric.criteria.map((c) => [c.id, c.source_quote]))} known={known} experiences={experiences} />
      <StepFooter
        back={stepUrl('job', summary.name, fresh)}
        status={problem ?? `${count(kept.length, 'criterion', 'criteria')} · ${count(kept.filter((c) => c.kind === 'must_have').length, 'must-have')}`}
        error={error}
      >
        <ActionButton onClick={approve} busy={busy} busyLabel="Posting" disabled={!!problem}>
          Approve and post <ArrowRight aria-hidden />
        </ActionButton>
      </StepFooter>
    </div>
  )
}

function LiveStep({ job, fresh }: { job: string; fresh: boolean }) {
  const navigate = useNavigate()
  const listing = useResource(() => api.listing(job), job)
  const { busy, error, run } = useAction()
  // Not on the board yet: its rubric isn't approved.
  if (listing.error) return <Navigate to={stepUrl('rubric', job, fresh)} replace />
  if (!listing.data) return <LoadingStep />
  const l = listing.data
  const connected = l.counts?.connected ?? 0
  const start = () =>
    run(async () => {
      if (connected > 0) await api.match(job, 'baseline')
      navigate(`/v2/employer/jobs/${encodeURIComponent(job)}`)
    })
  return (
    <div className="space-y-6">
      <section aria-labelledby="live-title" className="flex flex-wrap items-center gap-4 rounded-2xl border border-ring/40 bg-accent/50 p-6">
        <span className="grid size-12 shrink-0 place-items-center rounded-full bg-ring/15 text-accent-foreground">
          <PartyPopper className="size-6" aria-hidden />
        </span>
        <div className="min-w-0 flex-1">
          <h1 id="live-title" className="font-heading text-3xl font-semibold tracking-tight">
            Your job is on the board
          </h1>
          <p className="text-muted-foreground">Candidates it fits can connect to it now, in one click: that's their application.</p>
        </div>
      </section>
      <section aria-labelledby="preview-title" className="space-y-3">
        <h2 id="preview-title" className="text-lg font-semibold tracking-tight">
          How candidates see it
        </h2>
        <BoardPreview listing={l} />
      </section>
      <Panel className="flex flex-wrap items-center gap-4">
        <span className="grid size-10 place-items-center rounded-lg bg-accent text-accent-foreground">
          <Users className="size-5" aria-hidden />
        </span>
        <div className="min-w-0 flex-1">
          <div className="font-heading text-xl font-semibold">{count(connected, 'candidate')} connected</div>
          <div className="text-sm text-muted-foreground">
            {connected
              ? "They chose to be ranked for it. You see them anonymised, with why they rank where they do, until you reveal them."
              : 'Rank them as they connect. You see them anonymised until you reveal them.'}
          </div>
        </div>
      </Panel>
      {l.demo && connected > 0 && <DemoBanner>The candidates connected to a demo job are made up, and so are their profiles.</DemoBanner>}
      <StepFooter back={stepUrl('rubric', job, fresh)} error={error}>
        <ActionButton onClick={start} busy={busy} busyLabel="Ranking">
          {connected ? 'Rank them and see the shortlist' : 'Go to your job'} <ArrowRight aria-hidden />
        </ActionButton>
      </StepFooter>
    </div>
  )
}
