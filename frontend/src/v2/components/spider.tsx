import { useState } from 'react'

import { LEVEL_FRAME, labelAnchor, wrapLabel } from '@/lib/chart'
import { categoryLabel, LEVELS } from '@/lib/format'
import type { SkillCategory } from '@/lib/types'
import { cn } from '@/lib/utils'
import { categoryTone, TONE } from '@/v2/components/kinds'
import { SERIES } from '@/v2/components/series'

/** One shape on the chart: a candidate's levels in the chart's skills. */
export interface SpiderSeries {
  /** Stable key, such as the profile id. */
  id: string
  label: string
  /** Colour slot, 0 to 2 (`SERIES`): it stays with the candidate while compared. */
  slot: number
  /** One per skill, in the chart's order; null where they have no level. */
  levels: (number | null)[]
  /** One per skill: whether the level is inferred from related skills, drawn faint. */
  inferred?: boolean[]
}

// In the chart's own units: level 5 at radius R around (0, 0), with room beside and
// above the rings for the skill names, which sit GAP outside them.
const R = 150
const SIDE = 120
const TOP = 46
const GAP = 12
const VIEW = { x: -(R + SIDE), y: -(R + TOP), width: 2 * (R + SIDE), height: 2 * (R + TOP) }
const LABEL = 14
const LINE_HEIGHT = LABEL * 1.15
const RING_LABEL = 12
/** About how many characters fit on one line of a skill name. */
const LINE = 14

/** Where things are on a chart with `n` spokes: the first points up, the rest follow clockwise. */
function geometry(n: number) {
  const angle = (i: number) => (2 * Math.PI * i) / n - Math.PI / 2
  const at = (i: number, r: number) => ({ x: r * Math.cos(angle(i)), y: r * Math.sin(angle(i)) })
  const point = (i: number, level: number) => at(i, (R * level) / LEVEL_FRAME.top)
  const polygon = (levels: (number | null)[]) =>
    levels.map((v, i) => point(i, v ?? 0)).map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ')
  return { angle, at, point, polygon }
}

interface Hover {
  series: SpiderSeries
  skill: number
  x: number
  y: number
}

const levelText = (level: number) => `${LEVELS.find((l) => l.value === level)?.name ?? level} (${level})`

/**
 * A spider (radar) chart of levels in a job's skills, 0 at the centre to 5 (expert)
 * at the edge: a shape per candidate, in their series colour, and a dashed outline
 * for what the job asks for. Each skill's name follows its category's dot. Hovering
 * a point names it; the legend names every shape, and the page shows the same
 * values in a table, for screen readers and for exact numbers.
 */
