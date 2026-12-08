import { screen, waitFor, within } from '@testing-library/react'

import { resetAccounts, signIn, signedIn } from '@/lib/account'
import { api, ApiError } from '@/lib/api'
import { candidate, job } from '@/test/fixtures'
import { renderApp } from '@/test/render'

const jane = () => candidate({ name: 'jane-doe', demo: false, github: null, material: [] })
const account = (side: 'candidate' | 'employer', name: string) => ({
  side,
  name,
  email: 'someone@example.com',
  demo: false,
})
const header = () => within(screen.getByRole('banner'))

describe('candidate accounts', () => {
  it('signs in with a password, starts at the account, and signs out', async () => {
    vi.spyOn(api, 'candidate').mockResolvedValue(jane())
    const logIn = vi.spyOn(api, 'logIn').mockResolvedValue(account('candidate', 'jane-doe'))
    const logout = vi.spyOn(api, 'logout').mockResolvedValue()
    const { user, location } = renderApp('/candidates')
    const button = screen.getByRole('button', { name: 'Sign in' })
    expect(button).toBeDisabled()
    await user.type(screen.getByLabelText('Email'), 'jane@example.com')
    await user.type(screen.getByLabelText('Password'), 'a long password')
    await user.click(button)
    expect(logIn).toHaveBeenCalledWith('jane@example.com', 'a long password')
    expect(await screen.findByRole('heading', { name: 'Your material' })).toBeInTheDocument()
    expect(location()).toBe('/candidates/jane-doe/material')
    expect(header().getByRole('link', { name: 'Signed in as jane-doe' })).toBeInTheDocument()
    // A side of its own: no way across to the employers.
    expect(header().queryByRole('link', { name: 'Employers' })).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Sign out' }))
    expect(await screen.findByRole('heading', { name: 'Sign in as a candidate' })).toBeInTheDocument()
    expect(signedIn('candidate')).toBeNull()
    expect(logout).toHaveBeenCalledWith('candidate')
    expect(location()).toBe('/candidates')
  })

  it('creates an account with a name and a long enough password', async () => {
    vi.spyOn(api, 'candidate').mockResolvedValue(jane())
    const signUp = vi.spyOn(api, 'signUp').mockResolvedValue(account('candidate', 'jane-doe'))
    const { user } = renderApp('/candidates')
    await user.click(screen.getByRole('button', { name: 'Create an account' }))
    await user.type(screen.getByLabelText('Name'), 'Jane Doe')
    await user.type(screen.getByLabelText('Email'), 'jane@example.com')
    await user.type(screen.getByLabelText('Password'), 'too short')
    const button = screen.getByRole('button', { name: 'Create account' })
    expect(button).toBeDisabled()
    await user.type(screen.getByLabelText('Password'), ' no more')
    await user.click(button)
    expect(signUp).toHaveBeenCalledWith({
      side: 'candidate',
      email: 'jane@example.com',
      password: 'too short no more',
      candidate_name: 'jane-doe',
    })
    expect(await screen.findByRole('heading', { name: 'Your material' })).toBeInTheDocument()
  })

  it('says why signing in failed', async () => {
    vi.spyOn(api, 'logIn').mockRejectedValue(new ApiError(401, 'Wrong email address or password.'))
    const { user } = renderApp('/candidates')
    await user.type(screen.getByLabelText('Email'), 'jane@example.com')
    await user.type(screen.getByLabelText('Password'), 'wrong')
    await user.click(screen.getByRole('button', { name: 'Sign in' }))
    expect(await screen.findByText('Wrong email address or password.')).toBeInTheDocument()
  })

  it('asks the server who is signed in', async () => {
    resetAccounts()
    vi.spyOn(api, 'candidate').mockResolvedValue(jane())
    vi.spyOn(api, 'me').mockResolvedValue({ candidate: account('candidate', 'jane-doe'), employer: null })
    const { location } = renderApp('/candidates')
    await waitFor(() => expect(location()).toBe('/candidates/jane-doe/material'))
  })

  it('goes to the sign-in when a page needs a session', async () => {
    vi.spyOn(api, 'candidate').mockRejectedValue(new ApiError(401, 'Sign in as a candidate.'))
    const { location } = renderApp('/candidates/jane-doe/material')
    expect(await screen.findByRole('heading', { name: 'Sign in as a candidate' })).toBeInTheDocument()
    expect(location()).toBe('/candidates')
  })
})

