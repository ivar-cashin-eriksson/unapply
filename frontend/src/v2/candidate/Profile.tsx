import { FileText, RefreshCw, Trash2 } from 'lucide-react'
import { useSearchParams } from 'react-router'

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '@/components/ui/alert-dialog'
import { Button } from '@/components/ui/button'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { useAccount } from '@/lib/account'
import { api, describeError } from '@/lib/api'
import { fileSize } from '@/lib/format'
import type { Identity, ReviewForm } from '@/lib/types'
import { useResource } from '@/lib/useResource'
import { EyeOff } from 'lucide-react'
import { ACHIEVEMENT_KINDS, period } from '@/v2/components/kinds'
import { PageHeader, Panel, Section } from '@/v2/components/layout'
import { DemoBanner, LaterPanel } from '@/v2/components/later'
import { KindTile, SkillChip } from '@/v2/components/review'
import { AliasAvatar } from '@/v2/components/hiring'
import { LevelMeter } from '@/v2/components/level'
import { DropZone } from '@/v2/components/setup'
import { ActionButton, LoadingStep } from '@/v2/components/steps'
import { PreferencesEditor } from '@/v2/candidate/Preferences'
import { ProfileEditor } from '@/v2/candidate/ReviewProfile'
import { useAction } from '@/v2/useAction'

const TABS = [
  { value: 'profile', label: 'Profile' },
  { value: 'preferences', label: 'Preferences' },
  { value: 'employers', label: 'How employers see you' },
  { value: 'material', label: 'Material' },
] as const
type Tab = (typeof TABS)[number]['value']

/**
 * Profile: what employers rank the candidate on, in tabs. The profile itself (the
 * setup's "Check your profile", edited in place), what they look for, how employers
 * see them before a reveal, and the material it was built from.
 */
export function Profile() {
  const name = useAccount('candidate')!
  const [params, setParams] = useSearchParams()
  const tab = (TABS.find((t) => t.value === params.get('tab'))?.value ?? 'profile') as Tab
  const show = (v: string) => setParams(v === 'profile' ? {} : { tab: v })
  return (
    <div className="space-y-8">
      <PageHeader title="Your profile" description="What employers rank you on. Nobody sees your name until an employer reveals you." />
      <Tabs value={tab} onValueChange={show}>
        <TabsList className="max-w-full justify-start overflow-x-auto">
          {TABS.map((t) => (
            <TabsTrigger key={t.value} value={t.value}>
              {t.label}
            </TabsTrigger>
          ))}
        </TabsList>
        <TabsContent value="profile" className="mt-6">
          <ProfileEditor name={name} />
        </TabsContent>
        <TabsContent value="preferences" className="mt-6">
          <PreferencesEditor name={name} />
        </TabsContent>
        <TabsContent value="employers" className="mt-6">
          <EmployersSee name={name} />
        </TabsContent>
        <TabsContent value="material" className="mt-6">
          <Material name={name} onRebuilt={() => show('profile')} />
        </TabsContent>
      </Tabs>
    </div>
  )
}

function EmployersSee({ name }: { name: string }) {
  const data = useResource(async () => {
    const [review, known] = await Promise.all([api.review(name), api.identity(name)])
    return { review, known }
  }, name)
  if (data.error) return <p role="alert" className="text-destructive">{describeError(data.error)}</p>
  if (!data.data) return <LoadingStep />
  return <EmployerView review={data.data.review} known={data.data.known} />
}

/**
 * What an employer sees before revealing the candidate, from their own profile: a
 * made-up name and picture (made as on a job, from the profile alone), the headline,
 * the roles without what they wrote about them, awards and certifications without
 * what they were for, and their levels in the job's skills. Beside it, what stays
 * hidden until the reveal.
 */
