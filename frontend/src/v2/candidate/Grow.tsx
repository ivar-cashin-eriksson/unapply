import { ArrowRight, Check, FileQuestion, GitBranch, Plus, Search, Target, Users, type LucideIcon } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { Link } from 'react-router'

import { Button } from '@/components/ui/button'
import { useAccount } from '@/lib/account'
import { api, describeError } from '@/lib/api'
import { levelName } from '@/lib/format'
import type { Connection, Dashboard, DashboardSkill, Fit, Listing, ReviewForm, SkillCategory, SkillLevel } from '@/lib/types'
import { useResource } from '@/lib/useResource'
import { LoadingStep } from '@/v2/candidate/steps'
import { useAction } from '@/v2/candidate/useAction'
import { CompanyMark } from '@/v2/components/brand'
import { EmptyState, PageHeader, Panel, Section } from '@/v2/components/layout'
import { LaterPanel } from '@/v2/components/later'
import { SkillChip } from '@/v2/components/review'
import { jobUrl, STEPS, stepOf } from '@/v2/listing'

interface GrowData {
  dashboard: Dashboard
  connections: Connection[]
  listings: Listing[]
  fits: Record<string, Fit>
  review: ReviewForm
}

async function load(name: string): Promise<GrowData> {
  const [dashboard, connections, board, fits, review] = await Promise.all([
    api.dashboard(name),
    api.connections(name),
    api.board({ candidate: name, sort: 'fit' }),
    api.fits(name),
    api.review(name),
  ])
  return { dashboard, connections, listings: board.listings, fits: Object.fromEntries(fits.map((f) => [f.job, f])), review }
}

/** "4 Advanced". */
const levelLabel = (n: number) => `${n} ${levelName(n as SkillLevel)}`

/** How many skills each list shows. */
const TOP = 6

/**
 * Grow: what holds the candidate back and where to grow next, from their own jobs,
 * the board and other candidates' own levels. Never an estimate, never a rubric.
 */
