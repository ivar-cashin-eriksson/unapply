import { screen, within } from '@testing-library/react'

import { signIn, signedIn } from '@/lib/account'
import { api } from '@/lib/api'
import { candidate, job } from '@/test/fixtures'
import { renderApp } from '@/test/render'

describe('candidate accounts', () => {
  it('signs in by opening an account, then starts there, until signing out', async () => {
    const jane = candidate({ name: 'jane-doe', demo: false, github: null, material: [] })
    vi.spyOn(api, 'candidate').mockResolvedValue(jane)
    vi.spyOn(api, 'candidates').mockResolvedValue(['jane-doe'])
    const first = renderApp('/candidates/jane-doe/material')
    expect(await screen.findByRole('heading', { name: 'Your material' })).toBeInTheDocument()
    expect(signedIn('candidate')).toBe('jane-doe')
    const header = within(screen.getByRole('banner'))
    expect(header.getByRole('link', { name: 'Signed in as jane-doe' })).toBeInTheDocument()
    // A side of its own: no way across to the employers.
    expect(header.queryByRole('link', { name: 'Employers' })).not.toBeInTheDocument()
    first.unmount()

    const { user, location } = renderApp('/candidates')
    expect(await screen.findByRole('heading', { name: 'Your material' })).toBeInTheDocument()
    expect(location()).toBe('/candidates/jane-doe/material')

    await user.click(screen.getByRole('button', { name: 'Sign out' }))
    expect(signedIn('candidate')).toBeNull()
    expect(await screen.findByRole('heading', { name: 'Sign in as a candidate' })).toBeInTheDocument()
    expect(location()).toBe('/candidates')
  })
})

describe('employer accounts', () => {
  it('signs in as a company and shows only its jobs', async () => {
    vi.spyOn(api, 'employers').mockResolvedValue([
      { name: 'Acme ApS', jobs: ['acme-analyst'], filled: [], titles: {} },
      { name: 'Fjord Grocery ApS', jobs: ['fjord-grocery'], filled: [], titles: {} },
    ])
    const jobs = vi
      .spyOn(api, 'jobs')
      .mockImplementation(async (employer) => (employer ? ['acme-analyst'] : ['acme-analyst', 'fjord-grocery', 'old']))
    const { user } = renderApp('/jobs')
    expect(await screen.findByRole('heading', { name: 'Sign in as an employer' })).toBeInTheDocument()
    // A job no company owns can still be opened.
    expect(await screen.findByRole('link', { name: 'old' })).toHaveAttribute('href', '/jobs/old/ad')

    await user.click(screen.getByRole('button', { name: /Acme ApS/ }))
    expect(await screen.findByRole('heading', { name: 'Your jobs' })).toBeInTheDocument()
    expect(await screen.findByRole('link', { name: 'acme-analyst' })).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'fjord-grocery' })).not.toBeInTheDocument()
    expect(jobs).toHaveBeenCalledWith('Acme ApS')
    expect(within(screen.getByRole('banner')).getByRole('link', { name: 'Signed in as Acme ApS' })).toBeInTheDocument()
  })

  it('leads with the job title, and the name under it', async () => {
    signIn('employer', 'Acme ApS')
    vi.spyOn(api, 'jobs').mockResolvedValue(['analyst', 'designer'])
    vi.spyOn(api, 'employers').mockResolvedValue([
      { name: 'Acme ApS', jobs: ['analyst', 'designer'], filled: [], titles: { analyst: 'Senior Data Analyst' } },
    ])
    renderApp('/jobs')
    const list = await screen.findByRole('region', { name: 'Open a job' })
    const [analyst, designer] = await within(list).findAllByRole('link')
    expect(within(analyst).getByText('Senior Data Analyst')).toBeInTheDocument()
    expect(within(analyst).getByText('analyst')).toBeInTheDocument()
    expect(designer).toHaveTextContent('designer')
  })

  it('lists the filled jobs last, with a badge', async () => {
    signIn('employer', 'Acme ApS')
    vi.spyOn(api, 'jobs').mockResolvedValue(['analyst', 'designer', 'engineer'])
    vi.spyOn(api, 'employers').mockResolvedValue([
      { name: 'Acme ApS', jobs: ['analyst', 'designer', 'engineer'], filled: ['analyst'], titles: {} },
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

  it('signs in as a new company by its name, and creates its jobs for it', async () => {
    vi.spyOn(api, 'employers').mockResolvedValue([])
    vi.spyOn(api, 'jobs').mockResolvedValue([])
    const create = vi.spyOn(api, 'createJob').mockResolvedValue(job({ name: 'analyst', employer: 'Acme ApS' }))
    vi.spyOn(api, 'job').mockResolvedValue(job({ name: 'analyst', employer: 'Acme ApS', has_rubric: false }))
    const { user } = renderApp('/jobs')
    expect(await screen.findByText('No companies yet')).toBeInTheDocument()
    const button = screen.getByRole('button', { name: 'Sign in' })
    expect(button).toBeDisabled()
    await user.type(screen.getByLabelText('Company'), '  Acme   ApS ')
    await user.click(button)
    expect(signedIn('employer')).toBe('Acme ApS')

    await user.type(await screen.findByLabelText('Name'), 'analyst')
    await user.click(screen.getByRole('button', { name: 'Create' }))
    expect(create).toHaveBeenCalledWith('analyst', '', 'Acme ApS')
  })

  it('signs in as the company of a job opened', async () => {
    signIn('employer', 'Acme ApS')
    vi.spyOn(api, 'job').mockResolvedValue(job({ has_rubric: false, history: [] }))
    renderApp('/jobs/fjord-grocery/ad')
    expect(await screen.findByRole('heading', { name: 'The job ad' })).toBeInTheDocument()
    expect(signedIn('employer')).toBe('Fjord Grocery')
  })

  it('makes the demos for the signed-in company', async () => {
    signIn('employer', 'Acme ApS')
    vi.spyOn(api, 'jobs').mockResolvedValue([])
    const demo = vi.spyOn(api, 'createDemoJob').mockResolvedValue(job({ employer: 'Acme ApS' }))
    vi.spyOn(api, 'job').mockResolvedValue(job({ employer: 'Acme ApS', has_rubric: false, history: [] }))
    const { user } = renderApp('/jobs')
    await user.click(await screen.findByRole('button', { name: /Fjord Grocery demo/ }))
    expect(demo).toHaveBeenCalledWith('Acme ApS')
    expect(await screen.findByRole('heading', { name: 'The job ad' })).toBeInTheDocument()
  })
})
