import { screen } from '@testing-library/react'

import { signIn } from '@/lib/account'
import { api } from '@/lib/api'
import { job } from '@/test/fixtures'
import { renderApp } from '@/test/render'

describe("the employer's start page", () => {
  beforeEach(() => {
    signIn('employer', 'Acme ApS')
    vi.spyOn(api, 'employers').mockResolvedValue([])
  })

  it('lists the jobs to open', async () => {
    vi.spyOn(api, 'jobs').mockResolvedValue(['analyst', 'designer'])
    renderApp('/jobs')
    expect(await screen.findByRole('link', { name: 'analyst' })).toHaveAttribute('href', '/jobs/analyst/ad')
  })

  it('has a friendly empty state pointing to the demo', async () => {
    vi.spyOn(api, 'jobs').mockResolvedValue([])
    renderApp('/jobs')
    expect(await screen.findByText('No jobs yet')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Fjord Grocery demo/ })).toBeInTheDocument()
  })

  it('makes a typed name valid and creates the job', async () => {
    vi.spyOn(api, 'jobs').mockResolvedValue([])
    const created = job({ name: 'data-analyst', employer: 'Acme ApS', has_rubric: false, history: [] })
    const create = vi.spyOn(api, 'createJob').mockResolvedValue(created)
    vi.spyOn(api, 'job').mockResolvedValue(created)
    const { user, location } = renderApp('/jobs')
    const button = screen.getByRole('button', { name: 'Create' })
    expect(button).toBeDisabled()
    await user.type(screen.getByLabelText('Name'), 'Data Analyst')
    expect(screen.getByLabelText('Name')).toHaveValue('data-analyst')
    await user.click(button)
    expect(create).toHaveBeenCalledWith('data-analyst', '', 'Acme ApS')
    expect(await screen.findByRole('heading', { name: 'The job ad' })).toBeInTheDocument()
    expect(location()).toBe('/jobs/data-analyst/ad')
  })

  it('shows why the list could not load', async () => {
    vi.spyOn(api, 'jobs').mockRejectedValue(new Error('Database is locked'))
    renderApp('/jobs')
    expect(await screen.findByText('Database is locked')).toBeInTheDocument()
  })
})

describe('the home page', () => {
  it('starts a demo and opens it', async () => {
    const create = vi.spyOn(api, 'createDemoJob').mockResolvedValue(job())
    vi.spyOn(api, 'job').mockResolvedValue(job({ has_rubric: false, history: [] }))
    const { user, location } = renderApp('/')
    await user.click(screen.getByRole('button', { name: /Fjord Grocery demo/ }))
    expect(create).toHaveBeenCalled()
    expect(await screen.findByRole('heading', { name: 'The job ad' })).toBeInTheDocument()
    expect(location()).toBe('/jobs/fjord-grocery/ad')
  })

  it('says when a page does not exist', () => {
    renderApp('/nowhere')
    expect(screen.getByText("There's nothing here")).toBeInTheDocument()
  })
})
