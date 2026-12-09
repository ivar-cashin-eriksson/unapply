import { fireEvent, render, screen, within } from '@testing-library/react'

import { SpiderChart, type Series } from '@/components/SpiderChart'
import { SERIES_COLOURS } from '@/lib/chart'

const skills = ['python', 'sql', 'spark']
const series: Series[] = [
  {
    id: 'a',
    label: 'Candidate AAAA',
    slot: 2,
    levels: [
      { skill: 'python', own_level: 5, estimated_level: 4, confidence: 0.75, via: null, inferred_from: null },
      { skill: 'sql', own_level: 3, estimated_level: 3, confidence: 0.5, via: 'dbt', inferred_from: null },
      { skill: 'spark', own_level: null, estimated_level: null, confidence: null, via: null, inferred_from: null },
    ],
  },
]

describe('spider chart', () => {
  it('draws each candidate in the colour of their slot, with a legend and table', () => {
    render(<SpiderChart skills={skills} series={series} view="estimated" />)
    const shape = screen.getByTestId('shape-estimated-2')
    expect(shape).toHaveAttribute('stroke', SERIES_COLOURS[2])
    expect(screen.queryByTestId('shape-own-2')).toBeNull()
    expect(screen.getAllByText('Candidate AAAA')).toHaveLength(2) // legend and table
    expect(screen.getByText('estimated')).toBeInTheDocument()
    expect(screen.queryByText('own')).toBeNull()
    // The table shows only the levels the chart does, each as its number.
    const python = screen.getByRole('row', { name: /^python/ })
    expect(python).toHaveTextContent(/^python4$/)
    expect(within(python).getByTitle(/^4 Advanced: /)).toHaveTextContent('4')
    expect(screen.getByRole('row', { name: /^spark/ })).toHaveTextContent(/^spark–$/)
    expect(screen.getByRole('table')).toHaveTextContent('Levels (estimated): 1 Aware, 2 Basic')
  })

  it("puts each skill's category dot by its name, \"Other\" without one", () => {
    const { container } = render(
      <SpiderChart skills={skills} series={series} view="estimated" categories={{ python: 'technology' }} />,
    )
    const dots = [...container.querySelectorAll('svg[role=img] tspan[data-category]')]
    expect(dots.map((d) => d.getAttribute('data-category'))).toEqual(['technology', 'other', 'other'])
    expect(dots[0]).toHaveClass('fill-blue-500')
    expect(dots[0].parentElement).toHaveTextContent(/^Technology●python$/)
  })

  it('tells the values of a point on hover', () => {
    const { container } = render(<SpiderChart skills={skills} series={series} view="both" />)
    // Each drawn point has a mark and a bigger, transparent hit target.
    const targets = container.querySelectorAll('circle[fill="transparent"]')
    expect(targets).toHaveLength(4) // python and sql, estimated and own; spark has none
    fireEvent.mouseEnter(targets[1])
    const tip = screen.getByRole('tooltip')
    expect(tip).toHaveTextContent('Candidate AAAA · sql')
    expect(tip).toHaveTextContent('Estimated: 3 Working (confidence 0.50)')
    expect(tip).toHaveTextContent('Own: 3 Working')
    expect(tip).toHaveTextContent('From their dbt')
    fireEvent.mouseLeave(container.querySelector('svg[role=img]') as Element)
    expect(screen.queryByRole('tooltip')).toBeNull()
  })

  it('marks an estimate inferred from related skills', () => {
    const levels = [
      ...series[0].levels.slice(0, 2),
      { skill: 'pyspark', own_level: null, estimated_level: 3 as const, confidence: 0.3, via: null, inferred_from: ['python', 'spark'] },
    ]
    const { container } = render(
      <SpiderChart skills={['python', 'sql', 'pyspark']} series={[{ ...series[0], levels }]} view="estimated" />,
    )
    expect(container.querySelectorAll('circle[data-inferred]')).toHaveLength(1)
    const row = screen.getByRole('row', { name: /^pyspark/ })
    expect(within(row).getByRole('cell')).toHaveAccessibleName('estimated 3, inferred from python, spark')
    expect(row).not.toHaveTextContent('inferred from')
    expect(within(row).getByTitle(/inferred from python, spark/)).toBeInTheDocument()
    expect(screen.getByRole('table')).toHaveTextContent('A dashed circle is inferred')
    fireEvent.mouseEnter(container.querySelectorAll('circle[fill="transparent"]')[2])
    expect(screen.getByRole('tooltip')).toHaveTextContent('Inferred from their python, spark; not in their profile')
  })

  it('needs three skills for a shape', () => {
    render(<SpiderChart skills={['python', 'sql']} series={series} view="both" />)
    expect(screen.getByText(/at least three skills/)).toBeInTheDocument()
    expect(screen.queryByRole('img')).toBeNull()
  })
})
