import { screen, waitFor, within } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

import { signIn } from '@/lib/account'
import { api, ApiError } from '@/lib/api'
import type { Connection, Discoverability, Fit, ReviewForm } from '@/lib/types'
import { board, candidate, connection, dashboard, DAIRY, fit, listing, profile, progressed, questions, reviewForm } from '@/test/fixtures'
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

/** Everything Home loads, faked; by default one job connected and nothing else yet. */
function home({ connections = [connection()], fits = [fit(), fit({ job: DAIRY.name, band: 'good' })], demo = false }: { connections?: Connection[]; fits?: Fit[]; demo?: boolean } = {}) {
  signIn('candidate', 'alex')
  vi.spyOn(api, 'candidate').mockResolvedValue(candidate({ name: 'alex', has_profile: true, approved: true, demo }))
  vi.spyOn(api, 'connections').mockResolvedValue(connections)
  vi.spyOn(api, 'invitations').mockResolvedValue([])
  vi.spyOn(api, 'board').mockResolvedValue(board())
  vi.spyOn(api, 'fits').mockResolvedValue(fits)
  vi.spyOn(api, 'review').mockResolvedValue(reviewForm())
  vi.spyOn(api, 'dashboard').mockResolvedValue(dashboard())
  vi.spyOn(api, 'questions').mockResolvedValue(questions({ waiting: [], answered: [{ id: 1, skill: 'sql', text: 'A query?', answer: 'Yes.', category: 'technology', level: 4 }] }))
}

/** The rate card's question, whose skill sits in a pill of its own. */
const asked = (skill: string) => (_: string, el: Element | null) => el?.textContent === `How good are you at ${skill}?` && el.classList.contains('font-medium')

