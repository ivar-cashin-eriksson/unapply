import {
  ArrowLeftRight,
  Award,
  Backpack,
  BadgeCheck,
  Briefcase,
  Building2,
  GraduationCap,
  HandHeart,
  Heart,
  House,
  MessageCircle,
  User,
  Wrench,
  type LucideIcon,
} from 'lucide-react'

import { CATEGORIES } from '@/lib/format'
import type { AchievementKind, ExperienceKind, PersonalKind, SkillCategory, WorkMode } from '@/lib/types'

/*
 * What each kind of profile item looks like: its name, icon and colour. Colours are
 * the theme's chart colours (theme.css), so a new theme recolours them.
 */

export type Tone = 'chart-1' | 'chart-2' | 'chart-3' | 'chart-4' | 'chart-5' | 'muted'

/** Tailwind classes per tone, written out in full so Tailwind finds them. */
export const TONE: Record<Tone, { tile: string; dot: string; bar: string; barActive: string; text: string; fill: string }> = {
  'chart-1': { tile: 'bg-chart-1/15 text-chart-1', dot: 'bg-chart-1', bar: 'bg-chart-1/30', barActive: 'bg-chart-1/55 ring-2 ring-chart-1', text: 'text-chart-1', fill: 'fill-chart-1' },
  'chart-2': { tile: 'bg-chart-2/15 text-chart-2', dot: 'bg-chart-2', bar: 'bg-chart-2/30', barActive: 'bg-chart-2/55 ring-2 ring-chart-2', text: 'text-chart-2', fill: 'fill-chart-2' },
  'chart-3': { tile: 'bg-chart-3/15 text-chart-3', dot: 'bg-chart-3', bar: 'bg-chart-3/30', barActive: 'bg-chart-3/55 ring-2 ring-chart-3', text: 'text-chart-3', fill: 'fill-chart-3' },
  'chart-4': { tile: 'bg-chart-4/15 text-chart-4', dot: 'bg-chart-4', bar: 'bg-chart-4/30', barActive: 'bg-chart-4/55 ring-2 ring-chart-4', text: 'text-chart-4', fill: 'fill-chart-4' },
  'chart-5': { tile: 'bg-chart-5/15 text-chart-5', dot: 'bg-chart-5', bar: 'bg-chart-5/30', barActive: 'bg-chart-5/55 ring-2 ring-chart-5', text: 'text-chart-5', fill: 'fill-chart-5' },
  muted: { tile: 'bg-muted-foreground/15 text-muted-foreground', dot: 'bg-muted-foreground', bar: 'bg-muted-foreground/30', barActive: 'bg-muted-foreground/55 ring-2 ring-muted-foreground', text: 'text-muted-foreground', fill: 'fill-muted-foreground' },
}

export interface Look {
  label: string
  icon: LucideIcon
  tone: Tone
}

/** Rows of the timeline. Student jobs share the work row, in their own colour. */
export type Lane = 'work' | 'volunteering' | 'education' | 'project'

export const LANES: Record<Lane, { label: string; icon: LucideIcon; tone: Tone }> = {
  work: { label: 'Work', icon: Briefcase, tone: 'chart-2' },
  volunteering: { label: 'Volunteering', icon: HandHeart, tone: 'chart-4' },
  education: { label: 'Education', icon: GraduationCap, tone: 'chart-5' },
  project: { label: 'Projects', icon: Wrench, tone: 'chart-3' },
}

/** In the order the candidate picks from. `counts`: towards years of work experience. */
export const EXPERIENCE_KINDS: Record<ExperienceKind, Look & { lane: Lane; counts: boolean }> = {
  work: { label: 'Work', lane: 'work', icon: Briefcase, tone: 'chart-2', counts: true },
  student_job: { label: 'Student job', lane: 'work', icon: Backpack, tone: 'chart-1', counts: false },
  volunteering: { label: 'Volunteering', lane: 'volunteering', icon: HandHeart, tone: 'chart-4', counts: false },
  education: { label: 'Education', lane: 'education', icon: GraduationCap, tone: 'chart-5', counts: false },
  project: { label: 'Project', lane: 'project', icon: Wrench, tone: 'chart-3', counts: false },
}

export const ACHIEVEMENT_KINDS: Record<AchievementKind, Look> = {
  award: { label: 'Award', icon: Award, tone: 'chart-1' },
  certification: { label: 'Certification', icon: BadgeCheck, tone: 'chart-4' },
}

