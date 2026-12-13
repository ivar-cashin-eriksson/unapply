import { ArrowRight, Award, Briefcase, CircleCheck, GraduationCap, Layers, Trash2, Undo2, User, X } from 'lucide-react'
import { useEffect, useState, type FormEvent, type ReactNode } from 'react'
import { useNavigate } from 'react-router'

import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Textarea } from '@/components/ui/textarea'
import { api, describeError } from '@/lib/api'
import type {
  AchievementEdit,
  AchievementKind,
  ExperienceEdit,
  ExperienceKind,
  PersonalKind,
  PersonalNoteEdit,
  ReviewForm,
  SkillCategory,
  SkillLevel,
} from '@/lib/types'
import { useResource } from '@/lib/useResource'
import { cn } from '@/lib/utils'
import {
  ACHIEVEMENT_KINDS,
  EXPERIENCE_KINDS,
  NOTE_KINDS,
  SKILL_CATEGORIES,
  coveredYears,
  duration,
  period,
  quotes,
  supportOf,
  yearOf,
  yearSpan,
  type CategoryKey,
} from '@/v2/components/kinds'
import { Panel } from '@/v2/components/layout'
import { LevelHelp, LevelMeter } from '@/v2/components/level'
import {
  AddButton,
  CategoryBar,
  CategoryDot,
  Field,
  FoldRow,
  GlanceTile,
  KindPicker,
  KindTile,
  QuoteList,
  RemovedRow,
  SectionHead,
  StatusPill,
} from '@/v2/components/review'
import { DateField } from '@/v2/components/date'
import { DemoBanner, DemoButton } from '@/v2/components/later'
import { Timeline, type TimelineBar, type TimelineMarker, type TimelineUndated } from '@/v2/components/timeline'
import { ActionButton, LoadingStep, SaveBar, StepFooter, StepTitle } from '@/v2/components/steps'
import { useAction } from '@/v2/useAction'

/*
 * The setup's "Check your profile" step (docs/design/review-profile-mockup.html).
 *
 * The candidate checks what was read from their material, rates their skills, adds
 * what is missing and approves. Nothing is saved until they approve. "Looks right"
 * only tracks progress on this page; approving confirms everything.
 *
 * Skill estimates never appear here (docs/decisions.md): support pills count quotes
 * from the material, and only the candidate sets levels.
 */

/** Keys of what can fold open: an experience, a skill category, an award, a note. */
const xKey = (i: number) => `x${i}`
const cKey = (c: CategoryKey) => `c-${c}`
const aKey = (i: number) => `a${i}`
const nKey = (i: number) => `n${i}`
const domId = (key: string) => `review-${key}`

/** A skill as the page lists it: one from the profile, or one the candidate added. */
interface SkillRow {
  name: string
  category: SkillCategory | null
  level: SkillLevel | null
  keep: boolean
  quotes: string[]
  added: boolean
}

/** "Data Analyst (student job)" → "Data Analyst", for the timeline's narrow bars. */
const short = (title: string) => title.replace(/ \(.*\)$/, '')

/** "1 skill", "3 skills" */
const count = (n: number, thing: string) => `${n} ${thing}${n === 1 ? '' : 's'}`

/** A date as typed or picked: "YYYY", "YYYY-MM" or "YYYY-MM-DD"; null if empty. */
const typedDate = (typed: string): string | null => typed.trim() || null

const EXPERIENCE_OPTIONS = (Object.keys(EXPERIENCE_KINDS) as ExperienceKind[]).map((k) => ({ value: k, ...EXPERIENCE_KINDS[k] }))
const ACHIEVEMENT_OPTIONS = (Object.keys(ACHIEVEMENT_KINDS) as AchievementKind[]).map((k) => ({ value: k, ...ACHIEVEMENT_KINDS[k] }))

/** A labelled date field (a div, as the field holds a button as well as the input). */
function DateRow({ label, value, onChange, placeholder }: { label: string; value: string; onChange: (v: string) => void; placeholder?: string }) {
  return (
    <div className="grid min-w-0 gap-1 text-sm text-muted-foreground">
      <span aria-hidden>{label}</span>
      <DateField label={label} value={value} onChange={onChange} placeholder={placeholder} />
    </div>
  )
}

export function ReviewProfile({ name, back, next }: { name: string; back: string; next: string }) {
  const review = useResource(() => api.review(name), name)
  // The years of work the jobs' filter counts, if the profile has them.
  const profile = useResource(() => api.profile(name).catch(() => null), name)
  // Bumped when John's review replaces the form, to start the page over.
  const [round, setRound] = useState(0)

  // Until the profile is here, the step still has its bar, to go back.
  if (review.error || !review.data)
    return (
      <>
        {review.error ? <p role="alert" className="text-destructive">{describeError(review.error)}</p> : <LoadingStep />}
        <StepFooter back={back}>
          <ActionButton busy={false} busyLabel="Saving" disabled>
            Approve profile <ArrowRight aria-hidden />
          </ActionButton>
        </StepFooter>
      </>
    )
  return (
    <Editor
      key={round}
      name={name}
      initial={review.data}
      years={profile.data?.years_of_experience ?? null}
      back={back}
      next={next}
      onReplace={(form) => {
        review.set(form)
        setRound(round + 1)
      }}
    />
  )
}

