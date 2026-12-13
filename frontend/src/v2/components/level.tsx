import { Check, ChevronDown, Info } from 'lucide-react'
import { Popover } from 'radix-ui'
import { useState, type KeyboardEvent, type ReactNode } from 'react'

import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { LEVELS } from '@/lib/format'
import { cn } from '@/lib/utils'

/*
 * Skill levels, 1 to 5, on the shared scale (LEVELS: Aware, Basic, Working,
 * Advanced, Expert). Three sizes show the same thing:
 *
 * - default: five bars and the level's name, for lists of skills with room;
 * - compact: small rising bars and the number, for tight places such as tables;
 * - mini: the number in a ring, to set several side by side.
 *
 * Filled: what the candidate says. The evidence level (`estimated`) can be marked
 * too: an outlined bar (default), a dot under its bar (compact) or a dot outside the
 * ring (mini). It is for employers' views only: never pass `estimated` on a
 * candidate's page, since skill estimates are hidden from candidates
 * (docs/decisions.md).
 *
 * Read-only meters sit bare on the page. Changeable ones (with onChange) sit in a
 * field, like any input: a border, and a chevron where they open into a list.
 * Hovering or focusing either kind explains the levels.
 */

export type Level = 1 | 2 | 3 | 4 | 5
export type LevelSize = 'default' | 'compact' | 'mini'

/** 0 stands for a skill not rated yet. */
const UNRATED = { value: 0, name: 'Not rated', meaning: 'Not rated yet: pick the level that fits.' }
const level = (n: number) => LEVELS.find((l) => l.value === n) ?? UNRATED

/** "4 Advanced" */
const levelLabel = (n: number) => (n ? `${n} ${level(n).name}` : UNRATED.name)

/** The look of a changeable meter: a field, like an input. */
const FIELD =
  'border border-input bg-card shadow-xs outline-none transition-colors hover:border-ring group-focus-visible:ring-3 group-focus-visible:ring-ring/50 group-data-[state=open]:border-ring'

function Explain({
  self,
  estimated,
  preview,
  editable,
  who = 'You',
}: {
  self: number
  estimated?: number
  preview?: number
  editable?: boolean
  who?: string
}) {
  const shown = preview ?? self
  return (
    <div className="max-w-64 space-y-1">
      <div>
        <span className="font-semibold">{preview ? 'Set to ' : `${who}: `}{levelLabel(shown)}</span>
        <span className="block opacity-80">{level(shown).meaning}</span>
      </div>
      {estimated && !preview && (
        <div>
          <span className="font-semibold">Evidence: {levelLabel(estimated)}</span>
          <span className="block opacity-80">{level(estimated).meaning}</span>
        </div>
      )}
      {editable && !preview && <div className="opacity-80">Click to change</div>}
    </div>
  )
}

/** The scale itself: every level with its meaning. */
export function LevelScale({ current, estimated, onPick }: { current?: number; estimated?: number; onPick?: (l: Level) => void }) {
  return (
    <ul className="space-y-0.5" role={onPick ? 'listbox' : undefined} aria-label="Levels">
      {LEVELS.map((l) => {
        const here = l.value === current
        const row = (
          <>
            <Bars value={l.value} size="compact" />
            <span className="flex-1">
              <span className="block font-medium">{levelLabel(l.value)}</span>
              <span className="block text-xs text-muted-foreground">{l.meaning}</span>
            </span>
            {l.value === estimated && <span className="text-xs text-muted-foreground">evidence</span>}
            {here && <Check className="size-4 text-accent-foreground" aria-hidden />}
          </>
        )
        return (
          <li key={l.value}>
            {onPick ? (
              <button
                type="button"
                role="option"
                aria-selected={here}
                onClick={() => onPick(l.value as Level)}
                className={cn(
                  'flex w-full items-center gap-3 rounded-md px-2 py-1.5 text-left text-sm outline-none hover:bg-muted focus-visible:bg-muted',
                  here && 'bg-accent/60',
                )}
              >
                {row}
              </button>
            ) : (
              <div className="flex items-center gap-3 px-2 py-1.5 text-sm">{row}</div>
            )}
          </li>
        )
      })}
    </ul>
  )
}

/** An (i) button that opens the scale, for next to a heading. */
export function LevelHelp() {
  return (
    <Popover.Root>
      <Popover.Trigger
        className="inline-flex size-6 items-center justify-center rounded-full text-muted-foreground outline-none hover:bg-muted hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50"
        aria-label="What the levels mean"
      >
        <Info className="size-4" aria-hidden />
      </Popover.Trigger>
      <PopoverBody>
        <div className="px-2 pt-1 pb-2 text-xs text-muted-foreground">
          Levels in a box can be changed.
        </div>
        <LevelScale />
      </PopoverBody>
    </Popover.Root>
  )
}

