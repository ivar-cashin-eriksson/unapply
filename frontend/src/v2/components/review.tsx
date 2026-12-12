import { Check, ChevronRight, FileText, Plus, type LucideIcon } from 'lucide-react'
import { useId, type ReactNode } from 'react'

import { Button } from '@/components/ui/button'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { cn } from '@/lib/utils'
import { SKILL_CATEGORIES, TONE, categoryTone, type CategoryKey, type Quote, type Tone } from '@/v2/components/kinds'
import type { SkillCategory } from '@/lib/types'

/*
 * Pieces of the profile review: rows that fold open, their status pills, section
 * headings and the skills' category bar. Everything takes theme colours only.
 */

export type Status = 'strong' | 'some' | 'self' | 'thin' | 'added' | 'checked' | 'done' | 'todo'

const STATUS: Record<Status, { label: string; tip?: string; className: string; check?: boolean }> = {
  strong: {
    label: 'Well supported',
    tip: 'Two or more quotes from your material mention this skill. It says nothing about your level.',
    className: 'bg-accent text-accent-foreground',
  },
  some: {
    label: 'Some support',
    tip: 'One quote from your material mentions this skill. It says nothing about your level.',
    className: 'bg-secondary text-secondary-foreground',
  },
  self: {
    label: 'Your word only',
    tip: 'Nothing in your material mentions this skill yet.',
    className: 'border text-muted-foreground',
  },
  thin: {
    label: 'Little evidence',
    tip: 'One quote or none from your material describes this. Worth a careful look.',
    className: 'bg-secondary text-secondary-foreground',
  },
  added: {
    label: 'Added by you',
    tip: 'Not from your material, so it rests on your word.',
    className: 'border border-dashed text-muted-foreground',
  },
  checked: { label: 'Checked', className: 'bg-accent text-accent-foreground', check: true },
  done: { label: 'Done', className: 'bg-accent text-accent-foreground', check: true },
  todo: { label: 'to rate', className: 'border border-dashed border-ring/70 text-accent-foreground' },
}

/**
 * A small status pill. The support pills count quotes from the material and say
 * nothing about a level (docs/decisions.md); hovering or focusing one explains it.
 */
export function StatusPill({ status, count }: { status: Status; count?: number }) {
  const { label, tip, className, check } = STATUS[status]
  const pill = (
    <span
      tabIndex={tip ? 0 : undefined}
      className={cn(
        'relative z-10 inline-flex h-5 shrink-0 items-center gap-1 rounded-full px-2 text-xs font-medium whitespace-nowrap outline-none',
        tip && 'cursor-help focus-visible:ring-3 focus-visible:ring-ring/50',
        className,
      )}
    >
      {check && <Check className="size-3" aria-hidden />}
      {count !== undefined && <span className="font-mono tabular-nums">{count}</span>}
      {label}
    </span>
  )
  if (!tip) return pill
  return (
    <Tooltip>
      <TooltipTrigger asChild>{pill}</TooltipTrigger>
      <TooltipContent className="max-w-64">
        <span>
          <span className="font-semibold">{label}:</span> {tip.charAt(0).toLowerCase() + tip.slice(1)}
        </span>
      </TooltipContent>
    </Tooltip>
  )
}

/** A rounded square with an icon in a tone, marking what kind of thing a row is. */
export function KindTile({ icon: Icon, tone, small }: { icon?: LucideIcon; tone: Tone; small?: boolean }) {
  return (
    <span
      aria-hidden
      className={cn(
        'inline-flex shrink-0 items-center justify-center rounded-[10px]',
        small ? 'size-7' : 'size-[34px]',
        TONE[tone].tile,
      )}
    >
      {Icon ? <Icon className={small ? 'size-3.5' : 'size-[17px]'} /> : <span className={cn('size-2.5 rounded-full', TONE[tone].dot)} />}
    </span>
  )
}

/** A skill category's dot, in its colour. */
export function CategoryDot({ category, className }: { category: SkillCategory | null | undefined; className?: string }) {
  return <span aria-hidden className={cn('inline-block size-2.5 shrink-0 rounded-full', TONE[categoryTone(category)].dot, className)} />
}

/**
 * One item of a list that folds open: a tile, a title, a line under it, then
 * whatever else is on the row (counts, a status pill). The whole row opens it.
 */
