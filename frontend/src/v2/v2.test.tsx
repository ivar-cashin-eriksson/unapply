import { screen, waitFor, within } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

import { signIn } from '@/lib/account'
import { api, ApiError } from '@/lib/api'
import { board, candidate, connection, DAIRY, fit, listing, questions, reviewForm } from '@/test/fixtures'
import { renderApp } from '@/test/render'

describe('registering (/v2/candidate/setup)', () => {
  it('registers with a username and email, then shows the material', async () => {
    const register = vi.spyOn(api, 'registerCandidate').mockResolvedValue(candidate({ name: 'alex' }))
    vi.spyOn(api, 'candidate').mockResolvedValue(candidate({ name: 'alex', material: [{ name: 'cv.md', size: 2048 }] }))
    const { user, location } = renderApp('/v2')
    await user.click(await screen.findByRole('link', { name: /create an account/i }))
    await user.type(screen.getByLabelText('Username'), 'Alex')
    await user.type(screen.getByLabelText('Email'), 'alex@example.com')
    await user.click(screen.getByRole('button', { name: /create account/i }))
    expect(register).toHaveBeenCalledWith('alex', 'alex@example.com')
    await waitFor(() => expect(location()).toBe('/v2/candidate/setup/material'))
    expect(await screen.findByRole('link', { name: 'cv.md' })).toBeInTheDocument()
  })

  it('says why registering failed', async () => {
    vi.spyOn(api, 'registerCandidate').mockRejectedValue(new ApiError(409, 'alex@example.com is already registered'))
    const { user } = renderApp('/v2/candidate/setup/account')
    await user.type(await screen.findByLabelText('Username'), 'alex')
    await user.type(screen.getByLabelText('Email'), 'alex@example.com')
    await user.click(screen.getByRole('button', { name: /create account/i }))
    expect(await screen.findByRole('alert')).toHaveTextContent('already registered')
  })

  it('sends a visitor who is not registered back to the first step', async () => {
    const { location } = renderApp('/v2/candidate/setup/review')
    await waitFor(() => expect(location()).toBe('/v2/candidate/setup/account'))
  })

  it('builds the profile from the material', async () => {
    signIn('candidate', 'alex')
    vi.spyOn(api, 'candidate').mockResolvedValue(candidate({ name: 'alex' }))
    const extract = vi.spyOn(api, 'extract').mockResolvedValue({} as Awaited<ReturnType<typeof api.extract>>)
    vi.spyOn(api, 'review').mockResolvedValue(reviewForm())
    const { user, location } = renderApp('/v2/candidate/setup/material')
    await user.click(await screen.findByRole('button', { name: /build my profile/i }))
    expect(extract).toHaveBeenCalledWith('alex')
    await waitFor(() => expect(location()).toBe('/v2/candidate/setup/review'))
  })

  it('has three steps, and sends the old questions step to Home', async () => {
    signIn('candidate', 'alex')
    vi.spyOn(api, 'questions').mockResolvedValue(questions({ waiting: [], answered: [] }))
    vi.spyOn(api, 'prepareQuestions').mockResolvedValue(questions({ waiting: [], answered: [] }))
    const { location } = renderApp('/v2/candidate/setup/questions')
    await waitFor(() => expect(location()).toBe('/v2/candidate'))
  })
})

