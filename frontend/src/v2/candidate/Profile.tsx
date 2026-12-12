import {
  Award,
  Briefcase,
  Crown,
  EyeOff,
  FileText,
  Gauge,
  LoaderCircle,
  Pencil,
  Radar,
  Sprout,
  TrendingUp,
  UserRound,
  type LucideIcon,
} from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { Link } from 'react-router'

import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { useAccount } from '@/lib/account'
import { api, describeError } from '@/lib/api'
import { seniorityLabel } from '@/lib/format'
import type { CandidateSummary, Contact, Discoverability, DiscoveryCriteria, ReviewForm, Seniority, SkillLevel } from '@/lib/types'
import { useResource } from '@/lib/useResource'
import { cn } from '@/lib/utils'
import { LoadingStep } from '@/v2/candidate/steps'
import { useAction } from '@/v2/candidate/useAction'
import { ChipInput, ToggleTiles } from '@/v2/components/choices'
import {
  coveredYears,
  EXPERIENCE_KINDS,
  period,
  SKILL_CATEGORIES,
  WORK_MODES,
  yearOf,
  yearSpan,
  type Tone,
} from '@/v2/components/kinds'
import { EmptyState, PageHeader, Panel, Section } from '@/v2/components/layout'
import { LevelHelp, LevelMeter, type Level } from '@/v2/components/level'
import { CategoryDot, GlanceTile, KindTile, SkillChip } from '@/v2/components/review'
import { Timeline, type TimelineBar, type TimelineMarker, type TimelineUndated } from '@/v2/components/timeline'

interface ProfileData {
  candidate: CandidateSummary
  review: ReviewForm
  contact: Contact
  discoverability: Discoverability
}

async function load(name: string): Promise<ProfileData> {
  const [candidate, review, contact, discoverability] = await Promise.all([
    api.candidate(name),
    api.review(name),
    api.contact(name),
    api.discoverability(name),
  ])
  return { candidate, review, contact, discoverability }
}

/** Editing a part of the profile in the setup's own pages, coming back here after. */
const EDIT = { review: '/v2/candidate/setup/review?then=profile', preferences: '/v2/candidate/setup/preferences?then=profile' }

/**
 * Profile: what employers rank the candidate on, and who sees what. Every skill to
 * rate at once, the career, how employers see them before and after a reveal, being
 * found, what they look for, contact details and material.
 */
export function Profile() {
  const name = useAccount('candidate')!
  const data = useResource(() => load(name), name)

  const header = (
    <PageHeader
      title="Your profile"
      description="What employers rank you on. Nobody sees your name until an employer reveals you."
      actions={
        <Button asChild variant="outline">
          <Link to={EDIT.review}>
            <Pencil aria-hidden /> Edit everything
          </Link>
        </Button>
      }
    />
  )
  if (data.error)
    return (
      <div className="space-y-10">
        {header}
        <p role="alert" className="text-destructive">
          {describeError(data.error)}
        </p>
      </div>
    )
  if (!data.data)
    return (
      <div className="space-y-10">
        {header}
        <LoadingStep />
      </div>
    )

  const { candidate, review, contact, discoverability } = data.data
  const skills = [...review.skills.filter((s) => s.keep), ...review.add_skills.map((s) => ({ ...s, category: s.category ?? null, keep: true, evidence: [] }))]
  const rated = skills.filter((s) => s.level).length
  const experiences = review.experiences.filter((x) => x.keep)
  const workYears = Math.round(
    coveredYears(experiences.filter((x) => EXPERIENCE_KINDS[x.kind].counts).map((x) => yearSpan(x.start, x.end)).filter((s) => s !== null)),
  )

  return (
    <div className="space-y-10">
      {header}

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <GlanceTile icon={Briefcase} value={workYears} label={workYears === 1 ? 'year of work' : 'years of work'} />
        <GlanceTile icon={UserRound} value={experiences.length} label={experiences.length === 1 ? 'role' : 'roles'} />
        <GlanceTile icon={Gauge} value={`${rated} of ${skills.length}`} label="skills rated" hint={rated < skills.length ? 'Rate the rest below' : undefined} />
        <GlanceTile icon={FileText} value={candidate.material.length} label={candidate.material.length === 1 ? 'file' : 'files'} />
      </div>

      <div className="grid gap-10 lg:grid-cols-[3fr_2fr]">
        <div className="min-w-0 space-y-10">
          <SkillLevels name={name} review={review} onSaved={(r) => data.set({ ...data.data!, review: r })} />
          <Career review={review} />
        </div>
        <div className="min-w-0 space-y-10">
          <EmployerView review={review} />
          <BeFound name={name} review={review} discoverability={discoverability} onChange={(d) => data.set({ ...data.data!, discoverability: d })} />
          <LookingFor review={review} />
          <ContactDetails name={name} contact={contact} onSaved={(c) => data.set({ ...data.data!, contact: c })} />
          <Material name={name} candidate={candidate} />
        </div>
      </div>
    </div>
  )
}

