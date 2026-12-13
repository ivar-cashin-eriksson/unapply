import { LogOut } from 'lucide-react'
import { useState } from 'react'
import { useNavigate } from 'react-router'

import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { signOut, useAccount } from '@/lib/account'
import { api, describeError } from '@/lib/api'
import type { Contact } from '@/lib/types'
import { useResource } from '@/lib/useResource'
import { Avatar } from '@/v2/components/brand'
import { PageHeader, Panel, Section } from '@/v2/components/layout'
import { LoadingStep } from '@/v2/components/steps'
import { useAction } from '@/v2/useAction'

/** The candidate's settings, opened from their name in the header: contact details and the account. */
export function Settings() {
  const name = useAccount('candidate')!
  const navigate = useNavigate()
  const contact = useResource(() => api.contact(name), name)
  return (
    <div className="max-w-2xl space-y-10">
      <PageHeader title="Settings" description="Your contact details and your account." />
      {contact.error ? (
        <p role="alert" className="text-destructive">
          {describeError(contact.error)}
        </p>
      ) : contact.data ? (
        <ContactDetails name={name} contact={contact.data} onSaved={contact.set} />
      ) : (
        <LoadingStep />
      )}
      <Section title="Account">
        <Panel className="flex flex-wrap items-center gap-3">
          <Avatar initials={name.slice(0, 2).toUpperCase()} />
          <div className="min-w-0 flex-1 text-sm">
            <div className="font-medium">{name}</div>
            <div className="text-muted-foreground">Your username. You sign in with your email.</div>
          </div>
          <Button
            variant="outline"
            onClick={() => {
              signOut('candidate')
              navigate('/v2')
            }}
          >
            <LogOut aria-hidden /> Sign out
          </Button>
        </Panel>
      </Section>
    </div>
  )
}

/** Name and contact details: shown to an employer only when they reveal the candidate. */
function ContactDetails({ name, contact, onSaved }: { name: string; contact: Contact; onSaved: (c: Contact) => void }) {
  const [form, setForm] = useState(contact)
  const { busy, error, run } = useAction()
  const changed = form.name !== contact.name || (form.email ?? '') !== (contact.email ?? '') || (form.phone ?? '') !== (contact.phone ?? '')
  const save = () => run(async () => onSaved(await api.saveContact(name, { name: form.name.trim(), email: form.email?.trim() || null, phone: form.phone?.trim() || null })))
  return (
    <Section title="Contact details" description="An employer sees these only once they reveal you.">
      <Panel>
        <form
          className="space-y-3"
          onSubmit={(e) => {
            e.preventDefault()
            save()
          }}
        >
          {(
            [
              ['name', 'Name', 'name'],
              ['email', 'Email', 'email'],
              ['phone', 'Phone', 'tel'],
            ] as const
          ).map(([key, label, type]) => (
            <div key={key} className="grid grid-cols-[5rem_1fr] items-center gap-3">
              <Label htmlFor={`contact-${key}`} className="text-muted-foreground">
                {label}
              </Label>
              <Input id={`contact-${key}`} type={type} value={form[key] ?? ''} onChange={(e) => setForm({ ...form, [key]: e.target.value })} />
            </div>
          ))}
          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}
          {changed && (
            <div className="flex justify-end gap-2">
              <Button type="button" variant="ghost" size="sm" onClick={() => setForm(contact)} disabled={busy}>
                Undo
              </Button>
              <Button type="submit" size="sm" disabled={busy || !form.name.trim()}>
                Save
              </Button>
            </div>
          )}
        </form>
      </Panel>
    </Section>
  )
}
