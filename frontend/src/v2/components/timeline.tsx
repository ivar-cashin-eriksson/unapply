import type { ExperienceKind, AchievementKind } from '@/lib/types'
import { cn } from '@/lib/utils'
import { ACHIEVEMENT_KINDS, EXPERIENCE_KINDS, LANES, TONE, nowInYears, type Lane } from '@/v2/components/kinds'

export interface TimelineBar {
  key: string
  kind: ExperienceKind
  /** Shown on the bar. */
  label: string
  /** For screen readers and on hover: what it is and when. */
  description: string
  /** In fractional years. */
  from: number
  to: number
}

export interface TimelineMarker {
  key: string
  kind: AchievementKind
  description: string
  /** The year it was received. */
  year: number
}

export interface TimelineUndated {
  key: string
  kind: ExperienceKind
  label: string
}

const ROW = 28

/** Stack a lane's bars onto rows, so overlapping ones don't cover each other. */
function stack(bars: TimelineBar[]): { rows: number; row: Map<string, number> } {
  const ends: number[] = []
  const row = new Map<string, number>()
  for (const bar of [...bars].sort((a, b) => a.from - b.from)) {
    let r = ends.findIndex((end) => end <= bar.from + 0.01)
    if (r < 0) {
      r = ends.length
      ends.push(0)
    }
    ends[r] = bar.to
    row.set(bar.key, r)
  }
  return { rows: ends.length, row }
}

/**
 * A career in lanes: work, education and projects as bars in their kind's colour,
 * stacked where they overlap, and awards and certifications as markers at their
 * year. Picking a bar, a marker or an undated chip calls `onPick` with its key.
 */
