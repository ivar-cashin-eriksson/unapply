import {
  Check,
  ChevronDown,
  CircleHelp,
  Download,
  Eye,
  EyeOff,
  FileText,
  Link2,
  Mail,
  MessageCircle,
  PartyPopper,
  Phone,
  Quote,
  TriangleAlert,
  Undo2,
  X,
  type LucideIcon,
} from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { Link } from 'react-router'

import { AdText } from '@/components/AdText'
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
import { Checkbox } from '@/components/ui/checkbox'
import { avatar, GRID } from '@/lib/avatar'
import { day, FILTERS, fileSize, levelName, seniorityLabel } from '@/lib/format'
import type {
  AnonymousEvidence,
  AnonymousExperience,
  ApplicationFile,
  CitedQuote,
  Contact,
  Criterion,
  CriterionScore,
  Distribution,
  EmployerProgress,
  HardFilterCheck,
  Listing,
  ListingCounts,
  SkillCategory,
  SkillLevel,
  SkillLevels,
  TrackRecordFit,
} from '@/lib/types'
import { cn } from '@/lib/utils'
import { CompanyMark } from '@/v2/components/brand'
import { categoryTone, EXPERIENCE_KINDS, period, TONE } from '@/v2/components/kinds'
import { LevelMeter } from '@/v2/components/level'
import { KindTile, SkillChip } from '@/v2/components/review'
import { SERIES } from '@/v2/components/series'
import { HIRING_STEPS, hiringStep, WEIGHTS, type Asked, type JobStatus } from '@/v2/hiring'
import { lead, placeLine } from '@/v2/listing'

/*
 * Pieces of the employer's pages: candidates as the employer sees them, anonymous
 * until revealed, and how far a job's candidates got. Theme colours only; the
 * avatars' colours come from `lib/avatar`, chosen so no avatar reads as a person.
 */

/**
 * An anonymous candidate's avatar: a mirrored pattern drawn from their alias number,
 * different on every job like the alias. Decorative: the alias beside it names them.
 */
export function AliasAvatar({ avatar: n, size = 'md', className }: { avatar: number; size?: 'sm' | 'md' | 'lg'; className?: string }) {
  const { colour, cells } = avatar(n)
  const box = GRID + 2
  return (
    <svg
      viewBox={`0 0 ${box} ${box}`}
      aria-hidden
      shapeRendering="crispEdges"
      className={cn('shrink-0 rounded-lg', { sm: 'size-7', md: 'size-10', lg: 'size-16 rounded-xl' }[size], className)}
    >
      <rect width={box} height={box} fill={colour} fillOpacity={0.14} />
      {cells.map(([row, col]) => (
        <rect key={`${row}-${col}`} x={col + 1} y={row + 1} width={1} height={1} fill={colour} />
      ))}
    </svg>
  )
}

const STATUS: Record<JobStatus, { label: string; className: string }> = {
  draft: { label: 'Draft', className: 'border border-dashed text-muted-foreground' },
  live: { label: 'On the board', className: 'bg-accent text-accent-foreground' },
  filled: { label: 'Filled', className: 'bg-secondary text-secondary-foreground' },
}

/** Where a job stands: a draft, on the board, or filled. */
export function JobStatusPill({ status }: { status: JobStatus }) {
  const { label, className } = STATUS[status]
  return (
    <span className={cn('inline-flex h-5 shrink-0 items-center gap-1 rounded-full px-2 text-xs font-medium whitespace-nowrap', className)}>
      {status === 'live' && <span aria-hidden className="size-1.5 rounded-full bg-ring" />}
      {label}
    </span>
  )
}

/** A score from 0 to 1 as a bar and a percentage: how well a candidate fits the rubric. */
export function ScoreMeter({ value, label, small, className }: { value: number; label: string; small?: boolean; className?: string }) {
  const percent = Math.round(value * 100)
  return (
    <span className={cn('flex w-full min-w-0 items-center gap-2', className)}>
      <span
        role="meter"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={percent}
        className={cn('block min-w-12 flex-1 overflow-hidden rounded-full bg-muted', small ? 'h-1.5' : 'h-2')}
      >
        <span className="block h-full rounded-full bg-ring" style={{ width: `${percent}%` }} />
      </span>
      <span className={cn('w-9 shrink-0 text-right font-mono tabular-nums', small ? 'text-xs text-muted-foreground' : 'text-sm font-semibold')}>
        {percent}%
      </span>
    </span>
  )
}

