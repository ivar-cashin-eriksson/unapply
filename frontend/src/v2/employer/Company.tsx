import { ArrowRight, LogOut } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router'

import { ErrorAlert, Loading } from '@/components/states'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { signOut } from '@/lib/account'
import { api, ApiError } from '@/lib/api'
import { day } from '@/lib/format'
import type { EmployerAccount } from '@/lib/types'
import { useResource } from '@/lib/useResource'
import { CompanyMark } from '@/v2/components/brand'
import { PageHeader, Panel, Section } from '@/v2/components/layout'
import { DemoBanner, LaterPanel } from '@/v2/components/later'
import { ActionButton } from '@/v2/components/steps'
import { useEmployer } from '@/v2/employer/context'
import { useAction } from '@/v2/useAction'

/** The account (none for a company tried without one), or null. */
async function loadAccount(company: string): Promise<EmployerAccount | null> {
  try {
    return await api.employerAccount(company)
  } catch (e) {
    if (e instanceof ApiError && e.status === 404) return null
    throw e
  }
}

/** The company's account: who registered it and the email they sign in by; what comes later. */
export function Company() {
  const { company } = useEmployer()
  const navigate = useNavigate()
  const account = useResource(() => loadAccount(company), company)
  if (account.error) return <ErrorAlert error={account.error} title="Couldn't load the account" />
  if (account.data === undefined) return <Loading />
  return (
    <div className="space-y-10">
      <PageHeader
        eyebrow="Company"
        title={
          <span className="flex items-center gap-3">
            <CompanyMark name={company} size="lg" /> {company}
          </span>
        }
        description={account.data ? `Registered ${day(account.data.created_at)}.` : undefined}
        actions={
          <Button
            variant="outline"
            onClick={() => {
              signOut('employer')
              navigate('/v2')
            }}
          >
            <LogOut aria-hidden /> Sign out
          </Button>
        }
      />
      <div className="grid gap-10 lg:grid-cols-2">
        <Section title="Your account" description="Candidates you reveal see your name on your messages.">
          {account.data ? (
            <AccountForm key={account.data.email} account={account.data} onSaved={account.set} />
          ) : (
            <DemoBanner
              action={
                <Button asChild size="sm">
                  <Link to="/v2/employer/setup/account">
                    Create an account <ArrowRight aria-hidden />
                  </Link>
                </Button>
              }
            >
              You're trying the employer side as {company}, which has no account here. Create one to post jobs as your own company.
            </DemoBanner>
          )}
        </Section>
        <div className="space-y-6">
          <LaterPanel title="Your team">Invite colleagues to read candidates, message them and approve rubrics with you.</LaterPanel>
          <LaterPanel title="Reveals and billing">
            Each job comes with 10 reveals, and a reveal is what you'll pay for: no payment is taken in this version.
          </LaterPanel>
          <LaterPanel title="Your company page">A page candidates can read about you, linked from each of your jobs.</LaterPanel>
        </div>
      </div>
    </div>
  )
}

function AccountForm({ account, onSaved }: { account: EmployerAccount; onSaved: (account: EmployerAccount) => void }) {
  const [name, setName] = useState(account.name)
  const [email, setEmail] = useState(account.email)
  const [saved, setSaved] = useState(false)
  const { busy, error, run } = useAction()
  const changed = name.trim() !== account.name || email.trim().toLowerCase() !== account.email
  const submit = (e: FormEvent) => {
    e.preventDefault()
    void run(async () => {
      onSaved(await api.saveEmployerAccount(account.company, { name: name.trim(), email: email.trim() }))
      setSaved(true)
    })
  }
  return (
    <form onSubmit={submit}>
      <Panel className="space-y-4">
        <div className="space-y-2">
          <Label htmlFor="account-name">Your name</Label>
          <Input
            id="account-name"
            value={name}
            maxLength={200}
            required
            onChange={(e) => {
              setName(e.target.value)
              setSaved(false)
            }}
          />
        </div>
        <div className="space-y-2">
          <Label htmlFor="account-email">Work email</Label>
          <Input
            id="account-email"
            type="email"
            value={email}
            required
            onChange={(e) => {
              setEmail(e.target.value)
              setSaved(false)
            }}
          />
          <p className="text-xs text-muted-foreground">You sign in with this.</p>
        </div>
        <div className="flex flex-wrap items-center justify-end gap-3 border-t pt-4">
          {error && (
            <p role="alert" className="mr-auto text-sm text-destructive">
              {error}
            </p>
          )}
          {saved && !error && (
            <p role="status" className="mr-auto text-sm text-muted-foreground">
              Saved.
            </p>
          )}
          <ActionButton type="submit" busy={busy} busyLabel="Saving" disabled={!changed}>
            Save
          </ActionButton>
        </div>
      </Panel>
    </form>
  )
}
