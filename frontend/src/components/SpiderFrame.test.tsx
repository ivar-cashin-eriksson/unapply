import { render } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

import { SpiderFrame } from '@/components/SpiderFrame'

describe('SpiderFrame', () => {
  it('draws the rings, spokes and ring numbers, and asks for each axis label', () => {
    const renderLabel = vi.fn((i: number) => <text data-testid="label">{`axis ${i}`}</text>)
    const { container } = render(
      <svg>
        <SpiderFrame n={4} top={5} rings={[1, 2, 3, 4, 5]} ringNumbers={[1, 3, 5]} labelAt={5.7} renderLabel={renderLabel} />
      </svg>,
    )

    expect(container.querySelectorAll('polygon')).toHaveLength(5)
    expect(container.querySelectorAll('line')).toHaveLength(4)
    const texts = [...container.querySelectorAll('text')].map((t) => t.textContent)
    expect(texts).toEqual(['1', '3', '5', 'axis 0', 'axis 1', 'axis 2', 'axis 3'])
    expect(renderLabel.mock.calls.map(([i]) => i)).toEqual([0, 1, 2, 3])
  })
})
