import { screen, waitFor, within } from '@testing-library/react'

import { signIn } from '@/lib/account'
import { api } from '@/lib/api'
import { candidate, candidateJobs, dashboard, job, profile, questions, reviewForm, rubric } from '@/test/fixtures'
import { renderApp } from '@/test/render'

// The profile page asks for the contact details shown when revealed.
beforeEach(() => {
  vi.spyOn(api, 'contact').mockResolvedValue({ name: 'John Doe', email: null, phone: null })
})

type User = ReturnType<typeof renderApp>['user']

const approved = () => candidate({ has_profile: true, approved: true, history: ['approved'] })
const dialog = () => screen.queryByRole('alertdialog', { name: 'Leave without saving?' })
const steps = (name = 'Your steps') => within(screen.getByRole('navigation', { name }))

/** Whether closing or reloading the tab now would make the browser ask first. */
function closingAsks() {
  const event = new Event('beforeunload', { cancelable: true })
  window.dispatchEvent(event)
  return event.defaultPrevented
}

async function changePython(user: User) {
  await user.click(await screen.findByRole('combobox', { name: 'Your level in python' }))
  await user.click(screen.getByRole('option', { name: /^1 Aware/ }))
}

describe('leaving changed levels on the profile', () => {
  function open() {
    vi.spyOn(api, 'candidate').mockResolvedValue(approved())
    vi.spyOn(api, 'profile').mockResolvedValue(profile())
    vi.spyOn(api, 'review').mockResolvedValue(reviewForm())
    return renderApp('/candidates/john-doe/profile')
  }

  it('asks first: Stay keeps the change, Leave drops it', async () => {
    const { user, location } = open()
    await changePython(user)
    expect(closingAsks()).toBe(true)

    await user.click(steps().getByRole('link', { name: /Review/ }))
    expect(dialog()).toHaveTextContent('1 changed level will be lost.')
    await user.click(screen.getByRole('button', { name: 'Stay' }))
    expect(dialog()).toBeNull()
    expect(location()).toBe('/candidates/john-doe/profile')
    expect(screen.getByRole('region', { name: 'Unsaved levels' })).toBeInTheDocument()

    await user.click(steps().getByRole('link', { name: /Review/ }))
    await user.keyboard('{Escape}')
    expect(dialog()).toBeNull()
    expect(location()).toBe('/candidates/john-doe/profile')

    await user.click(steps().getByRole('link', { name: /Review/ }))
    await user.click(screen.getByRole('button', { name: 'Leave' }))
    await waitFor(() => expect(location()).toBe('/candidates/john-doe/review'))
    expect(dialog()).toBeNull()
    expect(closingAsks()).toBe(false)
  })

  it('keeps the account signed in when staying after Sign out', async () => {
    signIn('candidate', 'john-doe')
    const logout = vi.spyOn(api, 'logout').mockResolvedValue()
    const { user } = open()
    await changePython(user)
    await user.click(screen.getByRole('button', { name: 'Sign out' }))
    await user.click(screen.getByRole('button', { name: 'Stay' }))
    expect(screen.getByRole('link', { name: 'Signed in as john-doe' })).toBeInTheDocument()
    expect(logout).not.toHaveBeenCalled()

    await user.click(screen.getByRole('button', { name: 'Sign out' }))
    await user.click(screen.getByRole('button', { name: 'Leave' }))
    expect(await screen.findByRole('heading', { name: 'Sign in as a candidate' })).toBeInTheDocument()
    expect(logout).toHaveBeenCalledWith('candidate')
  })

  it('lets a page without changes be left', async () => {
    const { user, location } = open()
    await screen.findByRole('combobox', { name: 'Your level in python' })
    expect(closingAsks()).toBe(false)
    await user.click(steps().getByRole('link', { name: /Review/ }))
    expect(dialog()).toBeNull()
    expect(location()).toBe('/candidates/john-doe/review')
  })
})

describe('leaving changed levels on the dashboard', () => {
  it('keeps them across its sheets and asks before another page', async () => {
    vi.spyOn(api, 'candidate').mockResolvedValue(approved())
    vi.spyOn(api, 'dashboard').mockResolvedValue(dashboard())
    vi.spyOn(api, 'candidateJobs').mockResolvedValue(candidateJobs())
    const { user, location } = renderApp('/candidates/john-doe/dashboard')

    await changePython(user)
    await user.click(screen.getByRole('tab', { name: 'Your jobs' }))
    expect(dialog()).toBeNull()
    await user.click(screen.getByRole('tab', { name: 'Your profile' }))
    expect(screen.getByRole('region', { name: 'Unsaved levels' })).toHaveTextContent('1 level changed')

    await user.click(steps().getByRole('link', { name: /Profile/ }))
    expect(dialog()).toHaveTextContent('1 changed level will be lost.')
    expect(location()).toBe('/candidates/john-doe/dashboard')
  })
})

describe('leaving a changed review', () => {
  function open() {
    vi.spyOn(api, 'candidate').mockResolvedValue(candidate({ has_profile: true, history: ['extracted'] }))
    vi.spyOn(api, 'review').mockResolvedValue(reviewForm())
    return renderApp('/candidates/john-doe/review')
  }

  it('asks, but not for a look at another tab', async () => {
    const { user, location } = open()
    await user.type(await screen.findByLabelText('Headline'), '!')
    await user.click(screen.getByRole('tab', { name: /Experience/ }))
    expect(dialog()).toBeNull()
    expect(closingAsks()).toBe(true)
    await user.click(steps().getByRole('link', { name: /Material/ }))
    expect(dialog()).toHaveTextContent('Your changes will be lost.')
    expect(location()).toBe('/candidates/john-doe/review')
  })

  it("goes on to the questions after saving and approving, without asking", async () => {
    const { user, location } = open()
    vi.spyOn(api, 'saveReview').mockResolvedValue(profile())
    vi.spyOn(api, 'questions').mockResolvedValue(questions())
    vi.mocked(api.candidate).mockResolvedValue(
      candidate({ has_profile: true, approved: true, history: ['extracted', 'approved'] }),
    )
    await user.click(await screen.findByLabelText(/I approve this profile/))
    await user.click(screen.getByRole('button', { name: 'Save and approve' }))
    await waitFor(() => expect(location()).toBe('/candidates/john-doe/questions'))
    expect(dialog()).toBeNull()
  })
})

describe('leaving a changed rubric', () => {
  function open() {
    vi.spyOn(api, 'job').mockResolvedValue(job())
    vi.spyOn(api, 'rubric').mockResolvedValue(rubric())
    return renderApp('/jobs/fjord-grocery/rubric')
  }

  it('asks before it is saved', async () => {
    const { user, location } = open()
    await user.type(await screen.findByLabelText('Job title'), '!')
    expect(closingAsks()).toBe(true)
    await user.click(steps('Job steps').getByRole('link', { name: /Job ad/ }))
    expect(dialog()).toHaveTextContent('Your changes will be lost.')
    expect(location()).toBe('/jobs/fjord-grocery/rubric')
  })

  it('does not ask once saved', async () => {
    const { user, location } = open()
    const save = vi.spyOn(api, 'saveRubric').mockResolvedValue(rubric({ version: 2 }))
    await user.type(await screen.findByLabelText('Job title'), '!')
    await user.click(screen.getByRole('button', { name: 'Save' }))
    expect(save).toHaveBeenCalled()
    await waitFor(() => expect(closingAsks()).toBe(false))
    await user.click(steps('Job steps').getByRole('link', { name: /Job ad/ }))
    expect(dialog()).toBeNull()
    expect(location()).toBe('/jobs/fjord-grocery/ad')
  })
})
