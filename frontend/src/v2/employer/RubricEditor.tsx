import { BriefcaseBusiness, CircleCheck, Layers, ListChecks, Quote, ShieldCheck, Sparkle, TextQuote, Trash2, X, type LucideIcon } from 'lucide-react'
import { useId, useState } from 'react'

import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { skillResolver } from '@/lib/skillNames'
import type { CriterionEdit, CriterionKind, RubricForm, SkillCategory, TaxonomySkill } from '@/lib/types'
import { cn } from '@/lib/utils'
import { ChipInput, ToggleTiles } from '@/v2/components/choices'
import { categoryTone, WORK_MODES } from '@/v2/components/kinds'
import { Panel } from '@/v2/components/layout'
import { LevelMeter } from '@/v2/components/level'
import { AddButton, Field, FoldRow, KindPicker, KindTile, RemovedRow, SectionHead, SkillChip, StatusPill } from '@/v2/components/review'
import { requirementCount, WEIGHTS } from '@/v2/hiring'

const KIND_OPTIONS: { value: CriterionKind; label: string; icon: LucideIcon; tone: 'chart-2' | 'chart-5' }[] = [
  { value: 'must_have', label: 'Must-have', icon: ShieldCheck, tone: 'chart-2' },
  { value: 'nice_to_have', label: 'Nice-to-have', icon: Sparkle, tone: 'chart-5' },
]

type Asks = 'skill' | 'experience'

const ASKS_OPTIONS: { value: Asks; label: string; icon: LucideIcon; tone: 'chart-4' | 'muted' }[] = [
  { value: 'skill', label: 'A skill', icon: Layers, tone: 'chart-4' },
  { value: 'experience', label: 'Experience', icon: BriefcaseBusiness, tone: 'muted' },
]

/** An experience criterion still being named has the empty string. */
const asksExperience = (c: CriterionEdit) => c.experience !== null && c.experience !== undefined

/** What a criterion asks for, in a line: "python · at least 4 Advanced". */
function asksLine(c: CriterionEdit): string {
  if (asksExperience(c)) {
    if (!c.experience) return 'Experience, not named yet'
    return c.min_years ? `${c.experience} · at least ${c.min_years} ${c.min_years === 1 ? 'year' : 'years'}` : c.experience
  }
  if (!c.skill) return "Names no skill or experience, so the baseline can't score it"
  return c.min_level ? `${c.skill} · at least level ${c.min_level}` : c.skill
}

/**
 * The rubric, to edit: what candidates are ranked on, which they never see.
 * Requirements set apart those who don't meet them; criteria score everyone,
 * weighted from minor to essential. Controlled: the page keeps the form and saves it.
 */
