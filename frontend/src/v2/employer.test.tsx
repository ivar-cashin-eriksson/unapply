import { screen, waitFor, within } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

import { signIn, signedIn } from '@/lib/account'
import { api, ApiError } from '@/lib/api'
import type { EmployerAccount, EmployerProgress, EmployerThread, ShortlistCandidate } from '@/lib/types'
import { job, listing, overview, revealed, rubric, shortlist } from '@/test/fixtures'
import { renderApp } from '@/test/render'

const ACCOUNT: EmployerAccount = { company: 'Acme ApS', name: 'Robin Berg', email: 'robin@acme.dk', created_at: '2026-12-01T10:00:00' }
const POSTED = job({ approved: true })

/** Signed in as Acme, with no messages unless a test says otherwise. */
function asAcme() {
  signIn('employer', 'Acme ApS')
  vi.spyOn(api, 'employerThreads').mockResolvedValue([])
}

/** A job on the board with the shortlist fixture, read on its page. */
function onJobPage(list = shortlist(), seen = overview({ connected: 3, matched: 3 })) {
  asAcme()
  vi.spyOn(api, 'job').mockResolvedValue(POSTED)
  vi.spyOn(api, 'overview').mockResolvedValue(seen)
  return vi.spyOn(api, 'shortlist').mockResolvedValue(list)
}

const progress = (c: ShortlistCandidate, patch: Partial<EmployerProgress>): EmployerProgress => ({ ...c.progress, ...patch })
const rowOf = (name: string) => screen.getByRole('link', { name }).closest('li')!

