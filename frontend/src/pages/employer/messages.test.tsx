import { screen, waitFor, within } from '@testing-library/react'

import { signIn } from '@/lib/account'
import { api } from '@/lib/api'
import type { EmployerThread, Message } from '@/lib/types'
import { renderApp } from '@/test/render'

function message(id: number, sender: Message['sender'], text: string): Message {
  return { id, sender, text, sent_at: `2026-11-27T1${id}:00:00`, read_at: null }
}

function thread(changes: Partial<EmployerThread> = {}): EmployerThread {
  return {
    job: 'data-scientist',
    title: 'Senior Data Scientist',
    profile_id: 'p-1',
    name: 'John Doe',
    revealed_at: '2026-11-26T09:00:00',
    found: false,
    invitation_pending: false,
    messages: [],
    unread: 0,
    ...changes,
  }
}

const COMPANY = 'Fjord Grocery ApS'

describe("the employer's messages", () => {
  it('lists the threads, opens one, marks it read and sends', async () => {
    signIn('employer', COMPANY)
    const asked = message(1, 'candidate', 'When can we talk?')
    const list = vi.spyOn(api, 'employerThreads').mockResolvedValue([
      thread({ messages: [asked], unread: 1 }),
      thread({ job: 'analyst', title: 'Analyst', profile_id: 'p-2', name: 'Astrid Holm' }),
    ])
    vi.spyOn(api, 'employerThread').mockResolvedValue({ messages: [asked], unread: 1 })
    const read = vi
      .spyOn(api, 'employerRead')
      .mockResolvedValue({ messages: [{ ...asked, read_at: '2026-11-27T19:00:00' }], unread: 0 })
    const send = vi.spyOn(api, 'employerSend').mockResolvedValue(message(2, 'employer', 'Tuesday?'))
    const { user } = renderApp('/jobs/messages')

    const john = await screen.findByRole('article', { name: 'John Doe, Senior Data Scientist' })
    expect(list).toHaveBeenCalledWith(COMPANY)
    expect(john).toHaveTextContent('1 new message')
    expect(john).toHaveTextContent('Last message 27 Nov 2026')
    expect(within(john).getByRole('link', { name: 'Senior Data Scientist' })).toHaveAttribute(
      'href',
      '/jobs/data-scientist/shortlist',
    )
    const astrid = screen.getByRole('article', { name: 'Astrid Holm, Analyst' })
    expect(astrid).toHaveTextContent('No messages yet, revealed 26 Nov 2026')

    await user.click(within(john).getByRole('button', { name: /^Open the thread with John Doe/ }))
    const open = await within(john).findByRole('region', { name: 'Thread with John Doe' })
    expect(within(open).getByText('When can we talk?')).toBeInTheDocument()
    await waitFor(() => expect(read).toHaveBeenCalledWith('data-scientist', 'p-1'))
    await waitFor(() => expect(john).not.toHaveTextContent('1 new message'))

    await user.type(within(open).getByLabelText('Message to John Doe'), 'Tuesday?')
    await user.click(within(open).getByRole('button', { name: 'Send' }))
    expect(send).toHaveBeenCalledWith('data-scientist', 'p-1', 'Tuesday?')
    expect(within(open).getAllByRole('listitem')).toHaveLength(2)
  })

  it('keeps an unsent message when the thread is closed, and drops it once sent', async () => {
    signIn('employer', COMPANY)
    vi.spyOn(api, 'employerThreads').mockResolvedValue([thread()])
    vi.spyOn(api, 'employerThread').mockResolvedValue({ messages: [], unread: 0 })
    const send = vi.spyOn(api, 'employerSend').mockResolvedValue(message(1, 'employer', 'Tuesday?'))
    const { user, unmount } = renderApp('/jobs/messages')

    let row = await screen.findByRole('article', { name: 'John Doe, Senior Data Scientist' })
    await user.click(within(row).getByRole('button', { name: /^Open the thread/ }))
    await user.type(await within(row).findByLabelText('Message to John Doe'), 'Tuesday?')
    unmount()

    const again = renderApp('/jobs/messages')
    row = await screen.findByRole('article', { name: 'John Doe, Senior Data Scientist' })
    await again.user.click(within(row).getByRole('button', { name: /^Open the thread/ }))
    const box = await within(row).findByLabelText('Message to John Doe')
    expect(box).toHaveValue('Tuesday?')
    await again.user.click(within(row).getByRole('button', { name: 'Send' }))
    expect(send).toHaveBeenCalledWith('data-scientist', 'p-1', 'Tuesday?')
    await waitFor(() => expect(box).toHaveValue(''))
    expect(window.sessionStorage.length).toBe(0)
  })

  it('says that the first message to a found candidate is the invitation', async () => {
    signIn('employer', COMPANY)
    vi.spyOn(api, 'employerThreads').mockResolvedValue([thread({ found: true, invitation_pending: true })])
    vi.spyOn(api, 'employerThread').mockResolvedValue({ messages: [], unread: 0 })
    vi.spyOn(api, 'employerSend').mockResolvedValue(message(1, 'employer', 'Join us?'))
    const { user } = renderApp('/jobs/messages')

    const row = await screen.findByRole('article', { name: 'John Doe, Senior Data Scientist' })
    expect(within(row).getByRole('link', { name: 'Senior Data Scientist' })).toHaveAttribute(
      'href',
      '/jobs/data-scientist/find',
    )
    await user.click(within(row).getByRole('button', { name: /^Open the thread/ }))
    expect(row).toHaveTextContent('Your first message is the invitation to connect.')
    await user.type(await within(row).findByLabelText('Message to John Doe'), 'Join us?')
    await user.click(within(row).getByRole('button', { name: 'Send invitation' }))
    expect(await within(row).findByRole('button', { name: 'Send' })).toBeInTheDocument()
    expect(row).not.toHaveTextContent('invitation to connect')
  })

  it('says when there are none, and is linked from the employer header only', async () => {
    signIn('employer', COMPANY)
    signIn('candidate', 'john-doe')
    vi.spyOn(api, 'employerThreads').mockResolvedValue([])
    const { unmount } = renderApp('/jobs/messages')
    expect(await screen.findByText('No conversations yet')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Messages' })).toHaveAttribute('href', '/jobs/messages')
    unmount()

    vi.spyOn(api, 'candidates').mockResolvedValue([])
    renderApp('/candidates')
    await screen.findByRole('link', { name: 'Signed in as john-doe' })
    expect(screen.queryByRole('link', { name: 'Messages' })).toBeNull()
  })

  it('asks to sign in first', async () => {
    vi.spyOn(api, 'employers').mockResolvedValue([])
    vi.spyOn(api, 'jobs').mockResolvedValue([])
    const { location } = renderApp('/jobs/messages')
    await screen.findByRole('heading', { name: 'Sign in as an employer' })
    expect(location()).toBe('/jobs')
  })
})