const PIPELINE: { key: keyof ListingCounts; label: string; icon: LucideIcon }[] = [
  { key: 'connected', label: 'Connected', icon: Link2 },
  { key: 'revealed', label: 'Revealed', icon: Eye },
  { key: 'requested', label: 'Asked to apply', icon: Mail },
  { key: 'applied', label: 'Applied', icon: FileText },
]

/**
 * How far a job's candidates got: connected, revealed, asked to apply, applied.
 * Each count can link somewhere, such as the job's candidates at that step.
 */
export function Pipeline({ counts, to, compact }: { counts: ListingCounts; to?: (step: keyof ListingCounts) => string; compact?: boolean }) {
  return (
    <ol aria-label="How far candidates got" className={cn('grid grid-cols-2 sm:grid-cols-4', compact ? 'gap-1' : 'gap-2')}>
      {PIPELINE.map(({ key, label, icon: Icon }, i) => {
        const body = (
          <>
            <span className={cn('flex items-center gap-1.5 text-muted-foreground', compact ? 'text-[11px]' : 'text-xs')}>
              {!compact && <Icon className="size-3.5 shrink-0" aria-hidden />}
              <span className="truncate">{label}</span>
            </span>
            <span className={cn('block font-heading font-semibold tabular-nums', compact ? 'text-lg' : 'text-2xl')}>{counts[key]}</span>
          </>
        )
        const box = cn(
          'relative block h-full rounded-lg border bg-background px-3',
          compact ? 'py-1.5' : 'py-2.5',
          i === PIPELINE.length - 1 && counts[key] > 0 && 'border-ring/60 bg-accent/40',
        )
        return (
          <li key={key} aria-label={`${label}: ${counts[key]}`}>
            {to ? (
              <Link to={to(key)} className={cn(box, 'outline-none transition-colors hover:border-ring/60 focus-visible:ring-3 focus-visible:ring-ring/50')}>
                {body}
              </Link>
            ) : (
              <div className={box}>{body}</div>
            )}
          </li>
        )
      })}
    </ol>
  )
}

/**
 * How far a candidate got on a job, small: four dots and the step reached. Declining
 * to apply ends at the third, marked; being hired lights the last.
 */
export function HiringTrack({ stage, hired, label }: { stage: EmployerProgress['stage']; hired?: boolean; label: string }) {
  const { step, declined } = hiringStep(stage)
  const text = hired ? 'Hired' : declined ? 'Declined to apply' : HIRING_STEPS[step]
  return (
    <ol className="flex items-center gap-1" aria-label={`${label}: ${text}`}>
      {HIRING_STEPS.map((s, i) => (
        <li key={s} className="flex items-center gap-1" aria-current={i === step ? 'step' : undefined}>
          {i > 0 && <span aria-hidden className={cn('h-0.5 w-3 rounded-full sm:w-5', i <= step ? 'bg-ring' : 'bg-border')} />}
          <span
            title={s}
            className={cn(
              'size-2.5 rounded-full border-2',
              i < step && 'border-ring bg-ring',
              i === step && (declined ? 'border-destructive bg-destructive' : 'border-ring bg-ring ring-3 ring-ring/25'),
              i > step && 'border-border',
            )}
          />
        </li>
      ))}
      <li className={cn('ml-2 text-xs font-medium whitespace-nowrap', hired && 'text-chart-3', declined && 'text-destructive')}>{text}</li>
    </ol>
  )
}

/**
 * Where a candidate stands, large, for their own page: the steps with the day each
 * was reached, and Hired at the end once they are.
 */
export function HiringSteps({ progress, hired }: { progress: EmployerProgress; hired: boolean }) {
  const { step, declined } = hiringStep(progress.stage)
  const day = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }) : null)
  const steps = [...HIRING_STEPS, ...(hired ? ['Hired'] : [])]
  const reached = hired ? steps.length - 1 : step
  const dates = [null, day(progress.revealed_at), day(progress.requested_at), progress.stage === 'applied' ? day(progress.answered_at) : null, null]
  return (
    <ol className="flex w-full items-start" aria-label={`Where they are: ${hired ? 'hired' : declined ? 'declined to apply' : HIRING_STEPS[step]}`}>
      {steps.map((s, i) => {
        const done = i < reached || (i === reached && (hired || step === HIRING_STEPS.length - 1) && !declined)
        const here = i === reached
        return (
          <li key={s} className="relative flex flex-1 flex-col items-center gap-1.5 text-center" aria-current={here ? 'step' : undefined}>
            {i > 0 && <span aria-hidden className={cn('absolute top-3 right-1/2 h-0.5 w-full -translate-y-1/2', i <= reached ? 'bg-ring' : 'bg-border')} />}
            <span
              className={cn(
                'relative z-10 flex size-6 items-center justify-center rounded-full border-2 bg-card text-xs',
                done && 'border-ring bg-ring text-primary-foreground',
                here && !done && (declined ? 'border-destructive bg-destructive text-white' : 'border-ring ring-4 ring-ring/20'),
                !done && !here && 'border-border',
                hired && i === reached && 'border-chart-3 bg-chart-3',
              )}
            >
              {done && !(hired && i === reached) && <Check className="size-3.5" aria-hidden />}
              {hired && i === reached && <PartyPopper className="size-3.5 text-white" aria-hidden />}
              {here && declined && <X className="size-3.5" aria-hidden />}
            </span>
            <span className={cn('text-xs', here ? 'font-semibold' : 'text-muted-foreground')}>{here && declined ? 'Declined to apply' : s}</span>
            {dates[i] && i <= reached && <span className="text-[11px] text-muted-foreground tabular-nums">{dates[i]}</span>}
          </li>
        )
      })}
    </ol>
  )
}

