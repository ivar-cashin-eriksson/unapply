import { screen, within } from '@testing-library/react'

import { api } from '@/lib/api'
import type { Discoverability, Invitation } from '@/lib/types'
import { board, candidate, listing, profile } from '@/test/fixtures'
import { renderApp } from '@/test/render'

const OFF: Discoverability = {
  seniorities: [],
  locations: ['Copenhagen'],
  work_modes: [],
  skills: [],
  title_words: [],
  salary_min: null,
  salary_currency: null,
  on: false,
  enabled_at: null,
  disabled_at: null,
}

function account() {
  vi.spyOn(api, 'candidate').mockResolvedValue(candidate({ has_profile: true, approved: true }))
}

describe('being found by employers', () => {
  it('is off until turned on, with the chosen jobs', async () => {
    account()
    vi.spyOn(api, 'profile').mockResolvedValue(profile({ approved_by_candidate_at: '2026-12-01T10:00:00' }))
    vi.spyOn(api, 'contact').mockResolvedValue({ name: 'John Doe', email: null, phone: null })
    vi.spyOn(api, 'discoverability').mockResolvedValue(OFF)
    const save = vi
      .spyOn(api, 'saveDiscoverability')
      .mockResolvedValue({ ...OFF, on: true, enabled_at: '2026-12-05T10:00:00', seniorities: ['senior'] })
    const { user } = renderApp('/candidates/john-doe/profile')
    const card = await screen.findByRole('region', { name: 'Let employers find me' })
    expect(await within(card).findByText('Off')).toBeInTheDocument()
    await user.click(within(card).getByRole('checkbox', { name: 'Senior' }))
    await user.click(within(card).getByRole('button', { name: 'Turn on' }))
    expect(save).toHaveBeenCalledWith('john-doe', expect.objectContaining({ seniorities: ['senior'] }))
    expect(await within(card).findByText('On')).toBeInTheDocument()
  })

  it('shows an invitation on the board and lets it be declined on the job', async () => {
    account()
    const job = listing()
    const invitation: Invitation = {
      job: job.name,
      listing: job,
      revealed_at: '2026-12-05T10:00:00',
      invited_at: '2026-12-05T11:00:00',
      answer: null,
      unread_messages: 0,
      filled_at: null,
      hired: false,
    }
    vi.spyOn(api, 'board').mockResolvedValue(board())
    vi.spyOn(api, 'listing').mockResolvedValue(job)
    vi.spyOn(api, 'connections').mockResolvedValue([])
    vi.spyOn(api, 'fits').mockResolvedValue([])
    vi.spyOn(api, 'invitations').mockResolvedValue([invitation])
    vi.spyOn(api, 'candidateThread').mockResolvedValue({ messages: [], unread: 0 })
    const decline = vi.spyOn(api, 'declineInvitation').mockResolvedValue({ ...invitation, answer: 'declined' })
    const { user } = renderApp('/candidates/john-doe/jobs')
    const section = await screen.findByRole('region', { name: 'Invitations' })
    expect(section).toHaveTextContent(`${job.company} invites you to connect to ${job.title}`)
    await user.click(within(section).getByRole('link', { name: 'Open' }))
    const card = await screen.findByRole('region', { name: `Invitation from ${job.company}` })
    await user.click(within(card).getByRole('button', { name: 'Decline invitation' }))
    expect(decline).toHaveBeenCalledWith('john-doe', job.name)
  })
})

describe('noticing invitations away from the board', () => {
  const job = listing()
  const invite = (over: Partial<Invitation>): Invitation => ({
    job: job.name,
    listing: job,
    revealed_at: '2026-12-05T10:00:00',
    invited_at: '2026-12-05T11:00:00',
    answer: null,
    unread_messages: 0,
    filled_at: null,
    hired: false,
    ...over,
  })

  it('counts them on the Jobs step and in the find-me card', async () => {
    account()
    vi.spyOn(api, 'profile').mockResolvedValue(profile({ approved_by_candidate_at: '2026-12-01T10:00:00' }))
    vi.spyOn(api, 'contact').mockResolvedValue({ name: 'John Doe', email: null, phone: null })
    vi.spyOn(api, 'discoverability').mockResolvedValue(OFF)
    vi.spyOn(api, 'invitations').mockResolvedValue([
      invite({ unread_messages: 2 }),
      invite({ job: 'other', answer: 'declined' }),
    ])
    renderApp('/candidates/john-doe/profile')
    const steps = await screen.findByRole('navigation', { name: 'Your steps' })
    expect(await within(steps).findByText(/1 unanswered invitation and 2 unread messages/)).toBeInTheDocument()
    const card = await screen.findByRole('region', { name: 'Let employers find me' })
    expect(await within(card).findByRole('status')).toHaveTextContent('1 unanswered invitation')
  })

  it('says nothing without invitations', async () => {
    account()
    vi.spyOn(api, 'profile').mockResolvedValue(profile({ approved_by_candidate_at: '2026-12-01T10:00:00' }))
    vi.spyOn(api, 'contact').mockResolvedValue({ name: 'John Doe', email: null, phone: null })
    vi.spyOn(api, 'discoverability').mockResolvedValue(OFF)
    vi.spyOn(api, 'invitations').mockResolvedValue([])
    renderApp('/candidates/john-doe/profile')
    const card = await screen.findByRole('region', { name: 'Let employers find me' })
    await within(card).findByText('Off')
    expect(within(card).queryByRole('status')).toBeNull()
  })
})
