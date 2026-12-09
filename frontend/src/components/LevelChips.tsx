import { type KeyboardEvent, type ReactNode, useState } from 'react'
import { Select as SelectPrimitive } from 'radix-ui'
import { CheckIcon, ChevronDownIcon } from 'lucide-react'

import { Select, SelectContent } from '@/components/ui/select'
import { LEVELS } from '@/lib/format'
import type { SkillLevel } from '@/lib/types'
import { cn } from '@/lib/utils'

// Every skill level in the app is shown the same way: a pill with five dots and the
// level's number and name, such as "●●●●○ 4 Advanced". `LevelChip` shows one;
// `LevelPicker` and `LevelDots` show one that can be changed.

/**
 * A level as a pill: dots and "4 Advanced", its meaning as a tooltip. Without a
 * level it shows `none` (such as "Not rated") with empty dots, or nothing.
 */
export function LevelChip({
  level,
  none,
  className,
}: {
  level: SkillLevel | null
  /** What to show without a level; nothing is shown if not given. */
  none?: string
  className?: string
}) {
  const l = LEVELS.find((x) => x.value === level)
  if (!l && none === undefined) return null
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs font-medium whitespace-nowrap',
        l ? 'border-primary/20 bg-accent text-accent-foreground' : 'border-border text-muted-foreground',
        className,
      )}
      title={l?.meaning}
    >
      <span className="flex gap-0.5" aria-hidden>
        {LEVELS.map((x) => (
          <span
            key={x.value}
            className={cn('size-1.5 rounded-full', l && x.value <= l.value ? 'bg-primary' : 'bg-primary/20')}
          />
        ))}
      </span>
      {l ? `${l.value} ${l.name}` : none}
    </span>
  )
}

/**
 * A level as just its number in a circle, for dense tables where many pills don't
 * fit (the shortlist's compare table). Its name and meaning are the tooltip.
 * Without a level it shows a dash in an empty circle. An `inferred` level, worked
 * out from related skills, has a dashed outline instead of the solid fill.
 */
export function LevelBadge({
  level,
  inferred,
  note,
  className,
}: {
  level: SkillLevel | null
  inferred?: boolean
  /** Extra text for the hover title, such as the skills a level was inferred from. */
  note?: string
  className?: string
}) {
  const l = LEVELS.find((x) => x.value === level)
  return (
    <span
      className={cn(
        'inline-flex size-6 shrink-0 items-center justify-center rounded-full text-xs font-semibold tabular-nums',
        !l && 'border border-border text-muted-foreground',
        l && (inferred ? 'border border-dashed border-primary text-primary' : 'bg-primary text-primary-foreground'),
        className,
      )}
      title={l ? `${l.value} ${l.name}: ${l.meaning}${note ? ` (${note})` : ''}` : 'None'}
    >
      {l ? l.value : '–'}
    </span>
  )
}

const NONE = 'none'

interface PickerProps {
  /** The level chosen, or null for none. */
  value: SkillLevel | null
  onChange: (level: SkillLevel | null) => void
  /** What is rated, for screen readers, such as "Your level in python". */
  label: string
  /** What no level means here, such as "Not rated" or "No minimum". */
  none?: string
  disabled?: boolean
  /** Mark the pill as changed and not saved yet. */
  changed?: boolean
}

/**
 * A level that can be changed: the same pill as `LevelChip`, which opens the list
 * of levels with their meanings. The arrow keys and Enter work as in any select.
 */
export function LevelPicker({ value, onChange, label, none = 'No level', disabled, changed }: PickerProps) {
  return (
    <Select
      value={value === null ? NONE : String(value)}
      onValueChange={(v) => onChange(v === NONE ? null : (Number(v) as SkillLevel))}
      disabled={disabled}
    >
      <SelectPrimitive.Trigger
        aria-label={label}
        title={changed ? 'Changed, not saved yet' : undefined}
        data-changed={changed || undefined}
        className={cn(
          'inline-flex items-center gap-0.5 rounded-full outline-none focus-visible:ring-3 focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50',
          'hover:[&>span:first-child]:border-primary/50',
          changed && 'ring-2 ring-amber-500/70 ring-offset-1 ring-offset-background',
        )}
      >
        <SelectPrimitive.Value>
          <LevelChip level={value} none={none} />
        </SelectPrimitive.Value>
        <ChevronDownIcon className="size-3.5 text-muted-foreground" aria-hidden />
      </SelectPrimitive.Trigger>
      <SelectContent position="popper" align="start">
        <Option value={NONE} meaning="">
          <LevelChip level={null} none={none} />
        </Option>
        {LEVELS.map((l) => (
          <Option key={l.value} value={String(l.value)} meaning={l.meaning}>
            <LevelChip level={l.value} />
          </Option>
        ))}
      </SelectContent>
    </Select>
  )
}

