import { ArrowRight, LoaderCircle } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router'

import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { signIn, type Side } from '@/lib/account'
import { api, describeError } from '@/lib/api'
import { useResource } from '@/lib/useResource'
import { CompanyMark, Logo, ThemeToggle } from '@/v2/components/brand'
import { Panel } from '@/v2/components/layout'
import { DemoBanner } from '@/v2/components/later'
import { employerStart } from '@/v2/hiring'
import { useSide } from '@/v2/useSide'

/** Where a candidate goes on signing in: on with setting up until it's done, else Home. */
async function candidateStart(name: string): Promise<string> {
  const candidate = await api.candidate(name)
  if (!candidate.has_profile) return '/v2/candidate/setup/material'
  if (!candidate.approved) return '/v2/candidate/setup/review'
  // Setting up ends by connecting to a job; without one, it isn't finished.
  if ((await api.connections(name)).length === 0) return '/v2/candidate/setup/jobs'
  return '/v2/candidate'
}

/**
 * Signing in by email, on either side. Make-believe for the demo: there are no
 * passwords yet. Whoever hasn't finished setting up continues where they left off.
 */
export function SignIn({ side = 'candidate' }: { side?: Side }) {
  useSide(side)
  const navigate = useNavigate()
  const [email, setEmail] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string>()
  const employer = side === 'employer'

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setBusy(true)
    setError(undefined)
    try {
      if (employer) {
        const account = await api.signInEmployer(email.trim())
        signIn('employer', account.company)
        navigate(await employerStart(account.company))
      } else {
        const { name } = await api.signInCandidate(email.trim())
        signIn('candidate', name)
        navigate(await candidateStart(name))
      }
    } catch (err) {
      setError(describeError(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div data-side={side} className="flex min-h-svh flex-col">
      <header className="mx-auto flex h-16 w-full max-w-3xl items-center justify-between px-6">
        <Logo side={employer ? 'employer' : undefined} />
        <ThemeToggle />
      </header>
      <main id="main" className="mx-auto w-full max-w-md flex-1 space-y-6 px-6 pt-16 pb-16">
        <div className="space-y-1">
          {employer && <div className="text-sm font-medium text-accent-foreground">For employers</div>}
          <h1 className="text-3xl font-semibold tracking-tight">Sign in</h1>
        </div>
        <form onSubmit={submit} className="space-y-4">
          <Panel className="space-y-2">
            <Label htmlFor="email">{employer ? 'Work email' : 'Email'}</Label>
            <Input
              id="email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              autoComplete="email"
              required
              autoFocus
            />
          </Panel>
          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}
          <Button type="submit" size="lg" className="w-full" disabled={busy}>
            {busy ? <LoaderCircle className="animate-spin" aria-hidden /> : null}
            Sign in {!busy && <ArrowRight aria-hidden />}
          </Button>
        </form>
        <p className="text-center text-sm text-muted-foreground">
          New here?{' '}
          <Link to={employer ? '/v2/employer/setup/account' : '/v2/candidate/setup/account'} className="font-medium text-foreground underline">
            Create an account
          </Link>
        </p>
        {employer && <DemoCompanies />}
      </main>
    </div>
  )
}

/**
 * The companies with jobs here, to try the employer side as one of them without an
 * account: such as the employer of a demo job a candidate connected to.
 */
function DemoCompanies() {
  const navigate = useNavigate()
  const employers = useResource(api.employers, 'employers')
  if (!employers.data?.length) return null
  return (
    <div className="space-y-3 pt-6">
      <DemoBanner>Or try the employer side as one of the companies with jobs here, without signing in.</DemoBanner>
      <ul className="flex flex-wrap gap-2" aria-label="Companies with jobs">
        {employers.data.map((e) => (
          <li key={e.name}>
            <button
              type="button"
              onClick={() => {
                signIn('employer', e.name)
                navigate('/v2/employer')
              }}
              className="flex items-center gap-2 rounded-lg border bg-card py-1.5 pr-3 pl-1.5 text-sm outline-none hover:border-ring/60 focus-visible:ring-3 focus-visible:ring-ring/50"
            >
              <CompanyMark name={e.name} size="sm" />
              {e.name}
            </button>
          </li>
        ))}
      </ul>
    </div>
  )
}