/**
 * Every skill, by category, with the candidate's own level to change in place. Changes
 * wait until saved together, since saving approves the profile again.
 */
function SkillLevels({ name, review, onSaved }: { name: string; review: ReviewForm; onSaved: (review: ReviewForm) => void }) {
  const [levels, setLevels] = useState<Record<string, SkillLevel>>({})
  const [only, setOnly] = useState<'all' | 'unrated'>('all')
  const { busy, error, run } = useAction()

  const all = [
    ...review.skills.filter((s) => s.keep).map((s) => ({ name: s.name, category: s.category, level: s.level })),
    ...review.add_skills.map((s) => ({ name: s.name, category: s.category ?? null, level: s.level })),
  ]
  const unrated = all.filter((s) => !s.level).length
  const changed = Object.keys(levels).length
  const shown = all.filter((s) => only === 'all' || !s.level || levels[s.name])
  const groups = SKILL_CATEGORIES.map((c) => ({
    ...c,
    // Not rated first, then by name.
    list: shown.filter((s) => (s.category ?? 'other') === c.key).sort((a, b) => Number(Boolean(a.level)) - Number(Boolean(b.level)) || a.name.localeCompare(b.name)),
  })).filter((c) => c.list.length > 0)

  const save = () =>
    run(async () => {
      const next = {
        ...review,
        skills: review.skills.map((s) => (levels[s.name] ? { ...s, level: levels[s.name] } : s)),
        add_skills: review.add_skills.map((s) => (levels[s.name] ? { ...s, level: levels[s.name] } : s)),
      }
      await api.saveReview(name, { ...next, approve: true })
      onSaved(await api.review(name))
      setLevels({})
    })

  return (
    <Section
      title={
        <span className="flex items-center gap-1">
          Your skills <LevelHelp />
        </span>
      }
      description="Your own level in each. Jobs rank you on these, and we assess the evidence in your material too."
    >
      <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Show">
        {(
          [
            ['all', `All (${all.length})`],
            ['unrated', `Not rated (${unrated})`],
          ] as const
        ).map(([key, label]) => (
          <Button key={key} variant={only === key ? 'secondary' : 'ghost'} size="sm" aria-pressed={only === key} onClick={() => setOnly(key)}>
            {label}
          </Button>
        ))}
      </div>
      {groups.length === 0 ? (
        <EmptyState icon={Gauge} title="Every skill is rated">
          Thanks: jobs rank you on all of them.
        </EmptyState>
      ) : (
        <div className="space-y-4">
          {groups.map((g) => (
            <Panel key={g.key} className="p-0">
              <h3 className="flex items-center gap-2 border-b px-4 py-2.5 text-sm font-semibold">
                <CategoryDot category={g.key === 'other' ? null : g.key} /> {g.label}
                <span className="font-normal text-muted-foreground">{g.list.length}</span>
              </h3>
              <ul className="divide-y" aria-label={`${g.label} skills`}>
                {g.list.map((s) => {
                  const level = levels[s.name] ?? s.level
                  const set = (l: Level) => setLevels({ ...levels, [s.name]: l })
                  return (
                    <li key={s.name} className={cn('flex items-center gap-3 px-4 py-2', levels[s.name] && 'bg-accent/30')}>
                      <span className="min-w-0 flex-1 truncate text-sm font-medium">{s.name}</span>
                      <span className="max-sm:hidden">
                        <LevelMeter self={level} onChange={set} label={s.name} />
                      </span>
                      <span className="sm:hidden">
                        <LevelMeter size="compact" self={level} onChange={set} label={s.name} />
                      </span>
                    </li>
                  )
                })}
              </ul>
            </Panel>
          ))}
        </div>
      )}
      {changed > 0 && (
        <div className="sticky bottom-20 z-10 flex flex-wrap items-center gap-3 rounded-xl border border-ring/50 bg-card/95 px-4 py-3 text-sm shadow-lg backdrop-blur md:bottom-4">
          <span className="flex-1">
            {changed === 1 ? '1 level changed.' : `${changed} levels changed.`} Saving uses them in the next ranking.
          </span>
          <Button variant="ghost" size="sm" onClick={() => setLevels({})} disabled={busy}>
            Undo
          </Button>
          <Button size="sm" onClick={save} disabled={busy}>
            {busy && <LoaderCircle className="animate-spin" aria-hidden />} Save
          </Button>
          {error && (
            <p role="alert" className="w-full text-destructive">
              {error}
            </p>
          )}
        </div>
      )}
    </Section>
  )
}