/**
 * The profile, as the Profile page edits it: the setup's step in place, its four parts
 * as tabs under the glance card, saved together from a bar once something changes.
 * Saving approves the profile again. A profile not approved yet (a new one, built
 * from the material) says so, and approving it is the way out.
 */
export function ProfileEditor({ name }: { name: string }) {
  const review = useResource(() => api.review(name), name)
  const profile = useResource(() => api.profile(name).catch(() => null), name)
  const [round, setRound] = useState(0)
  if (review.error) return <p role="alert" className="text-destructive">{describeError(review.error)}</p>
  if (!review.data) return <LoadingStep />
  const replace = (form: ReviewForm) => {
    review.set(form)
    setRound(round + 1)
  }
  return (
    <Editor
      key={round}
      mode="profile"
      name={name}
      initial={review.data}
      years={profile.data?.years_of_experience ?? null}
      onReplace={replace}
      onSaved={async () => {
        replace(await api.review(name))
        void profile.reload()
      }}
    />
  )
}

/** Where an item's key lives, as the profile's tabs: experiences, skills, awards, notes. */
const tabOf = (key: string) => (key.startsWith('x') ? 'experience' : key.startsWith('c-') ? 'skills' : key.startsWith('a') ? 'awards' : 'about')

/** The profile's four parts as tabs; in setup, one after the other. */
function Parts({ tabs, value, onChange, children }: { tabs: boolean; value: string; onChange: (v: string) => void; children: ReactNode }) {
  if (!tabs) return <>{children}</>
  return (
    <Tabs value={value} onValueChange={onChange}>
      <TabsList className="max-w-full justify-start overflow-x-auto">
        <TabsTrigger value="experience">Experience</TabsTrigger>
        <TabsTrigger value="skills">Skills</TabsTrigger>
        <TabsTrigger value="awards">Awards and certifications</TabsTrigger>
        <TabsTrigger value="about">About you</TabsTrigger>
      </TabsList>
      {children}
    </Tabs>
  )
}

function Part({ tabs, value, children }: { tabs: boolean; value: string; children: ReactNode }) {
  return tabs ? <TabsContent value={value}>{children}</TabsContent> : <>{children}</>
}

