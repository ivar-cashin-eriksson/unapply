import { ArrowLeft, ArrowRight, PartyPopper } from 'lucide-react'
import { useState } from 'react'
import { Link, useParams, useSearchParams } from 'react-router'

import { ErrorAlert, Loading } from '@/components/states'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '@/components/ui/alert-dialog'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Label } from '@/components/ui/label'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { api, describeError } from '@/lib/api'
import { day } from '@/lib/format'
import type { FillState, JobSummary, Overview } from '@/lib/types'
import { useResource } from '@/lib/useResource'
import { JobStatusPill, Pipeline } from '@/v2/components/hiring'
import { PageHeader, Panel } from '@/v2/components/layout'
import { DemoBanner, DemoButton } from '@/v2/components/later'
import { Celebration } from '@/v2/components/listing'
import { CandidatesTab } from '@/v2/employer/Candidates'
import { jobPage } from '@/v2/employer/context'
import { FindTab } from '@/v2/employer/Find'
import { InsightsTab } from '@/v2/employer/Insights'
import { JobSettings } from '@/v2/employer/JobSettings'
import { jobStatus, jobTitle } from '@/v2/hiring'
import { useAction } from '@/v2/useAction'

const TABS = ['candidates', 'find', 'insights', 'ad'] as const
type Tab = (typeof TABS)[number]

/** A job, and its candidates in aggregate: the overview records nothing in the audit log. */
async function loadJob(name: string): Promise<{ summary: JobSummary; overview: Overview | null; fill: FillState | null }> {
  const summary = await api.job(name)
  const posted = summary.approved || !!summary.filled_at
  const [overview, fill] = await Promise.all([
    posted ? api.overview(name, 'baseline') : null,
    summary.filled_at ? api.fillState(name) : null,
  ])
  return { summary, overview, fill }
}

/**
 * One job: where its candidates got, and tabs for them (ranked, with the next step
 * for each), finding more, the numbers, and the ad and rubric. A draft only offers
 * to finish setting it up.
 */
export function EmployerJob() {
  const { job = '' } = useParams()
  const [params, setParams] = useSearchParams()
  const tab: Tab = (TABS as readonly string[]).includes(params.get('tab') ?? '') ? (params.get('tab') as Tab) : 'candidates'
  const data = useResource(() => loadJob(job), job)
  // Played demo candidates change what the tabs show: they load again.
  const [round, setRound] = useState(0)

  if (data.error) return <ErrorAlert error={data.error} title="Couldn't load the job" />
  if (!data.data) return <Loading />
  const { summary, overview, fill } = data.data
  const status = jobStatus(summary)
  const title = jobTitle(summary)
  const back = (
    <Link to="/v2/employer/jobs" className="mb-4 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
      <ArrowLeft className="size-4" aria-hidden /> Your jobs
    </Link>
  )

  if (status === 'draft' || !overview)
    return (
      <div>
        {back}
        <PageHeader eyebrow={<JobStatusPill status="draft" />} title={title} description="Not on the board yet: candidates can't find it until you approve its rubric." />
        <Panel className="flex flex-wrap items-center justify-between gap-4">
          <p className="text-sm text-muted-foreground">
            {summary.has_rubric ? 'Its rubric is drafted. Check it, and approve it to post the job.' : "Check what shows on the board, and we'll draft its rubric."}
          </p>
          <Button asChild>
            <Link to={`/v2/employer/setup/${summary.has_rubric ? 'rubric' : 'job'}?job=${encodeURIComponent(summary.name)}&new=1`}>
              Finish posting it <ArrowRight aria-hidden />
            </Link>
          </Button>
        </Panel>
      </div>
    )

  const changed = () => void data.reload()
  const hired = fill?.candidates.filter((c) => c.hired).map((c) => c.name) ?? []
  return (
    <div className="space-y-6">
      <div>
        {back}
        <PageHeader
          eyebrow={
            <span className="flex flex-wrap items-center gap-2">
              <JobStatusPill status={status} />
              <span>
                {summary.ad.company ?? summary.employer} · {summary.ad.vacancies === 1 ? '1 vacancy' : `${summary.ad.vacancies} vacancies`} · rubric version{' '}
                {summary.rubric_version}
              </span>
            </span>
          }
          title={title}
          actions={status === 'live' && <FillButton job={summary.name} title={title} onFilled={changed} />}
        />
        {status === 'filled' && summary.filled_at && (
          <div className="mb-6">
            <Celebration title={`Filled on ${day(summary.filled_at)}`}>
              {hired.length ? `You hired ${hired.join(' and ')}. ` : ''}The job is off the board, and its candidates see that it's filled.
            </Celebration>
          </div>
        )}
        <Pipeline counts={overview.counts} to={(step) => (step === 'connected' ? jobPage(summary.name) : `${jobPage(summary.name, 'candidates')}&stage=${STAGE_OF[step]}`)} />
      </div>
      {summary.demo && (
        <PlayCandidates
          job={summary.name}
          filled={status === 'filled'}
          onPlayed={() => {
            setRound((r) => r + 1)
            changed()
          }}
        />
      )}
      <Tabs value={tab} onValueChange={(v) => setParams(v === 'candidates' ? {} : { tab: v })}>
        <TabsList className="max-w-full overflow-x-auto">
          <TabsTrigger value="candidates">Candidates{overview.matched ? ` (${overview.matched})` : ''}</TabsTrigger>
          <TabsTrigger value="find">Find more</TabsTrigger>
          <TabsTrigger value="insights">Insights</TabsTrigger>
          <TabsTrigger value="ad">Ad and rubric</TabsTrigger>
        </TabsList>
        <TabsContent value="candidates" className="mt-6">
          <CandidatesTab key={round} summary={summary} overview={overview} onChanged={changed} />
        </TabsContent>
        <TabsContent value="find" className="mt-6">
          <FindTab key={round} summary={summary} onChanged={changed} />
        </TabsContent>
        <TabsContent value="insights" className="mt-6">
          <InsightsTab overview={overview} />
        </TabsContent>
        <TabsContent value="ad" className="mt-6">
          <JobSettings summary={summary} onSaved={changed} />
        </TabsContent>
      </Tabs>
    </div>
  )
}