/**
 * A level that can be changed in one click, for long lists: the pill of `LevelChip`
 * with dots that are radio buttons. Clicking dot n sets level n, and clicking the
 * level already set clears it. The arrow keys move between the dots, Enter or Space
 * chooses. The label names the dot under the pointer or in focus.
 */
export function LevelDots({
  value,
  onChange,
  label,
  none = 'No level',
  disabled,
}: Omit<PickerProps, 'changed'>) {
  const [preview, setPreview] = useState<SkillLevel | null>(null)
  const shown = LEVELS.find((l) => l.value === (preview ?? value))

  function move(e: KeyboardEvent<HTMLDivElement>) {
    const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key]
    if (!step) return
    e.preventDefault()
    const dots = [...e.currentTarget.querySelectorAll('button')]
    const at = dots.indexOf(e.target as HTMLButtonElement)
    dots[(at + step + dots.length) % dots.length].focus()
  }

  return (
    <div
      role="radiogroup"
      aria-label={label}
      aria-disabled={disabled || undefined}
      onKeyDown={move}
      className={cn(
        'inline-flex items-center gap-2 rounded-full border px-2 py-0.5 text-xs font-medium whitespace-nowrap',
        value ? 'border-primary/20 bg-accent text-accent-foreground' : 'border-border text-muted-foreground',
        disabled && 'opacity-50',
      )}
    >
      <span className="flex gap-1">
        {LEVELS.map((l) => (
          <button
            key={l.value}
            type="button"
            role="radio"
            aria-checked={l.value === value}
            aria-label={`${l.value} ${l.name}`}
            title={l.meaning}
            tabIndex={l.value === (value ?? LEVELS[0].value) ? 0 : -1}
            disabled={disabled}
            onClick={() => {
              setPreview(null)
              onChange(l.value === value ? null : l.value)
            }}
            onMouseEnter={() => setPreview(l.value)}
            onMouseLeave={() => setPreview(null)}
            onFocus={() => setPreview(l.value)}
            onBlur={() => setPreview(null)}
            // The pseudo-element makes the dot easier to hit than it looks.
            className={cn(
              'relative size-3.5 cursor-pointer rounded-full outline-none after:absolute after:-inset-x-0.5 after:-inset-y-1.5 focus-visible:ring-3 focus-visible:ring-ring/50 disabled:cursor-not-allowed',
              value !== null && l.value <= value ? 'bg-primary' : 'bg-primary/20',
            )}
          />
        ))}
      </span>
      {/* Wide enough for every name, so the rows line up and nothing jumps on hover. */}
      <span className="w-20">{shown ? `${shown.value} ${shown.name}` : none}</span>
    </div>
  )
}

/** One level in the list: its pill, then what it means. */
function Option({ value, meaning, children }: { value: string; meaning: string; children: ReactNode }) {
  return (
    <SelectPrimitive.Item
      value={value}
      className="relative flex w-full cursor-default flex-col items-start gap-0.5 rounded-md py-1.5 pr-8 pl-1.5 text-sm outline-hidden select-none focus:bg-accent data-disabled:pointer-events-none data-disabled:opacity-50"
    >
      <span className="pointer-events-none absolute top-2 right-2 flex size-4 items-center justify-center">
        <SelectPrimitive.ItemIndicator>
          <CheckIcon className="size-4" />
        </SelectPrimitive.ItemIndicator>
      </span>
      <SelectPrimitive.ItemText>{children}</SelectPrimitive.ItemText>
      {meaning && <span className="max-w-64 pl-1 text-xs text-muted-foreground">{meaning}</span>}
    </SelectPrimitive.Item>
  )
}
