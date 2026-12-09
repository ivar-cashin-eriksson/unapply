import { screen, within } from '@testing-library/react'

import { api } from '@/lib/api'
import type { FoundCandidate, SearchResults } from '@/lib/types'
import { job, rubric, shortlist } from '@/test/fixtures'
import { renderApp } from '@/test/render'

function found(patch: Partial<FoundCandidate> = {}): FoundCandidate {
  const card = shortlist().candidates[0]
  return { ...card, rank: null, total: null, invited_at: null, invitation_answer: null, ...patch }
}

function revealed(): FoundCandidate {
  const card = found()
  return {
    ...card,
    progress: { ...card.progress, stage: 'revealed', revealed_at: '2026-12-05T10:00:00' },
    contact: { name: 'John Doe', email: 'john.doe@example.com', phone: null },
  }
}

function results(patch: Partial<SearchResults> = {}): SearchResults {
  return {
    candidates: [found()],
    revealed: [],
    ranked: false,
    rubric: rubric(),
    skills: [],
    skill_categories: {},
    reveal_quota: 10,
    reveals_used: 0,
    ...patch,
  }
}

function open(data: SearchResults) {
  vi.spyOn(api, 'job').mockResolvedValue(job({ approved: true, history: ['extracted', 'rubric'] }))
  vi.spyOn(api, 'skills').mockResolvedValue([
    { name: 'python', category: 'technology', synonyms: [] },
    { name: 'pytorch', category: 'technology', synonyms: ['torch'] },
  ])
  const search = vi.spyOn(api, 'search').mockResolvedValue(data)
  return { search, ...renderApp('/jobs/fjord-grocery/find') }
}

describe('finding candidates', () => {
  it('searches with what was typed, ranked on request', async () => {
    const { search, user } = open(results())
    expect(await screen.findByRole('heading', { name: '1 found' })).toBeInTheDocument()
    expect(search).toHaveBeenLastCalledWith('fjord-grocery', {}, false)
    await user.type(screen.getByLabelText('Skill'), 'pyth')
    await user.click(await screen.findByRole('option', { name: /^python/ }))
    await user.selectOptions(screen.getByLabelText('Own level at least'), '3')
    await user.click(screen.getByRole('checkbox', { name: 'Rank against the rubric' }))
    await user.click(screen.getByRole('button', { name: 'Search' }))
    expect(search).toHaveBeenLastCalledWith('fjord-grocery', { skill: 'python', min_level: 3 }, true)
  })

  it('suggests known skills and lets the chosen one be removed', async () => {
    const { search, user } = open(results())
    await screen.findByRole('heading', { name: '1 found' })
    await user.type(screen.getByLabelText('Skill'), 'torch')
    await user.click(await screen.findByRole('option', { name: /^pytorch/ }))
    await user.click(screen.getByRole('button', { name: 'Search' }))
    expect(search).toHaveBeenLastCalledWith('fjord-grocery', { skill: 'pytorch' }, false)
    await user.click(screen.getByRole('button', { name: 'Remove pytorch' }))
    await user.click(screen.getByRole('button', { name: 'Search' }))
    expect(search).toHaveBeenLastCalledWith('fjord-grocery', {}, false)
  })

  it('reveals a candidate', async () => {
    const { user } = open(results())
    const reveal = vi.spyOn(api, 'reveal').mockResolvedValue(revealed().progress)
    await user.click(await screen.findByRole('button', { name: `Reveal: ${found().alias}` }))
    expect(reveal).toHaveBeenCalledWith('fjord-grocery', found().profile_id)
  })

  it('sends the invitation as the first message to a revealed candidate', async () => {
    vi.spyOn(api, 'employerThread').mockResolvedValue({ messages: [], unread: 0 })
    const send = vi
      .spyOn(api, 'employerSend')
      .mockResolvedValue({ id: 1, sender: 'employer', text: 'Join us?', sent_at: '2026-12-05T10:00:00', read_at: null })
    const { user } = open(results({ candidates: [], revealed: [revealed()], reveals_used: 1 }))
    const card = await screen.findByRole('article', { name: 'John Doe' })
    expect(within(card).getByText('Not invited yet')).toBeInTheDocument()
    await user.type(await within(card).findByLabelText('Message to John Doe'), 'Join us?')
    await user.click(within(card).getByRole('button', { name: 'Send invitation' }))
    expect(send).toHaveBeenCalledWith('fjord-grocery', found().profile_id, 'Join us?')
  })

  it('stops at the reveal quota', async () => {
    open(results({ reveal_quota: 1, reveals_used: 1 }))
    expect(await screen.findByRole('button', { name: `Reveal: ${found().alias}` })).toBeDisabled()
  })

  it('says a filled job is filled instead of searching, and keeps the threads', async () => {
    vi.spyOn(api, 'employerThread').mockResolvedValue({ messages: [], unread: 0 })
    vi.spyOn(api, 'job').mockResolvedValue(job({ approved: true, filled_at: '2026-12-05T10:00:00' }))
    vi.spyOn(api, 'search').mockResolvedValue(results({ candidates: [], revealed: [revealed()], reveals_used: 1 }))
    renderApp('/jobs/fjord-grocery/find')
    const card = await screen.findByRole('article', { name: 'John Doe' })
    expect(screen.getByText(/there is no one to search for/)).toBeInTheDocument()
    expect(screen.queryByRole('search')).toBeNull()
    expect(screen.queryByRole('heading', { name: /found$/ })).toBeNull()
    expect(within(card).queryByText(/invitation to connect/)).toBeNull()
    expect(await within(card).findByRole('button', { name: 'Send' })).toBeInTheDocument()
  })
})
