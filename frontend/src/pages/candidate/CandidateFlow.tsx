import { PlayCircle, UserRound } from 'lucide-react'
import { Navigate, Outlet, useParams } from 'react-router'

import { DemoButton } from '@/components/DemoButton'
import { SignIn } from '@/components/SignIn'
import { SignOutFirst } from '@/components/SignOutFirst'
import { ErrorAlert, Loading } from '@/components/states'
import { Steps } from '@/components/Steps'
import { Badge } from '@/components/ui/badge'
import { useSignInAgain } from '@/components/useSignInAgain'
import { useAccount } from '@/lib/account'
import { api } from '@/lib/api'
import { useResource } from '@/lib/useResource'
import { interviewed, type CandidateContext } from '@/pages/candidate/context'

/** The candidate side's start: your own account once signed in, else the sign-in. */
export function CandidateHome() {
  return (
    <SignOutFirst side="candidate">
      <CandidateStart />
    </SignOutFirst>
  )
}

function CandidateStart() {
  const account = useAccount('candidate')
  if (account === undefined) return <Loading />
  if (account) return <Navigate to={`/candidates/${encodeURIComponent(account)}`} replace />
  return (
    <SignIn
      side="candidate"
      title="Sign in as a candidate"
      intro="Upload your material once, check the profile we build from it, and answer a few questions. Employers only see profiles you approve."
      demo={
        <DemoButton create={api.createDemoCandidate} to={(n) => `/candidates/${n}/material`} variant="outline">
          <PlayCircle aria-hidden /> Try the John Doe demo
        </DemoButton>
      }
    >
      <p className="text-sm text-muted-foreground">
        Just looking? The John Doe demo needs no account: it replays recorded answers, so it costs nothing.
      </p>
    </SignIn>
  )
}

/** A candidate's steps: material, review, questions, profile, dashboard and the job board. */
export function CandidateFlow() {
  const { name = '' } = useParams()
  const summary = useResource(() => api.candidate(name), name)
  useSignInAgain('candidate', summary.error)

  if (!summary.data) {
    return summary.error ? (
      <ErrorAlert error={summary.error} title={`Couldn't open ${name}`} />
    ) : (
      <Loading />
    )
  }
  const s = summary.data
  const steps = [
    { to: 'material', label: 'Material', done: s.has_profile },
    { to: 'review', label: 'Review', done: s.approved, locked: !s.has_profile },
    { to: 'questions', label: 'Questions', done: interviewed(s), locked: !s.approved },
    { to: 'profile', label: 'Profile', done: s.approved, locked: !s.has_profile },
    { to: 'dashboard', label: 'Dashboard', done: false, locked: !s.has_profile },
    // Anyone can read the board; connecting to a job needs an approved profile.
    { to: 'jobs', label: 'Jobs', done: false },
  ]
  const context: CandidateContext = { name, summary: s, refresh: summary.reload }
  return (
    <>
      <div className="mb-4 flex items-center gap-2 text-sm text-muted-foreground">
        <UserRound className="size-4" aria-hidden />
        <span className="font-medium text-foreground">{name}</span>
        {s.demo && (
          <Badge variant="secondary" title="Replays recorded answers: free">
            Demo
          </Badge>
        )}
      </div>
      <Steps steps={steps} label="Your steps" />
      <Outlet context={context} />
    </>
  )
}