export function FoldRow({
  id,
  tile,
  title,
  subtitle,
  meta,
  status,
  open,
  onToggle,
  children,
}: {
  id?: string
  tile: ReactNode
  title: ReactNode
  subtitle?: ReactNode
  meta?: ReactNode
  status?: ReactNode
  open: boolean
  onToggle: () => void
  children?: ReactNode
}) {
  return (
    <li id={id} className="scroll-mt-24 border-t">
      <div className="relative flex items-center gap-3 py-3">
        <button
          type="button"
          aria-expanded={open}
          onClick={onToggle}
          className="flex min-w-0 flex-1 items-center gap-3 text-left outline-none after:absolute after:inset-0 after:rounded-lg focus-visible:after:ring-3 focus-visible:after:ring-ring/50"
        >
          {tile}
          <span className="min-w-0 flex-1">
            <span className="block font-heading text-[15px] font-semibold">{title}</span>
            {subtitle && <span className="block truncate text-sm text-muted-foreground">{subtitle}</span>}
          </span>
        </button>
        {meta && <span className="shrink-0 text-sm whitespace-nowrap text-muted-foreground">{meta}</span>}
        {status}
        <ChevronRight
          aria-hidden
          // Turned, it would sit above the row's click area and swallow clicks.
          className={cn('pointer-events-none size-4 shrink-0 text-muted-foreground transition-transform', open && 'rotate-90')}
        />
      </div>
      {open && children && <div className="pb-4 sm:pl-[46px]">{children}</div>}
    </li>
  )
}

/** A removed item, struck through, that can be brought back. */
export function RemovedRow({ tile, title, onRestore, label = 'Restore' }: { tile?: ReactNode; title: string; onRestore: () => void; label?: string }) {
  return (
    <li className="flex items-center gap-3 border-t py-2.5 opacity-60">
      {tile}
      <span className="flex-1 line-through">{title}</span>
      <Button variant="ghost" size="sm" onClick={onRestore}>
        {label}
      </Button>
    </li>
  )
}

/** A section's heading: an icon, the title, a count, and "Open all / Fold all". */
export function SectionHead({
  icon: Icon,
  title,
  count,
  allOpen,
  onToggleAll,
  id,
}: {
  icon: LucideIcon
  title: string
  count: number
  allOpen?: boolean
  onToggleAll?: () => void
  id?: string
}) {
  return (
    <div className="mb-1 flex items-center gap-2.5">
      <Icon className="size-5 text-muted-foreground" aria-hidden />
      <h2 id={id} className="text-xl font-semibold">
        {title}
      </h2>
      <span className="font-mono text-sm text-muted-foreground tabular-nums">{count}</span>
      <span className="flex-1" />
      {onToggleAll && count > 0 && (
        <Button variant="ghost" size="sm" onClick={onToggleAll}>
          {allOpen ? 'Fold all' : 'Open all'}
        </Button>
      )}
    </div>
  )
}

/**
 * The one look of every "+ Add …" button: it opens a form. `inline` is the short
 * one that ends a row of chips, with the plus after the words.
 */
export function AddButton({ children, onClick, inline }: { children: ReactNode; onClick: () => void; inline?: boolean }) {
  if (inline) {
    return (
      <Button variant="ghost" size="xs" onClick={onClick} className="h-7 rounded-full text-muted-foreground hover:text-foreground">
        {children} <Plus aria-hidden />
      </Button>
    )
  }
  return (
    <Button variant="ghost" size="sm" onClick={onClick} className="-ml-2.5 text-muted-foreground hover:text-foreground">
      <Plus aria-hidden /> {children}
    </Button>
  )
}

/** Quotes from the material, as a thin indented list. */
export function QuoteList({ quotes }: { quotes: Quote[] }) {
  if (quotes.length === 0) return null
  return (
    <ul className="space-y-1 border-l-2 py-0.5 pl-3" aria-label="Quotes from your material">
      {quotes.map((q, i) => (
        <li key={i} className="flex gap-1.5 text-[13px] text-muted-foreground">
          <FileText className="mt-0.5 size-3.5 shrink-0" aria-hidden />
          <span>
            <i>"{q.quote}"</i> · {q.source}
          </span>
        </li>
      ))}
    </ul>
  )
}