describe('Home (/v2/candidate)', () => {
  it("shows what's waiting, what's new and the jobs by stage", async () => {
    home({ connections: [progressed('requested', { connected_at: '2026-11-27T10:00:00' })] })
    renderApp('/v2/candidate')
    expect(await screen.findByRole('heading', { name: 'Your turn' })).toBeInTheDocument()
    expect(screen.getByText('Fjord Grocery ApS asked you to apply')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Apply' })).toHaveAttribute('href', '/v2/candidate/jobs/board-fjord-grocery')
    expect(screen.getByText('Fjord Grocery ApS revealed you for Senior Data Scientist, Pricing and Forecasting')).toBeInTheDocument()
    // Asked to apply is waiting, so it's in "Your turn" and the headline, not in the news.
    expect(screen.queryByText(/asked you to apply for/)).not.toBeInTheDocument()
    expect(screen.getByText('Fjord Grocery ApS wants you to apply.')).toBeInTheDocument()
    const mine = screen.getByRole('list', { name: 'Your jobs' })
    expect(within(mine).getByRole('list', { name: 'Senior Data Scientist, Pricing and Forecasting at Fjord Grocery ApS: Asked to apply' })).toBeInTheDocument()
  })

  it('leads with the most important news, naming each employer once', async () => {
    home({ connections: [progressed('requested')], fits: [fit({ connected: true, place: { rank: 1, of: 13, ranked_at: '2026-11-28T09:00:00' } })] })
    renderApp('/v2/candidate')
    expect(await screen.findByText("Fjord Grocery ApS wants you to apply, and you're the top candidate there.")).toBeInTheDocument()
  })

  it('says when all is quiet', async () => {
    home()
    renderApp('/v2/candidate')
    expect(await screen.findByText('All quiet for now. 1 employer has your profile.')).toBeInTheDocument()
  })

  it('celebrates a reveal with a big banner, once', async () => {
    home({ connections: [progressed('revealed')] })
    const { user, unmount } = renderApp('/v2/candidate')
    const banner = await screen.findByRole('region', { name: 'Fjord Grocery ApS revealed you!' })
    await user.click(within(banner).getByRole('button', { name: 'Nice!' }))
    expect(screen.queryByRole('region', { name: 'Fjord Grocery ApS revealed you!' })).not.toBeInTheDocument()
    unmount()
    renderApp('/v2/candidate')
    expect(await screen.findByRole('heading', { name: "What's new" })).toBeInTheDocument()
    expect(screen.queryByRole('region', { name: 'Fjord Grocery ApS revealed you!' })).not.toBeInTheDocument()
  })

  it('has no "Your turn" while nothing is waiting', async () => {
    home()
    renderApp('/v2/candidate')
    expect(await screen.findByRole('heading', { name: "What's new" })).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Your turn' })).not.toBeInTheDocument()
  })

  it('celebrates a good place as news, never with a number, and stays quiet about the rest', async () => {
    home({
      connections: [connection(), connection({ job: DAIRY.name, listing: DAIRY })],
      fits: [
        fit({ connected: true, place: { rank: 2, of: 30, ranked_at: '2026-11-28T09:00:00' } }),
        fit({ job: DAIRY.name, connected: true, place: { rank: 7, of: 9, ranked_at: '2026-11-28T09:00:00' } }),
      ],
    })
    renderApp('/v2/candidate')
    expect(await screen.findByText("You're in the top 3 for Senior Data Scientist, Pricing and Forecasting at Fjord Grocery ApS!")).toBeInTheDocument()
    expect(screen.queryByText(/Junior Data Scientist at Smørblomst Mejeri!/)).not.toBeInTheDocument()
    expect(document.body).not.toHaveTextContent(/#\d|of 30|of 9/)
  })

  it('offers new jobs that fit, to connect to in one click', async () => {
    home()
    const connect = vi.spyOn(api, 'connect').mockResolvedValue(connection({ job: DAIRY.name }))
    const { user } = renderApp('/v2/candidate')
    const fresh = await screen.findByRole('list', { name: 'New jobs that fit' })
    expect(within(fresh).getAllByRole('heading').map((h) => h.textContent)).toEqual(['Junior Data Scientist'])
    await user.click(within(fresh).getByRole('button', { name: /^Connect to Junior Data Scientist/ }))
    expect(connect).toHaveBeenCalledWith('alex', DAIRY.name)
    expect(within(fresh).getByRole('button', { name: /^Withdraw from Junior Data Scientist/ })).toBeInTheDocument()
  })

  it('asks for one skill at a time, the one the jobs ask for most, and saves the level', async () => {
    home()
    const save = vi.spyOn(api, 'saveReview').mockResolvedValue(undefined as never)
    const { user } = renderApp('/v2/candidate')
    expect(await screen.findByText(asked('python'))).toBeInTheDocument()
    expect(screen.getByText('1 of your jobs ask for it. Jobs rank you on your own levels.')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Rate them all on your profile' })).toHaveAttribute('href', '/v2/candidate/profile')
    const rated = reviewForm({ skills: reviewForm().skills.map((x) => (x.name === 'python' ? { ...x, level: 4 } : x)) })
    vi.spyOn(api, 'review').mockResolvedValue(rated)
    await user.click(within(screen.getByRole('radiogroup', { name: /python/i })).getByRole('radio', { name: /4/ }))
    expect(save.mock.calls[0][1].skills.find((x) => x.name === 'python')?.level).toBe(4)
    expect(save.mock.calls[0][1].approve).toBe(true)
    expect(await screen.findByText(asked('cobol'))).toBeInTheDocument()
  })

  it('adds a skill the jobs ask for, to rate next', async () => {
    home()
    const save = vi.spyOn(api, 'saveReview').mockResolvedValue(undefined as never)
    const { user } = renderApp('/v2/candidate')
    await user.click(await screen.findByRole('button', { name: 'I have databricks' }))
    expect(save.mock.calls[0][1].add_skills).toEqual([{ name: 'databricks', level: null, note: 'Added from Home.' }])
  })

  it('keeps an added skill in its card, to rate right there', async () => {
    home()
    const save = vi.spyOn(api, 'saveReview').mockResolvedValue(undefined as never)
    vi.spyOn(api, 'review').mockResolvedValueOnce(reviewForm())
    const { user } = renderApp('/v2/candidate')
    vi.spyOn(api, 'review').mockResolvedValue(reviewForm({ add_skills: [{ name: 'databricks', level: null, note: 'Added from Home.' }] }))
    await user.click(await screen.findByRole('button', { name: 'I have databricks' }))
    const card = screen.getByRole('list', { name: "Skills jobs ask for that you don't list" })
    expect(await within(card).findByText('Added: rate it')).toBeInTheDocument()
    // Not asked about in the one-at-a-time card as well.
    expect(screen.getByText(asked('python'))).toBeInTheDocument()
    await user.click(within(card).getByRole('button', { name: /^databricks level: .*Change$/ }))
    await user.click(within(await screen.findByRole('listbox', { name: 'Levels' })).getAllByRole('option')[2])
    expect(save.mock.calls[1][1].add_skills).toEqual([{ name: 'databricks', level: 3, note: 'Added from Home.' }])
  })

  it('marks jobs posted since the last visit, and those that fit and close soon', async () => {
    localStorage.setItem('unapply.v2.home.visit.alex', '2026-11-20T00:00:00.000Z')
    const soon = new Date(Date.now() + 3 * 86_400_000).toISOString().slice(0, 10)
    home()
    vi.spyOn(api, 'board').mockResolvedValue(board({ listings: [listing(), { ...DAIRY, closes_on: soon }] }))
    renderApp('/v2/candidate')
    const fresh = await screen.findByRole('list', { name: 'New jobs that fit' })
    expect(within(fresh).getByText('New')).toBeInTheDocument()
    expect(within(fresh).getByText('Closes in 3 days')).toBeInTheDocument()
  })

  it('passes on a job for good with "Not for me"', async () => {
    home()
    const { user, unmount } = renderApp('/v2/candidate')
    await user.click(await screen.findByRole('button', { name: 'Not for me: Junior Data Scientist at Smørblomst Mejeri' }))
    expect(screen.queryByRole('list', { name: 'New jobs that fit' })).not.toBeInTheDocument()
    unmount()
    renderApp('/v2/candidate')
    expect(await screen.findByRole('heading', { name: "What's new" })).toBeInTheDocument()
    expect(screen.queryByText('Junior Data Scientist')).not.toBeInTheDocument()
  })

  it('says which of the jobs asks for what a question is about', async () => {
    home()
    vi.spyOn(api, 'questions').mockResolvedValue(questions())
    renderApp('/v2/candidate')
    expect(await screen.findByRole('button', { name: 'sql: Fjord Grocery ApS asks for it' })).toBeInTheDocument()
  })

  it('plays the employers in the demo: ranks, then reveals and asks the best placed to apply', async () => {
    home({ demo: true })
    const match = vi.spyOn(api, 'match').mockResolvedValue(undefined as never)
    vi.spyOn(api, 'profile').mockResolvedValue(profile())
    const reveal = vi.spyOn(api, 'reveal').mockResolvedValue(undefined as never)
    const ask = vi.spyOn(api, 'requestApplication').mockResolvedValue(undefined as never)
    const { user } = renderApp('/v2/candidate')
    vi.spyOn(api, 'fits').mockResolvedValue([fit({ connected: true, place: { rank: 1, of: 13, ranked_at: '2026-11-28T09:00:00' } })])
    await user.click(await screen.findByRole('button', { name: 'Play the employers' }))
    await waitFor(() => expect(ask).toHaveBeenCalledWith('board-fjord-grocery', 'profile-1'))
    expect(match).toHaveBeenCalledWith('board-fjord-grocery', 'baseline')
    expect(reveal).toHaveBeenCalledWith('board-fjord-grocery', 'profile-1')
  })
})

describe('questions on Home (/v2/candidate)', () => {
  it('says when John has no answers to the questions', async () => {
    home()
    vi.spyOn(api, 'questions').mockResolvedValue(questions())
    vi.spyOn(api, 'demoAnswers').mockResolvedValue({ answers: {} })
    const { user } = renderApp('/v2/candidate')
    await user.click(await screen.findByRole('button', { name: /fill in john's answers/i }))
    expect(await screen.findByRole('alert')).toHaveTextContent("Fill in John's review")
  })

  it("prepares questions, answers them with John's answers and sends them", async () => {
    home()
    const asked = vi.spyOn(api, 'questions').mockResolvedValue(questions({ waiting: [], answered: [] }))
    vi.spyOn(api, 'prepareQuestions').mockResolvedValue(questions())
    vi.spyOn(api, 'demoAnswers').mockResolvedValue({ answers: { sql: 'A window function.', spark: 'On 2 TB.' } })
    const answer = vi.spyOn(api, 'answer').mockResolvedValue(undefined as never)
    const { user } = renderApp('/v2/candidate')
    expect(await screen.findByRole('button', { name: 'Send answers' })).toBeDisabled()
    await user.click(screen.getByRole('button', { name: /fill in john's answers/i }))
    expect(await screen.findByText('Your answer: A window function.')).toBeInTheDocument()
    asked.mockResolvedValue(questions({ waiting: [], answered: [{ id: 1, skill: 'sql', text: 'A query?', answer: 'A window function.', category: 'technology', level: 4 }] }))
    await user.click(screen.getByRole('button', { name: 'Send 2 answers' }))
    expect(answer).toHaveBeenCalledWith('alex', { answers: { sql: 'A window function.', spark: 'On 2 TB.' } })
    expect(await screen.findByRole('status')).toHaveTextContent('your answers are in your profile')
  })

  it('shows a short row per question, opening the question to answer it', async () => {
    home()
    vi.spyOn(api, 'questions').mockResolvedValue(questions())
    const { user } = renderApp('/v2/candidate')
    const row = await screen.findByRole('button', { name: /^sql/ })
    expect(screen.queryByLabelText('Tell us about a SQL query you wrote that you are proud of.')).not.toBeInTheDocument()
    await user.click(row)
    await user.type(screen.getByLabelText('Tell us about a SQL query you wrote that you are proud of.'), 'A window function.')
    await user.click(row)
    expect(screen.getByText('Your answer: A window function.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Send 1 answer' })).toBeEnabled()
  })

  it('shows the first four questions, and the rest on request', async () => {
    home()
    const five = questions()
    for (const skill of ['dbt', 'git', 'looker']) five.waiting.push({ ...five.waiting[0], skill, text: `Which ${skill}?` })
    vi.spyOn(api, 'questions').mockResolvedValue(five)
    const { user } = renderApp('/v2/candidate')
    await user.click(await screen.findByRole('button', { name: 'Show 1 more question' }))
    expect(screen.getByRole('button', { name: /^looker/ })).toBeInTheDocument()
  })

  it('puts first the questions jobs ask for, saying who asks', async () => {
    home()
    const q = questions()
    q.waiting.unshift({ ...q.waiting[0], skill: 'git', why: 'Nothing in your documents shows this yet.' })
    vi.spyOn(api, 'questions').mockResolvedValue(q)
    renderApp('/v2/candidate')
    const rows = within(await screen.findByRole('list', { name: 'Questions' })).getAllByRole('button')
    expect(rows.map((r) => r.getAttribute('aria-label'))).toEqual([
      'sql: Fjord Grocery ApS asks for it',
      'git: Nothing in your documents shows this yet.',
      'spark: Your documents mention it but say little about how you used it.',
    ])
  })

  it('shows nothing once no questions are waiting', async () => {
    home()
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
    home()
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

const OLD = listing({ name: 'board-old', title: 'Data Analyst', company: 'Bogreol Online ApS', filled_at: '2026-12-01T09:00:00' })

describe('Jobs (/v2/candidate/jobs)', () => {
  it('lists what waits, the open jobs with a good place cheered, and the closed ones', async () => {
    home({
      connections: [
        progressed('requested'),
        connection({ job: DAIRY.name, listing: DAIRY, unread_messages: 2 }),
        connection({ job: OLD.name, listing: OLD, filled_at: OLD.filled_at }),
      ],
      fits: [fit({ connected: true }), fit({ job: DAIRY.name, connected: true, place: { rank: 1, of: 13, ranked_at: '2026-11-28T09:00:00' } })],
    })
    renderApp('/v2/candidate/jobs')
    expect(await screen.findByText('Fjord Grocery ApS asked you to apply')).toBeInTheDocument()
    const open = screen.getByRole('list', { name: 'Open jobs' })
    expect(within(open).getByText("You're the top candidate!")).toBeInTheDocument()
    expect(within(open).getByText('2 new')).toBeInTheDocument()
    expect(within(open).getByRole('link', { name: 'Junior Data Scientist' })).toHaveAttribute('href', '/v2/candidate/jobs/board-smoerblomst-dairy')
    expect(within(screen.getByRole('list', { name: 'Closed jobs' })).getByText('Filled')).toBeInTheDocument()
  })

  it('sends a candidate with no jobs to find one', async () => {
    home({ connections: [] })
    const { user } = renderApp('/v2/candidate/jobs')
    await user.click(await screen.findByRole('button', { name: /find jobs/i }))
    expect(await screen.findByRole('list', { name: 'Jobs that fit you' })).toBeInTheDocument()
  })

  it('finds jobs by search and work mode, and connects in one click', async () => {
    home({ connections: [] })
    vi.spyOn(api, 'board').mockResolvedValue(board({ listings: [listing(), { ...DAIRY, work_modes: ['onsite'] }] }))
    const connect = vi.spyOn(api, 'connect').mockResolvedValue(connection())
    const { user } = renderApp('/v2/candidate/jobs?tab=find')
    const list = await screen.findByRole('list', { name: 'Jobs that fit you' })
    expect(within(list).getAllByRole('heading')).toHaveLength(2)
    await user.click(screen.getByRole('checkbox', { name: /on site/i }))
    expect(within(list).getAllByRole('heading').map((h) => h.textContent)).toEqual(['Junior Data Scientist'])
    await user.click(screen.getByRole('checkbox', { name: /on site/i }))
    await user.type(screen.getByLabelText('Search jobs'), 'pricing')
    expect(within(list).getAllByRole('heading').map((h) => h.textContent)).toEqual(['Senior Data Scientist, Pricing and Forecasting'])
    await user.click(screen.getByRole('button', { name: 'Connect to Senior Data Scientist, Pricing and Forecasting at Fjord Grocery ApS' }))
    expect(connect).toHaveBeenCalledWith('alex', 'board-fjord-grocery')
  })

  it("folds away jobs whose requirements the candidate doesn't meet", async () => {
    home({ connections: [], fits: [fit(), fit({ job: DAIRY.name, missed: [{ filter: 'work_permit', label: 'Needs an EU work permit' }] })] })
    const { user } = renderApp('/v2/candidate/jobs?tab=find')
    expect(await screen.findByText(/1 job fits you, and 1 more ask/)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /1 more that ask/ }))
    expect(within(screen.getByRole('list', { name: "Jobs that ask for something you don't have or want" })).getByText('Needs an EU work permit')).toBeInTheDocument()
  })
})

/** A job's own page, with the calls it makes mocked. */
function jobPage({ connections = [] as Connection[], fitted = fit(), listed = listing() } = {}) {
  signIn('candidate', 'alex')
  vi.spyOn(api, 'listing').mockResolvedValue(listed)
  vi.spyOn(api, 'fit').mockResolvedValue(fitted)
  vi.spyOn(api, 'connections').mockResolvedValue(connections)
  vi.spyOn(api, 'invitations').mockResolvedValue([])
  vi.spyOn(api, 'review').mockResolvedValue(reviewForm())
  vi.spyOn(api, 'prep').mockResolvedValue([{ question: 'How do you validate a forecast?', skill: 'time series forecasting', why: 'The ad asks for it.', experiences: [] }])
  vi.spyOn(api, 'candidateThread').mockResolvedValue({ messages: [], unread: 0 })
}

describe("a job's page (/v2/candidate/jobs/:job)", () => {
  it('connects in one click, and can withdraw', async () => {
    jobPage()
    const connect = vi.spyOn(api, 'connect').mockResolvedValue(connection())
    const { user } = renderApp('/v2/candidate/jobs/board-fjord-grocery')
    expect(await screen.findByRole('heading', { name: 'Connect to apply' })).toBeInTheDocument()
    vi.spyOn(api, 'connections').mockResolvedValue([connection()])
    await user.click(screen.getByRole('button', { name: 'Connect' }))
    expect(connect).toHaveBeenCalledWith('alex', 'board-fjord-grocery')
    expect(await screen.findByRole('heading', { name: "You're connected" })).toBeInTheDocument()
    expect(screen.getByRole('list', { name: 'Where you are: Connected' })).toBeInTheDocument()
    expect(await screen.findByText('How do you validate a forecast?')).toBeInTheDocument()
  })

  it('shows the ad and which of its skills the candidate has', async () => {
    jobPage()
    renderApp('/v2/candidate/jobs/board-fjord-grocery')
    expect(await screen.findByText('Hands-on experience with time series forecasting in production.')).toBeInTheDocument()
    expect(screen.getByText('You have 1 of the 3 skills it names')).toBeInTheDocument()
  })

  it('applies with a letter once asked', async () => {
    jobPage({ connections: [progressed('requested')] })
    const apply = vi.spyOn(api, 'apply').mockResolvedValue(progressed('applied'))
    const { user } = renderApp('/v2/candidate/jobs/board-fjord-grocery')
    const send = await screen.findByRole('button', { name: 'Send my application' })
    expect(send).toBeDisabled()
    await user.type(screen.getByLabelText('Cover letter'), 'I would like to apply.')
    vi.spyOn(api, 'connections').mockResolvedValue([progressed('applied')])
    await user.click(send)
    expect(apply).toHaveBeenCalledWith('alex', 'board-fjord-grocery', 'I would like to apply.', [])
    expect(await screen.findByRole('heading', { name: 'You applied' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'cv.md' })).toBeInTheDocument()
  })

  it('attaches files to an application, and takes one off again', async () => {
    jobPage({ connections: [progressed('requested')] })
    const apply = vi.spyOn(api, 'apply').mockResolvedValue(progressed('applied'))
    const { user } = renderApp('/v2/candidate/jobs/board-fjord-grocery')
    const cv = new File(['# Alex'], 'cv.md', { type: 'text/markdown' })
    const extra = new File(['x'], 'notes.txt', { type: 'text/plain' })
    await user.upload(await screen.findByLabelText('Add files'), [cv, extra])
    await user.click(screen.getByRole('button', { name: 'Remove notes.txt' }))
    await user.click(screen.getByRole('button', { name: 'Send my application' }))
    expect(apply).toHaveBeenCalledWith('alex', 'board-fjord-grocery', '', [cv])
  })

  it('declines a request to apply', async () => {
    jobPage({ connections: [progressed('requested')] })
    const decline = vi.spyOn(api, 'decline').mockResolvedValue(progressed('declined'))
    const { user } = renderApp('/v2/candidate/jobs/board-fjord-grocery')
    vi.spyOn(api, 'connections').mockResolvedValue([progressed('declined')])
    await user.click(await screen.findByRole('button', { name: 'Decline' }))
    expect(decline).toHaveBeenCalledWith('alex', 'board-fjord-grocery')
    expect(await screen.findByRole('heading', { name: 'You declined' })).toBeInTheDocument()
  })

  it('writes to the employer once revealed', async () => {
    jobPage({ connections: [progressed('revealed')] })
    const send = vi.spyOn(api, 'candidateSend').mockResolvedValue({ id: 9, sender: 'candidate', text: 'Hello!', sent_at: '2026-12-12T10:00:00', read_at: null })
    const { user } = renderApp('/v2/candidate/jobs/board-fjord-grocery')
    expect(await screen.findByRole('heading', { name: 'Fjord Grocery ApS revealed you' })).toBeInTheDocument()
    await user.type(await screen.findByLabelText('Message to Fjord Grocery ApS'), 'Hello!')
    await user.click(screen.getByRole('button', { name: 'Send' }))
    expect(send).toHaveBeenCalledWith('alex', 'board-fjord-grocery', 'Hello!')
    expect(within(await screen.findByRole('list', { name: 'Messages with Fjord Grocery ApS' })).getByText('Hello!')).toBeInTheDocument()
  })

  it('cheers a good place, and never gives a number for another', async () => {
    jobPage({ connections: [connection()], fitted: fit({ connected: true, place: { rank: 5, of: 13, ranked_at: '2026-11-28T09:00:00' } }) })
    const { unmount } = renderApp('/v2/candidate/jobs/board-fjord-grocery')
    expect(await screen.findByText(/We show your place when it's a good one/)).toBeInTheDocument()
    expect(screen.queryByText(/\b5\b.*13|top/i)).not.toBeInTheDocument()
    unmount()
    jobPage({ connections: [connection()], fitted: fit({ connected: true, place: { rank: 2, of: 13, ranked_at: '2026-11-28T09:00:00' } }) })
    renderApp('/v2/candidate/jobs/board-fjord-grocery')
    expect(await screen.findByText("You're in the top 3!")).toBeInTheDocument()
  })

  it('says when a job was filled by someone else', async () => {
    jobPage({ connections: [connection({ filled_at: '2026-12-01T09:00:00' })], listed: listing({ filled_at: '2026-12-01T09:00:00' }) })
    renderApp('/v2/candidate/jobs/board-fjord-grocery')
    expect(await screen.findByRole('heading', { name: 'This job has been filled' })).toBeInTheDocument()
  })
})

const FOUND_OFF: Discoverability = {
  on: false,
  enabled_at: null,
  disabled_at: null,
  seniorities: [],
  locations: [],
  work_modes: [],
  skills: [],
  title_words: [],
  salary_min: null,
  salary_currency: null,
}

/** The profile page, with the calls it makes mocked. */
function profilePage(form: Partial<ReviewForm> = {}) {
  signIn('candidate', 'alex')
  vi.spyOn(api, 'candidate').mockResolvedValue(candidate({ name: 'alex', has_profile: true, approved: true }))
  vi.spyOn(api, 'review').mockResolvedValue({ ...reviewForm(), approve: true, ...form })
  vi.spyOn(api, 'profile').mockRejectedValue(new Error('no profile in this test'))
  vi.spyOn(api, 'contact').mockResolvedValue({ name: 'Alex Jensen', email: 'alex@example.com', phone: null })
  vi.spyOn(api, 'discoverability').mockResolvedValue(FOUND_OFF)
}

describe('Profile (/v2/candidate/profile)', () => {
  it('shows the profile as in setup: the glance card on top, its parts as tabs', async () => {
    profilePage()
    const { user } = renderApp('/v2/candidate/profile')
    expect(await screen.findByRole('group', { name: 'Timeline' })).toBeInTheDocument()
    expect(screen.getByText('At a glance')).toBeInTheDocument()
    for (const name of ['Profile', 'Preferences', 'How employers see you', 'Material'])
      expect(screen.getByRole('tab', { name })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Experience' })).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Skills' })).not.toBeInTheDocument()
    await user.click(screen.getByRole('tab', { name: 'Skills' }))
    expect(screen.getByRole('heading', { name: 'Skills' })).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: /Edit everything/ })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Save changes' })).not.toBeInTheDocument()
  })

  it('opens an experience from the timeline, from another tab', async () => {
    vi.spyOn(Element.prototype, 'scrollIntoView').mockImplementation(() => {})
    profilePage()
    const { user } = renderApp('/v2/candidate/profile')
    await user.click(await screen.findByRole('tab', { name: 'About you' }))
    await user.click(within(screen.getByRole('group', { name: 'Timeline' })).getByRole('button', { name: /Data Scientist, Nordic Retail Group/ }))
    const experience = screen.getByRole('heading', { name: 'Experience' }).closest('section')!
    expect(within(experience).getByRole('button', { name: /^Data Scientist/ })).toHaveAttribute('aria-expanded', 'true')
  })

  it('saves a change from a bar, approving the profile again, or undoes it', async () => {
    profilePage()
    const save = vi.spyOn(api, 'saveReview').mockResolvedValue(undefined as never)
    const { user } = renderApp('/v2/candidate/profile')
    await user.click(await screen.findByRole('tab', { name: 'Skills' }))
    const skills = screen.getByRole('heading', { name: 'Skills' }).closest('section')!
    await user.click(within(skills).getByRole('button', { name: 'Open all' }))
    await user.click(within(screen.getByRole('radiogroup', { name: 'cobol level' })).getByRole('radio', { name: /^1/ }))
    expect(screen.getByText(/Saving approves your profile again/)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Undo changes' }))
    expect(screen.queryByRole('button', { name: 'Save changes' })).not.toBeInTheDocument()

    await user.click(screen.getByRole('tab', { name: 'Skills' }))
    await user.click(within(screen.getByRole('heading', { name: 'Skills' }).closest('section')!).getByRole('button', { name: 'Open all' }))
    await user.click(within(screen.getByRole('radiogroup', { name: 'cobol level' })).getByRole('radio', { name: /^1/ }))
    await user.click(screen.getByRole('button', { name: 'Save changes' }))
    const sent = save.mock.calls[0][1]
    expect(sent.skills.find((x) => x.name === 'cobol')?.level).toBe(1)
    expect(sent.approve).toBe(true)
  })

  it('asks to approve a profile not approved yet', async () => {
    profilePage({ approve: false })
    renderApp('/v2/candidate/profile')
    expect(await screen.findByText('Check your new profile and approve it')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Approve profile' })).toBeInTheDocument()
  })

  it('never shows the candidate a skill estimate (docs/decisions.md)', async () => {
    profilePage()
    const { user } = renderApp('/v2/candidate/profile')
    await user.click(await screen.findByRole('tab', { name: 'Skills' }))
    expect(document.querySelector('[aria-label*="evidence"]')).toBeNull()
  })

  it('edits what the candidate looks for in its own tab, saved in place', async () => {
    profilePage()
    const save = vi.spyOn(api, 'saveReview').mockResolvedValue(undefined as never)
    const { user } = renderApp('/v2/candidate/profile?tab=preferences')
    await user.type(await screen.findByLabelText('Locations'), 'Aarhus{Enter}')
    await user.click(screen.getByRole('button', { name: 'Save changes' }))
    expect(save.mock.calls[0][1].preferences.locations).toContain('Aarhus')
    expect(save.mock.calls[0][1].approve).toBe(true)
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Save changes' })).not.toBeInTheDocument())
    expect(screen.getByRole('tab', { name: 'Preferences', selected: true })).toBeInTheDocument()
  })

  it('shows how employers see the candidate: a made-up name and picture, awards, mini levels, and what stays hidden', async () => {
    profilePage({
      achievements: [
        { id: null, keep: true, kind: 'certification', name: 'PRINCE2', issuer: 'Zanzibar Institute', received: '2021', description: 'Passed with merit.', evidence: [], documents: [] },
        { id: null, keep: false, kind: 'award', name: 'Removed prize', issuer: '', received: null, description: '', evidence: [], documents: [] },
      ],
    })
    const identity = vi.spyOn(api, 'identity').mockResolvedValue({ alias: 'Teal Otter', avatar: 7 })
    const { user } = renderApp('/v2/candidate/profile')
    await user.click(await screen.findByRole('tab', { name: 'How employers see you' }))
    expect(await screen.findByText('Teal Otter')).toBeInTheDocument()
    expect(identity).toHaveBeenCalledWith('alex')
    expect(screen.getByRole('list', { name: 'Roles employers see' })).toHaveTextContent('Data Scientist, Nordic Retail Group')
    const awards = screen.getByRole('list', { name: 'Awards and certifications employers see' })
    expect(awards).toHaveTextContent('PRINCE2')
    expect(awards).toHaveTextContent('Zanzibar Institute')
    expect(awards).not.toHaveTextContent('Passed with merit')
    expect(awards).not.toHaveTextContent('Removed prize')
    expect(within(screen.getByRole('list', { name: 'Skill levels employers see' })).getByLabelText('forecasting level: 4 Advanced')).toBeInTheDocument()
    const hidden = screen.getByRole('list', { name: 'Hidden until they reveal you' })
    expect(within(hidden).getByText(/Your name and contact details/)).toBeInTheDocument()
    expect(within(hidden).getByText(/What each award or certification was for/)).toBeInTheDocument()
  })

  it('lists the material, and builds a new profile only once the candidate confirms', async () => {
    profilePage()
    const extract = vi.spyOn(api, 'extract').mockResolvedValue({} as never)
    const { user, location } = renderApp('/v2/candidate/profile?tab=material')
    expect(await screen.findByRole('list', { name: 'Your files' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /^Remove/ })).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /Build a new profile/ }))
    await user.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(extract).not.toHaveBeenCalled()
    await user.click(screen.getByRole('button', { name: /Build a new profile/ }))
    await user.click(screen.getByRole('button', { name: 'Build it' }))
    expect(extract).toHaveBeenCalledWith('alex')
    await waitFor(() => expect(location()).toBe('/v2/candidate/profile'))
  })

  it('offers removing files only to accounts that are not demos', async () => {
    profilePage()
    vi.spyOn(api, 'candidate').mockResolvedValue(candidate({ name: 'alex', demo: false, has_profile: true, approved: true }))
    const remove = vi.spyOn(api, 'removeFile').mockResolvedValue(undefined)
    const { user } = renderApp('/v2/candidate/profile?tab=material')
    const files = await screen.findByRole('list', { name: 'Your files' })
    const first = within(files).getAllByRole('listitem')[0]
    const file = within(first).getByRole('link').textContent!
    await user.click(within(first).getByRole('button', { name: `Remove ${file}` }))
    expect(remove).toHaveBeenCalledWith('alex', file)
  })
})

describe('the job agent (/v2/candidate/jobs?tab=agent)', () => {
  it('lets employers find the candidate, for the jobs they choose, and stops it', async () => {
    profilePage()
    const on: Discoverability = { ...FOUND_OFF, on: true, enabled_at: '2026-12-12T10:00:00', locations: ['Copenhagen'], work_modes: ['hybrid'] }
    const save = vi.spyOn(api, 'saveDiscoverability').mockResolvedValue(on)
    const stop = vi.spyOn(api, 'stopDiscoverability').mockResolvedValue(FOUND_OFF)
    vi.spyOn(api, 'connections').mockResolvedValue([])
    vi.spyOn(api, 'invitations').mockResolvedValue([])
    vi.spyOn(api, 'fits').mockResolvedValue([])
    const { user } = renderApp('/v2/candidate/jobs?tab=agent')
    expect(await screen.findByRole('tab', { name: 'Job agent', selected: true })).toBeInTheDocument()
    await user.click(await screen.findByRole('button', { name: 'Choose which jobs' }))
    await user.click(screen.getByRole('checkbox', { name: /junior/i }))
    await user.click(screen.getByRole('button', { name: 'Turn on' }))
    expect(save).toHaveBeenCalledWith('alex', expect.objectContaining({ seniorities: ['junior'], locations: ['Copenhagen'], work_modes: ['hybrid'] }))
    expect(await screen.findByText('Employers can find you')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Turn off' }))
    expect(stop).toHaveBeenCalledWith('alex')
  })
})

describe('settings (/v2/candidate/settings)', () => {
  it('opens from the candidate in the header', async () => {
    profilePage()
    const { user, location } = renderApp('/v2/candidate/profile')
    await user.click(await screen.findByRole('link', { name: /Settings: signed in as alex/ }))
    expect(location()).toBe('/v2/candidate/settings')
  })

  it('changes the contact details employers see at a reveal', async () => {
    profilePage()
    const save = vi.spyOn(api, 'saveContact').mockResolvedValue({ name: 'Alex Jensen', email: 'alex@example.com', phone: '+45 12 34 56 78' })
    const { user } = renderApp('/v2/candidate/settings')
    await user.type(await screen.findByLabelText('Phone'), '+45 12 34 56 78')
    await user.click(screen.getByRole('button', { name: 'Save' }))
    expect(save).toHaveBeenCalledWith('alex', { name: 'Alex Jensen', email: 'alex@example.com', phone: '+45 12 34 56 78' })
  })

  it('signs out', async () => {
    profilePage()
    const { user, location } = renderApp('/v2/candidate/settings')
    await screen.findByRole('heading', { name: 'Account' })
    await user.click(within(screen.getByRole('main')).getByRole('button', { name: 'Sign out' }))
    expect(localStorage.getItem('unapply.account.candidate')).toBeNull()
    expect(location()).not.toMatch(/^\/v2\/candidate/)
  })
})

describe('Grow (/v2/candidate/grow)', () => {
  it('lists the skills jobs ask for that the profile lacks, the candidate\'s own jobs first', async () => {
    home()
    renderApp('/v2/candidate/grow')
    const list = await screen.findByRole('list', { name: 'Skills jobs ask for' })
    const rows = within(list).getAllByRole('listitem')
    expect(rows[0]).toHaveTextContent('sql')
    expect(rows[0]).toHaveTextContent('Fjord Grocery ApS')
    expect(within(list).getByText('1 job that fits you')).toBeInTheDocument()
  })

  it('adds a skill the candidate has after all', async () => {
    home()
    const save = vi.spyOn(api, 'saveReview').mockResolvedValue(undefined as never)
    const { user } = renderApp('/v2/candidate/grow')
    await user.click(await screen.findByRole('button', { name: 'I have sql' }))
    expect(save.mock.calls[0][1].add_skills).toEqual([{ name: 'sql', level: null, note: 'Added from Grow.' }])
    expect(save.mock.calls[0][1].approve).toBe(true)
    expect(await screen.findAllByText('Added: rate it on your profile')).not.toHaveLength(0)
  })

  it('compares own levels with other candidates\' own levels, never an estimate', async () => {
    home()
    const d = dashboard()
    d.areas[0].skills[0] = { ...d.areas[0].skills[0], self_level: 2 }
    vi.spyOn(api, 'dashboard').mockResolvedValue(d)
    renderApp('/v2/candidate/grow')
    const list = await screen.findByRole('list', { name: 'Skills others rate themselves higher in' })
    expect(list).toHaveTextContent('You: 2 Basic · most say 4 Advanced')
  })

  it('says when too few candidates share a skill to compare', async () => {
    home()
    vi.spyOn(api, 'dashboard').mockResolvedValue(dashboard({ compared_with: 0 }))
    renderApp('/v2/candidate/grow')
    expect(await screen.findByText('Too few candidates yet')).toBeInTheDocument()
  })

  it('counts every job by how far it got', async () => {
    home({ connections: [progressed('requested')] })
    renderApp('/v2/candidate/grow')
    const numbers = await screen.findByRole('list', { name: 'Your jobs by how far they got' })
    expect(within(numbers).getAllByRole('listitem').map((li) => li.firstChild?.textContent)).toEqual(['1', '1', '1', '0', '0'])
  })
})

describe('the component gallery (/v2/components)', () => {
  it('renders without crashing', async () => {
    renderApp('/v2/components')
    expect((await screen.findAllByRole('heading', { level: 1 })).length).toBeGreaterThan(0)
  })
})