function Editor({
  mode = 'setup',
  name,
  initial,
  years,
  back = '',
  next = '',
  onReplace,
  onSaved,
}: {
  /** The setup's step, or the Profile page's tab. */
  mode?: 'setup' | 'profile'
  name: string
  initial: ReviewForm
  years: number | null
  back?: string
  next?: string
  onReplace: (form: ReviewForm) => void
  /** In the profile: after saving, to read the profile again. */
  onSaved?: () => Promise<void>
}) {
  const tabs = mode === 'profile'
  const [part, setPart] = useState('experience')
  const navigate = useNavigate()
  const { busy, error, run } = useAction()
  const [form, setForm] = useState(initial)
  const [open, setOpen] = useState<Set<string>>(new Set())
  const [checked, setChecked] = useState<Set<string>>(new Set())
  /** The item being edited, by key. */
  const [editing, setEditing] = useState<string | null>(null)
  /** The add form that is open: 'experience', 'skill', 'award', or an experience's key. */
  const [adding, setAdding] = useState<string | null>(null)
  /** Skills added inside an experience: skill name to the experience's index. */
  const [homes, setHomes] = useState<Record<string, number>>({})
  /** Added skills that were removed: shown crossed out, and left out when approving. */
  const [dropped, setDropped] = useState<Set<string>>(new Set())
  /** An item to scroll to once it has opened: a new object each time, so the same one can be asked for again. */
  const [jump, setJump] = useState<{ key: string } | null>(null)

  useEffect(() => {
    if (jump) document.getElementById(domId(jump.key))?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }, [jump])

  /* What the page shows, worked out from the form. */
  const notes = form.personal_notes ?? []
  const skills: SkillRow[] = [
    ...form.skills.map((s) => ({ name: s.name, category: s.category, level: s.level, keep: s.keep, quotes: s.evidence, added: false })),
    ...form.add_skills.map((s) => ({ name: s.name, category: s.category ?? null, level: s.level, keep: !dropped.has(s.name), quotes: [], added: true })),
  ]
  const kept = skills.filter((s) => s.keep)
  const unrated = kept.filter((s) => !s.level).length
  const experiences = form.experiences.map((x, i) => ({ x, i })).filter(({ x }) => x.keep)
  const fromMaterial = experiences.filter(({ x }) => x.id)
  const unchecked = fromMaterial.filter(({ i }) => !checked.has(xKey(i))).length

  /** The skills an experience shows: linked in the profile, sharing a quote, or added under it. */
  const shownIn = (x: ExperienceEdit, i: number) => {
    const lines = new Set(quotes(x.evidence).map((q) => q.quote))
    return kept.filter(
      (s) => x.skills?.includes(s.name) || homes[s.name] === i || quotes(s.quotes).some((q) => lines.has(q.quote)),
    )
  }

  /* Changes. */
  const toggle = (key: string) => {
    const now = new Set(open)
    if (now.has(key)) now.delete(key)
    else now.add(key)
    setOpen(now)
  }
  const openAll = (keys: string[], all: boolean) => {
    const now = new Set(open)
    for (const k of keys) {
      if (all) now.delete(k)
      else now.add(k)
    }
    setOpen(now)
  }
  const reveal = (key: string) => {
    if (tabs) setPart(tabOf(key))
    setOpen(new Set(open).add(key))
    setJump({ key })
  }
  const check = (key: string) => {
    const now = new Set(checked)
    if (now.has(key)) now.delete(key)
    else now.add(key)
    setChecked(now)
  }
  const patch = (change: Partial<ReviewForm>) => setForm({ ...form, ...change })

  const setLevel = (skill: string, level: SkillLevel) =>
    patch({
      skills: form.skills.map((s) => (s.name === skill ? { ...s, level } : s)),
      add_skills: form.add_skills.map((s) => (s.name === skill ? { ...s, level } : s)),
    })
  const removeSkill = (skill: SkillRow) =>
    skill.added
      ? setDropped(new Set(dropped).add(skill.name))
      : patch({ skills: form.skills.map((s) => (s.name === skill.name ? { ...s, keep: false } : s)) })
  const restoreSkill = (skill: string) => {
    if (dropped.has(skill)) {
      const now = new Set(dropped)
      now.delete(skill)
      setDropped(now)
    } else patch({ skills: form.skills.map((s) => (s.name === skill ? { ...s, keep: true } : s)) })
  }

  /** Add a skill; returns why it can't be added, if it can't. */
  const addSkill = (raw: string, category: SkillCategory | null, home?: number): string | undefined => {
    const skill = raw.trim().toLowerCase()
    if (!skill) return 'Give the skill a name.'
    const known = form.skills.find((s) => s.name === skill)
    if ((known && !known.keep) || dropped.has(skill)) {
      restoreSkill(skill)
    } else if (known || form.add_skills.some((s) => s.name === skill)) {
      return `${skill} is already in your skills.`
    } else {
      const where = home === undefined ? null : form.experiences[home]
      const note = where
        ? `Used in ${where.title}${where.organisation ? ` at ${where.organisation}` : ''}.`
        : 'Added when reviewing my profile.'
      patch({ add_skills: [...form.add_skills, { name: skill, category, level: null, note }] })
    }
    if (home !== undefined) setHomes({ ...homes, [skill]: home })
    setAdding(null)
    return undefined
  }

  const setExperience = (i: number, change: Partial<ExperienceEdit>) =>
    patch({ experiences: form.experiences.map((x, j) => (j === i ? { ...x, ...change } : x)) })
  const addExperience = (x: ExperienceEdit) => {
    const i = form.experiences.length
    patch({ experiences: [...form.experiences, x] })
    setAdding(null)
    reveal(xKey(i))
  }
  const setAchievement = (i: number, change: Partial<AchievementEdit>) =>
    patch({ achievements: form.achievements.map((a, j) => (j === i ? { ...a, ...change } : a)) })
  const addAchievement = (a: AchievementEdit) => {
    const i = form.achievements.length
    patch({ achievements: [...form.achievements, a] })
    setAdding(null)
    reveal(aKey(i))
  }
  const setNote = (i: number, change: Partial<PersonalNoteEdit>) =>
    patch({ personal_notes: notes.map((n, j) => (j === i ? { ...n, ...change } : n)) })
  const addNote = () => {
    const i = notes.length
    patch({ personal_notes: [...notes, { id: null, keep: true, kind: 'trait', text: '', evidence: [] }] })
    setEditing(nKey(i))
    reveal(nKey(i))
  }

  const fillJohns = () => run(async () => onReplace(await api.demoReview(name)))
  const approve = () =>
    run(async () => {
      await api.saveReview(name, { ...form, add_skills: form.add_skills.filter((s) => !dropped.has(s.name)), approve: true })
      if (onSaved) await onSaved()
      else navigate(next)
    })
  const changed = form !== initial || dropped.size > 0

  /* The timeline. */
  const bars: TimelineBar[] = []
  const undated: TimelineUndated[] = []
  for (const { x, i } of experiences) {
    const span = yearSpan(x.start, x.end)
    if (span) {
      bars.push({
        key: xKey(i),
        kind: x.kind,
        label: short(x.title),
        description: `${x.title}${x.organisation ? `, ${x.organisation}` : ''} · ${period(x.start, x.end)}`,
        from: span[0],
        to: span[1],
      })
    } else undated.push({ key: xKey(i), kind: x.kind, label: short(x.title) })
  }
  const markers: TimelineMarker[] = form.achievements.flatMap((a, i) => {
    const year = yearOf(a.received)
    return a.keep && year !== null
      ? [{ key: aKey(i), kind: a.kind, year: Math.floor(year), description: `${a.name} · ${Math.floor(year)}` }]
      : []
  })
  // The profile's own count until the candidate changes an experience here; then
  // counted from the page, the same way: work only, not student jobs or volunteering.
  const workSpans = experiences
    .filter(({ x }) => EXPERIENCE_KINDS[x.kind].counts)
    .map(({ x }) => yearSpan(x.start, x.end))
    .filter((s) => s !== null)
  const workYears = Math.round(form.experiences === initial.experiences && years !== null ? years : coveredYears(workSpans))

  /* Skills by category. */
  const categories = SKILL_CATEGORIES.map((c) => ({ ...c, list: skills.filter((s) => (s.category ?? 'other') === c.key) })).filter(
    (c) => c.list.length > 0,
  )
  const counts = Object.fromEntries(categories.map((c) => [c.key, c.list.filter((s) => s.keep).length]))

  const keys = {
    experiences: experiences.map(({ i }) => xKey(i)),
    categories: categories.map((c) => cKey(c.key)),
    achievements: form.achievements.map((_, i) => aKey(i)).filter((_, i) => form.achievements[i].keep),
    notes: notes.map((_, i) => nKey(i)).filter((_, i) => notes[i].keep),
  }
  const allOpen = (list: string[]) => list.length > 0 && list.every((k) => open.has(k))

  return (
    <div className="space-y-6">
      {(!tabs || !initial.approve) && (
        <DemoBanner
          action={
            <DemoButton onClick={fillJohns} disabled={busy}>
              Fill in John's review
            </DemoButton>
          }
        >
          Not part of the real page. Fills in John Doe's corrections, so his recorded interview fits.
        </DemoBanner>
      )}

      {!tabs && (
        <StepTitle title="Check your profile">
          This is what we understood from your material. Confirm each experience, rate your skills and add anything we
          missed. No employer sees any of it until you approve.
        </StepTitle>
      )}
      {tabs && !initial.approve && (
        <Panel className="border-ring/50 bg-accent/30">
          <p className="font-medium">Check your new profile and approve it</p>
          <p className="text-sm text-muted-foreground">
            It was built from your material. Until you approve it, you can't connect to jobs and employers don't rank you.
          </p>
        </Panel>
      )}

      <div className="grid gap-1.5">
        <Label htmlFor="headline" className="font-normal text-muted-foreground">
          Your headline · the first thing employers read
        </Label>
        <Textarea
          id="headline"
          value={form.headline}
          onChange={(e) => patch({ headline: e.target.value })}
          rows={2}
          className="resize-none bg-card font-heading text-lg leading-snug md:text-lg"
        />
      </div>

      <Panel className="space-y-4 p-[22px]" aria-labelledby="glance-title">
        <h2 id="glance-title" className="font-heading text-base font-semibold">
          At a glance
        </h2>
        <div className="grid grid-cols-[repeat(auto-fit,minmax(118px,1fr))] gap-2">
          <GlanceTile icon={Briefcase} value={`${workYears} yrs`} label="work experience" />
          <GlanceTile icon={GraduationCap} value={experiences.filter(({ x }) => x.kind === 'education').length} label="degrees" />
          <GlanceTile icon={Award} value={form.achievements.filter((a) => a.keep).length} label="awards, certificates" />
          <GlanceTile icon={Layers} value={kept.length} label="skills" hint={unrated ? `${unrated} to rate` : 'all rated'} />
          <GlanceTile icon={CircleCheck} value={`${fromMaterial.length - unchecked}/${fromMaterial.length}`} label="checked" />
        </div>
        <Timeline
          bars={bars}
          markers={markers}
          undated={undated}
          active={[...open].find((k) => k.startsWith('x') || k.startsWith('a'))}
          onPick={reveal}
        />
      </Panel>

      <Parts tabs={tabs} value={part} onChange={setPart}>
      <Part tabs={tabs} value="experience">
      {/* Experience */}
      <section aria-labelledby="experience-title" className="pt-4">
        <SectionHead
          id="experience-title"
          icon={Briefcase}
          title="Experience"
          count={experiences.length}
          allOpen={allOpen(keys.experiences)}
          onToggleAll={() => openAll(keys.experiences, allOpen(keys.experiences))}
        />
        <p className="mb-1.5 text-sm text-muted-foreground">
          Open each one to check what we read, rate the skills it shows and add any we missed.
        </p>
        <ul className="border-b">
          {form.experiences.map((x, i) => {
            const look = EXPERIENCE_KINDS[x.kind]
            const key = xKey(i)
            if (!x.keep) {
              return (
                <RemovedRow
                  key={key}
                  tile={<KindTile icon={look.icon} tone={look.tone} small />}
                  title={x.title}
                  onRestore={() => setExperience(i, { keep: true })}
                />
              )
            }
            const here = shownIn(x, i)
            const when = [x.organisation, period(x.start, x.end) || 'no dates', duration(x.start, x.end)].filter(Boolean).join(' · ')
            const status = !x.id ? 'added' : checked.has(key) ? 'checked' : x.evidence.length <= 1 ? 'thin' : undefined
            return (
              <FoldRow
                key={key}
                id={domId(key)}
                tile={<KindTile icon={look.icon} tone={look.tone} />}
                title={x.title || 'Untitled'}
                subtitle={when}
                meta={`${here.length} skills`}
                status={status && <StatusPill status={status} />}
                open={open.has(key)}
                onToggle={() => toggle(key)}
              >
                {editing === key ? (
                  <ExperienceForm
                    experience={x}
                    submitLabel="Done"
                    onSubmit={(change) => {
                      setExperience(i, change)
                      setEditing(null)
                    }}
                  />
                ) : (
                  <div className="grid gap-3">
                    {x.summary && <p className="text-[13.5px] leading-relaxed">{x.summary}</p>}
                    <div>
                      <div className="mb-1.5 flex items-center gap-1.5 text-sm text-muted-foreground">
                        <Layers className="size-3.5" aria-hidden /> Skills shown here
                        <span className="font-mono tabular-nums">{here.length}</span>
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <ul className="contents" aria-label={`Skills shown in ${x.title}`}>
                          {here.map((s) => (
                            <li key={s.name} className="inline-flex items-center gap-1.5 rounded-full border bg-card py-0.5 pr-0.5 pl-2.5 text-[13px]">
                              <CategoryDot category={s.category} />
                              {s.name}
                              <LevelMeter size="mini" self={s.level} label={s.name} onChange={(l) => setLevel(s.name, l)} />
                            </li>
                          ))}
                        </ul>
                        {adding !== key && (
                          <AddButton inline onClick={() => setAdding(key)}>
                            Add skill
                          </AddButton>
                        )}
                      </div>
                      {adding === key && (
                        <AddSkillForm
                          compact
                          onAdd={(skill, category) => addSkill(skill, category, i)}
                          onCancel={() => setAdding(null)}
                        />
                      )}
                    </div>
                    <QuoteList quotes={quotes(x.evidence)} />
                    <ItemActions
                      checked={x.id ? checked.has(key) : undefined}
                      onCheck={() => check(key)}
                      onEdit={() => setEditing(key)}
                      onRemove={() => setExperience(i, { keep: false })}
                    />
                  </div>
                )}
              </FoldRow>
            )
          })}
        </ul>
        {adding === 'experience' ? (
          <Panel className="mt-2.5">
            <ExperienceForm
              add
              submitLabel="Add"
              onSubmit={(x) => addExperience({ id: null, keep: true, title: '', organisation: '', start: null, end: null, summary: '', evidence: [], kind: 'work', ...x })}
              onCancel={() => setAdding(null)}
            />
          </Panel>
        ) : (
          <div className="mt-2">
            <AddButton onClick={() => setAdding('experience')}>Add an experience, degree or project</AddButton>
          </div>
        )}
      </section>
      </Part>

      <Part tabs={tabs} value="skills">
      {/* Skills */}
      <section aria-labelledby="skills-title" className="pt-4">
        <SectionHead
          id="skills-title"
          icon={Layers}
          title="Skills"
          count={kept.length}
          allOpen={allOpen(keys.categories)}
          onToggleAll={() => openAll(keys.categories, allOpen(keys.categories))}
        />
        <p className="flex items-center gap-1 text-sm text-muted-foreground">
          Your own level for each. Click a colour to jump to that group. <LevelHelp />
        </p>
        <CategoryBar counts={counts} onPick={(c) => reveal(cKey(c))} />
        <ul className="mt-3 border-b">
          {categories.map((c) => {
            const key = cKey(c.key)
            const here = c.list.filter((s) => s.keep)
            const rated = here.filter((s) => s.level).length
            const isOpen = open.has(key)
            return (
              <FoldRow
                key={key}
                id={domId(key)}
                tile={<KindTile tone={c.tone} />}
                title={c.label}
                subtitle={isOpen ? undefined : here.map((s) => s.name).join(' · ')}
                meta={<span className="font-mono tabular-nums">{rated}/{here.length}</span>}
                status={rated < here.length ? <StatusPill status="todo" count={here.length - rated} /> : <StatusPill status="done" />}
                open={isOpen}
                onToggle={() => toggle(key)}
              >
                <ul className="divide-y rounded-xl border bg-card" aria-label={`${c.label} skills`}>
                  {c.list.map((s) =>
                    s.keep ? (
                      <li key={s.name} className="flex flex-wrap items-center gap-x-3 gap-y-1.5 px-3.5 py-2">
                        <span className="flex min-w-[170px] flex-1 items-center gap-2 text-sm">
                          <CategoryDot category={s.category} />
                          <span className="font-medium">{s.name}</span>
                          <StatusPill status={s.added ? 'added' : supportOf(s.quotes.length)} />
                        </span>
                        <LevelMeter self={s.level} label={s.name} onChange={(l) => setLevel(s.name, l)} />
                        <Button variant="ghost" size="icon-sm" aria-label={`Remove ${s.name}`} title="Remove" onClick={() => removeSkill(s)}>
                          <X aria-hidden />
                        </Button>
                      </li>
                    ) : (
                      <li key={s.name} className="flex items-center gap-3 px-3.5 py-2 text-sm opacity-60">
                        <span className="flex-1 line-through">{s.name}</span>
                        <span className="text-muted-foreground">Removed</span>
                        <Button variant="ghost" size="sm" onClick={() => restoreSkill(s.name)}>
                          <Undo2 aria-hidden /> Undo
                        </Button>
                      </li>
                    ),
                  )}
                </ul>
              </FoldRow>
            )
          })}
        </ul>
        {adding === 'skill' ? (
          <Panel className="mt-2.5">
            <AddSkillForm onAdd={(skill, category) => addSkill(skill, category)} onCancel={() => setAdding(null)} />
          </Panel>
        ) : (
          <div className="mt-2">
            <AddButton onClick={() => setAdding('skill')}>Add a skill we missed</AddButton>
          </div>
        )}
      </section>
      </Part>

      <Part tabs={tabs} value="awards">
      {/* Awards and certifications */}
      <section aria-labelledby="awards-title" className="pt-4">
        <SectionHead
          id="awards-title"
          icon={Award}
          title="Awards and certifications"
          count={keys.achievements.length}
          allOpen={allOpen(keys.achievements)}
          onToggleAll={() => openAll(keys.achievements, allOpen(keys.achievements))}
        />
        <p className="mb-1.5 text-sm text-muted-foreground">Prizes, scholarships, certificates and courses with an exam.</p>
        {form.achievements.length === 0 ? (
          <p className="border-y py-3 text-sm text-muted-foreground">We found none in your material. Add any you have.</p>
        ) : (
          <ul className="border-b">
            {form.achievements.map((a, i) => {
              const look = ACHIEVEMENT_KINDS[a.kind]
              const key = aKey(i)
              if (!a.keep) return <RemovedRow key={key} title={a.name || 'Untitled'} onRestore={() => setAchievement(i, { keep: true })} />
              const year = a.received?.slice(0, 4)
              return (
                <FoldRow
                  key={key}
                  id={domId(key)}
                  tile={<KindTile icon={look.icon} tone={look.tone} />}
                  title={a.name || 'Untitled'}
                  subtitle={[look.label, a.issuer, year || 'no year'].filter(Boolean).join(' · ')}
                  status={!a.id ? <StatusPill status="added" /> : checked.has(key) ? <StatusPill status="checked" /> : undefined}
                  open={open.has(key)}
                  onToggle={() => toggle(key)}
                >
                  {editing === key ? (
                    <AchievementForm
                      achievement={a}
                      submitLabel="Done"
                      onSubmit={(change) => {
                        setAchievement(i, change)
                        setEditing(null)
                      }}
                    />
                  ) : (
                    <div className="grid gap-3">
                      {a.description ? (
                        <p className="text-[13.5px] leading-relaxed">{a.description}</p>
                      ) : (
                        <p className="text-sm text-muted-foreground">No description yet.</p>
                      )}
                      <QuoteList quotes={quotes(a.evidence)} />
                      <ItemActions
                        checked={a.id ? checked.has(key) : undefined}
                        onCheck={() => check(key)}
                        onEdit={() => setEditing(key)}
                        onRemove={() => setAchievement(i, { keep: false })}
                      />
                    </div>
                  )}
                </FoldRow>
              )
            })}
          </ul>
        )}
        {adding === 'award' ? (
          <Panel className="mt-2.5">
            <AchievementForm
              add
              submitLabel="Add"
              onSubmit={(a) => addAchievement({ id: null, keep: true, kind: 'award', name: '', issuer: '', received: null, description: '', evidence: [], ...a })}
              onCancel={() => setAdding(null)}
            />
          </Panel>
        ) : (
          <div className="mt-2">
            <AddButton onClick={() => setAdding('award')}>Add an award or certification</AddButton>
          </div>
        )}
      </section>
      </Part>

      <Part tabs={tabs} value="about">
      {/* About you */}
      <section aria-labelledby="about-title" className="pt-4">
        <SectionHead
          id="about-title"
          icon={User}
          title="About you"
          count={keys.notes.length}
          allOpen={allOpen(keys.notes)}
          onToggleAll={() => openAll(keys.notes, allOpen(keys.notes))}
        />
        <p className="mb-2.5 text-sm text-muted-foreground">
          In your own words, if you like. Employers see this only after they reveal you, and it's never used to rank you.
        </p>
        {notes.length === 0 ? (
          <p className="border-y py-3 text-sm text-muted-foreground">No notes yet. Add what you'd like an employer to know.</p>
        ) : (
          <ul className="border-b">
            {notes.map((n, i) => {
              const look = NOTE_KINDS[n.kind]
              const key = nKey(i)
              if (!n.keep) return <RemovedRow key={key} title={n.text || 'Empty note'} onRestore={() => setNote(i, { keep: true })} />
              const isOpen = open.has(key)
              return (
                <FoldRow
                  key={key}
                  id={domId(key)}
                  tile={<KindTile icon={look.icon} tone={look.tone} />}
                  title={look.label}
                  subtitle={isOpen ? undefined : n.text.split('\n')[0] || 'Empty note'}
                  status={!n.id ? <StatusPill status="added" /> : checked.has(key) ? <StatusPill status="checked" /> : undefined}
                  open={isOpen}
                  onToggle={() => toggle(key)}
                >
                  {editing === key ? (
                    <NoteForm
                      note={n}
                      onSubmit={(change) => {
                        setNote(i, change)
                        setEditing(null)
                      }}
                    />
                  ) : (
                    <div className="grid gap-2.5">
                      <p className="text-[14.5px] leading-relaxed whitespace-pre-line">
                        {n.text || <span className="text-muted-foreground">Empty note</span>}
                      </p>
                      <ItemActions
                        checked={n.id ? checked.has(key) : undefined}
                        onCheck={() => check(key)}
                        onEdit={() => setEditing(key)}
                        onRemove={() => setNote(i, { keep: false })}
                      />
                    </div>
                  )}
                </FoldRow>
              )
            })}
          </ul>
        )}
        <div className="mt-2">
          <AddButton onClick={addNote}>Add a note</AddButton>
        </div>
      </section>
      </Part>
      </Parts>

      {tabs ? (
        (changed || !initial.approve) && (
          <SaveBar
            busy={busy}
            error={error}
            status={
              initial.approve
                ? `Saving approves your profile again${unrated ? `; ${count(unrated, 'skill')} still to rate` : ''}.`
                : [unrated ? count(unrated, 'skill') + ' to rate' : '', 'No employer sees it until you approve.'].filter(Boolean).join(' · ')
            }
            onUndo={changed ? () => onReplace(initial) : undefined}
            onSave={approve}
            saveLabel={initial.approve ? 'Save changes' : 'Approve profile'}
          />
        )
      ) : (
        <StepFooter
          back={back}
          error={error}
          status={[unrated ? count(unrated, 'skill') + ' to rate' : '', count(unchecked, 'experience') + ' unchecked'].filter(Boolean).join(' · ')}
        >
          <ActionButton onClick={approve} busy={busy} busyLabel="Saving">
            Approve profile <ArrowRight aria-hidden />
          </ActionButton>
        </StepFooter>
      )}
    </div>
  )
}

