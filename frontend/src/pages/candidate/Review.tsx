import {
  BadgeCheck,
  ChevronDown,
  ChevronRight,
  FileUp,
  Plus,
  Quote,
  Search,
  Trash2,
  Wand2,
  X,
} from 'lucide-react'
import { useEffect, useId, useMemo, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { Link, useNavigate, useSearchParams } from 'react-router'
import { toast } from 'sonner'

import { AttachDocuments } from '@/components/AttachDocuments'
import { CategoryDot } from '@/components/CategoryColour'
import { Field, LinesInput, ListInput, QuoteLines, Quotes, WorkModes } from '@/components/fields'
import { LevelDots, LevelPicker } from '@/components/LevelChips'
import { SkillSearch } from '@/components/SkillSearch'
import { EmptyState, ErrorAlert, Loading, PageHeader } from '@/components/states'
import { UnsavedGuard } from '@/components/UnsavedGuard'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Textarea } from '@/components/ui/textarea'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { ACHIEVEMENT_KINDS, ACHIEVEMENT_ORDER } from '@/lib/achievementKind'
import { categoryColour } from '@/lib/categoryColour'
import { byKind, EXPERIENCE_KINDS, KIND_ORDER } from '@/lib/experienceKind'
import { api, describeError } from '@/lib/api'
import { CATEGORIES, categoryLabel, LEVELS } from '@/lib/format'
import { PERSONAL_KINDS, PERSONAL_ORDER } from '@/lib/personalKind'
import { type SkillNode, skillTree, treeSkills } from '@/lib/skillTree'
import type {
  AchievementEdit,
  AchievementKind,
  ExperienceEdit,
  ExperienceKind,
  NewSkill,
  PersonalKind,
  PersonalNoteEdit,
  ReviewForm,
  SkillCategory,
  SkillEdit,
} from '@/lib/types'
import { skillKey, skillResolver } from '@/lib/skillNames'
import { useResource } from '@/lib/useResource'
import { cn } from '@/lib/utils'
import { useCandidate } from '@/pages/candidate/context'

/** Step 2: check the draft, rate your own skills, correct and approve. */
export function Review() {
  const { name, summary } = useCandidate()
  const loaded = useResource(() => api.review(name), `${name}:${summary.history.length}`)

  if (!summary.has_profile) {
    return (
      <EmptyState
        icon={FileUp}
        title="No profile to review yet"
        action={
          <Button asChild>
            <Link to="../material">Go to your material</Link>
          </Button>
        }
      >
        Build a profile from your material first.
      </EmptyState>
    )
  }
  if (!loaded.data) {
    return loaded.error ? <ErrorAlert error={loaded.error} /> : <Loading label="Loading your profile" />
  }
  // A save changes the history, which loads the saved review into a new editor.
  return <ReviewEditor key={summary.history.length} initial={loaded.data} />
}