/** The career on a timeline, and each role below it. */
function Career({ review }: { review: ReviewForm }) {
  const [open, setOpen] = useState<string | undefined>()
  const list = review.experiences.map((x, i) => ({ x, key: `x${i}` })).filter(({ x }) => x.keep)
  const bars: TimelineBar[] = []
  const undated: TimelineUndated[] = []
  for (const { x, key } of list) {
    const span = yearSpan(x.start, x.end)
    const label = x.title.replace(/ \(.*\)$/, '')
    if (span) bars.push({ key, kind: x.kind, label, description: `${x.title}${x.organisation ? `, ${x.organisation}` : ''} · ${period(x.start, x.end)}`, from: span[0], to: span[1] })
    else undated.push({ key, kind: x.kind, label })
  }
  const markers: TimelineMarker[] = review.achievements.flatMap((a, i) => {
    const year = yearOf(a.received)
    return a.keep && year !== null ? [{ key: `a${i}`, kind: a.kind, year: Math.floor(year), description: `${a.name} · ${Math.floor(year)}` }] : []
  })
  // Newest first.
  const sorted = [...list].sort((a, b) => (b.x.start ?? '').localeCompare(a.x.start ?? ''))
  return (
    <Section title="Experience" link={{ to: EDIT.review, label: 'Edit' }}>
      {list.length === 0 ? (
        <EmptyState icon={Briefcase} title="No roles yet" />
      ) : (
        <div className="space-y-4">
          <Panel>
            <Timeline bars={bars} markers={markers} undated={undated} active={open} onPick={(k) => setOpen(open === k ? undefined : k)} />
          </Panel>
          <Panel className="p-0">
            <ul className="divide-y" aria-label="Your roles">
              {sorted.map(({ x, key }) => {
                const kind = EXPERIENCE_KINDS[x.kind]
                return (
                  <li key={key} className={cn('flex items-start gap-3 px-4 py-3', open === key && 'bg-accent/30')}>
                    <KindTile icon={kind.icon} tone={kind.tone} small />
                    <div className="min-w-0 flex-1">
                      <div className="text-sm font-medium">{x.title}</div>
                      <div className="text-xs text-muted-foreground">{[x.organisation, period(x.start, x.end)].filter(Boolean).join(' · ')}</div>
                      {open === key && x.summary && <p className="mt-2 text-sm text-muted-foreground">{x.summary}</p>}
                    </div>
                    <span className="text-xs text-muted-foreground">{kind.label}</span>
                  </li>
                )
              })}
            </ul>
          </Panel>
        </div>
      )}
    </Section>
  )
}

/**
 * What an employer sees before revealing the candidate, from their own profile: an
 * alias, the headline, the roles without what they wrote about them, and their levels
 * in the job's skills. What stays hidden until the reveal is listed below it.
 */