/** "Looks right", "Edit" and "Remove" under an opened item. Without `checked`, no "Looks right". */
function ItemActions({ checked, onCheck, onEdit, onRemove }: { checked?: boolean; onCheck: () => void; onEdit: () => void; onRemove: () => void }) {
  return (
    <div className="flex flex-wrap gap-1">
      {checked !== undefined && (
        <Button
          variant="outline"
          size="sm"
          aria-pressed={checked}
          onClick={onCheck}
          className={cn(checked && 'border-ring bg-accent text-accent-foreground hover:bg-accent')}
        >
          {checked && <CircleCheck aria-hidden />} Looks right
        </Button>
      )}
      <Button variant="ghost" size="sm" onClick={onEdit}>
        Edit
      </Button>
      <Button variant="ghost" size="sm" onClick={onRemove}>
        <Trash2 aria-hidden /> Remove
      </Button>
    </div>
  )
}

const SELECT = 'h-8 rounded-lg border border-input bg-card px-2 text-sm text-foreground outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50'

function FormButtons({ submitLabel, onCancel }: { submitLabel: string; onCancel?: () => void }) {
  return (
    <div className="flex items-end gap-1.5">
      <Button type="submit" size="sm">
        {submitLabel}
      </Button>
      {onCancel && (
        <Button type="button" variant="ghost" size="sm" onClick={onCancel}>
          Cancel
        </Button>
      )}
    </div>
  )
}

