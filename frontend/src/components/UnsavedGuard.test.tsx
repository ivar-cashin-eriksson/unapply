import { screen, waitFor, within } from '@testing-library/react'

import { api } from '@/lib/api'
import {
  candidate,
  candidateJobs,
  dashboard,
  job,
  listing,
  profile,
  progressed,
  questions,
  reviewForm,
  rubric,
} from '@/test/fixtures'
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
    const { user } = open()
    await changePython(user)
    await user.click(screen.getByRole('button', { name: 'Sign out' }))
    await user.click(screen.getByRole('button', { name: 'Stay' }))
    expect(screen.getByRole('link', { name: 'Signed in as john-doe' })).toBeInTheDocument()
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

describe('leaving typed answers', () => {
  const earlier = {
    id: 1,
    skill: 'python',
    category: 'technology' as const,
    level: 4 as const,
    text: 'What did you build with Python?',
    answer: 'A forecasting service.',
  }

  function open(data = questions()) {
    vi.spyOn(api, 'candidate').mockResolvedValue(approved())
    vi.spyOn(api, 'questions').mockResolvedValue(data)
    vi.spyOn(api, 'profile').mockResolvedValue(profile())
    return renderApp('/candidates/john-doe/questions')
  }

  it('asks before an unsent answer is left', async () => {
    const { user, location } = open()
    await user.type(await screen.findByLabelText(/SQL query/), 'A churn model.')
    expect(closingAsks()).toBe(true)
    await user.click(steps().getByRole('link', { name: /Review/ }))
    expect(dialog()).toHaveTextContent('Your unsaved answer will be lost.')
    expect(location()).toBe('/candidates/john-doe/questions')
  })

  it('does not ask while sending, nor for an emptied answer', async () => {
    const answer = vi.spyOn(api, 'answer').mockResolvedValue({ answered: 1 })
    const { user, location } = open()
    const field = await screen.findByLabelText(/SQL query/)
    await user.type(field, 'A churn model.')
    await user.clear(field)
    expect(closingAsks()).toBe(false)
    await user.type(field, 'A churn model.')
    await user.click(screen.getByRole('button', { name: 'Send 1 answer' }))
    expect(answer).toHaveBeenCalled()
    await waitFor(() => expect(location()).toBe('/candidates/john-doe/profile'))
    expect(dialog()).toBeNull()
  })

  it('asks for a rewritten answer, but not once cancelled', async () => {
    const { user } = open(questions({ waiting: [], answered: [earlier] }))
    await user.click(await screen.findByRole('button', { name: 'Edit your answer about python' }))
    expect(closingAsks()).toBe(false)
    await user.type(screen.getByRole('textbox'), ' In production.')
    expect(closingAsks()).toBe(true)
    await user.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(closingAsks()).toBe(false)
  })

  it('keeps another rewrite when one is saved', async () => {
    const other = { ...earlier, id: 2, skill: 'sql', answer: 'Reporting queries.' }
    const data = questions({ waiting: [], answered: [earlier, other] })
    const { user } = open(data)
    // Saving adds to the history, which loads the questions again.
    vi.spyOn(api, 'editAnswer').mockImplementation(async () => {
      vi.mocked(api.candidate).mockResolvedValue(
        candidate({ has_profile: true, approved: true, history: ['approved', 'answered'] }),
      )
      return data
    })
    await user.click(await screen.findByRole('button', { name: 'Edit your answer about sql' }))
    await user.type(screen.getByRole('textbox'), ' Daily.')
    await user.click(screen.getByRole('button', { name: 'Edit your answer about python' }))
    const [python] = screen.getAllByRole('textbox')
    await user.type(python, ' In production.')
    await user.click(screen.getAllByRole('button', { name: 'Save' })[0])
    await waitFor(() => expect(api.questions).toHaveBeenCalledTimes(2))
    expect(await screen.findByDisplayValue('Reporting queries. Daily.')).toBeInTheDocument()
    expect(closingAsks()).toBe(true)
  })
})

describe('leaving an edited job ad', () => {
  function open() {
    vi.spyOn(api, 'job').mockResolvedValue(job({ demo: false }))
    vi.spyOn(api, 'rubric').mockResolvedValue(rubric())
    return renderApp('/jobs/fjord-grocery/ad')
  }

  it('asks before it is stored', async () => {
    const { user, location } = open()
    const ad = await screen.findByLabelText('Ad')
    expect(closingAsks()).toBe(false)
    await user.type(ad, ' Kafka.')
    expect(closingAsks()).toBe(true)
    await user.click(steps('Job steps').getByRole('link', { name: /Rubric/ }))
    expect(dialog()).toHaveTextContent('Your changes will be lost.')
    expect(location()).toBe('/jobs/fjord-grocery/ad')
  })

  it('goes on to the drafted rubric without asking', async () => {
    const { user, location } = open()
    vi.spyOn(api, 'setAd').mockResolvedValue(job({ demo: false }))
    vi.spyOn(api, 'extractRubric').mockResolvedValue({ job: { rubric: rubric(), history: [] }, dropped: [] } as never)
    await user.type(await screen.findByLabelText('Ad'), ' Kafka.')
    await user.click(screen.getByRole('button', { name: 'Draft the rubric again' }))
    await waitFor(() => expect(location()).toBe('/jobs/fjord-grocery/rubric'))
    expect(dialog()).toBeNull()
  })
})

describe('leaving an unsent application', () => {
  function open() {
    vi.spyOn(api, 'candidate').mockResolvedValue(approved())
    vi.spyOn(api, 'listing').mockResolvedValue(listing())
    vi.spyOn(api, 'connections').mockResolvedValue([progressed('requested')])
    return renderApp('/candidates/john-doe/jobs/board-fjord-grocery')
  }

  it('asks for a typed letter', async () => {
    const { user, location } = open()
    const letter = await screen.findByLabelText('Cover letter')
    expect(closingAsks()).toBe(false)
    await user.type(letter, 'Dear Fjord')
    expect(closingAsks()).toBe(true)
    await user.click(screen.getByRole('link', { name: 'All jobs' }))
    expect(dialog()).toHaveTextContent('Your unsent application will be lost.')
    expect(location()).toBe('/candidates/john-doe/jobs/board-fjord-grocery')
  })

  it('asks for a chosen file', async () => {
    const { user } = open()
    await user.upload(await screen.findByLabelText('Files'), new File(['# John Doe'], 'cv.md'))
    expect(closingAsks()).toBe(true)
  })
})
