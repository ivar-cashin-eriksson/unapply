import { describe, expect, it } from 'vitest'

import { labelAnchor, spiderGeometry, wrapLabel } from '@/lib/chart'

describe('spider chart maths', () => {
  it('wraps a label at spaces, keeping a long word whole', () => {
    expect(wrapLabel('machine learning operations')).toEqual(['machine', 'learning', 'operations'])
    expect(wrapLabel('data analysis')).toEqual(['data analysis'])
    expect(wrapLabel('internationalisation')).toEqual(['internationalisation'])
  })

  it('anchors a label so that it grows away from the chart', () => {
    const { angle } = spiderGeometry(4, 5)
    expect([0, 1, 2, 3].map((i) => labelAnchor(angle(i)))).toEqual(['middle', 'start', 'middle', 'end'])
  })

  it('starts the first axis straight up, with the top value at the edge', () => {
    expect(spiderGeometry(4, 5).point(0, 5)).toEqual({ x: 200, y: 70 })
    // A missing value is drawn at the centre.
    expect(spiderGeometry(4, 10).polygon([10, 5, null, 10])).toBe('200.0,70.0 265.0,200.0 200.0,200.0 70.0,200.0')
  })
})
