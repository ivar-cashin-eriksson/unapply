// Shared by the spider charts and the pages that use them.

import { LEVELS } from '@/lib/format'

/**
 * Colours for the candidates compared, in a fixed order: the first three slots of
 * the validated categorical palette, which stay apart for every pair, including
 * for colour-blind readers. Overlapping shapes are hard to read past three, so at
 * most three candidates are compared at once. Two of these are below 3:1 against
 * white, so the chart always comes with its table and a labelled legend.
 */
export const SERIES_COLOURS = ['#257de0', '#f47230', '#00b894']
export const MAX_COMPARED = SERIES_COLOURS.length

/** Which levels to draw: the candidate's own, the estimated, or both. */
export type LevelView = 'own' | 'estimated' | 'both'

// The spider charts' sizes, in chart units. Each chart adds its own room on the sides.
export const SPIDER_SIZE = 400
export const SPIDER_RADIUS = 130
export const SPIDER_GRID = 'var(--border)'
// Charts are drawn smaller than their units, so the text is large.
export const SPIDER_LABEL = 16
export const SPIDER_RING_LABEL = 13
/** About how many characters fit on one line of an axis label. */
export const SPIDER_LINE = 13

/** The frame of a chart of levels, 0 at the centre to 5 (expert) at the edge. */
export const LEVEL_FRAME = {
  top: 5,
  rings: LEVELS.map((l) => l.value),
  ringNumbers: [1, 3, 5],
  labelAt: 5.7,
}

/**
 * Where things are on a spider chart with `n` axes, running from 0 at the centre
 * to `top` at the edge. The first axis points up and the rest follow clockwise.
 * `polygon` gives an SVG `points` string with one value per axis.
 */
export function spiderGeometry(n: number, top: number) {
  const centre = SPIDER_SIZE / 2
  const angle = (i: number) => (2 * Math.PI * i) / n - Math.PI / 2
  const point = (i: number, value: number) => {
    const r = (SPIDER_RADIUS * value) / top
    return { x: centre + r * Math.cos(angle(i)), y: centre + r * Math.sin(angle(i)) }
  }
  const polygon = (values: (number | null)[]) =>
    values.map((v, i) => point(i, v ?? 0)).map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ')
  return { centre, angle, point, polygon }
}

/** The SVG `text-anchor` of an axis label, so that it grows away from the chart. */
export function labelAnchor(angle: number): 'middle' | 'start' | 'end' {
  const cos = Math.cos(angle)
  return Math.abs(cos) < 0.2 ? 'middle' : cos > 0 ? 'start' : 'end'
}

/** Split a skill name into lines of about `line` characters, at spaces. */
export function wrapLabel(label: string, line = SPIDER_LINE): string[] {
  const lines: string[] = []
  for (const word of label.split(' ')) {
    const last = lines.length - 1
    if (last >= 0 && lines[last].length + 1 + word.length <= line) lines[last] += ` ${word}`
    else lines.push(word)
  }
  return lines
}
