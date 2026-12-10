import { screen, waitFor } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

import { signIn } from '@/lib/account'
import { api, ApiError } from '@/lib/api'
import { candidate, questions, reviewForm } from '@/test/fixtures'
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

  it('saves the levels set in the review and approves the profile', async () => {
    signIn('candidate', 'alex')
    vi.spyOn(api, 'review').mockResolvedValue(reviewForm())
    const save = vi.spyOn(api, 'saveReview').mockResolvedValue(undefined as never)
    vi.spyOn(api, 'questions').mockResolvedValue(questions())
    const { user, location } = renderApp('/v2/candidate/setup/review')
    expect(await screen.findByText('Data Scientist')).toBeInTheDocument()
    const python = screen.getByRole('radiogroup', { name: 'python level' })
    expect(python).toHaveTextContent('Not rated')
    await user.click(python.querySelector('[aria-label="3 Working"]')!)
    await user.click(screen.getByRole('button', { name: /approve profile/i }))
    const [name, form] = save.mock.calls[0]
    expect(name).toBe('alex')
    expect(form.approve).toBe(true)
    expect(form.skills.find((s) => s.name === 'python')?.level).toBe(3)
    await waitFor(() => expect(location()).toBe('/v2/candidate/setup/questions'))
  })

  it("fills in John's review, so his recorded interview fits", async () => {
    signIn('candidate', 'alex')
    vi.spyOn(api, 'review').mockResolvedValue(reviewForm())
    vi.spyOn(api, 'demoReview').mockResolvedValue(reviewForm({ headline: "John's own headline" }))
    const { user } = renderApp('/v2/candidate/setup/review')
    await user.click(await screen.findByRole('button', { name: /fill in john's review/i }))
    expect(await screen.findByText("John's own headline")).toBeInTheDocument()
  })

  it('says when John has no answers to the questions', async () => {
    signIn('candidate', 'alex')
    vi.spyOn(api, 'questions').mockResolvedValue(questions())
    vi.spyOn(api, 'demoAnswers').mockResolvedValue({ answers: {} })
    const { user } = renderApp('/v2/candidate/setup/questions')
    await user.click(await screen.findByRole('button', { name: /fill in john's answers/i }))
    expect(await screen.findByRole('alert')).toHaveTextContent("Fill in John's review")
  })

  it("answers the questions with John's answers and finishes on Home", async () => {
    signIn('candidate', 'alex')
    vi.spyOn(api, 'questions').mockResolvedValue(questions({ waiting: [], answered: [] }))
    vi.spyOn(api, 'prepareQuestions').mockResolvedValue(questions())
    vi.spyOn(api, 'demoAnswers').mockResolvedValue({ answers: { sql: 'A window function.', spark: 'On 2 TB.' } })
    const answer = vi.spyOn(api, 'answer').mockResolvedValue(undefined as never)
    const { user, location } = renderApp('/v2/candidate/setup/questions')
    await user.click(await screen.findByRole('button', { name: /fill in john's answers/i }))
    expect(await screen.findByDisplayValue('A window function.')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /finish/i }))
    expect(answer).toHaveBeenCalledWith('alex', { answers: { sql: 'A window function.', spark: 'On 2 TB.' } })
    await waitFor(() => expect(location()).toBe('/v2/candidate'))
  })
})

describe('signing in (/v2/sign-in)', () => {
  it('signs in by email and goes Home once set up', async () => {
    vi.spyOn(api, 'signInCandidate').mockResolvedValue({ name: 'alex' })
    vi.spyOn(api, 'candidate').mockResolvedValue(candidate({ name: 'alex', has_profile: true, approved: true }))
    const { user, location } = renderApp('/v2/sign-in')
    await user.type(await screen.findByLabelText('Email'), 'alex@example.com')
    await user.click(screen.getByRole('button', { name: /sign in/i }))
    await waitFor(() => expect(location()).toBe('/v2/candidate'))
    expect(await screen.findByRole('heading', { name: 'Hi alex' })).toBeInTheDocument()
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
