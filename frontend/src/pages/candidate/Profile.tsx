import { Award, X, BadgeCheck, ChartPie, CircleAlert, Download, FileUp, History, MapPin, Pencil, Smile } from 'lucide-react'
import { useState } from 'react'
import { Link, useLocation } from 'react-router'

import { AchievementList } from '@/components/AchievementList'
import { AreaSpider } from '@/components/AreaSpider'
import { CategoryHeading } from '@/components/CategoryColour'
import { ContactCard } from '@/components/ContactCard'
import { FindMeCard } from '@/components/FindMeCard'
import { EditableLevel, PendingLevels } from '@/components/LevelEdits'
import { PersonalNoteList } from '@/components/PersonalNoteList'
import { Stat } from '@/components/Stat'
import { UnsavedGuard } from '@/components/UnsavedGuard'
import { EmptyState, ErrorAlert, Loading, PageHeader } from '@/components/states'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Card, CardAction, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { categoryBorder } from '@/lib/categoryColour'
import { byKind, EXPERIENCE_KINDS, KIND_ORDER } from '@/lib/experienceKind'
import { api } from '@/lib/api'
import { changedLevels, type LevelEdits, useLevelEdits } from '@/lib/levelEdits'
import { CATEGORIES, period, WORK_MODES } from '@/lib/format'
import { skillsByArea, yearsText } from '@/lib/profileStats'
import type { CandidateProfile, CandidateSkill, Experience, ExperienceKind, Question } from '@/lib/types'
import { useResource } from '@/lib/useResource'
import { cn } from '@/lib/utils'
import { TRANSPARENCY, useCandidate } from '@/pages/candidate/context'

