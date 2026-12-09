import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import { Quotes } from './fields'

const MIXED = [
  'cv: Python (pandas)',
  'your statement: I led the team',
  'your document: Attached document: thesis.pdf',
  'cv: Rust, 2 years',
]

describe('Quotes', () => {
  it('counts real quotes apart from what the candidate added', () => {
    render(<Quotes lines={MIXED} label="From your material" />)
    expect(
      screen.getByRole('button', { name: /From your material: 2 quotes · Added by you: 2/ }),
    ).toBeInTheDocument()
  })

  it('counts only quotes when nothing was added', () => {
    render(<Quotes lines={['cv: Python']} label="From your material" />)
    expect(screen.getByRole('button', { name: /^From your material: 1 quote$/ })).toBeInTheDocument()
  })

  it('does not call an attached document a quote', () => {
    render(<Quotes lines={['your document: Attached document: thesis.pdf']} label="From your material" />)
    const button = screen.getByRole('button')
    expect(button).toHaveTextContent('Added by you: 1')
    expect(button).not.toHaveTextContent(/quote/)
  })
})
