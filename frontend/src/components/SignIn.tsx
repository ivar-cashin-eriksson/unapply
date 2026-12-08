import { LogIn, UserPlus } from 'lucide-react'
import { useState, type FormEvent, type ReactNode } from 'react'
import { useNavigate } from 'react-router'

import { ErrorAlert, PageHeader } from '@/components/states'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { signIn, type Side } from '@/lib/account'
import { api } from '@/lib/api'
import { NAME_PATTERN, typedName } from '@/lib/format'

const MIN_PASSWORD = 10

interface Props {
  side: Side
  title: string
  intro: ReactNode
  /** The demo buttons. */
  demo: ReactNode
  children?: ReactNode
}

/** A side's sign-in: email and password, or a new account, beside the demos. */
export function SignIn({ side, title, intro, demo, children }: Props) {
  const navigate = useNavigate()
  const [creating, setCreating] = useState(false)
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [name, setName] = useState('')
  const [error, setError] = useState<unknown>(null)
  const [busy, setBusy] = useState(false)
  const candidate = side === 'candidate'
  const company = name.trim().replace(/\s+/g, ' ')
  const named = candidate ? NAME_PATTERN.test(name) : company !== ''
  const ready = email.trim() !== '' && (creating ? named && password.length >= MIN_PASSWORD : password !== '')

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (!ready) return
    setBusy(true)
    setError(null)
    try {
      const account = creating
        ? await api.signUp({
            side,
            email: email.trim(),
            password,
            ...(candidate ? { candidate_name: name } : { company }),
          })
        : await api.logIn(email.trim(), password)
      // An account of the other side opens that side.
      if (account.side !== side) navigate(account.side === 'candidate' ? '/candidates' : '/jobs')
      signIn(account.side, account.name)
    } catch (err) {
      setError(err)
      setBusy(false)
    }
  }

  return (
    <>
      <PageHeader title={title} actions={demo}>
        {intro}
      </PageHeader>
      <div className="grid gap-8 md:grid-cols-[20rem_1fr]">
        <Card className="h-fit">
          <CardHeader>
            <CardTitle className="text-base">{creating ? 'Create an account' : 'Sign in'}</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            <form onSubmit={submit} className="space-y-4">
              {creating && (
                <div className="space-y-1.5">
                  <Label htmlFor="account-name">{candidate ? 'Name' : 'Company'}</Label>
                  <Input
                    id="account-name"
                    value={name}
                    placeholder={candidate ? 'jane-doe' : 'Acme ApS'}
                    autoComplete={candidate ? 'off' : 'organization'}
                    maxLength={candidate ? 64 : 200}
                    aria-invalid={name !== '' && !named}
                    onChange={(e) => setName(candidate ? typedName(e.target.value) : e.target.value)}
                  />
                  {candidate && (
                    <p className="text-xs text-muted-foreground">Lowercase letters, digits, “-” and “_”.</p>
                  )}
                </div>
              )}
              <div className="space-y-1.5">
                <Label htmlFor="email">Email</Label>
                <Input
                  id="email"
                  type="email"
                  value={email}
                  autoComplete="email"
                  onChange={(e) => setEmail(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="password">Password</Label>
                <Input
                  id="password"
                  type="password"
                  value={password}
                  autoComplete={creating ? 'new-password' : 'current-password'}
                  onChange={(e) => setPassword(e.target.value)}
                />
                {creating && (
                  <p className="text-xs text-muted-foreground">At least {MIN_PASSWORD} characters.</p>
                )}
              </div>
              <ErrorAlert error={error} title={creating ? "Couldn't create the account" : "Couldn't sign in"} />
              <Button type="submit" disabled={!ready || busy} className="w-full">
                {creating ? <UserPlus aria-hidden /> : <LogIn aria-hidden />}
                {creating ? 'Create account' : 'Sign in'}
              </Button>
            </form>
            <Button
              variant="link"
              size="sm"
              className="w-full"
              onClick={() => {
                setCreating(!creating)
                setError(null)
              }}
            >
              {creating ? 'Sign in to an account you have' : 'Create an account'}
            </Button>
          </CardContent>
        </Card>
        {children}
      </div>
    </>
  )
}