/** A number with an icon, for the "At a glance" panel. */
export function GlanceTile({ icon: Icon, value, label, hint }: { icon: LucideIcon; value: ReactNode; label: string; hint?: string }) {
  return (
    <div className="flex items-center gap-2.5 rounded-xl border bg-background px-3.5 py-3">
      <Icon className="size-[18px] shrink-0 text-muted-foreground" aria-hidden />
      <div>
        <div className="font-heading text-xl leading-tight font-semibold tabular-nums">{value}</div>
        <div className="text-sm text-muted-foreground">{label}</div>
        {hint && <div className="text-sm text-accent-foreground">{hint}</div>}
      </div>
    </div>
  )
}

/**
 * How the skills split by category: a thin bar of coloured segments and a legend
 * with the counts. Clicking either picks the category.
 */
export function CategoryBar({ counts, onPick }: { counts: Partial<Record<CategoryKey, number>>; onPick?: (category: CategoryKey) => void }) {
  const shown = SKILL_CATEGORIES.filter((c) => (counts[c.key] ?? 0) > 0)
  return (
    <div>
      <div className="my-2.5 flex h-3.5 gap-0.5 overflow-hidden rounded-full">
        {shown.map((c) => (
          <button
            key={c.key}
            type="button"
            onClick={() => onPick?.(c.key)}
            aria-label={`Open ${c.label}, ${counts[c.key]} skills`}
            title={`${c.label}: ${counts[c.key]} skills`}
            style={{ flex: counts[c.key] }}
            className={cn('min-w-0 cursor-pointer outline-none focus-visible:opacity-70', TONE[c.tone].dot)}
          />
        ))}
      </div>
      <div className="flex flex-wrap gap-x-3.5 gap-y-1 text-[13px] text-muted-foreground">
        {shown.map((c) => (
          <button
            key={c.key}
            type="button"
            onClick={() => onPick?.(c.key)}
            className="inline-flex items-center gap-1.5 rounded py-0.5 outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50"
          >
            <span aria-hidden className={cn('size-2.5 rounded-full', TONE[c.tone].dot)} />
            {c.label} <span className="font-mono tabular-nums">{counts[c.key]}</span>
          </button>
        ))}
      </div>
    </div>
  )
}

/**
 * Pick a kind from tiles, each with its icon in its colour: what an added
 * experience, award or certification is.
 */
export function KindPicker<K extends string>({
  options,
  value,
  onChange,
  label = 'What kind',
}: {
  options: { value: K; label: string; icon: LucideIcon; tone: Tone }[]
  value: K
  onChange: (value: K) => void
  label?: string
}) {
  const name = useId()
  return (
    <div role="radiogroup" aria-label={label} className="flex flex-wrap gap-1.5">
      {options.map((o) => (
        <label
          key={o.value}
          className={cn(
            'inline-flex cursor-pointer items-center gap-2 rounded-[10px] border bg-card py-1.5 pr-3 pl-1.5 text-[13.5px] font-medium has-[:focus-visible]:ring-3 has-[:focus-visible]:ring-ring/50',
            value === o.value && 'border-ring bg-accent/40',
          )}
        >
          <input type="radio" name={name} value={o.value} checked={value === o.value} onChange={() => onChange(o.value)} className="sr-only" />
          <KindTile icon={o.icon} tone={o.tone} small />
          {o.label}
        </label>
      ))}
    </div>
  )
}

/** A labelled field in the review's small forms. */
export function Field({ label, children, className }: { label: string; children: ReactNode; className?: string }) {
  return (
    <label className={cn('grid gap-1 text-sm text-muted-foreground', className)}>
      {label}
      {children}
    </label>
  )
}

/** A skill as a pill: its category's dot and its name, with a level control or anything else after. */
export function SkillChip({ name, category, children }: { name: string; category: SkillCategory | null; children?: ReactNode }) {
  return (
    <span className={cn('inline-flex items-center gap-1.5 rounded-full border bg-card py-0.5 pl-2.5 text-[13px]', children ? 'pr-0.5' : 'pr-2.5')}>
      <CategoryDot category={category} />
      {name}
      {children}
    </span>
  )
}