function EmployerView({ review, known }: { review: ReviewForm; known: Identity }) {
  const roles = review.experiences
    .filter((x) => x.keep)
    .sort((a, b) => (b.start ?? '').localeCompare(a.start ?? ''))
    .slice(0, 4)
  const awards = review.achievements.filter((a) => a.keep)
  const skills = [...review.skills.filter((s) => s.keep && s.level), ...review.add_skills.filter((s) => s.level)]
    .sort((a, b) => (b.level ?? 0) - (a.level ?? 0))
    .slice(0, 6)
  const hidden = [
    'Your name and contact details',
    'Quotes from your material',
    'What you wrote about each role',
    'What each award or certification was for',
    'Notes about you as a person',
  ]
  return (
    <Section title="How employers see you" description="Before they reveal you, on every job you connect to.">
      <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <Panel className="space-y-5">
          <div className="flex items-center gap-3">
            <AliasAvatar avatar={known.avatar} size="lg" />
            <div>
              <div className="font-heading text-lg font-semibold">{known.alias}</div>
              <div className="text-xs text-muted-foreground">An example: each job knows you by its own made-up name and picture</div>
            </div>
          </div>
          {review.headline && <p className="text-sm font-medium">{review.headline}</p>}
          {roles.length > 0 && (
            <div className="space-y-1.5">
              <h3 className="text-xs font-medium text-muted-foreground">Roles</h3>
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
            </div>
          )}
          {awards.length > 0 && (
            <div className="space-y-1.5">
              <h3 className="text-xs font-medium text-muted-foreground">Awards and certifications</h3>
              <ul className="space-y-2" aria-label="Awards and certifications employers see">
                {awards.map((a, i) => {
                  const look = ACHIEVEMENT_KINDS[a.kind]
                  return (
                    <li key={i} className="flex items-center gap-3">
                      <KindTile icon={look.icon} tone={look.tone} small />
                      <div className="min-w-0 text-sm">
                        <div className="truncate font-medium">{a.name}</div>
                        <div className="text-xs text-muted-foreground">{[a.issuer, a.received?.slice(0, 4), look.label].filter(Boolean).join(' · ')}</div>
                      </div>
                    </li>
                  )
                })}
              </ul>
            </div>
          )}
          {skills.length > 0 && (
            <div className="space-y-1.5">
              <h3 className="text-xs font-medium text-muted-foreground">Your levels in the skills their job asks for, such as</h3>
              <ul className="flex flex-wrap gap-1.5" aria-label="Skill levels employers see">
                {skills.map((s) => (
                  <li key={s.name}>
                    <SkillChip name={s.name} category={s.category ?? null}>
                      <span className="mr-1">
                        <LevelMeter self={s.level} size="mini" label={s.name} />
                      </span>
                    </SkillChip>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </Panel>
        <Panel className="space-y-3 bg-muted/40">
          <h3 className="flex items-center gap-2 font-medium">
            <EyeOff className="size-4 text-muted-foreground" aria-hidden /> Hidden until they reveal you
          </h3>
          <ul className="space-y-1.5 text-sm text-muted-foreground" aria-label="Hidden until they reveal you">
            {hidden.map((h) => (
              <li key={h}>· {h}</li>
            ))}
          </ul>
        </Panel>
      </div>
    </Section>
  )
}

/**
 * The files the profile was built from: to download, add to and remove, and to build
 * a new profile from. Building replaces the profile, ratings and corrections included,
 * so it asks first; the new one waits on the Profile tab to be checked and approved.
 */
function Material({ name, onRebuilt }: { name: string; onRebuilt: () => void }) {
  const candidate = useResource(() => api.candidate(name), name)
  const { busy, error, run } = useAction()
  if (candidate.error) return <p role="alert" className="text-destructive">{describeError(candidate.error)}</p>
  if (!candidate.data) return <LoadingStep />
  const c = candidate.data
  const upload = (files: File[]) =>
    run(async () => {
      const material = await api.upload(name, files)
      candidate.set({ ...c, material })
    })
  const remove = (file: string) =>
    run(async () => {
      await api.removeFile(name, file)
      candidate.set({ ...c, material: c.material.filter((f) => f.name !== file) })
    })
  const rebuild = () =>
    run(async () => {
      await api.extract(name)
      onRebuilt()
    })
  return (
    <div className="max-w-2xl space-y-8">
      {c.demo && (
        <DemoBanner>
          Your account uses John Doe's material, so his recorded answers fit it: adding and removing files works for real accounts only.
          Building a new profile works, from recorded answers, for free.
        </DemoBanner>
      )}
      <Section title="Your material" description="What your profile is built from. Quotes from it reach an employer only after a reveal.">
        <Panel className="p-2">
          {c.material.length ? (
            <ul aria-label="Your files">
              {c.material.map((f) => (
                <li key={f.name} className="flex items-center gap-3 rounded-lg px-3 py-1.5 text-sm hover:bg-muted">
                  <FileText className="size-4 shrink-0 text-muted-foreground" aria-hidden />
                  <a href={api.materialFileUrl(name, f.name)} className="min-w-0 flex-1 truncate font-medium hover:underline">
                    {f.name}
                  </a>
                  <span className="text-xs text-muted-foreground">{fileSize(f.size)}</span>
                  {!c.demo && (
                    <Button variant="ghost" size="icon-sm" aria-label={`Remove ${f.name}`} disabled={busy} onClick={() => void remove(f.name)}>
                      <Trash2 aria-hidden />
                    </Button>
                  )}
                </li>
              ))}
            </ul>
          ) : (
            <p className="px-3 py-2 text-sm text-muted-foreground">No files yet.</p>
          )}
        </Panel>
        {!c.demo && <DropZone onFiles={(files) => void upload(files)} />}
        <LaterPanel title="Connect LinkedIn and GitHub">Read your LinkedIn export and public repositories as more material.</LaterPanel>
      </Section>
      <Section title="Build a new profile" description="Read all your material again, to add what is new in it.">
        <Panel className="flex flex-wrap items-center gap-4">
          <p className="min-w-0 flex-1 text-sm text-muted-foreground">
            The new profile replaces this one, your ratings and corrections included. Until you check and approve it, you can't connect to jobs
            and employers don't rank you. Earlier versions are kept.
          </p>
          <AlertDialog>
            <AlertDialogTrigger asChild>
              <ActionButton busy={busy} busyLabel="Reading your material">
                <RefreshCw aria-hidden /> Build a new profile
              </ActionButton>
            </AlertDialogTrigger>
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle>Build a new profile?</AlertDialogTitle>
                <AlertDialogDescription>
                  It replaces your profile, your ratings and corrections included. You check and approve the new one next; until then you can't
                  connect to jobs and employers don't rank you.
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel>Cancel</AlertDialogCancel>
                <AlertDialogAction onClick={() => void rebuild()}>Build it</AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        </Panel>
        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}
      </Section>
    </div>
  )
}