const submitted = (handler: () => void) => (e: FormEvent) => {
  e.preventDefault()
  handler()
}

/** Add a skill: its name and kind. */
function AddSkillForm({
  onAdd,
  onCancel,
  compact,
}: {
  onAdd: (skill: string, category: SkillCategory | null) => string | undefined
  onCancel: () => void
  compact?: boolean
}) {
  const [skill, setSkill] = useState('')
  const [category, setCategory] = useState<CategoryKey>('technology')
  const [problem, setProblem] = useState<string>()
  return (
    <form
      aria-label="Add a skill"
      onSubmit={submitted(() => setProblem(onAdd(skill, category === 'other' ? null : category)))}
      className={cn('flex flex-wrap items-end gap-2', compact && 'mt-2 rounded-xl border bg-card p-3')}
    >
      <Field label={compact ? 'Skill' : 'Add a skill we missed'} className="min-w-40 flex-[2]">
        <Input value={skill} onChange={(e) => setSkill(e.target.value)} placeholder="kubernetes" required autoFocus />
      </Field>
      <Field label="Kind" className="min-w-32 flex-1">
        <select value={category} onChange={(e) => setCategory(e.target.value as CategoryKey)} className={SELECT}>
          {SKILL_CATEGORIES.map((c) => (
            <option key={c.key} value={c.key}>
              {c.label}
            </option>
          ))}
        </select>
      </Field>
      <FormButtons submitLabel="Add" onCancel={onCancel} />
      {problem && (
        <p role="alert" className="w-full text-sm text-destructive">
          {problem}
        </p>
      )}
    </form>
  )
}

