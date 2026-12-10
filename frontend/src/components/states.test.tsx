import { render } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import { PageHeader } from '@/components/states'

describe('PageHeader', () => {
  it('sets the browser title from the heading', () => {
    render(<PageHeader title="Find jobs" />)
    expect(document.title).toBe('Find jobs · unapply')
  })

  it('uses documentTitle instead of a personal heading', () => {
    render(<PageHeader title="Senior chef, Anna Svensson" documentTitle="Your profile" />)
    expect(document.title).toBe('Your profile · unapply')
  })
})