function EmployerView({ review }: { review: ReviewForm }) {
  const roles = review.experiences
    .filter((x) => x.keep)
    .sort((a, b) => (b.start ?? '').localeCompare(a.start ?? ''))
    .slice(0, 4)
  const skills = [...review.skills.filter((s) => s.keep && s.level), ...review.add_skills.filter((s) => s.level)]
    .sort((a, b) => (b.level ?? 0) - (a.level ?? 0))
    .slice(0, 6)
  const hidden = ['Your name and contact details', 'Quotes from your material', 'What you wrote about each role', 'Awards and certifications', 'Notes about you as a person']
  return (
    <Section title="How employers see you" description="Before they reveal you, on every job you connect to.">
      <Panel className="space-y-4 p-0">
        <div className="space-y-4 p-5">
          <div className="flex items-center gap-3">
            <span className="grid size-11 place-items-center rounded-full bg-secondary text-muted-foreground">
              <EyeOff className="size-5" aria-hidden />
            </span>
            <div>
              <div className="font-semibold">Cobalt Otter</div>
              <div className="text-xs text-muted-foreground">A different made-up name on every job</div>
            </div>
          </div>
          {review.headline && <p className="text-sm font-medium">{review.headline}</p>}
          {roles.length > 0 && (
            <ul className="space-y-1 text-sm" aria-label="Roles employers see">
              {roles.map((x, i) => (
                <li key={i} className="flex items-baseline justify-between gap-3">
                  <span className="min-w-0 truncate">
                    {x.title}
                    {x.organisation && <span className="text-muted-foreground">, {x.organisation}</span>}
                  </span>
                  <span className="shrink-0 text-xs text-muted-foreground">{period(x.start, x.end)}</span>
                </li>
              ))}
            </ul>
          )}
          {skills.length > 0 && (
            <div className="space-y-1.5">
              <p className="text-xs text-muted-foreground">Your levels in the skills their job asks for, such as:</p>
              <ul className="flex flex-wrap gap-1.5">
                {skills.map((s) => (
                  <li key={s.name}>
                    <SkillChip name={s.name} category={s.category ?? null}>
                      <span className="mr-2 font-mono text-xs text-muted-foreground tabular-nums">{s.level}</span>
                    </SkillChip>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
        <div className="space-y-2 border-t bg-muted/40 px-5 py-4">
          <p className="flex items-center gap-2 text-sm font-medium">
            <EyeOff className="size-4 text-muted-foreground" aria-hidden /> Hidden until they reveal you
          </p>
          <ul className="grid gap-1 text-xs text-muted-foreground sm:grid-cols-2" aria-label="Hidden until they reveal you">
            {hidden.map((h) => (
              <li key={h}>· {h}</li>
            ))}
          </ul>
        </div>
      </Panel>
    </Section>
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

/** What the candidate looks for, as set up: jobs that don't fit where, how or the permits are never shown. */
function LookingFor({ review }: { review: ReviewForm }) {
  const p = review.preferences
  const rows: [string, string][] = [
    ['Where', p.locations.join(', ') || 'Anywhere'],
    ['How', p.work_modes.map((m) => WORK_MODES.find((w) => w.value === m)?.label ?? m).join(', ') || 'Any way'],
    ['Pay', p.salary_min ? `At least ${p.salary_min.toLocaleString('en-US')} ${p.salary_currency ?? ''} a year` : 'Open'],
    ['Work permits', p.work_permits.join(', ') || 'None given'],
  ]
  return (
    <Section title="What you're looking for" link={{ to: EDIT.preferences, label: 'Edit' }}>
      <Panel className="space-y-3">
        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-sm">
          {rows.map(([k, v]) => (
            <div key={k} className="contents">
              <dt className="text-muted-foreground">{k}</dt>
              <dd>{v}</dd>
            </div>
          ))}
        </dl>
        {p.dealbreakers.length > 0 && (
          <div className="space-y-1.5">
            <p className="text-xs font-medium text-muted-foreground">Dealbreakers</p>
            <ul className="flex flex-wrap gap-1.5">
              {p.dealbreakers.map((d) => (
                <li key={d} className="rounded-full border border-destructive/40 px-2.5 py-0.5 text-xs text-destructive">
                  {d}
                </li>
              ))}
            </ul>
          </div>
        )}
      </Panel>
    </Section>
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

/** The files the profile was built from. */
function Material({ name, candidate }: { name: string; candidate: CandidateSummary }) {
  return (
    <Section title="Your material" description="What your profile was built from. Quotes from it reach an employer only after a reveal.">
      <Panel className="p-2">
        <ul aria-label="Your files">
          {candidate.material.map((f) => (
            <li key={f.name}>
              <a href={api.materialFileUrl(name, f.name)} className="flex items-center gap-3 rounded-lg px-3 py-2 text-sm hover:bg-muted">
                <FileText className="size-4 shrink-0 text-muted-foreground" aria-hidden />
                <span className="min-w-0 flex-1 truncate font-medium">{f.name}</span>
                <span className="text-xs text-muted-foreground">{f.size < 1024 ? `${f.size} B` : `${Math.round(f.size / 1024)} kB`}</span>
              </a>
            </li>
          ))}
        </ul>
      </Panel>
    </Section>
  )
}

