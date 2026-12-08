import { ArrowRight, Briefcase, Building2, PlayCircle, Users } from 'lucide-react'
import { useState } from 'react'
import { Outlet, useParams } from 'react-router'

import { DemoButton } from '@/components/DemoButton'
import { SignIn } from '@/components/SignIn'
import { SignOutFirst } from '@/components/SignOutFirst'
import { StartPage, type StartItem } from '@/components/StartPage'
import { ErrorAlert, Loading } from '@/components/states'
import { Steps } from '@/components/Steps'
import { Badge } from '@/components/ui/badge'
import { useSignInAgain } from '@/components/useSignInAgain'
import { signIn, useAccount } from '@/lib/account'
import { api } from '@/lib/api'
import { useResource } from '@/lib/useResource'
import type { JobContext } from '@/pages/employer/context'

/** The employer side's start: your company's jobs once signed in, else the sign-in. */
export function EmployerHome() {
  return (
    <SignOutFirst side="employer">
      <EmployerStart />
    </SignOutFirst>
  )
}

function EmployerStart() {
  const account = useAccount('employer')
  if (account === undefined) return <Loading />
  // Keyed by the account, so the list and form start afresh for another company.
  return account ? <EmployerJobs key={account} company={account} /> : <EmployerSignIn />
}

/** A company's jobs for its start page: the open ones first, then the filled ones, badged. */
async function listedJobs(company: string): Promise<StartItem[]> {
  const [jobs, employers] = await Promise.all([api.jobs(company), api.employers()])
  // Job names are unique, so no need to find the company among the accounts.
  const filled = new Set(employers.flatMap((e) => e.filled))
  return [
    ...jobs.filter((name) => !filled.has(name)),
    ...jobs.filter((name) => filled.has(name)).map((name) => ({ name, badge: 'Filled' })),
  ]
}

/** The signed-in company's jobs: open one, create one or try the demos. */
function EmployerJobs({ company }: { company: string }) {
  return (
    <StartPage
      title="Your jobs"
      intro={`The jobs of ${company}. Paste your job ad, check the rubric we draft from it, and approve it. Candidates never see the rubric. Then see the anonymised shortlist.`}
      list={() => listedJobs(company)}
      create={(name) => api.createJob(name, '', company)}
      to={(name) => `/jobs/${name}/ad`}
      icon={Briefcase}
      noun="job"
      placeholder="senior-data-scientist"
      empty="Create one on the right, or try the Fjord Grocery demo: it replays a recorded rubric, so it costs nothing."
      demo={<JobDemos />}
    />
  )
}

/** The demos, for the signed-in company or, before signing in, for a demo company. */
function JobDemos() {
  return (
    <>
      <DemoButton create={api.createDemoJob} to={(n) => `/jobs/${n}/ad`} variant="outline">
        <PlayCircle aria-hidden /> Try the Fjord Grocery demo
      </DemoButton>
      <DemoButton create={api.createShortlistDemo} to={(n) => `/jobs/${n}/shortlist`} variant="outline">
        <Users aria-hidden /> Try the shortlist demo
      </DemoButton>
    </>
  )
}

function EmployerSignIn() {
  return (
    <SignIn
      side="employer"
      title="Sign in as an employer"
      intro="Post your jobs, draft a rubric from each ad and see an anonymised, explained shortlist."
      demo={<JobDemos />}
    >
      <DemoCompanies />
    </SignIn>
  )
}

/** The invented companies of the demo jobs, which open without an account. */
function DemoCompanies() {
  const companies = useResource(api.demoCompanies, 'demo-companies')
  const [error, setError] = useState<unknown>(null)

  async function open(company: string) {
    setError(null)
    try {
      signIn('employer', (await api.demoSignIn(company)).name)
    } catch (e) {
      setError(e)
    }
  }

  if (!companies.data?.length) return null
  return (
    <section aria-labelledby="companies" className="space-y-3">
      <h2 id="companies" className="text-sm font-medium text-muted-foreground">
        Demo companies
      </h2>
      <ErrorAlert error={error} title="Couldn't open the demo company" />
      <ul className="grid gap-2 sm:grid-cols-2">
        {companies.data.map((company) => (
          <li key={company}>
            <button
              type="button"
              onClick={() => open(company)}
              className="group flex w-full items-center gap-3 rounded-xl border bg-card px-4 py-3 text-left outline-none transition-colors hover:border-primary/40 hover:bg-accent/40 focus-visible:ring-3 focus-visible:ring-ring/50"
            >
              <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-accent text-primary">
                <Building2 className="size-4" aria-hidden />
              </span>
              <span className="min-w-0 flex-1 truncate font-medium">{company}</span>
              <ArrowRight
                className="size-4 text-muted-foreground transition-transform group-hover:translate-x-0.5"
                aria-hidden
              />
            </button>
          </li>
        ))}
      </ul>
    </section>
  )
}

/** A job's steps: the ad, the rubric, finding candidates, the shortlist, and an overview of the candidates. */
export function JobFlow() {
  const { name = '' } = useParams()
  const summary = useResource(() => api.job(name), name)
  useSignInAgain('employer', summary.error)
  if (!summary.data) {
    return summary.error ? <ErrorAlert error={summary.error} title={`Couldn't open ${name}`} /> : <Loading />
  }
  const s = summary.data
  const steps = [
    { to: 'ad', label: 'Job ad', done: s.has_rubric },
    { to: 'rubric', label: 'Rubric', done: s.approved, locked: !s.has_rubric },
    { to: 'find', label: 'Find', done: false, locked: !s.approved },
    { to: 'shortlist', label: 'Shortlist', done: false, locked: !s.approved },
    { to: 'overview', label: 'Overview', done: false, locked: !s.approved },
  ]
  return (
    <>
      <div className="mb-4 flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
        <Briefcase className="size-4" aria-hidden />
        <span className="font-medium text-foreground">
          {s.ad.title && s.ad.company ? `${s.ad.title} · ${s.ad.company}` : name}
        </span>
        {s.demo && (
          <Badge variant="secondary" title="Replays recorded answers: free">
            Demo
          </Badge>
        )}
        {s.filled_at && <Badge variant="secondary">Filled</Badge>}
      </div>
      <Steps steps={steps} label="Job steps" />
      <Outlet context={{ name, summary: s, refresh: summary.reload } satisfies JobContext} />
    </>
  )
}