/** One bar of a MeterList. */
export interface MeterItem {
  key: string
  label: ReactNode
  value: number
  of: number
  /** What to show for the count; "3 of 12" by default. */
  figure?: string
  note?: string
}

/** Labelled bars for counts out of a whole, such as how many candidates list each skill. */
export function MeterList({ label, items, className }: { label: string; items: MeterItem[]; className?: string }) {
  return (
    <ul aria-label={label} className={cn('space-y-3', className)}>
      {items.map((m) => {
        const percent = m.of ? Math.round((m.value / m.of) * 100) : 0
        return (
          <li key={m.key} className="space-y-1">
            <div className="flex items-baseline justify-between gap-3 text-sm">
              <span className="min-w-0 truncate">{m.label}</span>
              <span className="shrink-0 font-mono text-xs text-muted-foreground tabular-nums">{m.figure ?? `${m.value} of ${m.of}`}</span>
            </div>
            <div
              role="meter"
              aria-label={typeof m.label === 'string' ? m.label : m.key}
              aria-valuemin={0}
              aria-valuemax={m.of}
              aria-valuenow={m.value}
              className="h-2 overflow-hidden rounded-full bg-muted"
            >
              <div className="h-full rounded-full bg-ring" style={{ width: `${percent}%` }} />
            </div>
            {m.note && <p className="text-xs text-muted-foreground">{m.note}</p>}
          </li>
        )
      })}
    </ul>
  )
}

/**
 * How a score is spread among candidates: ten columns from 0 to 100 %, each as tall
 * as the candidates in it, on one scale for every chart drawn with the same `max`.
 */
export function ScoreBins({ distribution, label, max }: { distribution: Distribution; label: string; max?: number }) {
  const top = Math.max(1, max ?? Math.max(...distribution.bins))
  return (
    <figure className="space-y-1.5">
      <div role="img" aria-label={`${label}: ${distribution.bins.map((n, i) => `${n} at ${i * 10} to ${i * 10 + 10} %`).join(', ')}`} className="flex h-24 items-end gap-1">
        {distribution.bins.map((n, i) => (
          <div key={i} className="flex h-full flex-1 flex-col justify-end">
            <div
              title={`${n} at ${i * 10}–${i * 10 + 10} %`}
              className={cn('rounded-t-sm', n ? 'bg-ring' : 'bg-muted')}
              style={{ height: n ? `${Math.max(6, (n / top) * 100)}%` : '3px' }}
            />
          </div>
        ))}
      </div>
      <div className="flex justify-between font-mono text-[11px] text-muted-foreground tabular-nums" aria-hidden>
        <span>0 %</span>
        <span>50 %</span>
        <span>100 %</span>
      </div>
      <figcaption className="text-xs text-muted-foreground">
        {label}
        {distribution.median !== null && ` · median ${Math.round(distribution.median * 100)} %`}
      </figcaption>
    </figure>
  )
}

/** A candidate for the compare table: who, and their levels in the rubric's skills. */
export interface Compared {
  profile_id: string
  alias: string
  avatar: number
  contact: { name: string } | null
  skills: SkillLevels[]
  /** Their colour slot on a chart beside the table, which their column then shows. */
  slot?: number
}

/**
 * The rubric's skills side by side for a few candidates: each one's own level, with
 * a dot at the level their evidence supports. A level inferred from related skills
 * is marked as such; it is shown to employers only and never ranks anyone.
 */
