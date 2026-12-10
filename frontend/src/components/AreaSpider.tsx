import { CategoryDot } from '@/components/CategoryColour'
import { SpiderFrame } from '@/components/SpiderFrame'
import { LEVEL_FRAME, SERIES_COLOURS, SPIDER_LABEL, SPIDER_SIZE, spiderGeometry } from '@/lib/chart'
import { categoryLabel } from '@/lib/format'
import type { AreaCount } from '@/lib/profileStats'

// Room on the sides for area names.
const PAD = 80
const COLOUR = SERIES_COLOURS[0]

/**
 * A spider (radar) chart of a candidate's average own level in each area, 0 at the
 * centre to 5 (expert) at the edge. One axis per area, each named with its average,
 * or a dash when no skill there has a level (drawn at 0, without a dot). A table
 * with every value follows, folded away, with how many skills each area has. It
 * uses the candidate's own entries only.
 */
export function AreaSpider({ areas }: { areas: AreaCount[] }) {
  const n = areas.length
  const { point, polygon } = spiderGeometry(n, LEVEL_FRAME.top)

  return (
    <figure className="space-y-3">
      <div className="mx-auto w-full max-w-[420px]">
        <svg
          viewBox={`${-PAD} 0 ${SPIDER_SIZE + 2 * PAD} ${SPIDER_SIZE}`}
          className="h-auto w-full overflow-visible"
          role="img"
          aria-label={`Average own level by area: ${areas.map((a) => `${categoryLabel(a.category)} ${a.level ?? 'no level'}`).join(', ')}. The table below has every value.`}
        >
          <SpiderFrame
            {...LEVEL_FRAME}
            n={n}
            renderLabel={(i, { x, y, anchor }) => (
              <text x={x} y={y} textAnchor={anchor} dominantBaseline="middle" className="fill-foreground" fontSize={SPIDER_LABEL}>
                {categoryLabel(areas[i].category)} <tspan className="fill-muted-foreground">{areas[i].level ?? '–'}</tspan>
              </text>
            )}
          />
          <polygon
            data-testid="shape-areas"
            points={polygon(areas.map((a) => a.level))}
            fill={COLOUR}
            fillOpacity={0.12}
            stroke={COLOUR}
            strokeWidth={2}
            strokeLinejoin="round"
            vectorEffect="non-scaling-stroke"
          />
          {areas.map((a, i) => {
            if (a.level === null) return null
            const p = point(i, a.level)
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
      {/* Each axis is labelled with its average already, so the table is folded away. */}
      <details className="overflow-x-auto text-sm">
        <summary className="cursor-pointer text-muted-foreground">Show as a table</summary>
        <table className="mt-2 w-full text-sm">
          <caption className="pb-2 text-left text-xs text-muted-foreground">
            Average of your own levels in each area, 0 to 5; skills without a level don&apos;t count.
          </caption>
          <thead>
            <tr className="border-b text-left text-muted-foreground">
              <th scope="col" className="py-2 pr-4 font-medium">
                Area
              </th>
              <th scope="col" className="py-2 pr-4 font-medium">
                Average level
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
                <td className="py-1.5 pr-4 tabular-nums">{a.level ?? '–'}</td>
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
