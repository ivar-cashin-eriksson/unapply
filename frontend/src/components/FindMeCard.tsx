import { Loader2, Save, UserSearch } from 'lucide-react'
import { useEffect, useId, useState } from 'react'
import { toast } from 'sonner'

import { ChosenSkills } from '@/components/ChosenSkills'
import { Field, ListInput, WorkModes } from '@/components/fields'
import { SkillSearch } from '@/components/SkillSearch'
import { ErrorAlert, Loading } from '@/components/states'
import { WhyDisabled } from '@/components/WhyDisabled'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { api } from '@/lib/api'
import { day, SENIORITIES } from '@/lib/format'
import type { Discoverability, DiscoveryCriteria, Seniority } from '@/lib/types'
import { skillOptions } from '@/lib/skillSearch'
import { useResource } from '@/lib/useResource'

interface Props {
  candidate: string
  approved: boolean
  /** Told whether there are changes not saved yet, for the page's guard. */
  onDirty: (dirty: boolean) => void
}

/** "Let employers find me": off by default, and for which jobs. Saved only on a button. */
export function FindMeCard(props: Props) {
  const loaded = useResource(() => api.discoverability(props.candidate), props.candidate)
  return (
    <Card className="mt-8" role="region" aria-label="Let employers find me">
      <CardHeader>
        <CardTitle className="flex flex-wrap items-center gap-2 text-base">
          <UserSearch className="size-4 text-primary" aria-hidden /> Let employers find me
          {loaded.data && (
            <Badge variant={loaded.data.on ? 'default' : 'secondary'}>{loaded.data.on ? 'On' : 'Off'}</Badge>
          )}
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-4 text-sm">
        <p className="text-muted-foreground">
          While this is on, employers whose job matches what you choose below can find your profile without your name or
          contact details, rank it for that job, and reveal you: then they see who you are and can invite you to connect.
          You can turn it off at any time. Employers who already revealed you keep what they saw and your messages.
        </p>
        {loaded.data ? (
          <FindMeForm {...props} saved={loaded.data} onSaved={loaded.set} />
        ) : loaded.error ? (
          <ErrorAlert error={loaded.error} />
        ) : (
          <Loading />
        )}
      </CardContent>
    </Card>
  )
}

function criteriaOf(d: Discoverability): DiscoveryCriteria {
  const { seniorities, locations, work_modes, skills, title_words, salary_min, salary_currency } = d
  return { seniorities, locations, work_modes, skills, title_words, salary_min, salary_currency }
}

function FindMeForm({
  candidate,
  approved,
  onDirty,
  saved,
  onSaved,
}: Props & { saved: Discoverability; onSaved: (d: Discoverability) => void }) {
  const [form, setForm] = useState(() => criteriaOf(saved))
  const [busy, setBusy] = useState(false)
  const options = skillOptions(useResource(() => api.skills(), 'skills').data ?? [])
  const [error, setError] = useState<unknown>(null)
  const ids = useId()
  const dirty = JSON.stringify(form) !== JSON.stringify(criteriaOf(saved))
  useEffect(() => onDirty(dirty), [dirty, onDirty])
  const change = (part: Partial<DiscoveryCriteria>) => setForm((f) => ({ ...f, ...part }))

  async function run(action: () => Promise<Discoverability>, done: string) {
    setBusy(true)
    setError(null)
    try {
      const next = await action()
      setForm(criteriaOf(next))
      onSaved(next)
      toast.success(done)
    } catch (e) {
      setError(e)
    } finally {
      setBusy(false)
    }
  }

  function toggleSeniority(value: Seniority, on: boolean) {
    change({
      seniorities: SENIORITIES.map((s) => s.value).filter((s) =>
        s === value ? on : form.seniorities.includes(s),
      ),
    })
  }

  return (
    <>
      <p>Which jobs? Leave anything empty to accept any.</p>
      <fieldset className="flex flex-wrap items-center gap-4">
        <legend className="mb-1.5 font-medium">Seniority</legend>
        {SENIORITIES.map((s) => (
          <span key={s.value} className="flex items-center gap-1.5">
            <Checkbox
              id={`${ids}-${s.value}`}
              checked={form.seniorities.includes(s.value)}
              onCheckedChange={(v) => toggleSeniority(s.value, v === true)}
            />
            <Label htmlFor={`${ids}-${s.value}`}>{s.label}</Label>
          </span>
        ))}
      </fieldset>
      <div className="space-y-1.5">
        <p className="font-medium">Work mode</p>
        <WorkModes label="Work modes you want" value={form.work_modes} onChange={(work_modes) => change({ work_modes })} />
      </div>
      <div className="grid gap-4 sm:grid-cols-3">
        <Field label="Locations" hint="Separated by commas. Remote jobs always count.">
          {(id) => <ListInput id={id} value={form.locations} onChange={(locations) => change({ locations })} />}
        </Field>
        <div className="space-y-1.5">
          <SkillSearch
            label="Skills"
            skills={options.names.filter((n) => !form.skills.includes(n))}
            categories={options.categories}
            aliases={options.aliases}
            allowNew
            onPick={(s) => change({ skills: [...form.skills, s] })}
          />
          <p className="text-xs text-muted-foreground">The ad names at least one of these.</p>
          <ChosenSkills
            skills={form.skills}
            onRemove={(s) => change({ skills: form.skills.filter((k) => k !== s) })}
          />
        </div>
        <Field label="Words in the job title" hint="The title has at least one of these.">
          {(id) => <ListInput id={id} value={form.title_words} onChange={(title_words) => change({ title_words })} />}
        </Field>
        <Field label="Lowest yearly salary" hint="Skips jobs that say they pay less.">
          {(id) => (
            <Input
              id={id}
              type="number"
              min={0}
              value={form.salary_min ?? ''}
              onChange={(e) =>
                change({ salary_min: e.target.value ? Math.max(0, Math.round(Number(e.target.value))) : null })
              }
            />
          )}
        </Field>
        <Field label="Salary currency" hint="Such as DKK.">
          {(id) => (
            <Input
              id={id}
              maxLength={3}
              value={form.salary_currency ?? ''}
              onChange={(e) => change({ salary_currency: e.target.value.toUpperCase() || null })}
            />
          )}
        </Field>
      </div>
      {!approved && <p>Approve your profile first: only approved profiles can be found.</p>}
      {saved.on && saved.enabled_at && <p className="text-muted-foreground">On since {day(saved.enabled_at)}.</p>}
      <ErrorAlert error={error} title="Couldn't save" />
      <div className="flex flex-wrap gap-2">
        {saved.on ? (
          <>
            <WhyDisabled reason={!dirty && 'Nothing has changed'}>
              <Button
                size="sm"
                disabled={busy || !dirty}
                onClick={() => run(() => api.saveDiscoverability(candidate, form), 'Saved.')}
              >
                <Save aria-hidden /> Save changes
              </Button>
            </WhyDisabled>
            <Button
              size="sm"
              variant="outline"
              disabled={busy}
              onClick={() => run(() => api.stopDiscoverability(candidate), 'Employers can no longer find you.')}
            >
              Turn off
            </Button>
          </>
        ) : (
          <WhyDisabled reason={!approved && 'Approve your profile first'}>
            <Button
              size="sm"
              disabled={busy || !approved}
              onClick={() => run(() => api.saveDiscoverability(candidate, form), 'Employers can now find you.')}
            >
              {busy ? <Loader2 className="animate-spin" aria-hidden /> : <UserSearch aria-hidden />}
              Turn on
            </Button>
          </WhyDisabled>
        )}
      </div>
    </>
  )
}