describe('employer accounts', () => {
  beforeEach(() => {
    vi.spyOn(api, 'demoCompanies').mockResolvedValue([])
  })

  it('creates a company account and its jobs', async () => {
    vi.spyOn(api, 'employers').mockResolvedValue([])
    vi.spyOn(api, 'jobs').mockResolvedValue([])
    const signUp = vi.spyOn(api, 'signUp').mockResolvedValue(account('employer', 'Acme ApS'))
    const { user } = renderApp('/jobs')
    await user.click(screen.getByRole('button', { name: 'Create an account' }))
    await user.type(screen.getByLabelText('Company'), '  Acme   ApS ')
    await user.type(screen.getByLabelText('Email'), 'hr@acme.example')
    await user.type(screen.getByLabelText('Password'), 'a long password')
    await user.click(screen.getByRole('button', { name: 'Create account' }))
    expect(signUp).toHaveBeenCalledWith(expect.objectContaining({ side: 'employer', company: 'Acme ApS' }))
    expect(await screen.findByRole('heading', { name: 'Your jobs' })).toBeInTheDocument()
    expect(header().getByRole('link', { name: 'Signed in as Acme ApS' })).toBeInTheDocument()
  })

  it('opens a demo company without a password', async () => {
    vi.spyOn(api, 'demoCompanies').mockResolvedValue(['Lynfjord Power'])
    vi.spyOn(api, 'employers').mockResolvedValue([])
    const jobs = vi.spyOn(api, 'jobs').mockResolvedValue(['board-lynfjord-power'])
    const demo = vi.spyOn(api, 'demoSignIn').mockResolvedValue(account('employer', 'Lynfjord Power'))
    const { user } = renderApp('/jobs')
    await user.click(await screen.findByRole('button', { name: 'Lynfjord Power' }))
    expect(demo).toHaveBeenCalledWith('Lynfjord Power')
    expect(await screen.findByRole('link', { name: 'board-lynfjord-power' })).toBeInTheDocument()
    expect(jobs).toHaveBeenCalledWith('Lynfjord Power')
  })

  it('lists the filled jobs last, with a badge', async () => {
    signIn('employer', 'Acme ApS')
    vi.spyOn(api, 'jobs').mockResolvedValue(['analyst', 'designer', 'engineer'])
    vi.spyOn(api, 'employers').mockResolvedValue([
      { name: 'Acme ApS', jobs: ['analyst', 'designer', 'engineer'], filled: ['analyst'] },
    ])
    renderApp('/jobs')
    const list = await screen.findByRole('region', { name: 'Open a job' })
    const links = await within(list).findAllByRole('link')
    expect(links.map((link) => link.getAttribute('href'))).toEqual([
      '/jobs/designer/ad',
      '/jobs/engineer/ad',
      '/jobs/analyst/ad',
    ])
    expect(within(links[2]).getByText('Filled')).toBeInTheDocument()
    expect(within(list).getAllByText('Filled')).toHaveLength(1)
  })

  it('opens the account a demo signed in to', async () => {
    vi.spyOn(api, 'createDemoJob').mockResolvedValue(job({ has_rubric: false, history: [] }))
    vi.spyOn(api, 'job').mockResolvedValue(job({ has_rubric: false, history: [] }))
    vi.spyOn(api, 'me').mockResolvedValue({ candidate: null, employer: account('employer', 'Fjord Grocery') })
    const { user } = renderApp('/jobs')
    await user.click(await screen.findByRole('button', { name: /Fjord Grocery demo/ }))
    expect(await screen.findByRole('heading', { name: 'The job ad' })).toBeInTheDocument()
    expect(header().getByRole('link', { name: 'Signed in as Fjord Grocery' })).toBeInTheDocument()
  })
})