describe('registering an employer (/v2/employer/setup)', () => {
  it('registers the company, then starts its first job from the demo ad', async () => {
    const register = vi.spyOn(api, 'registerEmployer').mockResolvedValue(ACCOUNT)
    const create = vi.spyOn(api, 'createDemoJob').mockResolvedValue(job({ name: 'fjord-grocery-demo', has_rubric: false }))
    vi.spyOn(api, 'job').mockResolvedValue(job({ name: 'fjord-grocery-demo', has_rubric: false }))
    const { user, location } = renderApp('/v2')
    await user.click(await screen.findByRole('radio', { name: /hiring/i }))
    await user.click(screen.getByRole('link', { name: /create an employer account/i }))
    await user.type(screen.getByLabelText('Company'), 'Acme ApS')
    await user.type(screen.getByLabelText('Your name'), 'Robin Berg')
    await user.type(screen.getByLabelText('Work email'), 'robin@acme.dk')
    await user.click(screen.getByRole('button', { name: /create account/i }))
    expect(register).toHaveBeenCalledWith('Acme ApS', 'Robin Berg', 'robin@acme.dk')
    // The demo candidates come with the demo job, so the shortlist has people on it.
    expect(create).toHaveBeenCalledWith('Acme ApS', true)
    await waitFor(() => expect(location()).toBe('/v2/employer/setup/job'))
    expect(await screen.findByRole('heading', { name: 'Your first job' })).toBeInTheDocument()
    expect(signedIn('employer')).toBe('Acme ApS')
  })

  it('says why registering failed', async () => {
    vi.spyOn(api, 'registerEmployer').mockRejectedValue(new ApiError(409, 'Acme ApS is already registered.'))
    const { user } = renderApp('/v2/employer/setup/account')
    await user.type(await screen.findByLabelText('Company'), 'Acme ApS')
    await user.type(screen.getByLabelText('Your name'), 'Robin Berg')
    await user.type(screen.getByLabelText('Work email'), 'robin@acme.dk')
    await user.click(screen.getByRole('button', { name: /create account/i }))
    expect(await screen.findByRole('alert')).toHaveTextContent('already registered')
  })

  it('sends a visitor without an account to the first step', async () => {
    const { location } = renderApp('/v2/employer/setup/rubric?job=fjord-grocery')
    await waitFor(() => expect(location()).toBe('/v2/employer/setup/account'))
  })

  it('saves what shows on the board, then drafts the rubric from the ad', async () => {
    asAcme()
    vi.spyOn(api, 'job').mockResolvedValue(job({ has_rubric: false }))
    const setAd = vi.spyOn(api, 'setAd').mockResolvedValue(job())
    const extract = vi.spyOn(api, 'extractRubric').mockResolvedValue({} as Awaited<ReturnType<typeof api.extractRubric>>)
    vi.spyOn(api, 'rubric').mockResolvedValue(rubric())
    const { user, location } = renderApp('/v2/employer/setup/job?job=fjord-grocery')
    const vacancies = await screen.findByLabelText('Vacancies')
    await user.clear(vacancies)
    await user.type(vacancies, '2')
    await user.type(screen.getByLabelText('Highest yearly salary'), '700000')
    await user.type(screen.getByLabelText('Currency'), 'dkk')
    await user.click(screen.getByRole('button', { name: /draft the rubric/i }))
    expect(setAd).toHaveBeenCalledWith('fjord-grocery', expect.objectContaining({ vacancies: 2, salary_max: 700000, salary_currency: 'DKK' }))
    expect(extract).toHaveBeenCalledWith('fjord-grocery')
    await waitFor(() => expect(location()).toBe('/v2/employer/setup/rubric'))
  })

  it('refuses board fields it could not save', async () => {
    asAcme()
    vi.spyOn(api, 'job').mockResolvedValue(job({ has_rubric: false }))
    const { user } = renderApp('/v2/employer/setup/job?job=fjord-grocery')
    await user.clear(await screen.findByLabelText('Vacancies'))
    expect(screen.getByText('Vacancies must be a whole number from 1 to 1000.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /draft the rubric/i })).toBeDisabled()
  })

  it('approves the rubric as edited, which puts the job on the board', async () => {
    asAcme()
    vi.spyOn(api, 'job').mockResolvedValue(job())
    vi.spyOn(api, 'rubric').mockResolvedValue(rubric())
    vi.spyOn(api, 'skills').mockResolvedValue([])
    vi.spyOn(api, 'trackRecord').mockResolvedValue([])
    const save = vi.spyOn(api, 'saveRubric').mockResolvedValue(rubric({ approved_at: '2026-12-01T10:00:00' }))
    vi.spyOn(api, 'listing').mockResolvedValue(listing({ name: 'fjord-grocery' }))
    const { user, location } = renderApp('/v2/employer/setup/rubric?job=fjord-grocery')
    expect(await screen.findByRole('heading', { name: /check what candidates are ranked on/i })).toBeInTheDocument()
    expect(screen.getByRole('list', { name: 'Must-haves' })).toHaveTextContent('Strong Python')

    await user.click(screen.getByRole('button', { name: /spark experience/i }))
    expect(screen.getByText(/added by you|from the ad/i)).toBeInTheDocument()
    await user.click(screen.getByRole('radio', { name: /4 large/i }))
    await user.click(screen.getByRole('button', { name: /approve and post/i }))
    expect(save).toHaveBeenCalledWith(
      'fjord-grocery',
      expect.objectContaining({
        approve: true,
        criteria: expect.arrayContaining([expect.objectContaining({ id: 'c-spark', weight: 4, keep: true })]),
      }),
    )
    await waitFor(() => expect(location()).toBe('/v2/employer/setup/live'))
  })

  it('ranks the candidates who connected once the job is posted', async () => {
    asAcme()
    vi.spyOn(api, 'listing').mockResolvedValue(listing({ name: 'fjord-grocery', counts: { connected: 12, revealed: 0, requested: 0, applied: 0 } }))
    const match = vi.spyOn(api, 'match').mockResolvedValue({} as Awaited<ReturnType<typeof api.match>>)
    vi.spyOn(api, 'job').mockResolvedValue(POSTED)
    vi.spyOn(api, 'overview').mockResolvedValue(overview())
    vi.spyOn(api, 'shortlist').mockResolvedValue(shortlist())
    const { user, location } = renderApp('/v2/employer/setup/live?job=fjord-grocery')
    expect(await screen.findByRole('heading', { name: 'Your job is on the board' })).toBeInTheDocument()
    expect(screen.getByText('12 candidates connected')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /rank them and see the shortlist/i }))
    expect(match).toHaveBeenCalledWith('fjord-grocery', 'baseline')
    await waitFor(() => expect(location()).toBe('/v2/employer/jobs/fjord-grocery'))
  })
})

