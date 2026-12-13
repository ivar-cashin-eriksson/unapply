/*
 * The colours of the candidates compared on a chart, by slot: the theme's series
 * colours (theme.css), checked as a set. A candidate keeps their slot while they are
 * compared, so taking another away never repaints them.
 */

/** Tailwind classes per slot, written out in full so Tailwind finds them. */
export const SERIES = [
  { fill: 'fill-series-1', stroke: 'stroke-series-1', dot: 'bg-series-1' },
  { fill: 'fill-series-2', stroke: 'stroke-series-2', dot: 'bg-series-2' },
  { fill: 'fill-series-3', stroke: 'stroke-series-3', dot: 'bg-series-3' },
] as const

/** How many candidates can be compared at once: overlapping shapes are hard to read past three. */
export const MAX_COMPARED = SERIES.length

/** The first slot no one compared holds, or null when all are taken. */
export function freeSlot(taken: number[]): number | null {
  const slot = SERIES.findIndex((_, i) => !taken.includes(i))
  return slot < 0 ? null : slot
}