export const NOTE_KINDS: Record<PersonalKind, Look> = {
  trait: { label: 'About me', icon: User, tone: 'chart-2' },
  interest: { label: 'Interests', icon: Heart, tone: 'chart-3' },
  family: { label: 'Family and life', icon: House, tone: 'chart-5' },
  other: { label: 'Other', icon: MessageCircle, tone: 'muted' },
}

/** The ways of working a job offers or a candidate accepts. */
export const WORK_MODES: { value: WorkMode; label: string; icon: LucideIcon; tone: Tone }[] = [
  { value: 'onsite', label: 'On site', icon: Building2, tone: 'chart-1' },
  { value: 'hybrid', label: 'Hybrid', icon: ArrowLeftRight, tone: 'chart-2' },
  { value: 'remote', label: 'Remote', icon: House, tone: 'chart-4' },
]

export type CategoryKey = SkillCategory | 'other'

const CATEGORY_TONE: Record<CategoryKey, Tone> = {
  technology: 'chart-2',
  method: 'chart-5',
  domain: 'chart-3',
  soft_skill: 'chart-4',
  language: 'chart-1',
  certification: 'chart-4',
  other: 'muted',
}

/** Skill categories in the order they are listed, "Other" last. */
export const SKILL_CATEGORIES: { key: CategoryKey; label: string; tone: Tone }[] = [
  ...CATEGORIES.map((c) => ({ key: c.value as CategoryKey, label: c.label, tone: CATEGORY_TONE[c.value] })),
  { key: 'other', label: 'Other', tone: 'muted' },
]

export const categoryTone = (category: SkillCategory | null | undefined): Tone => CATEGORY_TONE[category ?? 'other']

/* Dates: "YYYY", "YYYY-MM" or "YYYY-MM-DD", as precise as known; timelines count in fractional years. */

/** The start of a date, in years; null if there is none. */
export function yearOf(date: string | null | undefined): number | null {
  const m = date ? /^(\d{4})(?:-(\d{2})(?:-(\d{2}))?)?/.exec(date) : null
  if (!m) return null
  return Number(m[1]) + (m[2] ? (Number(m[2]) - 1) / 12 : 0) + (m[3] ? (Number(m[3]) - 1) / 365 : 0)
}

/** Now, in fractional years. */
export const nowInYears = (today = new Date()) => today.getFullYear() + today.getMonth() / 12

/**
 * When an experience ran, in fractional years, or null if it has no start. An end
 * known only to the year counts the whole year; no end means it runs until now.
 */
export function yearSpan(start: string | null, end: string | null, now = nowInYears()): [number, number] | null {
  const from = yearOf(start)
  if (from === null) return null
  const until = yearOf(end)
  if (until === null) return [from, Math.max(from, now)]
  // To the end of the year, month or day given.
  const rest = !end || end.length === 4 ? 1 : end.length === 7 ? 1 / 12 : 1 / 365
  return [from, until + rest]
}

/** "2019 – 2022", "2022 – now", or "" without a start. */
export function period(start: string | null, end: string | null): string {
  if (!start) return ''
  return `${start.slice(0, 4)} – ${end ? end.slice(0, 4) : 'now'}`
}

/** "3 yr 2 mo", "8 mo", or "" without a start. */
export function duration(start: string | null, end: string | null, now = nowInYears()): string {
  const span = yearSpan(start, end, now)
  if (!span) return ''
  const months = Math.round((span[1] - span[0]) * 12)
  if (months < 12) return `${months} mo`
  return `${Math.floor(months / 12)} yr${months % 12 ? ` ${months % 12} mo` : ''}`
}

/** Years covered by the spans, counting overlapping time once. */
export function coveredYears(spans: [number, number][]): number {
  let total = 0
  let reached = -Infinity
  for (const [from, to] of [...spans].sort((a, b) => a[0] - b[0])) {
    const start = Math.max(from, reached)
    if (to > start) total += to - start
    reached = Math.max(reached, to)
  }
  return total
}

/* Evidence: "source: quote" lines. */

export interface Quote {
  source: string
  quote: string
}

export function quotes(lines: string[]): Quote[] {
  return lines.map((line) => {
    const at = line.indexOf(': ')
    return at < 0 ? { source: 'Evidence', quote: line } : { source: line.slice(0, at), quote: line.slice(at + 2) }
  })
}

/** How much of the candidate's material backs a claim: counts quotes, nothing else. */
export type Support = 'strong' | 'some' | 'self'

export const supportOf = (quoteCount: number): Support => (quoteCount >= 2 ? 'strong' : quoteCount === 1 ? 'some' : 'self')