export function RubricEditor({
  form,
  onChange,
  quotes,
  known,
  experiences,
  disabled,
}: {
  form: RubricForm
  onChange: (form: RubricForm) => void
  /** The line of the ad each drafted criterion comes from, by id. */
  quotes: Map<string, string | null>
  /** The taxonomy's skills: suggestions, and their categories' colours. */
  known: TaxonomySkill[]
  /** Known experiences (`/track-record`), as suggestions. */
  experiences: string[]
  disabled?: boolean
}) {
  const [open, setOpen] = useState<Set<number>>(new Set())
  const toggle = (i: number) => setOpen((o) => new Set(o.has(i) ? [...o].filter((x) => x !== i) : [...o, i]))
  const listId = useId()
  const resolve = skillResolver(known)
  const categoryOf = (skill: string | null): SkillCategory | null => {
    if (!skill?.trim()) return null
    const name = resolve(skill)
    return known.find((k) => k.name === name)?.category ?? null
  }
  const filters = form.hard_filters
  const setFilters = (patch: Partial<RubricForm['hard_filters']>) => onChange({ ...form, hard_filters: { ...filters, ...patch } })
  const setCriterion = (i: number, patch: Partial<CriterionEdit>) => onChange({ ...form, criteria: form.criteria.map((c, j) => (j === i ? { ...c, ...patch } : c)) })
  const add = (kind: CriterionKind) => {
    const i = form.criteria.length
    onChange({
      ...form,
      criteria: [...form.criteria, { id: null, keep: true, kind, description: '', skill: null, min_level: null, experience: null, min_years: null, weight: 3 }],
    })
    setOpen((o) => new Set([...o, i]))
  }
  const remove = (i: number) => {
    if (form.criteria[i].id) setCriterion(i, { keep: false })
    else {
      onChange({ ...form, criteria: form.criteria.filter((_, j) => j !== i) })
      setOpen(new Set())
    }
  }

  const section = (kind: CriterionKind) => {
    const look = KIND_OPTIONS.find((k) => k.value === kind)!
    const rows = form.criteria.map((c, i) => ({ c, i })).filter(({ c }) => c.kind === kind)
    const kept = rows.filter(({ c }) => c.keep).length
    const titleId = `${listId}-${kind}`
    return (
      <section aria-labelledby={titleId} className="pt-2">
        <SectionHead id={titleId} icon={look.icon} title={kind === 'must_have' ? 'Must-haves' : 'Nice-to-haves'} count={kept} />
        <p className="mb-1.5 text-sm text-muted-foreground">
          {kind === 'must_have'
            ? 'What the job needs. Everyone is scored on them, so weigh what matters most.'
            : 'What would help. They count for less, by their weight.'}
        </p>
        <ul className="border-b" aria-label={kind === 'must_have' ? 'Must-haves' : 'Nice-to-haves'}>
          {rows.map(({ c, i }) => {
            const key = c.id ?? `new-${i}`
            const name = c.description || 'New criterion'
            if (!c.keep) return <RemovedRow key={key} title={name} onRestore={() => setCriterion(i, { keep: true })} />
            const experience = asksExperience(c)
            const category = experience ? null : categoryOf(c.skill)
            const quote = c.id ? quotes.get(c.id) : null
            return (
              <FoldRow
                key={key}
                tile={<KindTile icon={experience ? BriefcaseBusiness : c.skill ? Layers : TextQuote} tone={experience || !c.skill ? 'muted' : categoryTone(category)} />}
                title={name}
                subtitle={asksLine(c)}
                meta={<WeightDots weight={c.weight} />}
                status={!c.id && <StatusPill status="added" />}
                open={open.has(i)}
                onToggle={() => toggle(i)}
              >
                <CriterionForm
                  criterion={c}
                  quote={quote ?? null}
                  category={category}
                  skillList={`${listId}-skills`}
                  experienceList={`${listId}-experiences`}
                  onChange={(patch) => setCriterion(i, patch)}
                  onRemove={() => remove(i)}
                  onDone={() => toggle(i)}
                />
              </FoldRow>
            )
          })}
        </ul>
        {!disabled && (
          <div className="mt-2">
            <AddButton onClick={() => add(kind)}>{kind === 'must_have' ? 'Add a must-have' : 'Add a nice-to-have'}</AddButton>
          </div>
        )}
      </section>
    )
  }

  return (
    <fieldset disabled={disabled} className="min-w-0 space-y-8">
      <datalist id={`${listId}-skills`}>
        {known.map((k) => (
          <option key={k.name} value={k.name} />
        ))}
      </datalist>
      <datalist id={`${listId}-experiences`}>
        {experiences.map((x) => (
          <option key={x} value={x} />
        ))}
      </datalist>

      <section aria-labelledby={`${listId}-requirements`}>
        <SectionHead id={`${listId}-requirements`} icon={ListChecks} title="Requirements" count={requirementCount(filters)} />
        <p className="mb-3 text-sm text-muted-foreground">
          Candidates who don't meet one rank after everyone who does, whatever their score. Leave one empty for no requirement.
        </p>
        <Panel className="grid gap-5 sm:grid-cols-2">
          <div className="space-y-1.5">
            <span className="text-sm font-medium">Where</span>
            <ChipInput label="Locations" value={filters.locations} onChange={(locations) => setFilters({ locations })} placeholder="Copenhagen" />
            <p className="text-xs text-muted-foreground">Cities or countries. Empty: anywhere.</p>
          </div>
          <div className="space-y-1.5">
            <span className="text-sm font-medium">Work modes</span>
            <ToggleTiles label="Work modes offered" options={WORK_MODES} value={filters.work_modes} onChange={(work_modes) => setFilters({ work_modes })} />
            <p className="text-xs text-muted-foreground">None chosen: any.</p>
          </div>
          <div className="space-y-1.5">
            <span className="text-sm font-medium">Work permits</span>
            <ChipInput
              label="Work permits"
              value={filters.required_work_permits}
              onChange={(required_work_permits) => setFilters({ required_work_permits })}
              placeholder="EU"
              transform={(s) => s.toUpperCase()}
            />
            <p className="text-xs text-muted-foreground">Country codes, or EU, that candidates need a permit for.</p>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor={`${listId}-years`}>Years of experience, at least</Label>
            <Input
              id={`${listId}-years`}
              inputMode="numeric"
              className="w-24"
              value={filters.min_years_experience ?? ''}
              onChange={(e) => {
                const digits = e.target.value.replace(/\D/g, '').slice(0, 2)
                setFilters({ min_years_experience: digits ? Number(digits) : null })
              }}
            />
            <p className="text-xs text-muted-foreground">Empty: no minimum.</p>
          </div>
        </Panel>
      </section>

      {section('must_have')}
      {section('nice_to_have')}
    </fieldset>
  )
}

/** A criterion's weight as five small blocks and its name. */
function WeightDots({ weight }: { weight: number }) {
  return (
    <span className="inline-flex items-center gap-2" title={`Weight ${weight} of 5`}>
      <span aria-hidden className="inline-flex gap-0.5">
        {[1, 2, 3, 4, 5].map((n) => (
          <span key={n} className={cn('h-2.5 w-1.5 rounded-[2px]', n <= weight ? 'bg-ring' : 'bg-muted-foreground/20')} />
        ))}
      </span>
      <span className="w-16 text-xs">{WEIGHTS[weight - 1]}</span>
    </span>
  )
}