describe('signing in as an employer (/v2/employer/sign-in)', () => {
  it('signs in by email and goes Home once a job is posted', async () => {
    vi.spyOn(api, 'signInEmployer').mockResolvedValue(ACCOUNT)
    vi.spyOn(api, 'jobs').mockResolvedValue(['fjord-grocery'])
    vi.spyOn(api, 'job').mockResolvedValue(POSTED)
    vi.spyOn(api, 'overview').mockResolvedValue(overview())
    vi.spyOn(api, 'employerThreads').mockResolvedValue([])
    vi.spyOn(api, 'employerAccount').mockResolvedValue(ACCOUNT)
    vi.spyOn(api, 'employers').mockResolvedValue([])
    const { user, location } = renderApp('/v2/employer/sign-in')
    await user.type(await screen.findByLabelText('Work email'), 'robin@acme.dk')
    await user.click(screen.getByRole('button', { name: /sign in/i }))
    await waitFor(() => expect(location()).toBe('/v2/employer'))
    expect(await screen.findByRole('heading', { name: 'Hi Robin' })).toBeInTheDocument()
  })

  it('continues posting a job that is not on the board yet', async () => {
    vi.spyOn(api, 'signInEmployer').mockResolvedValue(ACCOUNT)
    vi.spyOn(api, 'jobs').mockResolvedValue(['fjord-grocery'])
    vi.spyOn(api, 'job').mockResolvedValue(job())
    vi.spyOn(api, 'rubric').mockResolvedValue(rubric())
    vi.spyOn(api, 'employers').mockResolvedValue([])
    const { user, location } = renderApp('/v2/employer/sign-in')
    await user.type(await screen.findByLabelText('Work email'), 'robin@acme.dk')
    await user.click(screen.getByRole('button', { name: /sign in/i }))
    await waitFor(() => expect(location()).toBe('/v2/employer/setup/rubric'))
  })

  it('says when nobody registered with the email', async () => {
    vi.spyOn(api, 'signInEmployer').mockRejectedValue(new ApiError(404, 'No employer is registered with that email.'))
    vi.spyOn(api, 'employers').mockResolvedValue([])
    const { user } = renderApp('/v2/employer/sign-in')
    await user.type(await screen.findByLabelText('Work email'), 'nobody@acme.dk')
    await user.click(screen.getByRole('button', { name: /sign in/i }))
    expect(await screen.findByRole('alert')).toHaveTextContent('No employer is registered')
  })

  it('tries the employer side as a company with jobs, in the demo', async () => {
    vi.spyOn(api, 'employers').mockResolvedValue([{ name: 'Fjord Grocery', jobs: ['fjord-grocery'], filled: [] }])
    vi.spyOn(api, 'employerThreads').mockResolvedValue([])
    vi.spyOn(api, 'jobs').mockResolvedValue([])
    vi.spyOn(api, 'employerAccount').mockRejectedValue(new ApiError(404, 'No account.'))
    const { user, location } = renderApp('/v2/employer/sign-in')
    await user.click(await screen.findByRole('button', { name: 'Fjord Grocery' }))
    await waitFor(() => expect(location()).toBe('/v2/employer'))
    expect(await screen.findByRole('heading', { name: 'Fjord Grocery' })).toBeInTheDocument()
  })

  it('sends a signed-out visitor from the employer app to sign in', async () => {
    vi.spyOn(api, 'employers').mockResolvedValue([])
    const { location } = renderApp('/v2/employer/jobs')
    await waitFor(() => expect(location()).toBe('/v2/employer/sign-in'))
  })
})