export function CompareTable({
  skills,
  categories,
  candidates,
  totals,
  asks,
}: {
  skills: string[]
  categories: Partial<Record<string, SkillCategory>>
  candidates: Compared[]
  /** Each one's score, by profile id, for a first row. */
  totals?: Map<string, number>
  /** Per skill, in order: what the job asks for, as a column after the skill. */
  asks?: Asked[]
}) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <caption className="pb-2 text-left text-xs text-muted-foreground">
          Bars: their own level, 1 to 5. Dot: the level their evidence supports.
        </caption>
        <thead>
          <tr className="border-b text-left">
            <th scope="col" className="py-2 pr-3 font-medium text-muted-foreground">
              Skill
            </th>
            {asks && (
              <th scope="col" className="px-2 py-2 font-medium whitespace-nowrap text-muted-foreground">
                Asks for
              </th>
            )}
            {candidates.map((c) => (
              <th key={c.profile_id} scope="col" className="px-2 py-2 align-bottom font-medium">
                {c.slot === undefined ? (
                  <span className="flex items-center gap-2">
                    <AliasAvatar avatar={c.avatar} size="sm" />
                    <span className="truncate">{c.contact?.name ?? c.alias}</span>
                  </span>
                ) : (
                  <span className="flex items-start gap-1.5 leading-tight">
                    <span className={cn('mt-1 size-2.5 shrink-0 rounded-full', SERIES[c.slot].dot)} aria-hidden />
                    {c.contact?.name ?? c.alias}
                  </span>
                )}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {totals && (
            <tr className="border-b">
              <th scope="row" className="py-2 pr-3 text-left font-medium">
                Score
              </th>
              {asks && <td />}
              {candidates.map((c) => (
                <td key={c.profile_id} className="px-2 py-2">
                  {totals.has(c.profile_id) && <ScoreMeter value={totals.get(c.profile_id)!} label={`${c.contact?.name ?? c.alias}: score`} small className="w-20" />}
                </td>
              ))}
            </tr>
          )}
          {skills.map((skill, k) => (
            <tr key={skill} className="border-b last:border-0">
              <th scope="row" className="py-2 pr-3 text-left font-normal">
                <SkillChip name={skill} category={categories[skill] ?? null} />
              </th>
              {asks?.[k] && (
                <td className="px-2 py-2 text-xs whitespace-nowrap">
                  {levelName(asks[k].level as SkillLevel)} ({asks[k].level})
                  {!asks[k].set && <span className="block text-[11px] text-muted-foreground">by default</span>}
                </td>
              )}
              {candidates.map((c) => {
                const s = c.skills.find((x) => x.skill === skill)
                return (
                  <td key={c.profile_id} className="px-2 py-2">
                    {s && (s.own_level || s.estimated_level) ? (
                      <span className="flex flex-col items-start gap-0.5">
                        <LevelMeter size="compact" self={s.own_level} estimated={s.estimated_level ?? undefined} label={skill} who="Own" />
                        {s.inferred_from && <span className="text-[11px] text-muted-foreground">inferred from {s.inferred_from.join(', ')}</span>}
                        {!s.inferred_from && s.via && <span className="text-[11px] text-muted-foreground">via {s.via}</span>}
                      </span>
                    ) : (
                      <span className="text-xs text-muted-foreground">None</span>
                    )}
                  </td>
                )
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

/** A job as candidates see it on the board: who, what, where, the start of the ad and the skills it names. */
export function BoardPreview({ listing: l }: { listing: Listing }) {
  const more = l.skills.length - 8
  return (
    <div className="flex gap-4 rounded-xl border bg-card p-4">
      <CompanyMark name={l.company} />
      <div className="min-w-0 flex-1 space-y-2">
        <div>
          <h3 className="font-heading font-semibold leading-snug">{l.title}</h3>
          <p className="text-sm text-muted-foreground">{[l.company, placeLine(l), seniorityLabel(l.seniority)].filter(Boolean).join(' · ')}</p>
        </div>
        <p className="line-clamp-2 text-sm">{lead(l.ad)}</p>
        {l.skills.length > 0 && (
          <ul className="flex flex-wrap items-center gap-1.5" aria-label="Skills the ad names">
            {l.skills.slice(0, 8).map((s) => (
              <li key={s}>
                <SkillChip name={s} category={l.skill_categories[s] ?? null} />
              </li>
            ))}
            {more > 0 && <li className="text-xs text-muted-foreground">and {more} more</li>}
          </ul>
        )}
      </div>
    </div>
  )
}

/**
 * Reveal a candidate: their name, contact details and the quotes behind their
 * scores, and messages. It uses one of the job's reveals, so it asks first.
 */
export function RevealButton({
  name,
  left,
  quota,
  onReveal,
  busy,
  size = 'sm',
}: {
  /** Who: their alias. */
  name: string
  /** Reveals left on the job. */
  left: number
  quota: number
  onReveal: () => void
  busy?: boolean
  size?: 'sm' | 'default'
}) {
  if (left <= 0)
    return (
      <Button size={size} variant="outline" disabled title={`All ${quota} reveals for this job are used`}>
        <Eye aria-hidden /> No reveals left
      </Button>
    )
  return (
    <AlertDialog>
      <AlertDialogTrigger asChild>
        <Button size={size} disabled={busy} aria-label={`Reveal ${name}`}>
          <Eye aria-hidden /> Reveal
        </Button>
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Reveal {name}?</AlertDialogTitle>
          <AlertDialogDescription>
            You see their name, contact details and the quotes behind their scores, and you can message them. It uses one of the {left}{' '}
            {left === 1 ? 'reveal' : 'reveals'} left on this job, of {quota}. No payment is taken in this version.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Cancel</AlertDialogCancel>
          <AlertDialogAction onClick={onReveal}>Reveal</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}

/**
 * One candidate on a job's list: rank, who (an alias until revealed), what they fit
 * best and where they fall short, their score, how far they got and what to do
 * next. The name links to their page.
 */
export function CandidateRow({
  rank,
  avatar: n,
  name,
  headline,
  total,
  failed,
  best,
  short,
  stage,
  hired,
  unread,
  to,
  action,
  compare,
  aside,
}: {
  rank: number
  avatar: number
  /** Their name once revealed, else their alias. */
  name: string
  headline: string
  total: number
  /** The requirements they don't meet, by name. */
  failed: string[]
  best: string[]
  short: string[]
  stage: EmployerProgress['stage']
  hired?: boolean
  unread: number
  to: string
  /** The next step's button, or a line saying what is waited for. */
  action?: ReactNode
  compare?: { checked: boolean; onChange: (checked: boolean) => void; disabled?: boolean }
  /** At the end: such as "Not a fit". */
  aside?: ReactNode
}) {
  return (
    <li className="relative grid grid-cols-[auto_1fr] gap-x-3 gap-y-3 px-4 py-4 transition-colors hover:bg-muted/40 md:grid-cols-[auto_minmax(0,1fr)_9rem_19.5rem] md:items-center md:gap-x-5">
      <div className="flex items-center gap-3 self-start md:self-center">
        {compare && (
          <Checkbox
            checked={compare.checked}
            disabled={compare.disabled && !compare.checked}
            onCheckedChange={(v) => compare.onChange(v === true)}
            aria-label={`Compare ${name}`}
            className="relative z-10"
          />
        )}
        <span className="w-7 text-right font-mono text-sm text-muted-foreground tabular-nums">#{rank}</span>
        <AliasAvatar avatar={n} />
      </div>
      <div className="min-w-0 space-y-1">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <Link
            to={to}
            className="truncate rounded-sm font-medium outline-none after:absolute after:inset-0 hover:underline focus-visible:after:ring-3 focus-visible:after:ring-ring/50"
          >
            {name}
          </Link>
          {unread > 0 && (
            <span className="relative z-10 inline-flex h-5 items-center gap-1 rounded-full bg-ring px-2 text-xs font-medium text-primary-foreground">
              <MessageCircle className="size-3" aria-hidden /> {unread} new
            </span>
          )}
        </div>
        <p className="truncate text-sm text-muted-foreground">{headline}</p>
        {(best.length > 0 || short.length > 0 || failed.length > 0) && (
          <p className="text-xs leading-relaxed">
            {best.length > 0 && (
              <span>
                <span className="text-muted-foreground">Fits best: </span>
                {best.join(', ')}
              </span>
            )}
            {best.length > 0 && short.length > 0 && <span className="text-muted-foreground"> · </span>}
            {short.length > 0 && (
              <span>
                <span className="text-muted-foreground">Short on: </span>
                {short.join(', ')}
              </span>
            )}
            {failed.length > 0 && (
              <span className="mt-1 flex items-center gap-1 text-destructive">
                <TriangleAlert className="size-3.5" aria-hidden /> Doesn't meet: {failed.join(', ')}
              </span>
            )}
          </p>
        )}
      </div>
      <ScoreMeter value={total} label={`${name}: score`} className="col-span-2 md:col-span-1" />
      <div className="relative z-10 col-span-2 flex flex-wrap items-center justify-between gap-3 md:col-span-1 md:justify-end">
        <HiringTrack stage={stage} hired={hired} label={`${name}: how far`} />
        <div className="flex items-center gap-1">
          {action}
          {aside}
        </div>
      </div>
    </li>
  )
}

/** Someone the employer set aside ("Not a fit"), folded away, with Undo. */
export function SetAsideRow({ avatar: n, name, when, onUndo, busy }: { avatar: number; name: string; when: string; onUndo: () => void; busy?: boolean }) {
  return (
    <li className="flex items-center gap-3 px-4 py-2.5">
      <AliasAvatar avatar={n} size="sm" className="opacity-60" />
      <span className="min-w-0 flex-1 truncate text-sm text-muted-foreground">
        {name} <span className="text-xs">· set aside {day(when)}</span>
      </span>
      <Button variant="ghost" size="sm" onClick={onUndo} disabled={busy}>
        <Undo2 aria-hidden /> Undo
      </Button>
    </li>
  )
}

/** "1 quote supports this", "3 quotes support this". */
const quoteCount = (n: number) => (n === 1 ? '1 quote supports this' : `${n} quotes support this`)

/**
 * Why a candidate scores what they do on one criterion: what it asks, its weight,
 * the score and the scorer's reason, and the quotes behind it once revealed.
 */
export function CriterionReason({
  criterion: c,
  category,
  score,
  quotes,
  revealed,
  fit,
}: {
  criterion: Criterion
  category: SkillCategory | null
  score: CriterionScore | undefined
  /** Their quotes by id: empty until revealed. */
  quotes: Map<string, AnonymousEvidence>
  revealed: boolean
  /** For an experience criterion: whether they have it, for how long, in how many roles. */
  fit?: TrackRecordFit
}) {
  const tone = c.experience ? 'muted' : categoryTone(category)
  return (
    <li className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1.5 py-4">
      <span className={cn('mt-1.5 size-2.5 rounded-full', TONE[tone].dot)} aria-hidden />
      <div className="min-w-0 space-y-2">
        <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
          <span className="font-medium">{c.description}</span>
          <span className="text-xs text-muted-foreground">
            {c.kind === 'must_have' ? 'Must-have' : 'Nice-to-have'} · {WEIGHTS[Math.min(5, Math.max(1, Math.round(c.weight))) - 1].toLowerCase()} weight
          </span>
        </div>
        {score ? (
          <>
            <ScoreMeter value={score.score} label={`${c.description}: score`} small className="max-w-72" />
            {fit && (
              <p className="text-sm">
                {fit.held ? (
                  <>
                    Has it{fit.years !== null && `: ${fit.years} ${fit.years === 1 ? 'year' : 'years'}`}, in {fit.roles} {fit.roles === 1 ? 'role' : 'roles'}
                  </>
                ) : (
                  "Hasn't done it, by their profile"
                )}
              </p>
            )}
            <p className="text-sm text-muted-foreground">{score.rationale}</p>
            {!revealed && score.evidence_ids.length > 0 && (
              <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
                <EyeOff className="size-3.5" aria-hidden /> {quoteCount(score.evidence_ids.length)}, shown once you reveal them
              </p>
            )}
            {revealed &&
              score.evidence_ids.map((id) => {
                const q = quotes.get(id)
                return q ? (
                  <blockquote key={id} className="flex gap-2 border-l-2 border-ring/40 pl-3 text-sm">
                    <Quote className="mt-0.5 size-3.5 shrink-0 text-accent-foreground" aria-hidden />
                    <span>
                      {q.quote} <span className="text-xs text-muted-foreground">({q.source})</span>
                    </span>
                  </blockquote>
                ) : null
              })}
          </>
        ) : (
          <p className="flex items-center gap-1.5 text-sm text-muted-foreground">
            <TriangleAlert className="size-3.5" aria-hidden />
            {c.skill || c.experience ? 'Not scored.' : "Not scored: it names no skill or experience, which the baseline scorer needs."}
          </p>
        )}
      </div>
    </li>
  )
}

const CHECK: Record<HardFilterCheck['outcome'], { icon: LucideIcon; text: string; iconClass: string; textClass: string }> = {
  pass: { icon: Check, text: 'Meets it', iconClass: 'text-chart-4', textClass: 'text-muted-foreground' },
  fail: { icon: X, text: "Doesn't meet it", iconClass: 'text-destructive', textClass: 'text-destructive' },
  unknown: { icon: CircleHelp, text: "Their profile doesn't say", iconClass: 'text-muted-foreground', textClass: 'text-muted-foreground' },
}

/** The job's requirements, checked for one candidate. */
export function FilterChecks({ checks }: { checks: HardFilterCheck[] }) {
  if (!checks.length) return <p className="text-sm text-muted-foreground">The job sets no requirements.</p>
  return (
    <ul className="space-y-2.5" aria-label="Requirements">
      {checks.map((f) => {
        const look = CHECK[f.outcome]
        return (
          <li key={f.name} className="flex items-start gap-2.5 text-sm">
            <look.icon className={cn('mt-0.5 size-4 shrink-0', look.iconClass)} aria-hidden />
            <span>
              <span className="font-medium">{FILTERS[f.name]}</span>
              <span className={cn('ml-1.5 text-xs', look.textClass)}>· {look.text}</span>
              <span className="block text-muted-foreground">{f.reason}</span>
            </span>
          </li>
        )
      })}
    </ul>
  )
}

/** How to reach a revealed candidate. */
export function ContactLines({ contact }: { contact: Contact }) {
  return (
    <ul className="space-y-1.5 text-sm" aria-label="Contact details">
      {contact.email && (
        <li>
          <a href={`mailto:${contact.email}`} className="inline-flex items-center gap-2 break-all text-accent-foreground hover:underline">
            <Mail className="size-4 shrink-0" aria-hidden />
            {contact.email}
          </a>
        </li>
      )}
      {contact.phone && (
        <li className="inline-flex items-center gap-2">
          <Phone className="size-4 shrink-0 text-muted-foreground" aria-hidden />
          {contact.phone}
        </li>
      )}
      {!contact.email && !contact.phone && <li className="text-muted-foreground">They gave no email or phone number. Message them here.</li>}
    </ul>
  )
}

/** What a candidate sent when they applied: their letter and files. */
export function ApplicationView({ letter, files, fileUrl }: { letter: string; files: ApplicationFile[]; fileUrl: (id: number) => string }) {
  return (
    <div className="space-y-3">
      {letter ? <p className="text-sm whitespace-pre-wrap">{letter}</p> : <p className="text-sm text-muted-foreground">They wrote no letter.</p>}
      {files.length > 0 && (
        <ul className="flex flex-wrap gap-2" aria-label="Files">
          {files.map((f) => (
            <li key={f.id}>
              <Button variant="outline" size="sm" asChild>
                <a href={fileUrl(f.id)} download={f.name}>
                  <Download aria-hidden /> {f.name} <span className="text-xs text-muted-foreground">{fileSize(f.size)}</span>
                </a>
              </Button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

/** A candidate's roles, newest first: what, where and when; what they did once revealed. */
export function RoleList({ experiences }: { experiences: AnonymousExperience[] }) {
  if (!experiences.length) return <p className="text-sm text-muted-foreground">No roles in their profile.</p>
  return (
    <ul className="space-y-4" aria-label="Roles">
      {experiences.map((x, i) => {
        const look = EXPERIENCE_KINDS[x.kind]
        return (
          <li key={i} className="flex gap-3">
            <KindTile icon={look.icon} tone={look.tone} small />
            <div className="min-w-0 space-y-0.5">
              <div className="text-sm font-medium">{x.title}</div>
              <div className="text-xs text-muted-foreground">
                {[x.organisation, period(x.start, x.end), look.label].filter(Boolean).join(' · ')}
              </div>
              {x.summary && <p className="text-sm text-muted-foreground">{x.summary}</p>}
              {x.track_record && x.track_record.length > 0 && <p className="text-xs text-muted-foreground">Counts as: {x.track_record.join(', ')}</p>}
            </div>
          </li>
        )
      })}
    </ul>
  )
}

/** A job's ad as candidates read it, folded to its start until opened. */
export function AdPanel({ ad, title }: { ad: string; title: string }) {
  const [open, setOpen] = useState(false)
  return (
    <div className="space-y-3 rounded-xl border bg-card p-5">
      <div>
        <h2 className="font-heading text-lg font-semibold">{title}</h2>
        <p className="text-sm text-muted-foreground">The ad as candidates read it</p>
      </div>
      <div className={cn('relative', !open && 'max-h-56 overflow-hidden')}>
        <AdText text={ad} title={title} />
        {!open && <div aria-hidden className="absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-card to-transparent" />}
      </div>
      <Button variant="ghost" size="sm" className="-ml-2.5" aria-expanded={open} onClick={() => setOpen(!open)}>
        <ChevronDown className={cn('transition-transform', open && 'rotate-180')} aria-hidden /> {open ? 'Show less' : 'Show the whole ad'}
      </Button>
    </div>
  )
}

/**
 * A candidate a search found, who let employers find them: anonymous until
 * revealed, with their levels in the rubric's skills and, for a ranked search, their
 * place and score. What the reveal opens (contact details, messages) goes below.
 */
export function FoundCard({
  avatar: n,
  name,
  alias,
  headline,
  rank,
  total,
  skills,
  categories,
  status,
  action,
  children,
}: {
  avatar: number
  /** Their name once revealed, else their alias. */
  name: string
  /** Their alias, shown beside their name once revealed. */
  alias?: string
  headline: string
  rank: number | null
  total: number | null
  skills: SkillLevels[]
  categories: Partial<Record<string, SkillCategory>>
  /** Where things stand, such as "Invited". */
  status?: ReactNode
  action?: ReactNode
  children?: ReactNode
}) {
  return (
    <li className="overflow-hidden rounded-xl border bg-card" aria-label={name}>
      <div className="flex flex-wrap items-start gap-3 p-4">
        <AliasAvatar avatar={n} />
        <div className="min-w-0 flex-1 space-y-1.5">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            {rank !== null && <span className="font-mono text-sm text-muted-foreground tabular-nums">#{rank}</span>}
            <span className="font-medium">{name}</span>
            {alias && alias !== name && <span className="text-sm text-muted-foreground">{alias}</span>}
            {status}
          </div>
          <p className="text-sm text-muted-foreground">{headline}</p>
          {skills.some((s) => s.own_level || s.estimated_level) && (
            <ul className="flex flex-wrap gap-x-3 gap-y-1.5" aria-label={`Levels of ${name} in the rubric's skills`}>
              {skills
                .filter((s) => s.own_level || s.estimated_level)
                .map((s) => (
                  <li key={s.skill} className="inline-flex items-center gap-1">
                    <SkillChip name={s.skill} category={categories[s.skill] ?? null} />
                    <LevelMeter size="compact" self={s.own_level} estimated={s.estimated_level ?? undefined} label={s.skill} who="Own" />
                  </li>
                ))}
            </ul>
          )}
          {total !== null && <ScoreMeter value={total} label={`${name}: score`} small className="max-w-64" />}
        </div>
        {action && <div className="shrink-0">{action}</div>}
      </div>
      {children && <div className="space-y-4 border-t bg-muted/20 p-4">{children}</div>}
    </li>
  )
}

/**
 * A question about a revealed candidate and the answer a model gave from their
 * material, with the quotes it rests on, or that their material doesn't say.
 */
export function AskTurn({ question, answer, answered, evidence }: { question: string; answer: string; answered: boolean; evidence: CitedQuote[] }) {
  return (
    <li className="space-y-2">
      <p className="text-sm font-medium">{question}</p>
      <div className="space-y-2 rounded-xl rounded-tl-sm bg-secondary px-4 py-3 text-sm">
        <p className={cn(!answered && 'text-muted-foreground')}>{answered ? answer : `Their material doesn't say. ${answer}`}</p>
        {evidence.length > 0 && (
          <ul className="space-y-1.5" aria-label="Quotes it rests on">
            {evidence.map((q) => (
              <li key={q.id} className="flex gap-2 border-l-2 border-ring/40 pl-3">
                <Quote className="mt-0.5 size-3.5 shrink-0 text-accent-foreground" aria-hidden />
                <span>
                  {q.quote} <span className="text-xs text-muted-foreground">({q.source})</span>
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </li>
  )
}

/** One of the employer's jobs as a card: its title, where it stands, and how far its candidates got. */
export function JobCard({
  title,
  status,
  counts,
  to,
  detail,
  note,
}: {
  title: string
  status: JobStatus
  counts?: ListingCounts | null
  to: string
  /** A line under the title, such as the company and vacancies. */
  detail?: string
  /** Something new, such as candidates to rank. */
  note?: string
}) {
  return (
    <li className="relative space-y-3 rounded-xl border bg-card p-4 transition-colors hover:border-ring/60">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <Link
            to={to}
            className="font-heading font-semibold leading-snug outline-none after:absolute after:inset-0 after:rounded-xl hover:underline focus-visible:after:ring-3 focus-visible:after:ring-ring/50"
          >
            {title}
          </Link>
          {detail && <p className="text-xs text-muted-foreground">{detail}</p>}
        </div>
        <JobStatusPill status={status} />
      </div>
      {counts && <Pipeline counts={counts} compact />}
      {note && (
        <p className="flex items-center gap-1.5 text-xs font-medium text-accent-foreground">
          <span aria-hidden className="size-1.5 rounded-full bg-ring" /> {note}
        </p>
      )}
    </li>
  )
}
