import { Award, Crown, LoaderCircle, Radar, Sprout, TrendingUp, type LucideIcon } from 'lucide-react'
import { useState, type ReactNode } from 'react'

import { Button } from '@/components/ui/button'
import { api, describeError } from '@/lib/api'
import { seniorityLabel } from '@/lib/format'
import type { Discoverability, DiscoveryCriteria, ReviewForm, Seniority } from '@/lib/types'
import { useResource } from '@/lib/useResource'
import { cn } from '@/lib/utils'
import { ChipInput, ToggleTiles } from '@/v2/components/choices'
import { WORK_MODES, type Tone } from '@/v2/components/kinds'
import { Panel, Section } from '@/v2/components/layout'
import { LoadingStep } from '@/v2/components/steps'
import { useAction } from '@/v2/useAction'

/** The Jobs page's "Job agent" tab: whether employers of jobs the candidate would want can find them. */
export function JobAgent({ name }: { name: string }) {
  const data = useResource(async () => {
    const [review, discoverability] = await Promise.all([api.review(name), api.discoverability(name)])
    return { review, discoverability }
  }, name)
  if (data.error) return <p role="alert" className="text-destructive">{describeError(data.error)}</p>
  if (!data.data) return <LoadingStep />
  return (
    <div className="max-w-2xl">
      <BeFound
        name={name}
        review={data.data.review}
        discoverability={data.data.discoverability}
        onChange={(d) => data.set({ ...data.data!, discoverability: d })}
      />
    </div>
  )
}

const SENIORITIES: { value: Seniority; label: string; icon: LucideIcon; tone: Tone }[] = [
  { value: 'junior', label: seniorityLabel('junior'), icon: Sprout, tone: 'chart-1' },
  { value: 'mid', label: seniorityLabel('mid'), icon: TrendingUp, tone: 'chart-2' },
  { value: 'senior', label: seniorityLabel('senior'), icon: Award, tone: 'chart-3' },
  { value: 'lead', label: seniorityLabel('lead'), icon: Crown, tone: 'chart-5' },
]

/**
 * "Let employers find you": off by default. On, employers of jobs that match what the
 * candidate chose can find them, anonymous, and invite them (docs/decisions.md).
 */
function BeFound({
  name,
  review,
  discoverability: d,
  onChange,
}: {
  name: string
  review: ReviewForm
  discoverability: Discoverability
  onChange: (d: Discoverability) => void
}) {
  const fromPreferences = (): DiscoveryCriteria => ({
    seniorities: d.seniorities,
    locations: d.locations.length ? d.locations : review.preferences.locations,
    work_modes: d.work_modes.length ? d.work_modes : review.preferences.work_modes,
    skills: d.skills,
    title_words: d.title_words,
    salary_min: d.salary_min ?? review.preferences.salary_min,
    salary_currency: d.salary_currency ?? review.preferences.salary_currency,
  })
  const [editing, setEditing] = useState<DiscoveryCriteria | null>(null)
  const { busy, error, run } = useAction()
  const set = (patch: Partial<DiscoveryCriteria>) => setEditing({ ...editing!, ...patch })

  const save = () =>
    run(async () => {
      onChange(await api.saveDiscoverability(name, editing!))
      setEditing(null)
    })
  const stop = () => run(async () => onChange(await api.stopDiscoverability(name)))
  const any = (list: string[], label: (s: string) => string = (s) => s) => (list.length ? list.map(label).join(', ') : 'Any')

  return (
    <Section title="Let employers find you" description="Off, only jobs you connect to see you. On, employers of jobs you'd want can find you, anonymous, and invite you.">
      <Panel className={cn('space-y-4', d.on && !editing && 'border-ring/50 bg-accent/20')}>
        <div className="flex items-start gap-3">
          <span className={cn('grid size-9 shrink-0 place-items-center rounded-full', d.on ? 'bg-accent text-accent-foreground' : 'bg-secondary text-muted-foreground')}>
            <Radar className="size-4.5" aria-hidden />
          </span>
          <div className="min-w-0 flex-1 text-sm">
            <div className="font-medium">{d.on ? 'Employers can find you' : 'Off'}</div>
            <div className="text-muted-foreground">
              {d.on
                ? `Since ${new Date(d.enabled_at!).toLocaleDateString('en-GB', { day: 'numeric', month: 'long' })}. Turn it off any time: reveals and messages already made stay.`
                : 'Being found never shows your name: an employer must reveal you first, and you choose whether to connect.'}
            </div>
          </div>
        </div>
        {editing ? (
          <div className="space-y-4">
            <Field label="How senior">
              <ToggleTiles label="Seniority" options={SENIORITIES} value={editing.seniorities} onChange={(seniorities) => set({ seniorities })} />
            </Field>
            <Field label="Where">
              <ChipInput label="Places" value={editing.locations} onChange={(locations) => set({ locations })} placeholder="Copenhagen" />
            </Field>
            <Field label="How">
              <ToggleTiles label="Work modes" options={WORK_MODES} value={editing.work_modes} onChange={(work_modes) => set({ work_modes })} />
            </Field>
            <Field label="Words in the title">
              <ChipInput label="Title words" value={editing.title_words} onChange={(title_words) => set({ title_words })} placeholder="data scientist" />
            </Field>
            <p className="text-xs text-muted-foreground">Blank means any. We filled in your preferences where you hadn't chosen.</p>
            <div className="flex flex-wrap gap-2">
              <Button onClick={save} disabled={busy}>
                {busy && <LoaderCircle className="animate-spin" aria-hidden />} {d.on ? 'Save' : 'Turn on'}
              </Button>
              <Button variant="ghost" onClick={() => setEditing(null)} disabled={busy}>
                Cancel
              </Button>
            </div>
          </div>
        ) : d.on ? (
          <>
            <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
              <dt className="text-muted-foreground">How senior</dt>
              <dd>{any(d.seniorities, (s) => seniorityLabel(s as Seniority))}</dd>
              <dt className="text-muted-foreground">Where</dt>
              <dd>{any(d.locations)}</dd>
              <dt className="text-muted-foreground">How</dt>
              <dd>{any(d.work_modes, (m) => WORK_MODES.find((w) => w.value === m)?.label ?? m)}</dd>
              <dt className="text-muted-foreground">Title</dt>
              <dd>{any(d.title_words)}</dd>
            </dl>
            <div className="flex flex-wrap gap-2">
              <Button variant="outline" size="sm" onClick={() => setEditing(fromPreferences())} disabled={busy}>
                Change
              </Button>
              <Button variant="ghost" size="sm" onClick={stop} disabled={busy}>
                Turn off
              </Button>
            </div>
          </>
        ) : (
          <Button onClick={() => setEditing(fromPreferences())}>Choose which jobs</Button>
        )}
        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}
      </Panel>
    </Section>
  )
}

/** A small labelled block in a panel's form. */
function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="space-y-1.5">
      <p className="text-xs font-medium text-muted-foreground">{label}</p>
      {children}
    </div>
  )
}