describe("a job's candidates (/v2/employer/jobs/<job>)", () => {
  it('lists them best first, anonymous, with what they fit and what they miss', async () => {
    onJobPage()
    renderApp('/v2/employer/jobs/fjord-grocery')
    const list = await screen.findByRole('list', { name: 'Candidates' })
    expect(within(list).getAllByRole('link').map((a) => a.textContent)).toEqual(['Candidate A1A1', 'Candidate B0B0', 'Candidate C2C2'])
    expect(rowOf('Candidate A1A1')).toHaveTextContent('Fits best: python')
    expect(within(rowOf('Candidate A1A1')).getByRole('meter', { name: 'Candidate A1A1: score' })).toHaveAttribute('aria-valuenow', '90')
    expect(rowOf('Candidate C2C2')).toHaveTextContent("Doesn't meet: work permit")
    expect(screen.getByText(/10 reveals left of 10/)).toBeInTheDocument()
  })

  it('reveals a candidate once the employer confirms, then asks them to apply', async () => {
    const list = shortlist()
    const shown = onJobPage(list)
    const named = revealed(list.candidates[0])
    shown.mockResolvedValueOnce(list).mockResolvedValue({ ...list, candidates: [named, ...list.candidates.slice(1)], counts: { ...list.counts, revealed: 1 } })
    const reveal = vi.spyOn(api, 'reveal').mockResolvedValue(named.progress)
    const ask = vi.spyOn(api, 'requestApplication').mockResolvedValue(progress(named, { stage: 'requested', requested_at: '2026-12-01T10:00:00' }))
    const { user } = renderApp('/v2/employer/jobs/fjord-grocery')
    await user.click(await screen.findByRole('button', { name: 'Reveal Candidate A1A1' }))
    const dialog = screen.getByRole('alertdialog')
    expect(dialog).toHaveTextContent('one of the 10 reveals left on this job')
    await user.click(within(dialog).getByRole('button', { name: 'Reveal' }))
    expect(reveal).toHaveBeenCalledWith('fjord-grocery', 'a1a1')

    expect(await screen.findByRole('link', { name: 'Kim Berg' })).toBeInTheDocument()
    await user.click(within(rowOf('Kim Berg')).getByRole('button', { name: /ask to apply/i }))
    expect(ask).toHaveBeenCalledWith('fjord-grocery', 'a1a1')
    expect(await within(rowOf('Kim Berg')).findByText('Waiting for them')).toBeInTheDocument()
  })

  it('offers to rank those who connected since the last ranking', async () => {
    onJobPage(shortlist(), overview({ connected: 4, matched: 3 }))
    const match = vi.spyOn(api, 'match').mockResolvedValue({} as Awaited<ReturnType<typeof api.match>>)
    const { user } = renderApp('/v2/employer/jobs/fjord-grocery')
    expect(await screen.findByText('1 new candidate since you last ranked')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Rank them' }))
    expect(match).toHaveBeenCalledWith('fjord-grocery', 'baseline')
  })

  it('sets a candidate aside as not a fit, and takes it back', async () => {
    const list = shortlist()
    onJobPage(list)
    const [first] = list.candidates
    const decline = vi.spyOn(api, 'declineCandidate').mockResolvedValue(progress(first, { declined_at: '2026-12-01T10:00:00' }))
    const undo = vi.spyOn(api, 'undoDeclineCandidate').mockResolvedValue(first.progress)
    const { user } = renderApp('/v2/employer/jobs/fjord-grocery')
    await user.click(await screen.findByRole('button', { name: 'Not a fit: Candidate A1A1' }))
    expect(decline).toHaveBeenCalledWith('fjord-grocery', 'a1a1')
    expect(within(screen.getByRole('list', { name: 'Candidates' })).queryByText('Candidate A1A1')).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: /set aside as not a fit \(1\)/i }))
    await user.click(screen.getByRole('button', { name: /undo/i }))
    expect(undo).toHaveBeenCalledWith('fjord-grocery', 'a1a1')
    expect(await within(screen.getByRole('list', { name: 'Candidates' })).findByText('Candidate A1A1')).toBeInTheDocument()
  })

  it('shows the candidates at one step', async () => {
    const list = shortlist()
    onJobPage({ ...list, candidates: [revealed(list.candidates[0], 'applied'), ...list.candidates.slice(1)] })
    renderApp('/v2/employer/jobs/fjord-grocery?stage=applied')
    const shown = await screen.findByRole('list', { name: 'Candidates' })
    expect(within(shown).getAllByRole('link', { name: /Kim Berg|Candidate/ }).map((a) => a.textContent)).toEqual(['Kim Berg'])
    expect(within(shown).getByRole('link', { name: 'Read application' })).toBeInTheDocument()
  })

  it('shows the top three side by side, against what the rubric asks for', async () => {
    onJobPage()
    renderApp('/v2/employer/jobs/fjord-grocery')
    expect(await screen.findByRole('img', { name: /The levels their material supports in 3 skills/ })).toBeInTheDocument()
    expect(screen.getByTestId('spider-reference')).toBeInTheDocument()
    const table = screen.getByRole('table')
    expect(within(table).getAllByRole('columnheader').map((h) => h.textContent)).toEqual([
      'Skill',
      'Asks for',
      'Candidate A1A1',
      'Candidate B0B0',
      'Candidate C2C2',
    ])
    // python's criterion sets advanced; the others set no lowest level, so the scorer's default applies.
    expect(within(table).getByRole('row', { name: /python/ })).toHaveTextContent('Advanced (4)')
    expect(within(table).getByRole('row', { name: /spark/ })).toHaveTextContent('Working (3)by default')
  })

  it('compares the candidates ticked, each keeping their colour', async () => {
    onJobPage()
    const { user } = renderApp('/v2/employer/jobs/fjord-grocery')
    await user.click(await screen.findByRole('checkbox', { name: 'Compare Candidate A1A1' }))
    await user.click(screen.getByRole('checkbox', { name: 'Compare Candidate B0B0' }))
    const headers = () => within(screen.getByRole('table')).getAllByRole('columnheader').map((h) => h.textContent)
    expect(headers()).toEqual(['Skill', 'Asks for', 'Candidate A1A1', 'Candidate B0B0'])
    expect(screen.getByTestId('spider-shape-1')).toBeInTheDocument()

    await user.click(screen.getByRole('checkbox', { name: 'Compare Candidate A1A1' }))
    expect(headers()).toEqual(['Skill', 'Asks for', 'Candidate B0B0'])
    // B0B0 keeps the second colour: taking A1A1 away doesn't repaint them.
    expect(screen.getByTestId('spider-shape-1')).toBeInTheDocument()
    expect(screen.queryByTestId('spider-shape-0')).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: /show the top 3/i }))
    expect(headers()).toHaveLength(5)
  })

  it('names a point on the chart when hovered, with what the rubric asks for', async () => {
    onJobPage()
    const { user } = renderApp('/v2/employer/jobs/fjord-grocery')
    const chart = await screen.findByRole('img', { name: /The levels their material supports/ })
    // The first point is the first candidate's, on the first spoke: python.
    await user.hover(chart.querySelector('circle[fill="transparent"]')!)
    const tip = screen.getByRole('tooltip')
    expect(tip).toHaveTextContent('Candidate A1A1 · python')
    expect(tip).toHaveTextContent('Advanced (4)')
    expect(tip).toHaveTextContent('Your rubric asks for: Advanced (4)')
  })

  it('draws the levels candidates rate themselves on request', async () => {
    onJobPage()
    const { user } = renderApp('/v2/employer/jobs/fjord-grocery')
    await user.click(await screen.findByRole('radio', { name: 'Their own rating' }))
    expect(screen.getByRole('img', { name: /The levels they rate themselves in 3 skills/ })).toBeInTheDocument()
  })

  it('has the demo candidates answer when played', async () => {
    onJobPage()
    const play = vi.spyOn(api, 'playCandidates').mockResolvedValue({ applied: 1, replied: 2 })
    const { user } = renderApp('/v2/employer/jobs/fjord-grocery')
    await user.click(await screen.findByRole('button', { name: 'Play the candidates' }))
    expect(play).toHaveBeenCalledWith('fjord-grocery')
    expect(await screen.findByRole('status')).toHaveTextContent('1 applied, 2 wrote back.')
    // The counts at the top load again, with the new applications.
    await waitFor(() => expect(api.overview).toHaveBeenCalledTimes(2))
  })

  it('sums the candidates up in Insights, naming no one', async () => {
    onJobPage()
    renderApp('/v2/employer/jobs/fjord-grocery?tab=insights')
    expect(await screen.findByText('Counts only: no one is named here.')).toBeInTheDocument()
    expect(screen.getByRole('list', { name: "Requirements they don't meet" })).toHaveTextContent('Work permit')
    expect(screen.queryByText('Candidate A1A1')).not.toBeInTheDocument()
  })

  it('marks the job as filled, naming who was hired', async () => {
    onJobPage()
    vi.spyOn(api, 'fillState').mockResolvedValue({ filled_at: null, candidates: [{ profile_id: 'a1a1', name: 'Kim Berg', hired: false }] })
    const fill = vi.spyOn(api, 'fillJob').mockResolvedValue({ filled_at: '2026-12-01T10:00:00', candidates: [] })
    const { user } = renderApp('/v2/employer/jobs/fjord-grocery')
    await user.click(await screen.findByRole('button', { name: /mark as filled/i }))
    const dialog = screen.getByRole('alertdialog')
    expect(within(dialog).getByRole('button', { name: 'Fill the job' })).toBeDisabled()
    await user.click(await within(dialog).findByRole('checkbox', { name: 'Kim Berg' }))
    await user.click(within(dialog).getByRole('button', { name: 'Fill the job' }))
    expect(fill).toHaveBeenCalledWith('fjord-grocery', ['a1a1'])
  })

  it('offers to finish posting a draft', async () => {
    asAcme()
    vi.spyOn(api, 'job').mockResolvedValue(job())
    renderApp('/v2/employer/jobs/fjord-grocery')
    expect(await screen.findByRole('link', { name: /finish posting it/i })).toHaveAttribute('href', '/v2/employer/setup/rubric?job=fjord-grocery&new=1')
  })
})