export function SkillSpider({
  skills,
  categories = {},
  series,
  reference,
  label,
}: {
  skills: string[]
  categories?: Partial<Record<string, SkillCategory>>
  /** At most three, each in its own slot. */
  series: SpiderSeries[]
  /** A dashed outline, one level per skill, such as what the job asks for. */
  reference?: { label: string; levels: number[] }
  /** What the chart shows, for screen readers. */
  label: string
}) {
  const [hover, setHover] = useState<Hover | null>(null)
  const n = skills.length
  if (n < 3) return <p className="text-sm text-muted-foreground">A chart needs at least three skills; the table has every level.</p>
  const { angle, at, point, polygon } = geometry(n)
  const axes = skills.map((_, i) => i)

  return (
    <figure className="space-y-3">
      <figcaption className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-sm">
        {series.map((s) => (
          <span key={s.id} className="flex min-w-0 items-center gap-2">
            <span className={cn('size-3 shrink-0 rounded-full', SERIES[s.slot].dot)} aria-hidden />
            <span className="truncate">{s.label}</span>
          </span>
        ))}
        {reference && (
          <span className="flex items-center gap-2 text-muted-foreground">
            <svg width="22" height="6" aria-hidden>
              <line x1="0" y1="3" x2="22" y2="3" className="stroke-muted-foreground" strokeWidth={1.5} strokeDasharray="6 4" />
            </svg>
            {reference.label}
          </span>
        )}
      </figcaption>
      <div className="relative mx-auto w-full max-w-[36rem]">
        <svg
          viewBox={`${VIEW.x} ${VIEW.y} ${VIEW.width} ${VIEW.height}`}
          className="h-auto w-full overflow-visible"
          role="img"
          aria-label={label}
          onMouseLeave={() => setHover(null)}
        >
          {/* Rings and spokes: hairline, recessive. */}
          {LEVEL_FRAME.rings.map((v) => (
            <polygon key={v} points={polygon(axes.map(() => v))} className="fill-none stroke-border" strokeWidth={1} vectorEffect="non-scaling-stroke" />
          ))}
          {axes.map((i) => {
            const end = point(i, LEVEL_FRAME.top)
            return <line key={i} x1={0} y1={0} x2={end.x} y2={end.y} className="stroke-border" strokeWidth={1} vectorEffect="non-scaling-stroke" />
          })}
          {/* Ring numbers between the last spoke and the first, away from the points. */}
          {LEVEL_FRAME.ringNumbers.map((v) => {
            const p = point(-0.5, v)
            return (
              <text key={v} x={p.x} y={p.y} textAnchor="middle" dominantBaseline="middle" className="fill-muted-foreground" fontSize={RING_LABEL}>
                {v}
              </text>
            )
          })}
          {axes.map((i) => {
            const place = at(i, R + GAP)
            const side = Math.sin(angle(i))
            return (
              <SkillLabel
                key={i}
                text={skills[i]}
                x={place.x}
                y={place.y}
                anchor={labelAnchor(angle(i))}
                // Names above the chart end at their place, those below start there.
                align={side < -0.3 ? 'above' : side > 0.3 ? 'below' : 'centre'}
                category={categories[skills[i]] ?? null}
              />
            )
          })}

          {reference && (
            <polygon
              data-testid="spider-reference"
              points={polygon(reference.levels)}
              className="fill-none stroke-muted-foreground"
              strokeWidth={1.5}
              strokeDasharray="6 4"
              vectorEffect="non-scaling-stroke"
            />
          )}
          {series.map((s) => (
            <polygon
              key={s.id}
              data-testid={`spider-shape-${s.slot}`}
              points={polygon(s.levels)}
              className={cn(SERIES[s.slot].fill, SERIES[s.slot].stroke)}
              fillOpacity={0.1}
              strokeWidth={2}
              strokeLinejoin="round"
              vectorEffect="non-scaling-stroke"
            />
          ))}
          {series.map((s) =>
            s.levels.map((level, i) => {
              if (level === null) return null
              const p = point(i, level)
              return (
                <g key={`${s.id}-${i}`}>
                  {/* A ring in the card's colour keeps overlapping points apart. */}
                  <circle
                    cx={p.x}
                    cy={p.y}
                    r={5}
                    className={cn(SERIES[s.slot].fill, 'stroke-card')}
                    fillOpacity={s.inferred?.[i] ? 0.35 : 1}
                    strokeWidth={2}
                    vectorEffect="non-scaling-stroke"
                  />
                  {/* The hit target is bigger than the mark. */}
                  <circle cx={p.x} cy={p.y} r={14} fill="transparent" onMouseEnter={() => setHover({ series: s, skill: i, ...p })} />
                </g>
              )
            }),
          )}
        </svg>
        {hover && <Tip hover={hover} skill={skills[hover.skill]} reference={reference} />}
      </div>
    </figure>
  )
}

/** A skill's name by its spoke, wrapped over lines, after its category's dot. */
function SkillLabel({
  text,
  x,
  y,
  anchor,
  align,
  category,
}: {
  text: string
  x: number
  y: number
  anchor: 'middle' | 'start' | 'end'
  align: 'above' | 'centre' | 'below'
  category: SkillCategory | null
}) {
  const lines = wrapLabel(text, LINE)
  const rest = (lines.length - 1) * LINE_HEIGHT
  // Where the first line's middle goes.
  const first = align === 'above' ? y - rest - LINE_HEIGHT / 2 : align === 'below' ? y + LINE_HEIGHT / 2 : y - rest / 2
  return (
    <text x={x} y={first} textAnchor={anchor} dominantBaseline="middle" className="fill-foreground" fontSize={LABEL}>
      <title>{categoryLabel(category)}</title>
      {/* The dot starts the first line, so the two are anchored as one. */}
      <tspan x={x} className={TONE[categoryTone(category)].fill} aria-hidden>
        ●
      </tspan>
      {lines.map((line, k) => (
        <tspan key={k} x={k === 0 ? undefined : x} dx={k === 0 ? 5 : 0} dy={k === 0 ? 0 : LINE_HEIGHT}>
          {line}
        </tspan>
      ))}
    </text>
  )
}

/** What a hovered point is: whose, which skill, the level and what the job asks for. */
function Tip({ hover, skill, reference }: { hover: Hover; skill: string; reference?: { label: string; levels: number[] } }) {
  const { series: s, skill: i } = hover
  const level = s.levels[i]
  return (
    <div
      role="tooltip"
      className="pointer-events-none absolute z-10 w-max max-w-60 -translate-x-1/2 -translate-y-full rounded-md border bg-popover px-3 py-2 text-xs text-popover-foreground shadow-md"
      // In the chart's own units, as shares of its box.
      style={{ left: `${((hover.x - VIEW.x) / VIEW.width) * 100}%`, top: `calc(${((hover.y - VIEW.y) / VIEW.height) * 100}% - 10px)` }}
    >
      <p className="flex items-center gap-1.5 font-medium">
        <span className={cn('size-2 shrink-0 rounded-full', SERIES[s.slot].dot)} aria-hidden />
        {s.label} · {skill}
      </p>
      {level !== null && <p>{levelText(level)}{s.inferred?.[i] ? ', inferred from related skills' : ''}</p>}
      {reference && (
        <p className="text-muted-foreground">
          {reference.label}: {levelText(reference.levels[i])}
        </p>
      )}
    </div>
  )
}
