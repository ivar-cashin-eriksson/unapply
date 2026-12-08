import { screen, waitFor, within } from '@testing-library/react'

import { api } from '@/lib/api'
import { board, candidate, fit } from '@/test/fixtures'
import { renderApp } from '@/test/render'

describe('where a page opens', () => {
  async function openBoard() {
    vi.spyOn(api, 'candidate').mockResolvedValue(
      candidate({ has_profile: true, approved: true, history: ['approved'] }),
    )
    vi.spyOn(api, 'board').mockResolvedValue(board())
    vi.spyOn(api, 'connections').mockResolvedValue([])
    vi.spyOn(api, 'fits').mockResolvedValue([])
    vi.spyOn(api, 'fit').mockResolvedValue(fit())
    const app = renderApp('/candidates/john-doe/jobs')
    const jobs = await screen.findByRole('list', { name: 'Jobs' })
    return { ...app, jobs, scrollTo: vi.spyOn(window, 'scrollTo') }
  }

  it('starts a new page at the top', async () => {
    const { user, location, scrollTo } = await openBoard()
    const steps = within(screen.getByRole('navigation', { name: 'Your steps' }))
    await user.click(steps.getByRole('link', { name: /Review/ }))
    await waitFor(() => expect(location()).toBe('/candidates/john-doe/review'))
    expect(scrollTo).toHaveBeenCalledWith(0, 0)
  })

  it('stays put when a pill only filters the board', async () => {
    const { user, jobs, scrollTo } = await openBoard()
    const first = within(within(jobs).getAllByRole('listitem')[0])
    await user.click(first.getByRole('link', { name: 'python' }))
    await screen.findByRole('button', { name: 'Clear filters' })
    expect(scrollTo).not.toHaveBeenCalled()
  })
})