/** One criterion, opened: what it says, what it asks for, its weight and kind. */
function CriterionForm({
  criterion: c,
  quote,
  category,
  skillList,
  experienceList,
  onChange,
  onRemove,
  onDone,
}: {
  criterion: CriterionEdit
  quote: string | null
  category: SkillCategory | null
  skillList: string
  experienceList: string
  onChange: (patch: Partial<CriterionEdit>) => void
  onRemove: () => void
  onDone: () => void
}) {
  const id = useId()
  const experience = asksExperience(c)
  const what = c.description || 'the new criterion'
  return (
    <div className="grid gap-4">
      {quote ? (
        <p className="flex gap-1.5 border-l-2 pl-3 text-[13px] text-muted-foreground">
          <Quote className="mt-0.5 size-3.5 shrink-0" aria-hidden />
          <span>
            From the ad: <i>“{quote}”</i>
          </span>
        </p>
      ) : (
        <p className="text-xs text-muted-foreground">Added by you, so it quotes nothing from the ad.</p>
      )}
      <Field label="What it says">
        <Input value={c.description} onChange={(e) => onChange({ description: e.target.value })} placeholder="Builds forecasting models in Python" autoFocus={!c.id} />
      </Field>
      <div className="grid gap-1.5">
        <span className="text-sm text-muted-foreground">What it asks for</span>
        <KindPicker
          label={`What ${what} asks for`}
          options={ASKS_OPTIONS}
          value={experience ? 'experience' : 'skill'}
          onChange={(v) => onChange(v === 'experience' ? { experience: '', skill: null, min_level: null } : { experience: null, min_years: null })}
        />
      </div>
      {experience ? (
        <div className="flex flex-wrap items-end gap-3">
          <Field label="Experience" className="min-w-48 flex-1">
            <Input list={experienceList} value={c.experience ?? ''} onChange={(e) => onChange({ experience: e.target.value })} placeholder="people management" />
          </Field>
          <Field label="At least, years" className="w-32">
            <Input
              inputMode="numeric"
              value={c.min_years ?? ''}
              onChange={(e) => {
                const digits = e.target.value.replace(/\D/g, '').slice(0, 2)
                onChange({ min_years: digits ? Math.min(50, Number(digits)) : null })
              }}
            />
          </Field>
        </div>
      ) : (
        <div className="flex flex-wrap items-end gap-x-6 gap-y-3">
          <Field label="Skill" className="min-w-48 flex-1">
            <Input list={skillList} value={c.skill ?? ''} onChange={(e) => onChange({ skill: e.target.value || null })} placeholder="python" />
          </Field>
          <div className="grid gap-1">
            <span className="text-sm text-muted-foreground">Lowest level</span>
            {c.min_level ? (
              <span className="inline-flex items-center gap-1">
                <LevelMeter self={c.min_level} onChange={(min_level) => onChange({ min_level })} label={`Lowest level for ${what}`} who="Lowest level" />
                <Button variant="ghost" size="icon-sm" aria-label={`No lowest level for ${what}`} onClick={() => onChange({ min_level: null })}>
                  <X aria-hidden />
                </Button>
              </span>
            ) : (
              <Button variant="outline" onClick={() => onChange({ min_level: 3 })} disabled={!c.skill}>
                Set a lowest level
              </Button>
            )}
          </div>
          {c.skill && <SkillChip name={c.skill} category={category} />}
        </div>
      )}
      <div className="grid gap-1.5">
        <span id={`${id}-weight`} className="text-sm text-muted-foreground">
          Weight
        </span>
        <div role="radiogroup" aria-labelledby={`${id}-weight`} className="flex flex-wrap gap-1.5">
          {WEIGHTS.map((label, i) => {
            const on = c.weight === i + 1
            return (
              <button
                key={label}
                type="button"
                role="radio"
                aria-checked={on}
                onClick={() => onChange({ weight: i + 1 })}
                className={cn(
                  'inline-flex h-8 items-center gap-1.5 rounded-full border bg-card px-3 text-[13px] font-medium outline-none focus-visible:ring-3 focus-visible:ring-ring/50',
                  on && 'border-ring bg-accent text-accent-foreground',
                )}
              >
                <span className="font-mono tabular-nums">{i + 1}</span> {label}
              </button>
            )
          })}
        </div>
      </div>
      <div className="grid gap-1.5">
        <span className="text-sm text-muted-foreground">Kind</span>
        <KindPicker label={`Kind of ${what}`} options={KIND_OPTIONS} value={c.kind} onChange={(kind) => onChange({ kind })} />
      </div>
      <div className="flex flex-wrap gap-1">
        <Button variant="outline" size="sm" onClick={onDone}>
          <CircleCheck aria-hidden /> Done
        </Button>
        <Button variant="ghost" size="sm" onClick={onRemove}>
          <Trash2 aria-hidden /> Remove
        </Button>
      </div>
    </div>
  )
}