describe('a candidate on a job (/v2/employer/jobs/<job>/candidates/<id>)', () => {
  it('explains each criterion, and keeps the quotes until a reveal', async () => {
    onJobPage()
    renderApp('/v2/employer/jobs/fjord-grocery/candidates/a1a1')
    expect(await screen.findByRole('heading', { level: 1, name: 'Candidate A1A1' })).toBeInTheDocument()
    expect(screen.getByText('#1 of 3')).toBeInTheDocument()
    const criteria = screen.getByRole('list', { name: 'Criteria' })
    expect(within(criteria).getByText('1 quote supports this, shown once you reveal them')).toBeInTheDocument()
    expect(within(criteria).getByText(/Not scored: it names no skill or experience/)).toBeInTheDocument()
    expect(screen.queryByRole('list', { name: 'Contact details' })).not.toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Next: Candidate B0B0' })).toBeInTheDocument()
  })

  it('shows awards and certifications before a reveal', async () => {
    const list = shortlist()
    const award = { kind: 'certification' as const, name: 'PRINCE2', issuer: 'Zanzibar Institute', received: '2021', received_precision: 'year' as const, description: '' }
    onJobPage({ ...list, candidates: [{ ...list.candidates[0], achievements: [award] }, ...list.candidates.slice(1)] })
    renderApp('/v2/employer/jobs/fjord-grocery/candidates/a1a1')
    const awards = (await screen.findByRole('heading', { name: 'Awards and certifications' })).closest('section')!
    expect(awards).toHaveTextContent('PRINCE2')
    expect(awards).toHaveTextContent('What each was for shows once you reveal them.')
  })

  it("shows a revealed candidate's quotes, contact details, application and messages", async () => {
    const list = shortlist()
    onJobPage({ ...list, candidates: [revealed(list.candidates[0], 'applied'), ...list.candidates.slice(1)] })
    vi.spyOn(api, 'employerThread').mockResolvedValue({ messages: [], unread: 0 })
    vi.spyOn(api, 'askOptions').mockResolvedValue({ suggested: [] })
    renderApp('/v2/employer/jobs/fjord-grocery/candidates/a1a1')
    expect(await screen.findByRole('heading', { level: 1, name: 'Kim Berg' })).toBeInTheDocument()
    expect(screen.getByText('Built forecasts in Python (a1a1)')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'kim@example.org' })).toHaveAttribute('href', 'mailto:kim@example.org')
    expect(screen.getByText('Dear Fjord Grocery, I would like to apply.')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /cv\.pdf/ })).toHaveAttribute('href', api.applicationFileUrl('fjord-grocery', 'a1a1', 7))
    expect(await screen.findByText(/No messages yet\. Write the first to Kim Berg/)).toBeInTheDocument()
  })

  it('asks a suggested question about a revealed candidate, showing the quotes the answer rests on', async () => {
    const list = shortlist()
    onJobPage({ ...list, candidates: [revealed(list.candidates[0]), ...list.candidates.slice(1)] })
    vi.spyOn(api, 'employerThread').mockResolvedValue({ messages: [], unread: 0 })
    vi.spyOn(api, 'askOptions').mockResolvedValue({ suggested: ['Have they led a team?'] })
    const ask = vi.spyOn(api, 'ask').mockResolvedValue({
      question: 'Have they led a team?',
      answer: 'Yes: two analysts.',
      answered: true,
      evidence: [{ id: 'q1', source: 'cv', quote: 'Led two analysts.' }],
      model: 'replay',
      problems: [],
      asked_at: '2026-12-01T10:00:00',
    })
    const { user } = renderApp('/v2/employer/jobs/fjord-grocery/candidates/a1a1')
    await user.click(await screen.findByRole('button', { name: /have they led a team\?/i }))
    expect(ask).toHaveBeenCalledWith('fjord-grocery', 'a1a1', 'Have they led a team?', [])
    expect(await screen.findByText('Yes: two analysts.')).toBeInTheDocument()
    expect(screen.getByText('Led two analysts.')).toBeInTheDocument()
  })
})

