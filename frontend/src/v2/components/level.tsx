import { Check, Info } from 'lucide-react'
import { Popover } from 'radix-ui'
import { useState, type KeyboardEvent, type ReactNode } from 'react'

import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { LEVELS } from '@/lib/format'
import { cn } from '@/lib/utils'

/*
 * Skill levels, 1 to 5, on the shared scale (LEVELS: Aware, Basic, Working,
 * Advanced, Expert). Two sizes show the same thing:
 *
 * - default: five bars and the level's name, for lists of skills with room;
 * - compact: small rising bars and the number, for tight places such as tables.
 *
 * Filled bars are what the candidate says. An outlined bar is what the evidence
 * supports (default size only; the compact one names it in its tooltip or list). Hovering or focusing explains the levels. With onChange, the meter can
 * be changed: by clicking a bar (default), or by opening it into the list of levels
 * with their meanings (compact).
 */

export type Level = 1 | 2 | 3 | 4 | 5

const level = (n: number) => LEVELS.find((l) => l.value === n)!

/** "4 Advanced" */
const levelLabel = (n: number) => `${n} ${level(n).name}`

function Explain({ self, estimated, preview }: { self: number; estimated?: number; preview?: number }) {
  const shown = preview ?? self
  return (
    <div className="max-w-64 space-y-1">
      <div>
        <span className="font-semibold">{preview ? 'Set to ' : 'You: '}{levelLabel(shown)}</span>
        <span className="block opacity-80">{level(shown).meaning}</span>
      </div>
      {estimated && !preview && (
        <div>
          <span className="font-semibold">Evidence: {levelLabel(estimated)}</span>
          <span className="block opacity-80">{level(estimated).meaning}</span>
        </div>
      )}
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
        <div className="px-2 pt-1 pb-2 text-xs text-muted-foreground">Filled: what you say. Outlined: what the evidence supports.</div>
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

/** The bars, in either size. Purely visual: the meters below add meaning and interaction. */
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
    <span className={cn('inline-flex shrink-0', compact ? 'h-3 items-end gap-0.5' : 'items-center gap-1')} aria-hidden={!onPick}>
      {[1, 2, 3, 4, 5].map((n) => {
        const bar = cn(
          'block rounded-full transition-colors',
          compact ? 'w-[3px]' : 'h-2 w-5',
          n <= shown ? (hover ? 'bg-ring/60' : 'bg-ring') : 'bg-muted-foreground/20',
          // Too thin to outline in compact size: there the tooltip or list names the evidence.
          estimated === n && !hover && !compact && 'outline-2 outline-offset-1 outline-foreground/70',
        )
        const style = compact ? { height: `${4 + n * 2}px` } : undefined
        if (!onPick) return <span key={n} className={bar} style={style} />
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
            <span className={bar} style={style} />
          </button>
        )
      })}
    </span>
  )
}

/**
 * A skill level. Read-only unless onChange is given.
 *
 * `label` names the skill for screen readers ("Python level").
 */
export function LevelMeter({
  self,
  estimated,
  size = 'default',
  onChange,
  label,
  showName = size === 'default',
}: {
  self: Level | number
  estimated?: Level | number
  size?: 'default' | 'compact'
  onChange?: (level: Level) => void
  label?: string
  /** Show "4 Advanced" next to the bars (default size) or the number (compact). */
  showName?: boolean
}) {
  const [hover, setHover] = useState<number>()
  const name = label ? `${label} level` : 'Level'

  if (size === 'compact') {
    const face = (
      <>
        <Bars value={self} estimated={estimated} size="compact" />
        <span className="font-mono text-xs tabular-nums">{showName ? levelLabel(self) : self}</span>
      </>
    )
    const faceClass =
      'inline-flex h-6 items-center gap-1.5 rounded-full border bg-card px-2 outline-none focus-visible:ring-3 focus-visible:ring-ring/50'
    if (!onChange) {
      return (
        <Tooltip>
          <TooltipTrigger asChild>
            <span tabIndex={0} className={faceClass} aria-label={`${name}: ${levelLabel(self)}${estimated ? `, evidence ${levelLabel(estimated)}` : ''}`}>
              {face}
            </span>
          </TooltipTrigger>
          <TooltipContent><Explain self={self} estimated={estimated} /></TooltipContent>
        </Tooltip>
      )
    }
    return <CompactPicker self={self} estimated={estimated} onChange={onChange} name={name} face={face} faceClass={faceClass} />
  }

  const text = showName && (
    <span className={cn('w-24 text-sm whitespace-nowrap', hover ? 'text-muted-foreground' : 'font-medium')}>{levelLabel(hover ?? self)}</span>
  )

  if (!onChange) {
    return (
      <Tooltip>
        <TooltipTrigger asChild>
          <span
            tabIndex={0}
            className="inline-flex items-center gap-3 rounded-md outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
            aria-label={`${name}: ${levelLabel(self)}${estimated ? `, evidence ${levelLabel(estimated)}` : ''}`}
          >
            <Bars value={self} estimated={estimated} size="default" />
            {text}
          </span>
        </TooltipTrigger>
        <TooltipContent><Explain self={self} estimated={estimated} /></TooltipContent>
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
        <span role="radiogroup" aria-label={name} onKeyDown={onKeyDown} className="inline-flex items-center gap-3">
          <Bars value={self} estimated={estimated} size="default" hover={hover} onPick={onChange} onHover={setHover} />
          {text}
        </span>
      </TooltipTrigger>
      <TooltipContent>{hover !== undefined && <Explain self={self} preview={hover} />}</TooltipContent>
    </Tooltip>
  )
}

/** The compact meter, opened into the list of levels to pick one. */
function CompactPicker({
  self,
  estimated,
  onChange,
  name,
  face,
  faceClass,
}: {
  self: number
  estimated?: number
  onChange: (l: Level) => void
  name: string
  face: ReactNode
  faceClass: string
}) {
  const [open, setOpen] = useState(false)
  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <Popover.Trigger className={cn(faceClass, 'hover:border-ring/60')} aria-label={`${name}: ${levelLabel(self)}. Change`}>
        {face}
      </Popover.Trigger>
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