function ReviewEditor({ initial }: { initial: ReviewForm }) {
  const { name, summary, refresh } = useCandidate()
  const [form, setForm] = useState<ReviewForm>(initial)
  const [error, setError] = useState<unknown>(null)
  const [saving, setSaving] = useState(false)
  // The form as last loaded or saved: anything else is lost by leaving.
  const [stored, setStored] = useState<ReviewForm>(initial)
  // Not while saving, which ends by going on to the questions.
  const dirty = !saving && JSON.stringify(form) !== JSON.stringify(stored)
  const navigate = useNavigate()
  // The profile page links here with `?tab=` and, for one skill, `?skill=`.
  const [params] = useSearchParams()
  const tab = TABS.find((t) => t === params.get('tab')) ?? 'skills'

  const update = (patch: Partial<ReviewForm>) => setForm({ ...form, ...patch })
  const kept = form.skills.filter((s) => s.keep)
  const rated = kept.filter((s) => s.level !== null).length

  async function fillDemo() {
    try {
      setForm(await api.demoReview(name))
      toast.info("John's review is filled in. Look it over, then save.")
    } catch (e) {
      toast.error(describeError(e))
    }
  }

  async function save() {
    setSaving(true)
    setError(null)
    try {
      const saved = await api.saveReview(name, form)
      setStored(form)
      const approved = saved.approved_by_candidate_at !== null
      toast.success(approved ? 'Profile approved.' : "Saved. Approve your profile when it's right.")
      await refresh()
      if (approved) navigate('../questions')
    } catch (e) {
      setError(e)
    } finally {
      setSaving(false)
    }
  }

  return (
    <>
      <UnsavedGuard dirty={dirty} what="Your changes" side="candidate" account={name} />
      <PageHeader
        title="Review your profile"
        actions={
          summary.demo && (
            <Button variant="outline" onClick={fillDemo}>
              <Wand2 aria-hidden /> Fill in John's review
            </Button>
          )
        }
      >
        Rate the skills you want employers to see, untick anything that's wrong, and
        add what's missing. Employers only see approved profiles.
      </PageHeader>

      <div className="space-y-6 pb-28">
        <Field label="Headline" hint="One line about you, as employers will read it.">
          {(id) => (
            <Input id={id} value={form.headline} onChange={(e) => update({ headline: e.target.value })} />
          )}
        </Field>

        <Tabs defaultValue={tab}>
          <TabsList className="flex-wrap">
            <TabsTrigger value="skills">Skills ({kept.length + form.add_skills.length})</TabsTrigger>
            <TabsTrigger value="experience">
              Experience ({form.experiences.filter((x) => x.keep).length})
            </TabsTrigger>
            <TabsTrigger value="achievements">
              Awards and certifications ({form.achievements.filter((a) => a.keep).length})
            </TabsTrigger>
            <TabsTrigger value="about">
              About you ({(form.personal_notes ?? []).filter((n) => n.keep && n.text.trim()).length})
            </TabsTrigger>
            <TabsTrigger value="preferences">Preferences</TabsTrigger>
          </TabsList>
          <TabsContent value="skills" className="pt-4">
            <Skills
              skills={form.skills}
              added={form.add_skills}
              initialFilter={params.get('skill') ?? ''}
              onChange={(skills) => update({ skills })}
              onChangeAdded={(add_skills) => update({ add_skills })}
            />
          </TabsContent>
          <TabsContent value="experience" className="pt-4">
            <Experiences
              experiences={form.experiences}
              onChange={(experiences) => update({ experiences })}
            />
          </TabsContent>
          <TabsContent value="achievements" className="pt-4">
            <Achievements achievements={form.achievements} onChange={(achievements) => update({ achievements })} />
          </TabsContent>
          <TabsContent value="about" className="pt-4">
            <PersonalNotes
              notes={form.personal_notes ?? []}
              onChange={(personal_notes) => update({ personal_notes })}
            />
          </TabsContent>
          <TabsContent value="preferences" className="pt-4">
            <PreferencesForm form={form} onChange={(preferences) => update({ preferences })} />
          </TabsContent>
        </Tabs>
        <ErrorAlert error={error} title="Couldn't save your review" />
      </div>

      <div className="fixed inset-x-0 bottom-0 z-30 border-t bg-background/95 backdrop-blur">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-4 px-6 py-4">
          <div className="flex items-center gap-3">
            <Checkbox
              id="approve"
              checked={form.approve}
              onCheckedChange={(v) => update({ approve: v === true })}
            />
            <Label htmlFor="approve" className="leading-snug">
              <span>
                I approve this profile
                <span className="block text-xs font-normal text-muted-foreground">
                  {rated} of {kept.length} skills rated · employers only see approved profiles
                </span>
              </span>
            </Label>
          </div>
          <Button onClick={save} disabled={saving} size="lg">
            <BadgeCheck aria-hidden />
            {saving ? 'Saving…' : form.approve ? 'Save and approve' : 'Save'}
          </Button>
        </div>
      </div>
    </>
  )
}

/** The Review page's tabs, which a `?tab=` in the URL can open. */
const TABS = ['skills', 'experience', 'achievements', 'about', 'preferences'] as const

/** The categories in the app's fixed order, with "Other" (no category) last. */
const SKILL_GROUPS: (SkillCategory | null)[] = [...CATEGORIES.map((c) => c.value), null]

/** Which of the skills found the list shows. */
type SkillView = 'all' | 'unrated' | 'unticked'

const unrated = (s: SkillEdit) => s.keep && s.level === null

/** The nodes by category, in the app's order, without empty categories. */
function byCategory(nodes: SkillNode<SkillEdit>[]) {
  return SKILL_GROUPS.map((category) => {
    const top = nodes.filter((n) => (n.skill.category ?? null) === category)
    return { category, top, all: treeSkills(top) }
  }).filter((g) => g.top.length)
}

/**
 * The Skills tab: the skills found, one row each by category, and those the
 * candidate adds.
 *
 * Only the first category with something left to rate starts open. A filter or the
 * "Unrated" and "Unticked" views list every match flat, so none hides in a fold.
 */