function PopoverBody({ children }: { children: ReactNode }) {
  return (
    <Popover.Portal>
      <Popover.Content
        align="start"
        sideOffset={6}
        className="z-50 w-80 rounded-xl border bg-popover p-1.5 text-popover-foreground shadow-lg data-open:animate-in data-open:fade-in-0 data-open:zoom-in-95"
      >
        {children}
      </Popover.Content>
    </Popover.Portal>
  )
}

/** The bars, default or compact. Purely visual unless onPick makes each bar a radio. */
function Bars({
  value,
  estimated,
  size,
  hover,
  onPick,
  onHover,
}: {
  value: number
  estimated?: number
  size: 'default' | 'compact'
  hover?: number
  onPick?: (l: Level) => void
  onHover?: (l: number | undefined) => void
}) {
  const shown = hover ?? value
  const compact = size === 'compact'
  return (
    <span className={cn('inline-flex shrink-0', compact ? 'items-end gap-0.5' : 'items-center gap-1.5')} aria-hidden={!onPick}>
      {[1, 2, 3, 4, 5].map((n) => {
        const fill = n <= shown ? (hover ? 'bg-ring/60' : 'bg-ring') : 'bg-muted-foreground/20'
        if (compact) {
          // Rising bars, with a dot under the one the evidence supports.
          return (
            <span key={n} className="flex flex-col items-center gap-[2px]">
              <span className={cn('block w-[3px] rounded-full', fill)} style={{ height: `${4 + n * 2}px` }} />
              <span className={cn('block size-[3px] rounded-full', estimated === n ? 'bg-foreground/70' : 'bg-transparent')} />
            </span>
          )
        }
        const bar = cn(
          'block h-2 w-5 rounded-full transition-colors',
          fill,
          estimated === n && !hover && 'outline-2 outline-offset-1 outline-foreground/70',
        )
        if (!onPick) return <span key={n} className={bar} />
        return (
          // A taller invisible hit area around each thin bar.
          <button
            key={n}
            type="button"
            role="radio"
            aria-checked={n === value}
            aria-label={levelLabel(n)}
            tabIndex={n === value ? 0 : -1}
            onClick={() => onPick(n as Level)}
            onMouseEnter={() => onHover?.(n)}
            onMouseLeave={() => onHover?.(undefined)}
            className="-my-2 py-2 outline-none focus-visible:[&>span]:ring-3 focus-visible:[&>span]:ring-ring/50"
          >
            <span className={bar} />
          </button>
        )
      })}
    </span>
  )
}

/** The number in a ring that fills a fifth per level, with a dot at the evidence level. */
function Ring({ value, estimated }: { value: number; estimated?: number }) {
  const r = 7.5
  const c = 2 * Math.PI * r
  // The evidence dot sits just outside the ring, where the ring would end at that
  // level (counting from the top), so it never hides in the filled arc.
  const angle = estimated ? ((estimated / 5) * 360 - 90) * (Math.PI / 180) : 0
  const out = 10.6
  return (
    <svg viewBox="0 0 24 24" className="size-6 shrink-0" aria-hidden>
      <circle cx="12" cy="12" r={r} fill="none" strokeWidth="2.2" className="stroke-muted-foreground/20" />
      <circle
        cx="12"
        cy="12"
        r={r}
        fill="none"
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeDasharray={`${(value / 5) * c} ${c}`}
        transform="rotate(-90 12 12)"
        className="stroke-ring"
      />
      {estimated && <circle cx={12 + out * Math.cos(angle)} cy={12 + out * Math.sin(angle)} r="1.4" className="fill-foreground/70" />}
      <text x="12" y="12" textAnchor="middle" dominantBaseline="central" className="fill-foreground font-mono text-[9px] font-semibold">
        {value || '–'}
      </text>
    </svg>
  )
}

/**
 * A skill level. Read-only unless onChange is given.
 *
 * `label` names the skill for screen readers ("Python level").
 */