/** Edit an experience, or add one (with the kind as tiles). */
function ExperienceForm({
  experience,
  add,
  submitLabel,
  onSubmit,
  onCancel,
}: {
  experience?: ExperienceEdit
  add?: boolean
  submitLabel: string
  onSubmit: (change: Partial<ExperienceEdit>) => void
  onCancel?: () => void
}) {
  const [draft, setDraft] = useState({
    title: experience?.title ?? '',
    organisation: experience?.organisation ?? '',
    start: experience?.start ?? '',
    end: experience?.end ?? '',
    kind: experience?.kind ?? ('work' as ExperienceKind),
    summary: experience?.summary ?? '',
  })
  const set = (change: Partial<typeof draft>) => setDraft({ ...draft, ...change })
  const save = () =>
    onSubmit({
      title: draft.title.trim(),
      organisation: draft.organisation.trim(),
      start: typedDate(draft.start),
      end: typedDate(draft.end),
      kind: draft.kind,
      summary: draft.summary.trim(),
    })
  return (
    <form
      aria-label={add ? 'Add an experience' : `Edit ${experience?.title}`}
      onSubmit={submitted(save)}
      className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,160px),1fr))] gap-2.5"
    >
      {add ? (
        <div className="col-span-full">
          <KindPicker options={EXPERIENCE_OPTIONS} value={draft.kind} onChange={(kind) => set({ kind })} />
        </div>
      ) : (
        <Field label="Kind">
          <select value={draft.kind} onChange={(e) => set({ kind: e.target.value as ExperienceKind })} className={SELECT}>
            {(Object.keys(EXPERIENCE_KINDS) as ExperienceKind[]).map((k) => (
              <option key={k} value={k}>
                {EXPERIENCE_KINDS[k].label}
              </option>
            ))}
          </select>
        </Field>
      )}
      <Field label="Title" className="sm:col-span-2">
        <Input value={draft.title} onChange={(e) => set({ title: e.target.value })} required placeholder="Data engineering intern" autoFocus={add} />
      </Field>
      <Field label={add ? 'Where' : 'Organisation'} className="sm:col-span-2">
        <Input value={draft.organisation} onChange={(e) => set({ organisation: e.target.value })} placeholder="Company, school or client" />
      </Field>
      <DateRow label="Start" value={draft.start} onChange={(start) => set({ start })} placeholder="2021" />
      <DateRow label="End" value={draft.end} onChange={(end) => set({ end })} placeholder="Now" />
      <Field label="Summary" className="col-span-full">
        <Textarea value={draft.summary} onChange={(e) => set({ summary: e.target.value })} rows={2} placeholder="What you did, and what came of it" />
      </Field>
      <div className="col-span-full">
        <FormButtons submitLabel={submitLabel} onCancel={onCancel} />
      </div>
    </form>
  )
}

