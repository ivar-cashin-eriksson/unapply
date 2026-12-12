import { ArrowLeft, ArrowRight, FileText } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { Link, Navigate, useNavigate, useParams, useSearchParams } from 'react-router'

import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { signIn, useAccount } from '@/lib/account'
import { api, describeError } from '@/lib/api'
import { useResource } from '@/lib/useResource'
import { Logo, ThemeToggle } from '@/v2/components/brand'
import { Panel } from '@/v2/components/layout'
import { DemoBanner, LaterPanel } from '@/v2/components/later'
import { Stepper } from '@/v2/components/setup'
import { ConnectJobs } from '@/v2/candidate/ConnectJobs'
import { Preferences } from '@/v2/candidate/Preferences'
import { ReviewProfile } from '@/v2/candidate/ReviewProfile'
import { ActionButton, StepFooter, StepTitle } from '@/v2/candidate/steps'
import { useAction } from '@/v2/candidate/useAction'

const STEPS = [
  { path: 'account', label: 'Account' },
  { path: 'material', label: 'Material' },
  { path: 'review', label: 'Review profile' },
  { path: 'preferences', label: 'Preferences' },
  { path: 'jobs', label: 'Connect' },
] as const

type StepPath = (typeof STEPS)[number]['path']

const stepUrl = (path: StepPath) => `/v2/candidate/setup/${path}`

/**
 * Creating an account, once: register, see the material, approve the profile, say what
 * you're looking for, and connect to at least one job that fits. Then Home, which asks the questions about gaps in the profile. Every step works on the real candidate in the database. For now every
 * candidate is a John Doe demo: John's material, and recorded answers instead of
 * paid model calls.
 */
export function Setup() {
  const { step } = useParams()
  const name = useAccount('candidate')
  // Opened from the profile to change one part: back to the profile after, no stepper.
  const [params] = useSearchParams()
  const fromProfile = params.get('then') === 'profile' && (step === 'review' || step === 'preferences')
  const profile = '/v2/candidate/profile'
  const index = STEPS.findIndex((s) => s.path === step)
  // Questions were the last step; they are on Home now.
  if (step === 'questions') return <Navigate to="/v2/candidate" replace />
  if (index < 0) return <Navigate to={stepUrl('account')} replace />
  // Every step after registering needs to know who the candidate is.
  if (step !== 'account' && !name) return <Navigate to={stepUrl('account')} replace />

  return (
    <div className="min-h-svh">
      <header className="mx-auto flex h-16 max-w-3xl items-center justify-between px-6">
        <Logo />
        <ThemeToggle />
      </header>
      <main id="main" className="mx-auto max-w-3xl space-y-8 px-6 pt-8 pb-28">
        {fromProfile ? (
          <Link to={profile} className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
            <ArrowLeft className="size-4" aria-hidden /> Your profile
          </Link>
        ) : (
          <Stepper steps={STEPS.map((s) => s.label)} current={index} />
        )}
        {step === 'account' && <Account />}
        {step === 'material' && <Material name={name!} />}
        {step === 'review' && <ReviewProfile name={name!} back={fromProfile ? profile : stepUrl('material')} next={fromProfile ? profile : stepUrl('preferences')} />}
        {step === 'preferences' && <Preferences name={name!} back={fromProfile ? profile : stepUrl('review')} next={fromProfile ? profile : stepUrl('jobs')} done={fromProfile ? 'Save' : 'Finish'} />}
        {step === 'jobs' && <ConnectJobs name={name!} back={stepUrl('preferences')} next="/v2/candidate" />}
      </main>
    </div>
  )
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
      <DemoBanner>
        Your account uses John Doe's material, and recorded answers instead of paid model calls. Uploading your own
        files comes later.
      </DemoBanner>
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