/**
 * On a demo job: the made-up candidates don't answer by themselves, so the employer
 * plays them. Those asked to apply apply; those written to write back.
 */
function PlayCandidates({ job, filled, onPlayed }: { job: string; filled: boolean; onPlayed: () => void }) {
  const [said, setSaid] = useState<string>()
  const { busy, error, run } = useAction()
  const play = () =>
    run(async () => {
      const { applied, replied } = await api.playCandidates(job)
      setSaid(
        applied || replied
          ? [applied && `${applied} applied`, replied && `${replied} wrote back`].filter(Boolean).join(', ') + '.'
          : 'No one had anything to answer: ask someone to apply, or write to them.',
      )
      onPlayed()
    })
  return (
    <div className="space-y-1.5">
      <DemoBanner
        action={
          !filled && (
            <DemoButton onClick={() => void play()} disabled={busy}>
              Play the candidates
            </DemoButton>
          )
        }
      >
        A demo job: 12 made-up candidates connected by themselves. They don't answer by themselves either: play them, and those you asked to apply send an
        application, and those you wrote to write back.
      </DemoBanner>
      {(said || error) && (
        <p role={error ? 'alert' : 'status'} className={error ? 'text-sm text-destructive' : 'text-sm text-muted-foreground'}>
          {error ?? said}
        </p>
      )}
    </div>
  )
}

/** The candidate list's filter for each step of the pipeline. */
const STAGE_OF = { connected: 'all', revealed: 'revealed', requested: 'asked', applied: 'applied' } as const

/**
 * Mark the job as filled, naming who was hired from those revealed. For good: the
 * job leaves the board, so it asks first.
 */
function FillButton({ job, title, onFilled }: { job: string; title: string; onFilled: () => void }) {
  const [open, setOpen] = useState(false)
  const [state, setState] = useState<FillState | null>(null)
  const [picked, setPicked] = useState<Set<string>>(new Set())
  const [loadError, setLoadError] = useState<string>()
  const { busy, error, run } = useAction()
  const opened = (next: boolean) => {
    setOpen(next)
    if (!next) return
    setPicked(new Set())
    setLoadError(undefined)
    api.fillState(job).then(setState, (e) => setLoadError(describeError(e)))
  }
  const fill = () =>
    run(async () => {
      await api.fillJob(job, [...picked])
      setOpen(false)
      onFilled()
    })
  return (
    <AlertDialog open={open} onOpenChange={opened}>
      <AlertDialogTrigger asChild>
        <Button variant="outline">
          <PartyPopper aria-hidden /> Mark as filled
        </Button>
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Who did you hire for {title}?</AlertDialogTitle>
          <AlertDialogDescription>
            Filling the job takes it off the board for good, and its candidates see that it's filled. You can't undo it.
          </AlertDialogDescription>
        </AlertDialogHeader>
        {loadError && (
          <p role="alert" className="text-sm text-destructive">
            {loadError}
          </p>
        )}
        {state && state.candidates.length === 0 && (
          <p className="text-sm text-muted-foreground">You haven't revealed anyone yet. Reveal the people you hire first: a job is filled by naming them.</p>
        )}
        {state && state.candidates.length > 0 && (
          <ul className="space-y-2" aria-label="Revealed candidates">
            {state.candidates.map((c) => (
              <li key={c.profile_id} className="flex items-center gap-2.5">
                <Checkbox
                  id={`hire-${c.profile_id}`}
                  checked={picked.has(c.profile_id)}
                  onCheckedChange={(v) => {
                    const next = new Set(picked)
                    if (v === true) next.add(c.profile_id)
                    else next.delete(c.profile_id)
                    setPicked(next)
                  }}
                />
                <Label htmlFor={`hire-${c.profile_id}`} className="font-normal">
                  {c.name}
                </Label>
              </li>
            ))}
          </ul>
        )}
        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}
        <AlertDialogFooter>
          <AlertDialogCancel>Cancel</AlertDialogCancel>
          <AlertDialogAction
            disabled={busy || picked.size === 0}
            onClick={(e) => {
              e.preventDefault()
              void fill()
            }}
          >
            {picked.size > 1 ? `Hire ${picked.size} and fill the job` : 'Fill the job'}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}