export function Timeline({
  bars,
  markers = [],
  undated = [],
  active,
  onPick,
  now = nowInYears(),
}: {
  bars: TimelineBar[]
  markers?: TimelineMarker[]
  undated?: TimelineUndated[]
  /** The key of the item open below, highlighted. */
  active?: string
  onPick?: (key: string) => void
  now?: number
}) {
  const starts = [...bars.map((b) => b.from), ...markers.map((m) => m.year)]
  const lo = starts.length ? Math.floor(Math.min(...starts)) : 0
  const hi = Math.ceil(Math.max(now, ...bars.map((b) => b.to), ...markers.map((m) => m.year + 1)))
  const pct = (year: number) => `${(((year - lo) / (hi - lo)) * 100).toFixed(2)}%`
  const labelled = new Set<number>()
  for (let y = lo; y <= hi; y += 2) labelled.add(y)
  const lines: number[] = []
  for (let y = lo + 1; y < hi; y++) lines.push(y)
  const laneOf = (b: TimelineBar) => EXPERIENCE_KINDS[b.kind].lane
  const lanes = (Object.keys(LANES) as Lane[]).filter((l) => bars.some((b) => laneOf(b) === l))

  return (
    <div>
      {starts.length > 0 && (
        <div role="group" aria-label="Timeline" className="grid gap-1">
          <div className="relative grid gap-1">
            {/* Faint lines for every year, a little stronger on the labelled ones. */}
            <div aria-hidden className="pointer-events-none absolute inset-y-0 right-0 left-[140px] z-[1]">
              {lines.map((y) => (
                <span
                  key={y}
                  style={{ left: pct(y) }}
                  className={cn('absolute inset-y-0 w-px', labelled.has(y) ? 'bg-muted-foreground/15' : 'bg-muted-foreground/7')}
                />
              ))}
            </div>
            {lanes.map((lane) => {
              const look = LANES[lane]
              const here = bars.filter((b) => laneOf(b) === lane)
              const { rows, row } = stack(here)
              return (
                <div key={lane} className="grid grid-cols-[130px_1fr] items-center gap-2.5" style={{ minHeight: 8 + rows * ROW }}>
                  <span className="flex items-center gap-1.5 text-sm text-muted-foreground">
                    <look.icon className={cn('size-3.5', TONE[look.tone].text)} aria-hidden />
                    {look.label}
                  </span>
                  <div className="relative rounded-lg bg-muted/60" style={{ height: rows * ROW }}>
                    {here.map((b) => {
                      const on = active === b.key
                      const tone = TONE[EXPERIENCE_KINDS[b.kind].tone]
                      return (
                        <button
                          key={b.key}
                          type="button"
                          onClick={() => onPick?.(b.key)}
                          aria-label={b.description}
                          title={b.description}
                          style={{
                            top: 3 + (row.get(b.key) ?? 0) * ROW,
                            left: pct(b.from),
                            width: `calc(${pct(b.to)} - ${pct(b.from)} - 3px)`,
                          }}
                          className={cn(
                            'absolute z-[2] h-[22px] cursor-pointer truncate rounded-md px-2 text-left text-[11.5px] font-medium text-foreground outline-none focus-visible:ring-3 focus-visible:ring-ring/50',
                            on ? tone.barActive : tone.bar,
                          )}
                        >
                          {b.label}
                        </button>
                      )
                    })}
                  </div>
                </div>
              )
            })}
            {markers.length > 0 && (
              <div className="grid h-9 grid-cols-[130px_1fr] items-center gap-2.5">
                <span className="flex items-center gap-1.5 text-sm leading-tight text-muted-foreground">
                  <span className="inline-flex shrink-0 gap-0.5" aria-hidden>
                    <ACHIEVEMENT_KINDS.award.icon className={cn('size-3.5', TONE[ACHIEVEMENT_KINDS.award.tone].text)} />
                    <ACHIEVEMENT_KINDS.certification.icon className={cn('size-3.5', TONE[ACHIEVEMENT_KINDS.certification.tone].text)} />
                  </span>
                  Awards and certifications
                </span>
                <div className="relative h-7 rounded-lg bg-muted/60">
                  {markers.map((m) => {
                    const look = ACHIEVEMENT_KINDS[m.kind]
                    return (
                      <button
                        key={m.key}
                        type="button"
                        onClick={() => onPick?.(m.key)}
                        aria-label={m.description}
                        title={m.description}
                        style={{ left: `calc(${pct(m.year + 0.5)} - 11px)` }}
                        className={cn(
                          'absolute top-[3px] z-[2] inline-flex size-[22px] cursor-pointer items-center justify-center rounded-full bg-card outline-none focus-visible:ring-3 focus-visible:ring-ring/50',
                          TONE[look.tone].text,
                          active === m.key && 'ring-2 ring-current',
                        )}
                      >
                        <span className={cn('absolute inset-0 rounded-full', TONE[look.tone].tile)} />
                        <look.icon className="relative size-[13px]" aria-hidden />
                      </button>
                    )
                  })}
                </div>
              </div>
            )}
          </div>
          <div aria-hidden className="grid grid-cols-[130px_1fr] gap-2.5">
            <span />
            <div className="relative h-4">
              {[...labelled].map((y, i) => (
                // Every other label only on a narrow screen, so they don't run together.
                <span key={y} style={{ left: pct(y) }} className={cn('absolute -translate-x-1/2 font-mono text-[11px] text-muted-foreground', i % 2 === 1 && 'max-sm:hidden')}>
                  {y}
                </span>
              ))}
            </div>
          </div>
        </div>
      )}
      {undated.length > 0 && (
        <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-sm text-muted-foreground">
          No dates:
          {undated.map((u) => {
            const look = EXPERIENCE_KINDS[u.kind]
            return (
              <button
                key={u.key}
                type="button"
                onClick={() => onPick?.(u.key)}
                className="inline-flex h-6 items-center gap-1 rounded-full border border-dashed px-2 text-xs text-foreground outline-none hover:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
              >
                <look.icon className="size-3" aria-hidden /> {u.label}
              </button>
            )
          })}
        </div>
      )}
    </div>
  )
}
