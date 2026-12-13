import { ArrowRight, Ban, Building2, FileText, IdCard, MapPin, Wallet, type LucideIcon } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { useNavigate } from 'react-router'

import { Input } from '@/components/ui/input'
import { api, describeError } from '@/lib/api'
import type { Preferences as PreferencesForm, ReviewForm } from '@/lib/types'
import { useResource } from '@/lib/useResource'
import { ChipInput, ToggleTiles } from '@/v2/components/choices'
import { WORK_MODES } from '@/v2/components/kinds'
import { Panel } from '@/v2/components/layout'
import { ActionButton, LoadingStep, SaveBar, StepFooter, StepTitle } from '@/v2/components/steps'
import { useAction } from '@/v2/useAction'


const CURRENCIES = ['DKK', 'SEK', 'NOK', 'EUR', 'GBP', 'USD']

const isEmpty = (p: PreferencesForm) =>
  !p.locations.length && !p.work_modes.length && p.salary_min === null && !p.work_permits.length && !p.dealbreakers.length

/**
 * The last step of setting up: what the candidate is looking for. Filled in with what
 * the material says; jobs that don't fit where, how or the permits are never shown.
 * The profile was approved on the step before, so this saves it again with the
 * preferences changed and nothing else.
 */
export function Preferences({ name, back, next, done = 'Finish' }: { name: string; back: string; next: string; done?: string }) {
  const review = useResource(() => api.review(name), name)
  if (review.error || !review.data)
    return (
      <>
        <Title />
        {review.error ? <p role="alert" className="text-destructive">{describeError(review.error)}</p> : <LoadingStep />}
        <StepFooter back={back}>
          <ActionButton busy={false} busyLabel="Saving" disabled>
            {done} <ArrowRight aria-hidden />
          </ActionButton>
        </StepFooter>
      </>
    )
  return <Editor name={name} form={review.data} back={back} next={next} done={done} />
}

function Title() {
  return <StepTitle title="What you're looking for">We only show you jobs that fit. Leave anything blank to keep it open.</StepTitle>
}

function Editor({ name, form, back, next, done }: { name: string; form: ReviewForm; back: string; next: string; done: string }) {
  const navigate = useNavigate()
  const [p, setP] = useState(form.preferences)
  const { busy, error, run } = useAction()
  const set = (change: Partial<PreferencesForm>) => setP({ ...p, ...change })
  const read = !isEmpty(form.preferences)

  const finish = () =>
    run(async () => {
      await api.saveReview(name, { ...form, preferences: p, approve: true })
      navigate(next)
    })

  return (
    <div className="space-y-6">
      <Title />
      {read && (
        <p className="flex items-center gap-2 text-sm text-muted-foreground">
          <FileText className="size-4" aria-hidden /> We filled in what your material says. Change anything that's wrong.
        </p>
      )}
      <PreferenceRows p={p} set={set} />
      <StepFooter back={back} error={error} status="Blank means open to anything.">
        <ActionButton onClick={finish} busy={busy} busyLabel="Saving">
          {done} <ArrowRight aria-hidden />
        </ActionButton>
      </StepFooter>
    </div>
  )
}

/**
 * What the candidate is looking for, in the Profile page: the setup's form, saved from
 * a bar once something changes. Saving approves the profile again, as in setup.
 */
export function PreferencesEditor({ name }: { name: string }) {
  const review = useResource(() => api.review(name), name)
  const [p, setP] = useState<PreferencesForm | null>(null)
  const { busy, error, run } = useAction()
  if (review.error) return <p role="alert" className="text-destructive">{describeError(review.error)}</p>
  if (!review.data) return <LoadingStep />
  const saved = review.data.preferences
  const shown = p ?? saved
  const set = (change: Partial<PreferencesForm>) => setP({ ...shown, ...change })
  const save = () =>
    run(async () => {
      await api.saveReview(name, { ...review.data!, preferences: shown, approve: true })
      review.set({ ...review.data!, preferences: shown })
      setP(null)
    })
  return (
    <div className="space-y-6">
      <p className="text-sm text-muted-foreground">We only show you jobs that fit. Leave anything blank to keep it open.</p>
      <PreferenceRows p={shown} set={set} />
      {p && (
        <SaveBar busy={busy} error={error} status="Blank means open to anything." onUndo={() => setP(null)} onSave={save} />
      )}
    </div>
  )
}

/** The preferences, a row each. */
function PreferenceRows({ p, set }: { p: PreferencesForm; set: (change: Partial<PreferencesForm>) => void }) {
  return (
  <Panel className="divide-y p-0">
    <Row icon={MapPin} title="Where" hint="Cities or regions you'd work in.">
      <ChipInput label="Locations" value={p.locations} onChange={(locations) => set({ locations })} placeholder="Copenhagen, Aarhus" />
    </Row>
    <Row icon={Building2} title="How" hint="Pick none to be open to any.">
      <ToggleTiles label="Work modes you accept" options={WORK_MODES} value={p.work_modes} onChange={(work_modes) => set({ work_modes })} />
    </Row>
    <Row icon={Wallet} title="Pay" hint="The lowest yearly salary you'd take, before tax.">
      <div className="flex max-w-xs gap-2">
        <Input
          aria-label="Lowest yearly salary"
          inputMode="numeric"
          value={p.salary_min === null ? '' : p.salary_min.toLocaleString('en-US')}
          placeholder="600,000"
          onChange={(e) => {
            const digits = e.target.value.replace(/\D/g, '')
            set({ salary_min: digits ? Number(digits) : null, salary_currency: p.salary_currency ?? 'DKK' })
          }}
        />
        <select
          aria-label="Currency"
          value={p.salary_currency ?? 'DKK'}
          onChange={(e) => set({ salary_currency: e.target.value })}
          className="h-8 rounded-lg border border-input bg-transparent px-2 text-sm"
        >
          {[...new Set([...CURRENCIES, p.salary_currency ?? 'DKK'])].map((c) => (
            <option key={c}>{c}</option>
          ))}
        </select>
      </div>
    </Row>
    <Row icon={IdCard} title="Work permits" hint={'Where you may work: country codes, or "EU".'}>
      <ChipInput label="Work permits" value={p.work_permits} onChange={(work_permits) => set({ work_permits })} placeholder="EU, DK" transform={(s) => s.toUpperCase()} />
    </Row>
    <Row icon={Ban} title="Dealbreakers" hint="Anything you won't accept, in your own words. Press Enter after each.">
      <ChipInput label="Dealbreakers" sentences value={p.dealbreakers} onChange={(dealbreakers) => set({ dealbreakers })} placeholder="No on-call weekends" />
    </Row>
  </Panel>
  )
}

/** One kind of preference: what it is on the left, the control on the right. */
function Row({ icon: Icon, title, hint, children }: { icon: LucideIcon; title: string; hint: string; children: ReactNode }) {
  return (
    <section aria-label={title} className="grid gap-3 p-5 sm:grid-cols-[200px_1fr] sm:gap-6">
      <div>
        <h2 className="flex items-center gap-2 font-heading font-semibold">
          <Icon className="size-4 text-muted-foreground" aria-hidden /> {title}
        </h2>
        <p className="mt-0.5 text-sm text-muted-foreground">{hint}</p>
      </div>
      <div className="min-w-0 self-center">{children}</div>
    </section>
  )
}