export function Grow() {
  const name = useAccount('candidate')!
  const data = useResource(() => load(name), name)
  const [added, setAdded] = useState<string[]>([])
  const { busy, error, run } = useAction()

  const header = <PageHeader title="Grow" description="What's holding you back, and where to grow next: from your jobs, the board and other candidates." />
  if (data.error || !data.data)
    return (
      <div className="space-y-10">
        {header}
        {data.error ? (
          <p role="alert" className="text-destructive">
            {describeError(data.error)}
          </p>
        ) : (
          <LoadingStep />
        )}
      </div>
    )

  const { dashboard, connections, listings, fits, review } = data.data
  const mine = new Set([...review.skills.filter((s) => s.keep).map((s) => s.name), ...review.add_skills.map((s) => s.name)])
  const categories: Partial<Record<string, SkillCategory>> = { ...dashboard.skill_categories }
  for (const l of listings) Object.assign(categories, l.skill_categories)

  // The candidate's open jobs, jobs on the board that fit them, and jobs that were filled without them.
  const open = connections.filter((c) => !c.filled_at && c.progress?.answer !== 'declined' && c.listing)
  const connected = new Set(connections.map((c) => c.job))
  const fitting = listings.filter((l) => !l.filled_at && !connected.has(l.name) && (fits[l.name]?.band === 'strong' || fits[l.name]?.band === 'good'))
  const lost = connections.filter((c) => c.filled_at && !c.hired && c.listing)

  // Skills those jobs name that the profile doesn't list: the candidate's jobs count most.
  const wanted = new Map<string, { yours: string[]; fit: number }>()
  const note = (skill: string, yours: string | null) => {
    if (mine.has(skill) && !added.includes(skill)) return
    const w = wanted.get(skill) ?? { yours: [], fit: 0 }
    if (yours) w.yours.push(yours)
    else w.fit += 1
    wanted.set(skill, w)
  }
  for (const c of open) for (const s of c.listing!.skills) note(s, c.listing!.company)
  for (const l of fitting) for (const s of l.skills) note(s, null)
  const gaps = [...wanted.entries()].sort(([a, x], [b, y]) => y.yours.length - x.yours.length || y.fit - x.fit || a.localeCompare(b)).slice(0, TOP)

  // Skills where others rate themselves higher: their own levels, in aggregate.
  const skills = dashboard.areas.flatMap((a) => a.skills.map((s) => ({ ...s, category: a.category })))
  const behind = skills
    .filter((s) => s.comparison && s.self_level && s.self_level < s.comparison.median)
    .sort((a, b) => b.comparison!.median - b.self_level! - (a.comparison!.median - a.self_level!))
    .slice(0, TOP)
  // Skills the material says little about: answers and notes back them up.
  const thin = skills.filter((s) => s.documents === 0 && s.statements === 0).slice(0, TOP)
  const next = dashboard.following.filter((f) => !mine.has(f.skill) || added.includes(f.skill)).slice(0, TOP)

  const add = (skill: string) =>
    run(async () => {
      setAdded([...added, skill])
      await api.saveReview(name, { ...review, add_skills: [...review.add_skills, { name: skill, level: null, note: 'Added from Grow.' }], approve: true })
      data.set({ ...data.data!, review: await api.review(name) })
    })
  const have = (skill: string) =>
    added.includes(skill) ? (
      <span className="inline-flex items-center gap-1 text-xs font-medium text-accent-foreground">
        <Check className="size-3.5" aria-hidden /> Added: rate it on your profile
      </span>
    ) : (
      <Button variant="outline" size="xs" onClick={() => add(skill)} disabled={busy} aria-label={`I have ${skill}`}>
        <Plus aria-hidden /> I have this
      </Button>
    )

  const counts = STEPS.map((label, i) => ({ label, n: connections.filter((c) => stepOf(c.progress).step >= i && !(i === 3 && c.progress?.answer !== 'applied')).length }))
  const hired = connections.filter((c) => c.hired).length

  return (
    <div className="space-y-10">
      {header}
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}

      <div className="grid gap-10 lg:grid-cols-2">
        <Section title={<Titled icon={Target}>What jobs ask for</Titled>} description="Skills your jobs and jobs that fit you name, but your profile doesn't list.">
          {gaps.length === 0 ? (
            <EmptyState icon={Target} title="Nothing missing">
              Your profile lists every skill your jobs and the jobs that fit you name.
            </EmptyState>
          ) : (
            <Card>
              <ul className="divide-y" aria-label="Skills jobs ask for">
                {gaps.map(([skill, w]) => (
                  <Row key={skill} skill={skill} category={categories[skill] ?? null} action={have(skill)}>
                    {[
                      w.yours.length ? `${w.yours.length === 1 ? w.yours[0] : `${w.yours.length} of your jobs`}` : null,
                      w.fit ? (w.fit === 1 ? '1 job that fits you' : `${w.fit} jobs that fit you`) : null,
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </Row>
                ))}
              </ul>
            </Card>
          )}
        </Section>

        <Section
          title={<Titled icon={Users}>Against the crowd</Titled>}
          description={
            dashboard.compared_with
              ? `How ${dashboard.compared_with} other candidates rate themselves, in your skills. Their own levels, never a judgement.`
              : undefined
          }
        >
          {dashboard.compared_with === 0 ? (
            <EmptyState icon={Users} title="Too few candidates yet">
              We compare once at least {dashboard.min_group} others have the same skill, so nobody can be singled out.
            </EmptyState>
          ) : behind.length === 0 ? (
            <EmptyState icon={Users} title="You're level with the crowd">
              In every skill you share with others, you rate yourself as high as most of them.
            </EmptyState>
          ) : (
            <Card>
              <ul className="divide-y" aria-label="Skills others rate themselves higher in">
                {behind.map((s) => (
                  <Row key={s.name} skill={s.name} category={s.category}>
                    You: {levelLabel(s.self_level!)} · most say {levelLabel(Math.round(s.comparison!.median))}
                  </Row>
                ))}
              </ul>
            </Card>
          )}
        </Section>

        {next.length > 0 && (
          <Section title={<Titled icon={GitBranch}>Skills that build on yours</Titled>} description="The next step from what you already know. Have one? Add it.">
            <Card>
              <ul className="divide-y" aria-label="Skills that build on yours">
                {next.map((f) => (
                  <Row key={f.skill} skill={f.skill} category={categories[f.skill] ?? null} action={have(f.skill)}>
                    From {f.because.slice(0, 3).join(', ')}
                  </Row>
                ))}
              </ul>
            </Card>
          </Section>
        )}

        {thin.length > 0 && (
          <Section title={<Titled icon={FileQuestion}>Back up your skills</Titled>} description="Your material says nothing about these yet. A short answer can.">
            <Card footer={<FooterLink to="/v2/candidate">Answer the questions on Home</FooterLink>}>
              <ul className="divide-y" aria-label="Skills your material says nothing about">
                {thin.map((s: DashboardSkill & { category: SkillCategory | null }) => (
                  <Row key={s.name} skill={s.name} category={s.category}>
                    {s.self_level ? `You rate it ${levelLabel(s.self_level)}` : 'Not rated yet'}
                  </Row>
                ))}
              </ul>
            </Card>
          </Section>
        )}
      </div>

      {lost.length > 0 && (
        <Section title="What filled jobs asked for" description="Jobs filled by someone else: the skills they named that your profile doesn't list.">
          <div className="grid gap-3 md:grid-cols-2">
            {lost.map((c) => {
              const l = c.listing!
              const missing = l.skills.filter((s) => !mine.has(s))
              return (
                <Panel key={c.job} className="space-y-2">
                  <div className="flex items-center gap-3">
                    <CompanyMark name={l.company} size="sm" />
                    <Link to={jobUrl(c.job)} className="min-w-0 flex-1 truncate text-sm font-medium hover:underline">
                      {l.title}, {l.company}
                    </Link>
                  </div>
                  {missing.length ? (
                    <ul className="flex flex-wrap gap-1.5">
                      {missing.map((s) => (
                        <li key={s}>
                          <SkillChip name={s} category={l.skill_categories[s] ?? null} />
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="text-sm text-muted-foreground">You had every skill it named.</p>
                  )}
                </Panel>
              )
            })}
          </div>
        </Section>
      )}

      <Section title="How to learn it">
        <div className="grid gap-4 md:grid-cols-3">
          <Panel className="flex flex-col gap-3">
            <div className="font-medium">You may already have it</div>
            <p className="flex-1 text-sm text-muted-foreground">Rate yourself or answer a question, and the gap may close without learning anything new.</p>
            <Button asChild variant="outline" className="self-start">
              <Link to="/v2/candidate/profile">
                Your profile <ArrowRight aria-hidden />
              </Link>
            </Button>
          </Panel>
          <LaterPanel title="Courses">Hand-picked courses for each skill, from learning platforms we partner with.</LaterPanel>
          <LaterPanel title="Talk it through">A chat to plan how to learn a skill, and where to start this week.</LaterPanel>
        </div>
      </Section>

      <Section title="Your numbers" description="Every job you connected to, and how far each got.">
        {connections.length === 0 ? (
          <EmptyState icon={Search} title="No jobs yet">
            <Link to="/v2/candidate/jobs?tab=find" className="underline">
              Find a job that fits you
            </Link>
          </EmptyState>
        ) : (
          <Panel>
            <ol className="grid grid-cols-2 gap-4 sm:grid-cols-5" aria-label="Your jobs by how far they got">
              {[...counts, { label: 'Hired', n: hired }].map((c, i) => (
                <li key={c.label} className="space-y-1">
                  <div className="font-heading text-3xl font-semibold tabular-nums">{c.n}</div>
                  <div className="text-sm text-muted-foreground">{c.label}</div>
                  {i > 0 && counts[0].n > 0 && <div className="text-xs text-muted-foreground">{Math.round((100 * c.n) / counts[0].n)}% of connected</div>}
                </li>
              ))}
            </ol>
          </Panel>
        )}
      </Section>
    </div>
  )
}

/** A panel of skill rows, with an optional footer link. */
function Card({ children, footer }: { children: ReactNode; footer?: ReactNode }) {
  return (
    <Panel className="p-0">
      {children}
      {footer && <div className="border-t px-4 py-2.5">{footer}</div>}
    </Panel>
  )
}

/** A section title with its icon. */
function Titled({ icon: Icon, children }: { icon: LucideIcon; children: ReactNode }) {
  return (
    <span className="flex items-center gap-2">
      <Icon className="size-4 text-accent-foreground" aria-hidden /> {children}
    </span>
  )
}

/** One skill in a list: its pill, a line about it, and an action. */
function Row({ skill, category, children, action }: { skill: string; category: SkillCategory | null; children: ReactNode; action?: ReactNode }) {
  return (
    <li className="flex items-center gap-3 px-4 py-2.5">
      {/* The line under the pill on a narrow screen, beside it on a wide one. */}
      <div className="min-w-0 flex-1 space-y-1 sm:flex sm:items-center sm:gap-3 sm:space-y-0">
        <SkillChip name={skill} category={category} />
        <span className="block text-xs text-muted-foreground">{children}</span>
      </div>
      {action}
    </li>
  )
}

function FooterLink({ to, children }: { to: string; children: ReactNode }) {
  return (
    <Link to={to} className="inline-flex items-center gap-1 text-sm font-medium text-accent-foreground hover:underline">
      {children} <ArrowRight className="size-3.5" aria-hidden />
    </Link>
  )
}
