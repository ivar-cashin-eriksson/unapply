import { CategoryDot } from '@/components/CategoryColour'
import { SERIES_COLOURS } from '@/lib/chart'
import { categoryLabel } from '@/lib/format'
import { countScale, type AreaCount } from '@/lib/profileStats'

const SIZE = 400
const CENTRE = SIZE / 2
const RADIUS = 130
// Room on the sides for area names.
const PAD = 80
const LABEL = 16
const RING_LABEL = 13
const GRID = '#e5e7eb'
const COLOUR = SERIES_COLOURS[0]

/**
 * A spider (radar) chart of how many skills a candidate lists in each area, 0 at
 * the centre. One axis per area, each named with its count. A table with every
 * value follows, folded away, with how many of them have a level. It counts the
 * candidate's own entries only.
 */
export function AreaSpider({ areas }: { areas: AreaCount[] }) {
  const n = areas.length
  const { top, step } = countScale(Math.max(0, ...areas.map((a) => a.skills)))
  const rings = Array.from({ length: top / step }, (_, k) => (k + 1) * step)
  const angle = (i: number) => (2 * Math.PI * i) / n - Math.PI / 2
  const point = (i: number, value: number) => {
    const r = (RADIUS * value) / top
    return { x: CENTRE + r * Math.cos(angle(i)), y: CENTRE + r * Math.sin(angle(i)) }
  }
  const polygon = (values: number[]) =>
    values.map((v, i) => point(i, v)).map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ')
  // Labels sit just outside the outer ring, whatever the scale.
  const outside = (i: number) => point(i, top * 1.14)

  return (
    <figure className="space-y-3">
      <div className="mx-auto w-full max-w-[420px]">
        <svg
          viewBox={`${-PAD} 0 ${SIZE + 2 * PAD} ${SIZE}`}
          className="h-auto w-full overflow-visible"
          role="img"
          aria-label={`Skills by area: ${areas.map((a) => `${categoryLabel(a.category)} ${a.skills}`).join(', ')}. The table below has every value.`}
        >
          {rings.map((v) => (
            <polygon
              key={v}
              points={polygon(areas.map(() => v))}
              fill="none"
              stroke={GRID}
              strokeWidth={1}
              vectorEffect="non-scaling-stroke"
            />
          ))}
          {areas.map((a, i) => {
            const end = point(i, top)
            return (
              <line
                key={a.category ?? 'other'}
                x1={CENTRE}
                y1={CENTRE}
                x2={end.x}
                y2={end.y}
                stroke={GRID}
                strokeWidth={1}
                vectorEffect="non-scaling-stroke"
              />
            )
          })}
          {/* Ring numbers between the first and last spokes, away from the points. */}
          {rings.map((v) => {
            const p = point(-0.5, v)
            return (
              <text
                key={v}
                x={p.x}
                y={p.y}
                textAnchor="middle"
                dominantBaseline="middle"
                className="fill-muted-foreground"
                fontSize={RING_LABEL}
              >
                {v}
              </text>
            )
          })}
          {areas.map((a, i) => {
            const p = outside(i)
            const cos = Math.cos(angle(i))
            const anchor = Math.abs(cos) < 0.2 ? 'middle' : cos > 0 ? 'start' : 'end'
            return (
              <text
                key={a.category ?? 'other'}
                x={p.x}
                y={p.y}
                textAnchor={anchor}
                dominantBaseline="middle"
                className="fill-foreground"
                fontSize={LABEL}
              >
                {categoryLabel(a.category)} <tspan className="fill-muted-foreground">{a.skills}</tspan>
              </text>
            )
          })}
          <polygon
            data-testid="shape-areas"
            points={polygon(areas.map((a) => a.skills))}
            fill={COLOUR}
            fillOpacity={0.12}
            stroke={COLOUR}
            strokeWidth={2}
            strokeLinejoin="round"
            vectorEffect="non-scaling-stroke"
          />
          {areas.map((a, i) => {
            if (!a.skills) return null
            const p = point(i, a.skills)
            return (
              <circle
                key={a.category ?? 'other'}
                cx={p.x}
                cy={p.y}
                r={5}
                fill={COLOUR}
                stroke="white"
                strokeWidth={2}
                vectorEffect="non-scaling-stroke"
              />
            )
          })}
        </svg>
      </div>
      {/* Each axis is labelled with its count already, so the table is folded away. */}
      <details className="overflow-x-auto text-sm">
        <summary className="cursor-pointer text-muted-foreground">Show as a table</summary>
        <table className="mt-2 w-full text-sm">
          <caption className="pb-2 text-left text-xs text-muted-foreground">Skills you list in each area.</caption>
          <thead>
            <tr className="border-b text-left text-muted-foreground">
              <th scope="col" className="py-2 pr-4 font-medium">
                Area
              </th>
              <th scope="col" className="py-2 pr-4 font-medium">
                Skills
              </th>
              <th scope="col" className="py-2 pr-4 font-medium">
                With your level
              </th>
            </tr>
          </thead>
          <tbody>
            {areas.map((a) => (
              <tr key={a.category ?? 'other'} className="border-b last:border-0">
                <th scope="row" className="py-1.5 pr-4 text-left font-normal">
                  <span className="flex items-center gap-2">
                    <CategoryDot category={a.category} />
                    {categoryLabel(a.category)}
                  </span>
                </th>
                <td className="py-1.5 pr-4 tabular-nums">{a.skills}</td>
                <td className="py-1.5 pr-4 tabular-nums">{a.rated}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </figure>
  )
}