const THREAD: EmployerThread = {
  job: 'fjord-grocery',
  title: 'Senior Data Scientist',
  profile_id: 'a1a1',
  name: 'Kim Berg',
  revealed_at: '2026-12-01T10:00:00',
  found: false,
  invitation_pending: false,
  messages: [{ id: 1, sender: 'candidate', text: 'Happy to talk!', sent_at: '2026-12-02T10:00:00', read_at: null }],
  unread: 1,
}

describe('the employer app (/v2/employer)', () => {
  it("leads Home with what's waiting: applications, messages, candidates to rank and drafts", async () => {
    asAcme()
    vi.spyOn(api, 'employerThreads').mockResolvedValue([THREAD])
    vi.spyOn(api, 'employerAccount').mockResolvedValue(ACCOUNT)
    vi.spyOn(api, 'jobs').mockResolvedValue(['fjord-grocery', 'data-engineer'])
    vi.spyOn(api, 'job').mockImplementation(async (name) =>
      name === 'fjord-grocery' ? POSTED : job({ name, ad: { ...job().ad, title: 'Data Engineer' } }),
    )
    vi.spyOn(api, 'overview').mockResolvedValue(overview())
    renderApp('/v2/employer')
    expect(await screen.findByRole('heading', { name: 'Hi Robin' })).toBeInTheDocument()
    expect(screen.getByText('1 job on the board · 1 application to read · 1 unread message.')).toBeInTheDocument()
    expect(screen.getByText('1 candidate applied')).toBeInTheDocument()
    expect(screen.getByText('Kim Berg wrote a message')).toBeInTheDocument()
    expect(screen.getByText('1 new candidate to rank')).toBeInTheDocument()
    expect(screen.getByText('Not posted yet')).toBeInTheDocument()
    expect(within(screen.getByRole('navigation', { name: 'Main' })).getByRole('link', { name: /messages/i })).toHaveTextContent('1 unread')
  })

  it('posts another job from the demo ad', async () => {
    asAcme()
    vi.spyOn(api, 'jobs').mockResolvedValue([])
    const create = vi.spyOn(api, 'createDemoJob').mockResolvedValue(job({ name: 'fjord-grocery-2', has_rubric: false }))
    vi.spyOn(api, 'job').mockResolvedValue(job({ name: 'fjord-grocery-2', has_rubric: false }))
    const { user, location } = renderApp('/v2/employer/jobs')
    expect(await screen.findByText('No jobs yet')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /post a job/i }))
    expect(create).toHaveBeenCalledWith('Acme ApS', true)
    await waitFor(() => expect(location()).toBe('/v2/employer/setup/job'))
    expect(await screen.findByRole('heading', { name: 'A new job' })).toBeInTheDocument()
  })

  it('opens a conversation in Messages and marks it read', async () => {
    asAcme()
    vi.spyOn(api, 'employerThreads').mockResolvedValue([THREAD])
    vi.spyOn(api, 'employerThread').mockResolvedValue({ messages: THREAD.messages, unread: 1 })
    const read = vi.spyOn(api, 'employerRead').mockResolvedValue({ messages: THREAD.messages, unread: 0 })
    renderApp('/v2/employer/messages')
    const thread = await screen.findByRole('list', { name: 'Messages with Kim Berg' })
    expect(thread).toHaveTextContent('Happy to talk!')
    await waitFor(() => expect(read).toHaveBeenCalledWith('fjord-grocery', 'a1a1'))
  })

  it("changes the account's name and email", async () => {
    asAcme()
    vi.spyOn(api, 'employerAccount').mockResolvedValue(ACCOUNT)
    const save = vi.spyOn(api, 'saveEmployerAccount').mockResolvedValue({ ...ACCOUNT, name: 'Robin B. Berg' })
    const { user } = renderApp('/v2/employer/company')
    const name = await screen.findByLabelText('Your name')
    await user.clear(name)
    await user.type(name, 'Robin B. Berg')
    await user.click(screen.getByRole('button', { name: 'Save' }))
    expect(save).toHaveBeenCalledWith('Acme ApS', { name: 'Robin B. Berg', email: 'robin@acme.dk' })
    expect(await screen.findByText('Saved.')).toBeInTheDocument()
  })

  it('offers an account to a company tried without one', async () => {
    asAcme()
    vi.spyOn(api, 'employerAccount').mockRejectedValue(new ApiError(404, 'No account.'))
    renderApp('/v2/employer/company')
    expect(await screen.findByRole('link', { name: /create an account/i })).toHaveAttribute('href', '/v2/employer/setup/account')
  })
})
