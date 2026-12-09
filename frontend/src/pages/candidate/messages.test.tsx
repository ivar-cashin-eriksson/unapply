import { screen, waitFor, within } from '@testing-library/react'

import { api } from '@/lib/api'
import type { CandidateThread, Message } from '@/lib/types'
import { candidate } from '@/test/fixtures'
import { renderApp } from '@/test/render'

function message(id: number, sender: Message['sender'], text: string, day = 27): Message {
  return { id, sender, text, sent_at: `2026-11-${day}T1${id}:00:00`, read_at: null }
}

function thread(changes: Partial<CandidateThread> = {}): CandidateThread {
  return {
    job: 'data-scientist',
    company: 'Fjord Grocery ApS',
    title: 'Senior Data Scientist',
    revealed_at: '2026-11-26T09:00:00',
    messages: [],
    unread: 0,
    ...changes,
  }
}

describe("the candidate's messages", () => {
  it('lists unread threads first, opens one, marks it read and sends', async () => {
    vi.spyOn(api, 'candidate').mockResolvedValue(candidate())
    const asked = message(1, 'employer', 'Could we talk on Tuesday?')
    const newer = message(2, 'employer', 'Hello again', 28)
    const list = vi.spyOn(api, 'candidateThreads').mockResolvedValue([
      thread({ job: 'analyst', title: 'Analyst', company: 'Nordic Bank', messages: [newer] }),
      thread({ messages: [asked], unread: 1 }),
    ])
    vi.spyOn(api, 'candidateThread').mockResolvedValue({ messages: [asked], unread: 1 })
    const read = vi
      .spyOn(api, 'candidateRead')
      .mockResolvedValue({ messages: [{ ...asked, read_at: '2026-11-27T19:00:00' }], unread: 0 })
    const send = vi.spyOn(api, 'candidateSend').mockResolvedValue(message(3, 'candidate', 'Tuesday works'))
    const { user } = renderApp('/candidates/john-doe/messages')

    const fjord = await screen.findByRole('article', { name: 'Fjord Grocery ApS, Senior Data Scientist' })
    expect(list).toHaveBeenCalledWith('john-doe')
    const rows = screen.getAllByRole('article')
    expect(rows[0]).toBe(fjord)
    expect(fjord).toHaveTextContent('1 new message')
    expect(within(fjord).getByRole('link', { name: 'Senior Data Scientist' })).toHaveAttribute(
      'href',
      '/candidates/john-doe/jobs/data-scientist',
    )

    await user.click(within(fjord).getByRole('button', { name: /^Open the thread with Fjord Grocery ApS/ }))
    const open = await within(fjord).findByRole('region', { name: 'Thread with Fjord Grocery ApS' })
    expect(within(open).getByText('Could we talk on Tuesday?')).toBeInTheDocument()
    await waitFor(() => expect(read).toHaveBeenCalledWith('john-doe', 'data-scientist'))
    await waitFor(() => expect(fjord).not.toHaveTextContent('1 new message'))
    expect(screen.getAllByRole('article')[0]).toBe(fjord)

    await user.type(within(open).getByLabelText('Message to Fjord Grocery ApS'), 'Tuesday works')
    await user.click(within(open).getByRole('button', { name: 'Send' }))
    expect(send).toHaveBeenCalledWith('john-doe', 'data-scientist', 'Tuesday works')
  })

  it('says when there are none', async () => {
    vi.spyOn(api, 'candidate').mockResolvedValue(candidate())
    vi.spyOn(api, 'candidateThreads').mockResolvedValue([])
    renderApp('/candidates/john-doe/messages')
    expect(await screen.findByText('No conversations yet')).toBeInTheDocument()
  })
})