describe('saying what you are looking for (/v2/candidate/setup/preferences)', () => {
  it('starts from what the material says, and saves the changes on finishing', async () => {
    signIn('candidate', 'alex')
    vi.spyOn(api, 'review').mockResolvedValue(reviewForm())
    const save = vi.spyOn(api, 'saveReview').mockResolvedValue(undefined as never)
    vi.spyOn(api, 'questions').mockResolvedValue(questions({ waiting: [] }))
    const { user, location } = renderApp('/v2/candidate/setup/preferences')
    expect(await screen.findByText(/We filled in what your material says/)).toBeInTheDocument()
    const where = screen.getByRole('list', { name: 'Locations: added' })
    expect(within(where).getByText('Copenhagen')).toBeInTheDocument()
    expect(screen.getByRole('checkbox', { name: 'Hybrid' })).toBeChecked()

    await user.type(screen.getByRole('textbox', { name: 'Locations' }), 'Aarhus{Enter}')
    await user.click(screen.getByRole('checkbox', { name: 'Remote' }))
    await user.type(screen.getByRole('textbox', { name: 'Lowest yearly salary' }), '650000')
    expect(screen.getByRole('textbox', { name: 'Lowest yearly salary' })).toHaveValue('650,000')
    await user.click(screen.getByRole('button', { name: 'Remove EU' }))
    await user.type(screen.getByRole('textbox', { name: 'Work permits' }), 'dk{Enter}')
    await user.type(screen.getByRole('textbox', { name: 'Dealbreakers' }), 'No on-call, ever{Enter}')
    await user.click(screen.getByRole('button', { name: /finish/i }))

    expect(save).toHaveBeenCalledWith('alex', {
      ...reviewForm(),
      approve: true,
      preferences: {
        locations: ['Copenhagen', 'Aarhus'],
        work_modes: ['hybrid', 'remote'],
        salary_min: 650000,
        salary_currency: 'DKK',
        work_permits: ['DK'],
        dealbreakers: ['No on-call, ever'],
      },
    })
    await waitFor(() => expect(location()).toBe('/v2/candidate/setup/jobs'))
  })
})

describe('connecting to jobs that fit (/v2/candidate/setup/jobs)', () => {
  const BERLIN = listing({ name: 'board-berlin', company: 'Tidevand Software GmbH', title: 'Backend Developer', locations: ['Berlin'] })
  const setUp = () => {
    signIn('candidate', 'alex')
    vi.spyOn(api, 'board').mockResolvedValue(board({ listings: [listing(), DAIRY, BERLIN] }))
    vi.spyOn(api, 'fits').mockResolvedValue([
      fit(),
      fit({ job: DAIRY.name, band: 'good' }),
      fit({ job: BERLIN.name, band: 'partial', missed: [{ filter: 'location', label: 'Location: Berlin' }] }),
    ])
    vi.spyOn(api, 'connections').mockResolvedValue([])
    vi.spyOn(api, 'review').mockResolvedValue(reviewForm())
    vi.spyOn(api, 'questions').mockResolvedValue(questions({ waiting: [] }))
  }

  it('lists the jobs that fit best first, and those asking for more out of the way', async () => {
    setUp()
    renderApp('/v2/candidate/setup/jobs')
    const list = await screen.findByRole('list', { name: 'Jobs that fit you' })
    const titles = within(list).getAllByRole('heading').map((h) => h.textContent)
    expect(titles).toEqual(['Senior Data Scientist, Pricing and Forecasting', 'Junior Data Scientist'])
    expect(within(list).getByText('Strong fit')).toBeInTheDocument()
    expect(within(list).getByText(/Fjord Grocery runs 85 grocery stores/)).toBeInTheDocument()
    expect(screen.queryByText('Backend Developer')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: /finish/i })).toBeDisabled()
  })

  it('connects in one click, can withdraw, and finishes on Home once connected', async () => {
    setUp()
    const connect = vi.spyOn(api, 'connect').mockResolvedValue(connection())
    const withdraw = vi.spyOn(api, 'withdraw').mockResolvedValue(undefined)
    const { user, location } = renderApp('/v2/candidate/setup/jobs')
    await user.click(await screen.findByRole('button', { name: 'Connect to Junior Data Scientist at Smørblomst Mejeri' }))
    expect(connect).toHaveBeenCalledWith('alex', DAIRY.name)
    expect(screen.getByText('Connected to 1 job')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Withdraw from Junior Data Scientist at Smørblomst Mejeri' }))
    expect(withdraw).toHaveBeenCalledWith('alex', DAIRY.name)
    expect(screen.getByRole('button', { name: /finish/i })).toBeDisabled()

    await user.click(screen.getByRole('button', { name: /^2 more|^1 more/ }))
    await user.click(screen.getByRole('button', { name: 'Connect to Backend Developer at Tidevand Software GmbH' }))
    expect(screen.getByText('Location: Berlin')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /finish/i }))
    await waitFor(() => expect(location()).toBe('/v2/candidate'))
  })

  it('offers the demo jobs when the board is empty', async () => {
    setUp()
    const fill = vi.spyOn(api, 'createBoardDemo').mockResolvedValue({ jobs: ['board-fjord-grocery'] })
    vi.spyOn(api, 'board').mockImplementation(async () => (fill.mock.calls.length ? board() : board({ listings: [], total: 0 })))
    const { user } = renderApp('/v2/candidate/setup/jobs')
    await user.click(await screen.findByRole('button', { name: 'Put the demo jobs on the board' }))
    expect(fill).toHaveBeenCalled()
    expect(await screen.findByRole('list', { name: 'Jobs that fit you' })).toBeInTheDocument()
  })
})

