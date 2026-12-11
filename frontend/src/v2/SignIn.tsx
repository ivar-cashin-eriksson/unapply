import { ArrowRight, LoaderCircle } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router'

import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { signIn } from '@/lib/account'
import { api, describeError } from '@/lib/api'
import { Logo, ThemeToggle } from '@/v2/components/brand'
import { Panel } from '@/v2/components/layout'

/**
 * Signing in by email. Make-believe for the demo: there are no passwords yet.
 * A candidate who hasn't finished setting up continues where they left off.
 */
export function SignIn() {
  const navigate = useNavigate()
  const [email, setEmail] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string>()

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setBusy(true)
    setError(undefined)
    try {
      const { name } = await api.signInCandidate(email.trim())
      signIn('candidate', name)
      const candidate = await api.candidate(name)
      if (!candidate.has_profile) navigate('/v2/candidate/setup/material')
      else if (!candidate.approved) navigate('/v2/candidate/setup/review')
      // Setting up ends by connecting to a job; without one, it isn't finished.
      else if ((await api.connections(name)).length === 0) navigate('/v2/candidate/setup/jobs')
      else navigate('/v2/candidate')
    } catch (err) {
      setError(describeError(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="flex min-h-svh flex-col">
      <header className="mx-auto flex h-16 w-full max-w-3xl items-center justify-between px-6">
        <Logo />
        <ThemeToggle />
      </header>
      <main id="main" className="mx-auto w-full max-w-md flex-1 space-y-6 px-6 pt-16">
        <h1 className="text-3xl font-semibold tracking-tight">Sign in</h1>
        <form onSubmit={submit} className="space-y-4">
          <Panel className="space-y-2">
            <Label htmlFor="email">Email</Label>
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
          <Link to="/v2/candidate/setup/account" className="font-medium text-foreground underline">
            Create an account
          </Link>
        </p>
      </main>
    </div>
  )
}