export function LevelMeter({
  self: given,
  estimated,
  size = 'default',
  onChange,
  label,
  showName = size === 'default',
  who,
}: {
  /** Null (or 0) for a skill not rated yet. */
  self: Level | number | null
  estimated?: Level | number
  size?: LevelSize
  onChange?: (level: Level) => void
  label?: string
  /** Show "4 Advanced" next to the bars (default size) or the number (compact). */
  showName?: boolean
  /** Whose level it is, in the explanation: "You" by default, "Own" on an employer's page. */
  who?: string
}) {
  const [hover, setHover] = useState<number>()
  const self = given ?? 0
  const name = label ? `${label} level` : 'Level'
  const described = `${name}: ${levelLabel(self)}${estimated ? `, evidence ${levelLabel(estimated)}` : ''}`

  if (size !== 'default') {
    const mini = size === 'mini'
    const face = mini ? (
      <Ring value={self} estimated={estimated} />
    ) : (
      <>
        <Bars value={self} estimated={estimated} size="compact" />
        <span className="font-mono text-xs tabular-nums">{showName ? levelLabel(self) : self || '–'}</span>
      </>
    )
    const shape = mini ? 'inline-flex rounded-full' : 'inline-flex h-7 items-center gap-1.5 rounded-md px-1.5'
    if (!onChange) {
      return (
        <Tooltip>
          <TooltipTrigger asChild>
            <span tabIndex={0} aria-label={described} className={cn(shape, 'outline-none focus-visible:ring-3 focus-visible:ring-ring/50')}>
              {face}
            </span>
          </TooltipTrigger>
          <TooltipContent><Explain self={self} estimated={estimated} who={who} /></TooltipContent>
        </Tooltip>
      )
    }
    return (
      <LevelPicker self={self} estimated={estimated} who={who} onChange={onChange} label={`${described}. Change`}>
        <span className={cn(shape, FIELD, mini ? 'p-0.5' : 'pr-1')}>
          {face}
          {!mini && <ChevronDown className="size-3.5 text-muted-foreground" aria-hidden />}
        </span>
      </LevelPicker>
    )
  }

  const text = showName && (
    <span className={cn('w-24 text-right text-sm whitespace-nowrap', hover ? 'text-muted-foreground' : 'font-medium')}>{levelLabel(hover ?? self)}</span>
  )

  if (!onChange) {
    return (
      <Tooltip>
        <TooltipTrigger asChild>
          <span
            tabIndex={0}
            className="inline-flex items-center gap-3 rounded-md outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
            aria-label={described}
          >
            <Bars value={self} estimated={estimated} size="default" />
            {text}
          </span>
        </TooltipTrigger>
        <TooltipContent><Explain self={self} estimated={estimated} who={who} /></TooltipContent>
      </Tooltip>
    )
  }

  // Arrow keys move between levels, as in any radio group.
  const onKeyDown = (e: KeyboardEvent) => {
    const step = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }[e.key]
    if (!step) return
    e.preventDefault()
    const next = Math.min(5, Math.max(1, self + step)) as Level
    onChange(next)
    const group = e.currentTarget as HTMLElement
    requestAnimationFrame(() => group.querySelector<HTMLElement>('[aria-checked="true"]')?.focus())
  }

  return (
    <Tooltip open={hover !== undefined}>
      <TooltipTrigger asChild>
        <span
          role="radiogroup"
          aria-label={name}
          onKeyDown={onKeyDown}
          className={cn('inline-flex h-9 items-center gap-2 rounded-full pr-4 pl-3.5 focus-within:border-ring', FIELD)}
        >
          <Bars value={self} estimated={estimated} size="default" hover={hover} onPick={onChange} onHover={setHover} />
          {text}
        </span>
      </TooltipTrigger>
      <TooltipContent>{hover !== undefined && <Explain self={self} preview={hover} />}</TooltipContent>
    </Tooltip>
  )
}

/** A compact or mini meter that opens into the list of levels to pick one. */
function LevelPicker({
  self,
  estimated,
  who,
  onChange,
  label,
  children,
}: {
  self: number
  estimated?: number
  who?: string
  onChange: (l: Level) => void
  label: string
  children: ReactNode
}) {
  const [open, setOpen] = useState(false)
  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <Tooltip>
        <TooltipTrigger asChild>
          <Popover.Trigger className="group inline-flex rounded-md outline-none" aria-label={label}>
            {children}
          </Popover.Trigger>
        </TooltipTrigger>
        {!open && <TooltipContent><Explain self={self} estimated={estimated} who={who} editable /></TooltipContent>}
      </Tooltip>
      <PopoverBody>
        <LevelScale
          current={self}
          estimated={estimated}
          onPick={(l) => {
            onChange(l)
            setOpen(false)
          }}
        />
      </PopoverBody>
    </Popover.Root>
  )
}