describe('questions on Home (/v2/candidate)', () => {
  it('says when John has no answers to the questions', async () => {
    signIn('candidate', 'alex')
    vi.spyOn(api, 'questions').mockResolvedValue(questions())
    vi.spyOn(api, 'demoAnswers').mockResolvedValue({ answers: {} })
    const { user } = renderApp('/v2/candidate')
    await user.click(await screen.findByRole('button', { name: /fill in john's answers/i }))
    expect(await screen.findByRole('alert')).toHaveTextContent("Fill in John's review")
  })

  it("prepares questions, answers them with John's answers and sends them", async () => {
    signIn('candidate', 'alex')
    const asked = vi.spyOn(api, 'questions').mockResolvedValue(questions({ waiting: [], answered: [] }))
    vi.spyOn(api, 'prepareQuestions').mockResolvedValue(questions())
    vi.spyOn(api, 'demoAnswers').mockResolvedValue({ answers: { sql: 'A window function.', spark: 'On 2 TB.' } })
    const answer = vi.spyOn(api, 'answer').mockResolvedValue(undefined as never)
    const { user } = renderApp('/v2/candidate')
    expect(await screen.findByRole('button', { name: 'Send answers' })).toBeDisabled()
    await user.click(screen.getByRole('button', { name: /fill in john's answers/i }))
    expect(await screen.findByDisplayValue('A window function.')).toBeInTheDocument()
    asked.mockResolvedValue(questions({ waiting: [], answered: [{ id: 1, skill: 'sql', text: 'A query?', answer: 'A window function.', category: 'technology', level: 4 }] }))
    await user.click(screen.getByRole('button', { name: 'Send 2 answers' }))
    expect(answer).toHaveBeenCalledWith('alex', { answers: { sql: 'A window function.', spark: 'On 2 TB.' } })
    expect(await screen.findByRole('status')).toHaveTextContent('your answers are in your profile')
  })

  it('shows nothing once no questions are waiting', async () => {
    signIn('candidate', 'alex')
    vi.spyOn(api, 'questions').mockResolvedValue(questions({ waiting: [], answered: [{ id: 1, skill: 'sql', text: 'A query?', answer: 'A window function.', category: 'technology', level: 4 }] }))
    renderApp('/v2/candidate')
    expect(await screen.findByRole('heading', { name: 'Hi alex' })).toBeInTheDocument()
    await waitFor(() => expect(screen.queryByText('Preparing your questions')).not.toBeInTheDocument())
    expect(screen.queryByRole('heading', { name: 'A few questions' })).not.toBeInTheDocument()
  })
})

describe('signing in (/v2/sign-in)', () => {
  it('signs in by email and goes Home once set up', async () => {
    vi.spyOn(api, 'signInCandidate').mockResolvedValue({ name: 'alex' })
    vi.spyOn(api, 'candidate').mockResolvedValue(candidate({ name: 'alex', has_profile: true, approved: true }))
    vi.spyOn(api, 'connections').mockResolvedValue([connection()])
    const { user, location } = renderApp('/v2/sign-in')
    await user.type(await screen.findByLabelText('Email'), 'alex@example.com')
    await user.click(screen.getByRole('button', { name: /sign in/i }))
    await waitFor(() => expect(location()).toBe('/v2/candidate'))
    expect(await screen.findByRole('heading', { name: 'Hi alex' })).toBeInTheDocument()
  })

  it('finishes setting up by connecting to a job, if there is none yet', async () => {
    vi.spyOn(api, 'signInCandidate').mockResolvedValue({ name: 'alex' })
    vi.spyOn(api, 'candidate').mockResolvedValue(candidate({ name: 'alex', has_profile: true, approved: true }))
    vi.spyOn(api, 'connections').mockResolvedValue([])
    const { user, location } = renderApp('/v2/sign-in')
    await user.type(await screen.findByLabelText('Email'), 'alex@example.com')
    await user.click(screen.getByRole('button', { name: /sign in/i }))
    await waitFor(() => expect(location()).toBe('/v2/candidate/setup/jobs'))
  })

  it('continues setting up where the candidate left off', async () => {
    vi.spyOn(api, 'signInCandidate').mockResolvedValue({ name: 'alex' })
    vi.spyOn(api, 'candidate').mockResolvedValue(candidate({ name: 'alex', has_profile: true, approved: false }))
    vi.spyOn(api, 'review').mockResolvedValue(reviewForm())
    const { user, location } = renderApp('/v2/sign-in')
    await user.type(await screen.findByLabelText('Email'), 'alex@example.com')
    await user.click(screen.getByRole('button', { name: /sign in/i }))
    await waitFor(() => expect(location()).toBe('/v2/candidate/setup/review'))
  })

  it('says when nobody registered with the email', async () => {
    vi.spyOn(api, 'signInCandidate').mockRejectedValue(new ApiError(404, 'Nobody has registered with that email.'))
    const { user } = renderApp('/v2/sign-in')
    await user.type(await screen.findByLabelText('Email'), 'nobody@example.com')
    await user.click(screen.getByRole('button', { name: /sign in/i }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Nobody has registered')
  })

  it('sends a signed-out visitor from the app to sign in', async () => {
    const { location } = renderApp('/v2/candidate')
    await waitFor(() => expect(location()).toBe('/v2/sign-in'))
  })
})

describe('the everyday app (made-up data for now)', () => {
  it('shows the jobs waiting for the candidate on Home', async () => {
    signIn('candidate', 'alex')
    renderApp('/v2/candidate')
    expect(await screen.findByRole('link', { name: /reply/i })).toHaveAttribute('href', '/v2/candidate/jobs/northwind-analytics-engineer')
    expect(screen.getByRole('link', { name: /write it/i })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /prepare/i })).toBeInTheDocument()
  })

  it('lets a candidate opt in to a job from Find jobs', async () => {
    signIn('candidate', 'alex')
    const { user } = renderApp('/v2/candidate/jobs?tab=find')
    const [first] = await screen.findAllByRole('button', { name: 'Opt in' })
    await user.click(first)
    expect(screen.getByRole('button', { name: /opted in/i })).toBeInTheDocument()
  })

  it('shows what a filled job asked for that the candidate lacked', async () => {
    signIn('candidate', 'alex')
    renderApp('/v2/candidate/jobs/oresund-data-engineer')
    expect(await screen.findByRole('heading', { name: /didn't have/i })).toBeInTheDocument()
  })

  it('never shows the candidate a skill estimate (docs/decisions.md)', async () => {
    signIn('candidate', 'alex')
    renderApp('/v2/candidate/profile')
    expect((await screen.findAllByRole('radiogroup')).length).toBeGreaterThan(0)
    expect(document.querySelector('[aria-label*="evidence"]')).toBeNull()
  })

  it('renders every page without crashing', async () => {
    signIn('candidate', 'alex')
    for (const path of ['/v2/candidate/grow', '/v2/candidate/profile', '/v2/components']) {
      const { unmount } = renderApp(path)
      expect((await screen.findAllByRole('heading', { level: 1 })).length).toBeGreaterThan(0)
      unmount()
    }
  })
})