/** Step 4: the profile as employers will see it once approved. No assessment. */
export function Profile() {
  const { name, summary, refresh } = useCandidate()
  const loaded = useResource(() => api.profile(name), `${name}:${summary.history.length}`)
  const edits = useLevelEdits()
  const [findMeChanged, setFindMeChanged] = useState(false)
  // The skills the answers just sent added, passed on by the Questions page.
  const state = useLocation().state as { added?: string[] } | null
  const [noteClosed, setNoteClosed] = useState(false)
  // Only the skills already asked about are marked, in the question's own neutral words.
  const asked = useResource(
    () => (summary.questions_waiting ? api.questions(name) : Promise.resolve(null)),
    `${name}:${summary.history.length}:${summary.questions_waiting}`,
  )
  const waiting = new Map((asked.data?.waiting ?? []).map((q) => [q.skill, q]))

  if (!summary.has_profile) {
    return (
      <EmptyState
        icon={FileUp}
        title="No profile yet"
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
  const profile = loaded.data
  const marked = profile.skills.filter((s) => waiting.has(s.name)).length

  return (
    <>
      <UnsavedGuard
        dirty={edits.changes.length > 0 || findMeChanged}
        what={unsaved(edits.changes.length, findMeChanged)}
        side="candidate"
        account={name}
      />
      <PageHeader
        title={profile.headline || 'Your profile'}
        actions={
          <>
            <Button variant="outline" asChild>
              <Link to="../review">
                <Pencil aria-hidden /> Edit
              </Link>
            </Button>
            <Button variant="outline" onClick={() => download(name, profile)}>
              <Download aria-hidden /> Download
            </Button>
          </>
        }
      >
        {profile.approved_by_candidate_at ? (
          <span className="inline-flex items-center gap-1.5 text-sm">
            <BadgeCheck className="size-4 text-primary" aria-hidden />
            Approved on {new Date(profile.approved_by_candidate_at).toLocaleDateString()}
          </span>
        ) : (
          <span className="text-sm">A draft: employers see it once you approve it.</span>
        )}
      </PageHeader>

      {!profile.approved_by_candidate_at && (
        <Alert className="mb-6" role="note">
          <BadgeCheck aria-hidden />
          <AlertTitle>Not approved yet</AlertTitle>
          <AlertDescription>
            <span>
              Check it and approve it in <Link to="../review" className="underline">Review</Link>.
            </span>
          </AlertDescription>
        </Alert>
      )}

      <Statistics profile={profile} />

      <div className="grid gap-6 lg:grid-cols-[1fr_18rem]">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <History className="size-4 text-primary" aria-hidden /> Experience
            </CardTitle>
            <CardAction>
              <EditLink tab="experience" label="Edit your experience" />
            </CardAction>
          </CardHeader>
          <CardContent>
            {profile.experiences.length ? (
              <div className="space-y-6">
                {byKind(profile.experiences).map(({ kind, entries }) => (
                  <ExperienceGroup key={kind} kind={kind} experiences={entries.map((e) => e.entry)} />
                ))}
              </div>
            ) : (
              <p className="text-sm text-muted-foreground">No experience listed.</p>
            )}
          </CardContent>
        </Card>
        <div className="space-y-6">
          <LookingFor profile={profile} />
          <Achievements profile={profile} />
          <AboutYou profile={profile} />
          <ContactCard candidate={name} demo={summary.demo} />
        </div>
      </div>

      <section aria-labelledby="skills-title" className="mt-8 space-y-4">
        <div className="flex items-center justify-between gap-2">
          <h2 id="skills-title" className="text-lg font-semibold">
            Skills
          </h2>
          <EditLink tab="skills" label="Edit your skills" />
        </div>
        {!noteClosed && (
          <AddedSkills
            names={state?.added ?? []}
            skills={profile.skills}
            edits={edits}
            onClose={() => setNoteClosed(true)}
          />
        )}
        <p className="text-sm text-muted-foreground">
          Change a level here and save them all at once, or rate and change skills in Review.
        </p>
        {marked > 0 && (
          <p className="flex items-center gap-1.5 text-sm">
            <CircleAlert className="size-4 shrink-0 text-amber-600" aria-hidden />
            <span>
              {marked === 1 ? 'One skill has a question' : `${marked} skills have a question`} waiting
              for you. <Link to="../questions" className="underline">{marked === 1 ? 'Answer it' : 'Answer them'}</Link> to show what you've done.
            </span>
          </p>
        )}
        <SkillGroups skills={profile.skills} edits={edits} waiting={waiting} />
        <PendingLevels
          edits={edits}
          categories={Object.fromEntries(profile.skills.map((s) => [s.name, s.category ?? undefined]))}
          candidate={name}
          onSaved={async () => {
            await refresh()
            await loaded.reload()
          }}
        />
      </section>
      <FindMeCard
        candidate={name}
        approved={Boolean(profile.approved_by_candidate_at)}
        onDirty={setFindMeChanged}
      />
      <p className="mt-8 text-sm text-muted-foreground">{TRANSPARENCY}</p>
    </>
  )
}

/** Skills the candidate's answers added, with a picker to rate each (optional). */
function AddedSkills({
  names,
  skills,
  edits,
  onClose,
}: {
  names: string[]
  skills: CandidateSkill[]
  edits: LevelEdits
  onClose: () => void
}) {
  const added = skills.filter((s) => names.includes(s.name))
  if (!added.length) return null
  return (
    <Alert role="note" aria-label="Added to your profile">
      <CircleAlert aria-hidden />
      <AlertTitle>Added to your profile: {added.map((s) => s.name).join(', ')}</AlertTitle>
      <AlertDescription>
        <p>How would you rate {added.length === 1 ? 'it' : 'them'}? You can leave it unrated.</p>
        <ul className="mt-2 space-y-2">
          {added.map((s) => (
            <li key={s.name} className="flex items-center gap-3">
              <span className="min-w-32 text-sm font-medium">{s.name}</span>
              <EditableLevel edits={edits} skill={s.name} saved={s.self_level} label={`Rate ${s.name}`} />
            </li>
          ))}
        </ul>
        <Button variant="ghost" size="sm" className="mt-2" onClick={onClose}>
          <X aria-hidden /> Dismiss
        </Button>
      </AlertDescription>
    </Alert>
  )
}

/** What leaving the page would lose. */
function unsaved(levels: number, findMe: boolean): string {
  const parts = [levels > 0 && changedLevels(levels), findMe && 'your changes to being found']
  return parts.filter(Boolean).join(' and ')
}

type ReviewTab = 'skills' | 'experience' | 'achievements' | 'about' | 'preferences'

/** The Review page on one tab, with its skill filter set to `skill` if given. */
function reviewLink(tab: ReviewTab, skill?: string) {
  const params = new URLSearchParams({ tab })
  if (skill) params.set('skill', skill)
  return `../review?${params}`
}

/** A small Edit button that opens the Review tab where a section is changed. */
function EditLink({ tab, label }: { tab: ReviewTab; label: string }) {
  return (
    <Button variant="ghost" size="sm" asChild>
      <Link to={reviewLink(tab)} aria-label={label} title={label}>
        <Pencil aria-hidden /> Edit
      </Link>
    </Button>
  )
}

/** One kind of experience (work, education or projects): a heading and its timeline. */
function ExperienceGroup({ kind, experiences }: { kind: ExperienceKind; experiences: Experience[] }) {
  const look = EXPERIENCE_KINDS[kind]
  const Icon = look.icon
  return (
    <section aria-label={look.plural} data-kind={kind}>
      <h3 className={cn('mb-3 flex items-center gap-2 text-sm font-medium', look.text)}>
        <Icon className="size-4" aria-hidden /> {look.plural}
      </h3>
      <ol data-testid="timeline" className={cn('relative space-y-6 border-l pl-6', look.line)}>
        {experiences.map((x) => (
          <li key={x.id} className="relative">
            {/* Centred on the 1px line: pl-6 back, then half the line's width. */}
            <span
              className={cn(
                'absolute top-1.5 left-[calc(-1.5rem-0.5px)] size-3 -translate-x-1/2 rounded-full border-2 border-background',
                look.dot,
              )}
              aria-hidden
            />
            <p className="font-medium">
              {x.title} <span className="font-normal text-muted-foreground">· {x.organisation}</span>
            </p>
            {period(x.start, x.end, x.start_precision, x.end_precision) && (
              <p className="text-sm text-muted-foreground">{period(x.start, x.end, x.start_precision, x.end_precision)}</p>
            )}
            {x.summary && <p className="mt-1.5 text-sm leading-relaxed">{x.summary}</p>}
          </li>
        ))}
      </ol>
    </section>
  )
}

/**
 * The profile in numbers: counts of what the candidate entered, and a spider chart
 * of their average own level in each skill area. Never the assessment.
 */
function Statistics({ profile }: { profile: CandidateProfile }) {
  const rated = profile.skills.filter((s) => s.self_level !== null).length
  const kinds = KIND_ORDER.map((kind) => {
    const n = profile.experiences.filter((x) => x.kind === kind).length
    return n ? `${n} ${(n === 1 ? EXPERIENCE_KINDS[kind].label : EXPERIENCE_KINDS[kind].plural).toLowerCase()}` : null
  }).filter(Boolean)
  const awards = profile.achievements.filter((a) => a.kind === 'award').length
  const certifications = profile.achievements.length - awards
  return (
    <Card className="mb-6">
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <ChartPie className="size-4 text-primary" aria-hidden /> Your profile in numbers
        </CardTitle>
      </CardHeader>
      <CardContent className="grid items-start gap-6 md:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)]">
        <dl aria-label="Your profile in numbers" className="grid gap-4 sm:grid-cols-2">
          <Stat label="Skills" value={profile.skills.length} note={`${rated} with your level`} />
          <Stat
            label="Years of work"
            value={yearsText(profile.years_of_experience)}
            note={profile.years_of_experience === null ? 'No dated work yet' : 'Overlapping roles count once'}
          />
          <Stat label="Experience" value={profile.experiences.length} note={kinds.join(' · ') || undefined} />
          <Stat
            label="Awards and certifications"
            value={profile.achievements.length}
            note={
              profile.achievements.length
                ? `${count(awards, 'award')} · ${count(certifications, 'certification')}`
                : undefined
            }
          />
        </dl>
        <section aria-label="Your level by area">
          {/* Not a heading: it would read as a second "Skills" heading next to the section's. */}
          <p className="mb-2 text-sm font-medium text-muted-foreground" aria-hidden>
            Your level by area
          </p>
          <AreaSpider areas={skillsByArea(profile.skills)} />
        </section>
      </CardContent>
    </Card>
  )
}

/** "1 award", "2 awards". */
function count(n: number, word: string): string {
  return `${n} ${word}${n === 1 ? '' : 's'}`
}

/** Awards and certifications, which employers see once they reveal the candidate. */
function Achievements({ profile }: { profile: CandidateProfile }) {
  return (
    <Card className="h-fit">
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <Award className="size-4 text-primary" aria-hidden /> Awards and certifications
        </CardTitle>
        <CardAction>
          <EditLink tab="achievements" label="Edit your awards and certifications" />
        </CardAction>
      </CardHeader>
      <CardContent className="space-y-3">
        {profile.achievements.length ? (
          <AchievementList achievements={profile.achievements} />
        ) : (
          <p className="text-sm text-muted-foreground">None listed.</p>
        )}
        <p className="text-xs text-muted-foreground">Employers see these once they reveal you.</p>
      </CardContent>
    </Card>
  )
}

/** The candidate as a person, in their own words: for people to read, never used to rank. */
function AboutYou({ profile }: { profile: CandidateProfile }) {
  return (
    <Card className="h-fit">
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <Smile className="size-4 text-primary" aria-hidden /> About you
        </CardTitle>
        <CardAction>
          <EditLink tab="about" label="Edit what you say about yourself" />
        </CardAction>
      </CardHeader>
      <CardContent className="space-y-3">
        {profile.personal_notes.length ? (
          <PersonalNoteList notes={profile.personal_notes} />
        ) : (
          <p className="text-sm text-muted-foreground">Nothing here yet.</p>
        )}
        <p className="text-xs text-muted-foreground">
          Employers see this once they reveal you. It's never used to match or rank you.
        </p>
      </CardContent>
    </Card>
  )
}

function LookingFor({ profile }: { profile: CandidateProfile }) {
  const p = profile.preferences
  const modes = p.work_modes.map((m) => WORK_MODES.find((w) => w.value === m)?.label ?? m)
  const rows: [string, string][] = [
    ['Where', p.locations.join(', ') || 'Anywhere'],
    ['How', modes.join(', ') || 'Any work mode'],
    ['Salary', p.salary_min ? `From ${p.salary_min.toLocaleString()} ${p.salary_currency ?? ''}`.trim() : 'Not given'],
    ['Work permits', p.work_permits.join(', ') || 'Not given'],
  ]
  return (
    <Card className="h-fit">
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <MapPin className="size-4 text-primary" aria-hidden /> Looking for
        </CardTitle>
        <CardAction>
          <EditLink tab="preferences" label="Edit what you're looking for" />
        </CardAction>
      </CardHeader>
      <CardContent>
        <dl className="space-y-3 text-sm">
          {rows.map(([k, v]) => (
            <div key={k}>
              <dt className="text-muted-foreground">{k}</dt>
              <dd>{v}</dd>
            </div>
          ))}
          {p.dealbreakers.length > 0 && (
            <div>
              <dt className="text-muted-foreground">Dealbreakers</dt>
              <dd>
                <ul className="list-disc pl-4">
                  {p.dealbreakers.map((d) => (
                    <li key={d}>{d}</li>
                  ))}
                </ul>
              </dd>
            </div>
          )}
        </dl>
      </CardContent>
    </Card>
  )
}

function SkillGroups({
  skills,
  edits,
  waiting,
}: {
  skills: CandidateSkill[]
  edits: LevelEdits
  waiting: Map<string, Question>
}) {
  const groups = [...CATEGORIES.map((c) => c.value), null]
    .map((category) => ({
      category,
      skills: skills
        .filter((s) => s.category === category)
        .sort((a, b) => (b.self_level ?? 0) - (a.self_level ?? 0) || a.name.localeCompare(b.name)),
    }))
    .filter((g) => g.skills.length)
  return (
    <div className="grid gap-4 md:grid-cols-2">
      {groups.map((g) => (
        <Card key={g.category ?? 'other'} className={cn('py-0', categoryBorder(g.category))}>
          <CardContent className="space-y-3 p-5">
            <CategoryHeading category={g.category} />
            <ul className="space-y-2">
              {g.skills.map((s) => (
                <li key={s.name} className="flex items-center justify-between gap-3">
                  <span className="flex min-w-0 items-center gap-1.5">
                    <Link
                      to={reviewLink('skills', s.name)}
                      title={`Rate or change ${s.name} in Review`}
                      className="underline-offset-4 hover:underline"
                    >
                      {s.name}
                    </Link>
                    {waiting.has(s.name) && <QuestionLink question={waiting.get(s.name)!} />}
                  </span>
                  <EditableLevel edits={edits} skill={s.name} saved={s.self_level} />
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      ))}
    </div>
  )
}

/** A small warning sign by a skill with a waiting question; it opens that question. */
function QuestionLink({ question }: { question: Question }) {
  const label = `Answer the question about ${question.skill}`
  return (
    <Link
      to={`../questions?${new URLSearchParams({ skill: question.skill })}`}
      aria-label={label}
      title={`${question.why} ${label}.`}
      className="rounded-full text-amber-600 hover:text-amber-700 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none dark:text-amber-400"
    >
      <CircleAlert className="size-4" aria-hidden />
    </Link>
  )
}

/** Save the profile as the candidate sees it, as JSON. */
function download(name: string, profile: CandidateProfile) {
  const blob = new Blob([JSON.stringify(profile, null, 2)], { type: 'application/json' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = `${name}-profile.json`
  a.click()
  URL.revokeObjectURL(url)
}