/** Edit an award or certification, or add one. */
function AchievementForm({
  achievement,
  add,
  submitLabel,
  onSubmit,
  onCancel,
}: {
  achievement?: AchievementEdit
  add?: boolean
  submitLabel: string
  onSubmit: (change: Partial<AchievementEdit>) => void
  onCancel?: () => void
}) {
  const [draft, setDraft] = useState({
    kind: achievement?.kind ?? ('award' as AchievementKind),
    name: achievement?.name ?? '',
    issuer: achievement?.issuer ?? '',
    received: achievement?.received ?? '',
    description: achievement?.description ?? '',
  })
  const set = (change: Partial<typeof draft>) => setDraft({ ...draft, ...change })
  const save = () =>
    onSubmit({
      kind: draft.kind,
      name: draft.name.trim(),
      issuer: draft.issuer.trim(),
      received: typedDate(draft.received),
      description: draft.description.trim(),
    })
  return (
    <form
      aria-label={add ? 'Add an award or certification' : `Edit ${achievement?.name}`}
      onSubmit={submitted(save)}
      className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,160px),1fr))] gap-2.5"
    >
      {add ? (
        <div className="col-span-full">
          <KindPicker options={ACHIEVEMENT_OPTIONS} value={draft.kind} onChange={(kind) => set({ kind })} />
        </div>
      ) : (
        <Field label="Kind">
          <select value={draft.kind} onChange={(e) => set({ kind: e.target.value as AchievementKind })} className={SELECT}>
            {ACHIEVEMENT_OPTIONS.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
        </Field>
      )}
      <Field label="Name" className="sm:col-span-2">
        <Input value={draft.name} onChange={(e) => set({ name: e.target.value })} required placeholder="Kaggle competition, top 5%" autoFocus={add} />
      </Field>
      <Field label="From">
        <Input value={draft.issuer} onChange={(e) => set({ issuer: e.target.value })} placeholder="Kaggle" />
      </Field>
      <DateRow label="When" value={draft.received} onChange={(received) => set({ received })} placeholder="2024" />
      <Field label="What it was for" className="col-span-full">
        <Textarea value={draft.description} onChange={(e) => set({ description: e.target.value })} rows={2} />
      </Field>
      <div className="col-span-full">
        <FormButtons submitLabel={submitLabel} onCancel={onCancel} />
      </div>
    </form>
  )
}

/** Edit a note about the candidate: what it is about, and the text. */
function NoteForm({ note, onSubmit }: { note: PersonalNoteEdit; onSubmit: (change: Partial<PersonalNoteEdit>) => void }) {
  const [kind, setKind] = useState<PersonalKind>(note.kind)
  const [text, setText] = useState(note.text)
  return (
    <form aria-label="Edit the note" onSubmit={submitted(() => onSubmit({ kind, text: text.trim() }))} className="grid gap-2">
      <Field label="What it is about">
        <select value={kind} onChange={(e) => setKind(e.target.value as PersonalKind)} className={SELECT}>
          {(Object.keys(NOTE_KINDS) as PersonalKind[]).map((k) => (
            <option key={k} value={k}>
              {NOTE_KINDS[k].label}
            </option>
          ))}
        </select>
      </Field>
      <Field label="In your own words">
        <Textarea value={text} onChange={(e) => setText(e.target.value)} rows={2} placeholder="Something about you" autoFocus />
      </Field>
      <FormButtons submitLabel="Done" />
    </form>
  )
}