function Skills({
  skills,
  added,
  initialFilter,
  onChange,
  onChangeAdded,
}: {
  skills: SkillEdit[]
  added: NewSkill[]
  initialFilter: string
  onChange: (s: SkillEdit[]) => void
  onChangeAdded: (s: NewSkill[]) => void
}) {
  const [filter, setFilter] = useState(initialFilter)
  const [view, setView] = useState<SkillView>('all')
  const [folded, setFolded] = useState<ReadonlySet<SkillCategory | null>>(() => {
    const all = byCategory(skillTree(skills))
    const first = all.find((g) => g.all.some(unrated)) ?? all[0]
    return new Set(all.filter((g) => g !== first).map((g) => g.category))
  })
  // The search for a new skill is only shown once asked for.
  const [adding, setAdding] = useState(false)
  const addSection = useRef<HTMLDivElement>(null)
  const needle = filter.trim().toLowerCase()
  const flat = needle !== '' || view !== 'all'
  const groups = useMemo(() => {
    // Flat lists have every match; otherwise subskills sit under each skill they
    // build on, and only skills with no parent in the list are at the top of
    // their category.
    if (!flat) return byCategory(skillTree(skills))
    const shown = (s: SkillEdit) =>
      s.name.includes(needle) && (view === 'all' || (view === 'unrated' ? unrated(s) : !s.keep))
    return byCategory(skills.flatMap((skill, index) => (shown(skill) ? [{ skill, index, children: [] }] : [])))
  }, [skills, needle, view, flat])
  const kept = skills.filter((s) => s.keep)
  const left = skills.filter(unrated).length
  const unticked = skills.length - kept.length
  const latest = useRef(skills)
  useEffect(() => {
    latest.current = skills
  })
  // Where in the Unrated list a rating removed a row: focus goes to the row now there.
  const keepPlace = useRef<number | null>(null)
  const list = useRef<HTMLDivElement>(null)
  const change = (i: number, patch: Partial<SkillEdit>) =>
    onChange(latest.current.map((s, j) => (j === i ? { ...s, ...patch } : s)))
  const set = (i: number, patch: Partial<SkillEdit>) => {
    const was = skills[i]
    if (view === 'unrated' && !needle && unrated(was) && patch.level != null) {
      keepPlace.current = groups.flatMap((g) => g.top).findIndex((n) => n.index === i)
      const level = LEVELS.find((l) => l.value === patch.level)
      toast(`Rated ${was.name} ${patch.level} ${level?.name ?? ''}`.trim(), {
        action: { label: 'Undo', onClick: () => change(i, { level: null }) },
      })
    }
    change(i, patch)
  }
  useEffect(() => {
    const at = keepPlace.current
    if (at === null) return
    keepPlace.current = null
    const dots = list.current?.querySelectorAll<HTMLElement>('ul [role="radio"][tabindex="0"]') ?? []
    // The next row, or the one before it at the end; with none left, the view's chip.
    const next = dots[Math.min(at, dots.length - 1)]
    ;(next ?? list.current?.querySelector<HTMLElement>('[role="radio"][data-state="on"]'))?.focus()
  }, [skills])
  const toggle = (category: SkillCategory | null) => {
    const next = new Set(folded)
    if (next.has(category)) next.delete(category)
    else next.add(category)
    setFolded(next)
  }
  const addSkill = () => {
    flushSync(() => setAdding(true))
    addSection.current?.querySelector<HTMLInputElement>('[role="combobox"]')?.focus()
  }

  return (
    <div ref={list} className="space-y-4">
      <div className="space-y-2">
        <div className="flex flex-wrap items-center gap-2">
          <ToggleGroup
            type="single"
            variant="outline"
            size="sm"
            spacing={1}
            aria-label="Show skills"
            className="mr-auto"
            value={view}
            // Clicking the chosen view again would clear it: keep it.
            onValueChange={(v) => v && setView(v as SkillView)}
          >
            {[
              ['all', 'All'],
              ['unrated', `Unrated ${left}`],
              ['unticked', `Unticked ${unticked}`],
            ].map(([value, text]) => (
              <ToggleGroupItem
                key={value}
                value={value}
                className="rounded-full px-3 data-[state=on]:border-primary/30 data-[state=on]:bg-accent data-[state=on]:text-accent-foreground"
              >
                {text}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
          <div className="relative w-full sm:w-64">
            <Search className="absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
            <Input
              aria-label="Filter skills"
              placeholder="Filter skills"
              className="pl-8"
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
            />
          </div>
          <Button variant="outline" size="sm" onClick={addSkill}>
            <Plus aria-hidden /> Add skill
          </Button>
        </div>
        <p className="text-sm text-muted-foreground">
          {skills.length} {skills.length === 1 ? 'skill' : 'skills'} · {kept.length - left} of {kept.length} rated ·{' '}
          {unticked} unticked
        </p>
      </div>
      {(adding || added.length > 0) && (
        <div ref={addSection}>
          <AddSkills
            skills={added}
            inProfile={skills.map((s) => s.name)}
            onChange={(next) => {
              // Removing the last one added leaves the search there.
              setAdding(true)
              onChangeAdded(next)
            }}
          />
        </div>
      )}
      {groups.length === 0 && (
        <p className="py-6 text-center text-sm text-muted-foreground">
          {needle
            ? `No skill matches “${filter}”.`
            : { all: 'No skills were found in your material.', unrated: 'Nothing left to rate.', unticked: 'Nothing is unticked.' }[view]}
        </p>
      )}
      {groups.map(({ category, top, all }) => {
        const label = categoryLabel(category)
        // A flat list only has the matches: progress still counts the whole category.
        const counted = (flat ? skills.filter((s) => (s.category ?? null) === category) : all).filter((s) => s.keep)
        const rated = counted.filter((s) => s.level !== null).length
        const open = flat || !folded.has(category)
        const listId = `skill-group-${category ?? 'other'}`
        return (
          <section key={label} aria-label={label} data-category={category ?? 'other'} className="space-y-1">
            {/* Stays below the app's header while its skills scroll past. */}
            <h3 className="sticky top-14 z-10 bg-background/95 backdrop-blur">
              <button
                type="button"
                aria-expanded={open}
                aria-controls={listId}
                disabled={flat}
                onClick={() => toggle(category)}
                className="flex w-full items-center gap-2 rounded-md px-1 py-2 text-left text-sm font-medium outline-none hover:bg-muted/50 focus-visible:ring-3 focus-visible:ring-ring/50 disabled:cursor-default disabled:hover:bg-transparent"
              >
                <ChevronRight
                  className={cn('size-4 text-muted-foreground transition-transform', open && 'rotate-90')}
                  aria-hidden
                />
                <CategoryDot category={category} />
                {label}{' '}
                <span className="font-normal text-muted-foreground">
                  {rated} of {counted.length} rated
                </span>
                <span className="ml-auto h-1 w-24 overflow-hidden rounded-full bg-primary/15 sm:w-32" aria-hidden>
                  <span
                    className="block h-full rounded-full bg-primary"
                    style={{ width: `${counted.length ? (100 * rated) / counted.length : 0}%` }}
                  />
                </span>
              </button>
            </h3>
            {open && (
              // No left edge of its own: each row draws one in its category's colour.
              <ul id={listId} className="divide-y overflow-hidden rounded-lg border border-l-0 bg-card">
                {top.map((n) => (
                  <SkillItem key={n.skill.name} node={n} group={category} onSet={set} />
                ))}
              </ul>
            )}
          </section>
        )
      })}
    </div>
  )
}

/**
 * One skill's row in the review list, with the skills that build on it folded below.
 *
 * A subskill under several parents is shown under each; its controls are named
 * after the parent (`Your level in pytorch, under python`), so each copy has its
 * own name. All copies edit the same skill.
 *
 * The row's left edge has the skill's own category colour. A skill listed in
 * another category's `group` also gets its category's dot, named on hover.
 * `depth` is how far under a top skill the row is, which sets its indent.
 */
function SkillItem({
  node,
  group,
  under,
  depth = 0,
  onSet,
}: {
  node: SkillNode<SkillEdit>
  group: SkillCategory | null
  under?: string
  depth?: number
  onSet: (i: number, patch: Partial<SkillEdit>) => void
}) {
  const { skill: s, index: i, children } = node
  const named = under ? `${s.name}, under ${under}` : s.name
  const [open, setOpen] = useState(false)
  const [quoted, setQuoted] = useState(false)
  const quotes = useId()
  const below = treeSkills(children)
  const category = s.category ?? null
  const elsewhere = category !== group
  // Inside the row, so the coloured edges of all levels line up.
  const indent = depth * 2
  return (
    <li>
      <div className={cn('border-l-2', categoryColour(category).border)}>
        <div
          className="flex min-h-10 flex-wrap items-center gap-x-3 gap-y-1 py-1.5 pr-3 hover:bg-muted/50"
          style={{ paddingLeft: `${0.75 + indent}rem` }}
        >
          <div className="flex min-w-48 flex-1 items-center gap-2">
            {children.length > 0 ? (
              <button
                type="button"
                aria-expanded={open}
                aria-label={`Show skills under ${named}`}
                onClick={() => setOpen(!open)}
                className="flex size-5 shrink-0 items-center justify-center rounded-md text-muted-foreground outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50"
              >
                <ChevronRight className={cn('size-4 transition-transform', open && 'rotate-90')} aria-hidden />
              </button>
            ) : (
              <span className="size-5 shrink-0" />
            )}
            <Checkbox
              checked={s.keep}
              aria-label={`Keep ${named}`}
              onCheckedChange={(v) => onSet(i, { keep: v === true })}
            />
            <span className="flex min-w-0 items-center gap-1.5" title={elsewhere ? categoryLabel(category) : undefined}>
              {elsewhere && <CategoryDot category={category} />}
              <span className={cn('min-w-0 text-sm font-medium', !s.keep && 'text-muted-foreground line-through')}>
                {s.name}
              </span>
            </span>
            {s.evidence.length > 0 ? (
              <button
                type="button"
                aria-expanded={quoted}
                aria-controls={quotes}
                aria-label={`Quotes for ${named}`}
                title="Quotes from your material"
                onClick={() => setQuoted(!quoted)}
                className="inline-flex shrink-0 items-center gap-0.5 rounded-md p-1 text-muted-foreground outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50"
              >
                <Quote className="size-3" aria-hidden />
                <ChevronDown className={cn('size-3 transition-transform', quoted && 'rotate-180')} aria-hidden />
              </button>
            ) : (
              <span className="text-xs text-muted-foreground">your own statement</span>
            )}
            {children.length > 0 && !open && (
              <span className="text-xs text-muted-foreground">
                {below.length} under, {below.filter(unrated).length} unrated
              </span>
            )}
          </div>
          <div className="ml-auto">
            <LevelDots
              value={s.level}
              none="Not rated"
              label={`Your level in ${named}`}
              disabled={!s.keep}
              onChange={(level) => onSet(i, { level })}
            />
          </div>
        </div>
        {quoted && (
          // The margin is on a wrapper, as QuoteLines only takes classes.
          <div className="mr-3 pb-2" style={{ marginLeft: `${4 + indent}rem` }}>
            <QuoteLines id={quotes} lines={s.evidence} className="text-muted-foreground italic" />
          </div>
        )}
      </div>
      {open && children.length > 0 && (
        <ul aria-label={`Skills that build on ${s.name}`} className="divide-y border-t">
          {children.map((c) => (
            <SkillItem key={c.skill.name} node={c} group={group} under={s.name} depth={depth + 1} onSet={onSet} />
          ))}
        </ul>
      )}
    </li>
  )
}

/** How each kind of added experience is offered. */
const NEW_EXPERIENCE: Record<ExperienceKind, { add: string; title: string; hint: string }> = {
  work: { add: 'Add a job', title: 'Data engineer', hint: 'Required: your role.' },
  education: { add: 'Add education', title: 'MSc Computer Science', hint: 'Required: what you studied.' },
  project: { add: 'Add a project', title: 'Weather station', hint: 'Required: what you made.' },
}

function newExperience(kind: ExperienceKind): ExperienceEdit {
  return { id: null, keep: true, kind, title: '', organisation: '', start: null, end: null, summary: '', evidence: [] }
}

/** Jobs, education and projects: correct or untick those listed, add missing ones. */
function Experiences({
  experiences,
  onChange,
}: {
  experiences: ExperienceEdit[]
  onChange: (x: ExperienceEdit[]) => void
}) {
  const set = (i: number, patch: Partial<ExperienceEdit>) =>
    onChange(experiences.map((x, j) => (j === i ? { ...x, ...patch } : x)))
  const known = useResource(() => api.trackRecord(), 'track-record').data ?? []
  const { name, summary, refresh } = useCandidate()
  return (
    <div className="space-y-6">
      {experiences.length === 0 && (
        <p className="text-sm text-muted-foreground">No experience was found in your material.</p>
      )}
      {byKind(experiences).map(({ kind, entries }) => {
        const look = EXPERIENCE_KINDS[kind]
        const Icon = look.icon
        return (
          <section key={kind} aria-label={look.plural} data-kind={kind} className="space-y-3">
            <h3 className={cn('flex items-center gap-2 text-sm font-medium', look.text)}>
              <Icon className="size-4" aria-hidden /> {look.plural}
            </h3>
            <ul className="space-y-3">
              {entries.map(({ entry: x, index: i }) => {
                const what = x.title || `the new ${look.label.toLowerCase()} entry`
                const role = x.id === null ? what : `${x.title} at ${x.organisation}`
                return (
                  <li key={x.id ?? `new-${i}`}>
                    <Card className={cn('border-l-4 py-0', look.border, !x.keep && 'opacity-55')}>
                      <CardContent className="space-y-4 p-5">
                        <div className="flex items-center gap-3">
                          {x.id !== null && (
                            <Checkbox
                              checked={x.keep}
                              aria-label={`Keep ${role}`}
                              onCheckedChange={(v) => set(i, { keep: v === true })}
                            />
                          )}
                          <p className={cn('min-w-0 flex-1 font-medium', !x.keep && 'line-through')}>
                            {x.title || 'Untitled'}
                            {x.organisation && ` · ${x.organisation}`}
                          </p>
                          <Select
                            value={x.kind}
                            disabled={!x.keep}
                            onValueChange={(v) => set(i, { kind: v as ExperienceKind })}
                          >
                            <SelectTrigger size="sm" aria-label={`Kind of ${role}`} className="w-36">
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              {KIND_ORDER.map((k) => (
                                <SelectItem key={k} value={k}>
                                  {EXPERIENCE_KINDS[k].label}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        </div>
                        <fieldset disabled={!x.keep} className="grid gap-4 sm:grid-cols-2">
                          <Field label="Title" hint={x.id === null ? NEW_EXPERIENCE[x.kind].hint : undefined}>
                            {(id) => (
                              <Input
                                id={id}
                                value={x.title}
                                placeholder={x.id === null ? NEW_EXPERIENCE[x.kind].title : undefined}
                                onChange={(e) => set(i, { title: e.target.value })}
                              />
                            )}
                          </Field>
                          <Field label="Organisation">
                            {(id) => (
                              <Input id={id} value={x.organisation} onChange={(e) => set(i, { organisation: e.target.value })} />
                            )}
                          </Field>
                          <Field label="Start" hint="YYYY or YYYY-MM">
                            {(id) => (
                              <Input
                                id={id}
                                value={x.start ?? ''}
                                placeholder="2019-08"
                                onChange={(e) => set(i, { start: e.target.value.trim() || null })}
                              />
                            )}
                          </Field>
                          <Field label="End" hint="YYYY or YYYY-MM; empty means now">
                            {(id) => (
                              <Input
                                id={id}
                                value={x.end ?? ''}
                                placeholder="now"
                                onChange={(e) => set(i, { end: e.target.value.trim() || null })}
                              />
                            )}
                          </Field>
                          <div className="sm:col-span-2">
                            <Field label="Summary">
                              {(id) => (
                                <Textarea id={id} rows={3} value={x.summary} onChange={(e) => set(i, { summary: e.target.value })} />
                              )}
                            </Field>
                          </div>
                          <div className="sm:col-span-2">
                            <TrackRecordItems
                              role={role}
                              items={x.track_record ?? []}
                              known={known}
                              onChange={(track_record) => set(i, { track_record })}
                            />
                          </div>
                        </fieldset>
                        <Quotes lines={x.evidence} label="From your material" />
                        {/* The demo's material is fixed, so nothing can be uploaded to it. */}
                        {!summary.demo && x.keep && (
                          <AttachDocuments
                            name={name}
                            documents={x.documents ?? []}
                            what={what}
                            onChange={(documents) => set(i, { documents })}
                            onUploaded={refresh}
                          />
                        )}
                        {x.id === null && (
                          <Button
                            variant="ghost"
                            size="sm"
                            aria-label={`Remove ${what}`}
                            onClick={() => onChange(experiences.filter((_, j) => j !== i))}
                          >
                            <Trash2 aria-hidden /> Remove
                          </Button>
                        )}
                      </CardContent>
                    </Card>
                  </li>
                )
              })}
            </ul>
          </section>
        )
      })}
      <div className="space-y-2">
        <p className="text-sm text-muted-foreground">
          Something missing? Add it; it's kept as your own statement.
        </p>
        <div className="flex flex-wrap gap-2">
          {KIND_ORDER.map((k) => (
            <Button key={k} variant="outline" onClick={() => onChange([...experiences, newExperience(k)])}>
              <Plus aria-hidden /> {NEW_EXPERIENCE[k].add}
            </Button>
          ))}
        </div>
      </div>
    </div>
  )
}

/** What a role shows they have done, as chips to remove, with more to add. */
function TrackRecordItems({
  role,
  items,
  known,
  onChange,
}: {
  role: string
  items: string[]
  known: string[]
  onChange: (items: string[]) => void
}) {
  return (
    <div className="space-y-2" role="group" aria-label={`Track record of ${role}`}>
      <ul className="flex flex-wrap gap-2">
        {items.map((item) => (
          <li key={item}>
            <Badge variant="secondary" className="gap-1">
              {item}
              <button
                type="button"
                aria-label={`Remove ${item} from ${role}`}
                onClick={() => onChange(items.filter((i) => i !== item))}
              >
                <X className="size-3" aria-hidden />
              </button>
            </Badge>
          </li>
        ))}
      </ul>
      <div className="max-w-sm">
        <SkillSearch
          label="Also done in this role"
          placeholder="Such as mentoring"
          skills={known.filter((k) => !items.includes(k))}
          onPick={(item) => onChange([...items, item])}
        />
      </div>
    </div>
  )
}

/**
 * Skills the candidate adds: picked from the ones unapply knows, so they line up with
 * what jobs ask for, or kept as typed when none fits.
 */
function AddSkills({
  skills,
  inProfile,
  onChange,
}: {
  skills: NewSkill[]
  /** The names of the skills already found, which can't be added again. */
  inProfile: string[]
  onChange: (s: NewSkill[]) => void
}) {
  const { name, summary, refresh } = useCandidate()
  // Without the list (loading, or failed), a skill can still be added as typed.
  const known = useResource(() => api.skills(), 'skills').data ?? []
  const resolve = skillResolver(known)
  const taken = new Set([...inProfile, ...skills.map((s) => s.name)].map((n) => skillKey(resolve(n))))
  const free = known.filter((k) => !taken.has(skillKey(k.name)))
  const categories = Object.fromEntries(known.map((k) => [k.name, k.category ?? undefined]))
  const set = (i: number, patch: Partial<NewSkill>) =>
    onChange(skills.map((s, j) => (j === i ? { ...s, ...patch } : s)))
  return (
    <section aria-labelledby="add-skills-title" className="space-y-4">
      <h2 id="add-skills-title" className="font-medium">
        Skills you add
      </h2>
      <ul className="space-y-3">
        {skills.map((s, i) => (
          <li key={i}>
            <Card className="py-0">
              <CardContent className="grid gap-4 p-5">
                <h3 className="flex items-center gap-2 font-medium" title={categoryLabel(categories[s.name] ?? null)}>
                  <CategoryDot category={categories[s.name] ?? null} />
                  {s.name}
                </h3>
                <div className="space-y-1.5">
                  <span className="text-sm font-medium">Your level</span>
                  <LevelPicker
                    value={s.level}
                    none="Not rated"
                    label={`Your level in ${s.name}`}
                    onChange={(level) => set(i, { level })}
                  />
                </div>
                <div>
                  <Field label="Where you used it" hint="Required: a role, project or course, and when.">
                    {(id) => <Textarea id={id} rows={2} value={s.note} onChange={(e) => set(i, { note: e.target.value })} />}
                  </Field>
                </div>
                {/* The demo's material is fixed, so nothing can be uploaded to it. */}
                {!summary.demo && (
                  <AttachDocuments
                    name={name}
                    documents={s.documents ?? []}
                    what={s.name}
                    onChange={(documents) => set(i, { documents })}
                    onUploaded={refresh}
                  />
                )}
                <div>
                  <Button
                    variant="ghost"
                    size="sm"
                    aria-label={`Remove ${s.name}`}
                    onClick={() => onChange(skills.filter((_, j) => j !== i))}
                  >
                    <Trash2 aria-hidden /> Remove
                  </Button>
                </div>
              </CardContent>
            </Card>
          </li>
        ))}
      </ul>
      <div className="max-w-md">
        <SkillSearch
          label="Add a skill"
          skills={free.map((k) => k.name)}
          categories={categories}
          aliases={Object.fromEntries(free.map((k) => [k.name, k.synonyms]))}
          allowNew
          unavailable={(text) => {
            const skill = resolve(text)
            if (!taken.has(skillKey(skill))) return null
            return inProfile.some((n) => skillKey(n) === skillKey(skill))
              ? `${skill} is already in your skills: set its level there.`
              : `You've already added ${skill}.`
          }}
          onPick={(text) => onChange([...skills, { name: resolve(text), level: null, note: '' }])}
        />
      </div>
    </section>
  )
}

function newAchievement(kind: AchievementKind): AchievementEdit {
  return { id: null, keep: true, kind, name: '', issuer: '', received: null, description: '', evidence: [] }
}

/** Awards and certifications: edit or untick those listed, add new ones. */
function Achievements({
  achievements,
  onChange,
}: {
  achievements: AchievementEdit[]
  onChange: (a: AchievementEdit[]) => void
}) {
  const { name, summary, refresh } = useCandidate()
  const set = (i: number, patch: Partial<AchievementEdit>) =>
    onChange(achievements.map((a, j) => (j === i ? { ...a, ...patch } : a)))
  return (
    <section aria-labelledby="achievements-title" className="space-y-4">
      <div className="space-y-1">
        <h2 id="achievements-title" className="font-medium">
          Awards and certifications
        </h2>
        <p className="text-sm text-muted-foreground">
          Prizes, scholarships and honours, and certificates or licences you hold. Employers see them once they
          reveal you.
        </p>
      </div>
      {achievements.length === 0 && <p className="text-sm text-muted-foreground">None listed yet.</p>}
      <ul className="space-y-3">
        {achievements.map((a, i) => {
          const look = ACHIEVEMENT_KINDS[a.kind]
          const Icon = look.icon
          const what = a.name || `the new ${look.label.toLowerCase()}`
          return (
            <li key={a.id ?? `new-${i}`}>
              <Card className={cn('border-l-4 py-0', look.border, !a.keep && 'opacity-55')}>
                <CardContent className="space-y-4 p-5">
                  <div className="flex items-center gap-3">
                    {a.id !== null && (
                      <Checkbox
                        checked={a.keep}
                        aria-label={`Keep ${what}`}
                        onCheckedChange={(v) => set(i, { keep: v === true })}
                      />
                    )}
                    <span className={cn('inline-flex items-center gap-1 text-xs font-medium', look.text)}>
                      <Icon className="size-3.5" aria-hidden /> {look.label}
                    </span>
                    <p className={cn('font-medium', !a.keep && 'line-through')}>{a.name || 'Untitled'}</p>
                  </div>
                  <fieldset disabled={!a.keep} className="grid gap-4 sm:grid-cols-2">
                    <div className="space-y-1.5">
                      <span className="text-sm font-medium">Kind</span>
                      <Select
                        value={a.kind}
                        onValueChange={(v) => set(i, { kind: v as AchievementKind })}
                        disabled={!a.keep}
                      >
                        <SelectTrigger size="sm" aria-label={`Kind of ${what}`} className="w-40">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {ACHIEVEMENT_ORDER.map((k) => (
                            <SelectItem key={k} value={k}>
                              {ACHIEVEMENT_KINDS[k].label}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                    <Field label="Name" hint="Required.">
                      {(id) => (
                        <Input
                          id={id}
                          value={a.name}
                          placeholder={a.kind === 'award' ? 'Best thesis award' : 'AWS Certified Solutions Architect'}
                          onChange={(e) => set(i, { name: e.target.value })}
                        />
                      )}
                    </Field>
                    <Field label="Issued by" hint="An organisation, competition or institution.">
                      {(id) => <Input id={id} value={a.issuer} onChange={(e) => set(i, { issuer: e.target.value })} />}
                    </Field>
                    <Field label="Received" hint="YYYY or YYYY-MM">
                      {(id) => (
                        <Input
                          id={id}
                          value={a.received ?? ''}
                          placeholder="2021-05"
                          onChange={(e) => set(i, { received: e.target.value.trim() || null })}
                        />
                      )}
                    </Field>
                    <div className="sm:col-span-2">
                      <Field label="What it was for">
                        {(id) => (
                          <Textarea
                            id={id}
                            rows={2}
                            value={a.description}
                            onChange={(e) => set(i, { description: e.target.value })}
                          />
                        )}
                      </Field>
                    </div>
                  </fieldset>
                  <Quotes lines={a.evidence} label="From your material" />
                  {!summary.demo && a.keep && (
                    <AttachDocuments
                      name={name}
                      documents={a.documents ?? []}
                      what={what}
                      onChange={(documents) => set(i, { documents })}
                      onUploaded={refresh}
                    />
                  )}
                  {a.id === null && (
                    <Button
                      variant="ghost"
                      size="sm"
                      aria-label={`Remove ${what}`}
                      onClick={() => onChange(achievements.filter((_, j) => j !== i))}
                    >
                      <Trash2 aria-hidden /> Remove
                    </Button>
                  )}
                </CardContent>
              </Card>
            </li>
          )
        })}
      </ul>
      <div className="flex flex-wrap gap-2">
        {ACHIEVEMENT_ORDER.map((k) => (
          <Button key={k} variant="outline" onClick={() => onChange([...achievements, newAchievement(k)])}>
            <Plus aria-hidden /> Add {k === 'award' ? 'an award' : 'a certification'}
          </Button>
        ))}
      </div>
    </section>
  )
}

/** The candidate as a person: traits, interests, family. Shown to people only, never used to rank. */
function PersonalNotes({ notes, onChange }: { notes: PersonalNoteEdit[]; onChange: (n: PersonalNoteEdit[]) => void }) {
  const set = (i: number, patch: Partial<PersonalNoteEdit>) =>
    onChange(notes.map((n, j) => (j === i ? { ...n, ...patch } : n)))
  return (
    <section aria-labelledby="about-title" className="space-y-4">
      <div className="space-y-1">
        <h2 id="about-title" className="font-medium">
          About you
        </h2>
        <p className="text-sm text-muted-foreground">
          What you're like as a person, in your own words: your personality, what you do outside work, your
          family, or anything else. It helps an employer get a feeling for who you are. It's never used to
          match or rank you, and employers see it only once they reveal you. Share only what you're happy to.
          Some notes may be suggested from your material; they're kept only if you leave them ticked.
        </p>
      </div>
      {notes.length === 0 && <p className="text-sm text-muted-foreground">Nothing here yet.</p>}
      <ul className="space-y-3">
        {notes.map((n, i) => {
          const look = PERSONAL_KINDS[n.kind]
          const what = `the ${look.label.toLowerCase()} note${n.id === null ? ' you added' : ''}`
          return (
            <li key={n.id ?? `new-${i}`}>
              <Card className={cn('py-0', !n.keep && 'opacity-55')}>
                <CardContent className="space-y-3 p-5">
                  <div className="flex flex-wrap items-center gap-3">
                    {n.id !== null && (
                      <Checkbox
                        checked={n.keep}
                        aria-label={`Keep ${what}`}
                        onCheckedChange={(v) => set(i, { keep: v === true })}
                      />
                    )}
                    <Select
                      value={n.kind}
                      onValueChange={(v) => set(i, { kind: v as PersonalKind })}
                      disabled={!n.keep}
                    >
                      <SelectTrigger size="sm" aria-label={`Kind of ${what}`} className="w-44">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {PERSONAL_ORDER.map((k) => (
                          <SelectItem key={k} value={k}>
                            {PERSONAL_KINDS[k].label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    {n.id === null && (
                      <Button
                        variant="ghost"
                        size="sm"
                        className="ml-auto"
                        aria-label={`Remove ${what}`}
                        onClick={() => onChange(notes.filter((_, j) => j !== i))}
                      >
                        <Trash2 aria-hidden /> Remove
                      </Button>
                    )}
                  </div>
                  <Textarea
                    rows={2}
                    maxLength={MAX_PERSONAL_NOTE_CHARS}
                    aria-label={`Text of ${what}`}
                    value={n.text}
                    placeholder={look.placeholder}
                    disabled={!n.keep}
                    onChange={(e) => set(i, { text: e.target.value })}
                  />
                  {n.evidence.length > 0 && <Quotes lines={n.evidence} label="From your material" />}
                </CardContent>
              </Card>
            </li>
          )
        })}
      </ul>
      <Button
        variant="outline"
        onClick={() => onChange([...notes, { id: null, keep: true, kind: 'trait', text: '', evidence: [] }])}
      >
        <Plus aria-hidden /> Add something about you
      </Button>
    </section>
  )
}

/** The longest note, as `unapply.review.MAX_PERSONAL_NOTE_CHARS`. */
const MAX_PERSONAL_NOTE_CHARS = 500

function PreferencesForm({
  form,
  onChange,
}: {
  form: ReviewForm
  onChange: (p: ReviewForm['preferences']) => void
}) {
  const p = form.preferences
  const set = (patch: Partial<ReviewForm['preferences']>) => onChange({ ...p, ...patch })
  return (
    <Card className="py-0">
      <CardContent className="grid gap-6 p-5 sm:grid-cols-2">
        <Field label="Locations" hint="Cities or regions, separated by commas.">
          {(id) => <ListInput id={id} value={p.locations} placeholder="Copenhagen, Aarhus" onChange={(locations) => set({ locations })} />}
        </Field>
        <div className="space-y-1.5">
          <span className="text-sm font-medium">Work modes</span>
          <WorkModes value={p.work_modes} label="Work modes you accept" onChange={(work_modes) => set({ work_modes })} />
          <p className="text-xs text-muted-foreground">None chosen means any.</p>
        </div>
        <Field label="Lowest yearly salary" hint="Gross, before tax.">
          {(id) => (
            <div className="flex gap-2">
              <Input
                id={id}
                inputMode="numeric"
                value={p.salary_min ?? ''}
                placeholder="600000"
                onChange={(e) => {
                  const digits = e.target.value.replace(/\D/g, '')
                  set({ salary_min: digits ? Number(digits) : null })
                }}
              />
              <Input
                aria-label="Currency"
                className="w-24"
                value={p.salary_currency ?? ''}
                placeholder="DKK"
                maxLength={3}
                onChange={(e) => set({ salary_currency: e.target.value.toUpperCase() || null })}
              />
            </div>
          )}
        </Field>
        <Field label="Work permits" hint='Country codes, or "EU", separated by commas.'>
          {(id) => <ListInput id={id} value={p.work_permits} placeholder="EU" onChange={(work_permits) => set({ work_permits })} />}
        </Field>
        <div className="sm:col-span-2">
          <Field label="Dealbreakers" hint="One per line, in your own words.">
            {(id) => <LinesInput id={id} value={p.dealbreakers} onChange={(dealbreakers) => set({ dealbreakers })} />}
          </Field>
        </div>
      </CardContent>
    </Card>
  )
}
