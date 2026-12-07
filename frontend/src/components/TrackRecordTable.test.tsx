import { render, screen, within } from '@testing-library/react'

import { TrackRecordTable } from '@/components/TrackRecordTable'
import type { Criterion, ShortlistCandidate } from '@/lib/types'
import { shortlist } from '@/test/fixtures'

const criteria: Criterion[] = [
  {
    id: 'c-bank',
    kind: 'must_have',
    description: 'Has worked in banking',
    skill: null,
    min_level: null,
    experience: 'banking',
    min_years: 3,
    weight: 3,
    source_quote: null,
  },
  { id: 'c-sql', kind: 'must_have', description: 'SQL', skill: 'sql', min_level: null, weight: 3, source_quote: null },
]

function people(): ShortlistCandidate[] {
  const [a, b] = shortlist().candidates
  return [
    { ...a, track_record: [{ criterion_id: 'c-bank', held: true, years: 6, roles: 2 }] },
    { ...b, track_record: [{ criterion_id: 'c-bank', held: false, years: null, roles: 0 }] },
  ]
}

describe('TrackRecordTable', () => {
  it('shows who has it, for how long and in how many roles', () => {
    render(<TrackRecordTable criteria={criteria} candidates={people()} categories={{}} />)
    const row = screen.getByRole('rowheader', { name: /banking/ }).closest('tr') as HTMLElement
    expect(row).toHaveTextContent('Must-have')
    expect(row).toHaveTextContent('≥ 3 years')
    expect(row).toHaveTextContent('6 yrs · 2 roles')
    expect(within(row).getByLabelText('Yes')).toBeInTheDocument()
    expect(within(row).getByLabelText('No')).toBeInTheDocument()
    expect(screen.queryByRole('rowheader', { name: /sql/ })).toBeNull()
  })

  it("gives a certification its category's dot, and experience none", () => {
    const certified = people().map((c) => ({
      ...c,
      track_record: [...c.track_record!, { criterion_id: 'c-sql', held: true, years: null, roles: 0 }],
    }))
    render(<TrackRecordTable criteria={criteria} candidates={certified} categories={{ sql: 'certification' }} />)
    const header = (name: RegExp) => screen.getByRole('rowheader', { name })
    expect(header(/sql/).querySelector('[data-category]')).toHaveAttribute('data-category', 'certification')
    expect(header(/banking/).querySelector('[data-category]')).toBeNull()
  })

  it('shows nothing without such criteria', () => {
    const { container } = render(<TrackRecordTable criteria={criteria.slice(1)} candidates={people()} categories={{}} />)
    expect(container).toBeEmptyDOMElement()
  })
})
