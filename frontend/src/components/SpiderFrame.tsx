import { Fragment, type ReactNode } from 'react'

import {
  labelAnchor,
  SPIDER_GRID,
  SPIDER_LABEL,
  SPIDER_RING_LABEL,
  spiderGeometry,
  wrapLabel,
} from '@/lib/chart'

/** Where an axis label goes, and which way it grows. */
export interface LabelPlace {
  x: number
  y: number
  anchor: 'middle' | 'start' | 'end'
}

interface FrameProps {
  /** How many axes. */
  n: number
  /** The value at the edge. */
  top: number
  /** The values that get a ring. */
  rings: number[]
  /** The values that are numbered. */
  ringNumbers: number[]
  /** How far out the axis labels sit, in the same units as `top`. */
  labelAt: number
  renderLabel: (i: number, place: LabelPlace) => ReactNode
}

/**
 * The frame of a spider chart, to draw inside its `<svg>` before the shapes: the
 * rings, a spoke per axis, the ring numbers and the axis labels.
 */
export function SpiderFrame({ n, top, rings, ringNumbers, labelAt, renderLabel }: FrameProps) {
  const { centre, angle, point, polygon } = spiderGeometry(n, top)
  const axes = Array.from({ length: n }, (_, i) => i)
  return (
    <>
      {/* Rings and spokes: hairline, recessive. */}
      {rings.map((v) => (
        <polygon
          key={v}
          points={polygon(axes.map(() => v))}
          fill="none"
          stroke={SPIDER_GRID}
          strokeWidth={1}
          vectorEffect="non-scaling-stroke"
        />
      ))}
      {axes.map((i) => {
        const end = point(i, top)
        return (
          <line
            key={i}
            x1={centre}
            y1={centre}
            x2={end.x}
            y2={end.y}
            stroke={SPIDER_GRID}
            strokeWidth={1}
            vectorEffect="non-scaling-stroke"
          />
        )
      })}
      {/* Ring numbers between the first and last spokes, away from the points. */}
      {ringNumbers.map((v) => {
        const p = point(-0.5, v)
        return (
          <text
            key={v}
            x={p.x}
            y={p.y}
            textAnchor="middle"
            dominantBaseline="middle"
            className="fill-muted-foreground"
            fontSize={SPIDER_RING_LABEL}
          >
            {v}
          </text>
        )
      })}
      {axes.map((i) => (
        <Fragment key={i}>{renderLabel(i, { ...point(i, labelAt), anchor: labelAnchor(angle(i)) })}</Fragment>
      ))}
    </>
  )
}

const DOT_GAP = 5

interface WrappedLabelProps extends LabelPlace {
  text: string
  /** Shown on hover. */
  title?: string
  /** A mark, such as a category's dot, that starts the first line. */
  prefix?: { mark: ReactNode; className: string; category: string }
}

/** An axis label wrapped over lines, centred on its place from top to bottom. */
export function WrappedLabel({ text, x, y, anchor, title, prefix }: WrappedLabelProps) {
  const lines = wrapLabel(text)
  return (
    <text
      x={x}
      y={y - ((lines.length - 1) * SPIDER_LABEL * 1.15) / 2}
      textAnchor={anchor}
      dominantBaseline="middle"
      className="fill-foreground"
      fontSize={SPIDER_LABEL}
    >
      {title && <title>{title}</title>}
      {/* The mark starts the first line, so the two are anchored as one. */}
      {prefix && (
        <tspan x={x} data-category={prefix.category} className={prefix.className} aria-hidden>
          {prefix.mark}
        </tspan>
      )}
      {lines.map((line, k) => {
        const afterMark = prefix !== undefined && k === 0
        return (
          <tspan
            key={k}
            x={afterMark ? undefined : x}
            dx={prefix ? (k === 0 ? DOT_GAP : 0) : undefined}
            dy={k === 0 ? 0 : SPIDER_LABEL * 1.15}
          >
            {line}
          </tspan>
        )
      })}
    </text>
  )
}
