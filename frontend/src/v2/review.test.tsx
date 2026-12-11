import { screen, waitFor, within } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

import { signIn } from '@/lib/account'
import { api } from '@/lib/api'
import type { ReviewForm } from '@/lib/types'
import { questions, reviewForm } from '@/test/fixtures'
import { renderApp } from '@/test/render'

/** John-like data: one job linked to two skills, a degree without dates. */
function form(patch: Partial<ReviewForm> = {}): ReviewForm {
  const base = reviewForm()
  return {
    ...base,
    experiences: [
      { ...base.experiences[0], skills: ['forecasting'] },
      {
        id: 'exp-2',
        keep: true,
        title: 'MSc in Statistics',
        organisation: 'Aarhus University',
        start: null,
        end: null,
        summary: 'Thesis on demand forecasting.',
        evidence: [],
        kind: 'education',
      },
    ],
    ...patch,
  }
}

function open(f: ReviewForm = form()) {
  signIn('candidate', 'alex')
  vi.spyOn(api, 'review').mockResolvedValue(f)
  vi.spyOn(api, 'profile').mockRejectedValue(new Error('no profile in this test'))
  const save = vi.spyOn(api, 'saveReview').mockResolvedValue(undefined as never)
  vi.spyOn(api, 'questions').mockResolvedValue(questions())
  return { save, ...renderApp('/v2/candidate/setup/review') }
}

const section = (name: string) => screen.getByRole('heading', { name }).closest('section')!

/** An experience's row in the Experience section (the timeline has a bar of the same name). */
async function row(name: RegExp | string) {
  await screen.findByRole('heading', { name: 'Experience' })
  return within(section('Experience')).getByRole('button', { name })
}

describe('checking the profile (/v2/candidate/setup/review)', () => {
  it('starts with everything folded and opens a row or a whole section', async () => {
    const { user } = open()
    const job = await row(/^Data Scientist/)
    expect(job).toHaveAttribute('aria-expanded', 'false')
    expect(screen.queryByText('Demand forecasting for 400 stores.')).not.toBeInTheDocument()

    await user.click(job)
    expect(job).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByText('Demand forecasting for 400 stores.')).toBeInTheDocument()

    const skills = section('Skills')
    expect(within(skills).queryByRole('radiogroup', { name: 'python level' })).not.toBeInTheDocument()
    await user.click(within(skills).getByRole('button', { name: 'Open all' }))
    expect(within(skills).getByRole('radiogroup', { name: 'python level' })).toBeInTheDocument()
    await user.click(within(skills).getByRole('button', { name: 'Fold all' }))
    expect(within(skills).queryByRole('radiogroup', { name: 'python level' })).not.toBeInTheDocument()
  })

  it('opens an experience from the timeline, and an undated one from its chip', async () => {
    const scroll = vi.spyOn(Element.prototype, 'scrollIntoView')
    const { user } = open()
    const timeline = await screen.findByRole('group', { name: 'Timeline' })
    await user.click(within(timeline).getByRole('button', { name: /Data Scientist, Nordic Retail Group/ }))
    expect(await row(/^Data Scientist/)).toHaveAttribute('aria-expanded', 'true')
    expect(scroll).toHaveBeenCalled()

    await user.click(screen.getByRole('button', { name: 'MSc in Statistics' }))
    expect(screen.getByText('Thesis on demand forecasting.')).toBeInTheDocument()
  })

  it('lists the skills an experience shows, and adds one to it', async () => {
    const { user, save } = open()
    await user.click(await row(/^Data Scientist/))
    const shown = screen.getByRole('list', { name: 'Skills shown in Data Scientist' })
    expect(within(shown).getByText('forecasting')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Add skill' }))
    await user.type(screen.getByRole('textbox', { name: 'Skill' }), 'Prophet')
    await user.click(screen.getByRole('button', { name: 'Add' }))
    expect(within(shown).getByText('prophet')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: /approve profile/i }))
    const [, sent] = save.mock.calls[0]
    expect(sent.add_skills).toEqual([
      { name: 'prophet', category: 'technology', level: null, note: 'Used in Data Scientist at Nordic Retail Group.' },
    ])
  })

  it('says when a skill is already there', async () => {
    const { user } = open()
    await user.click(await screen.findByRole('button', { name: 'Add a skill we missed' }))
    await user.type(screen.getByRole('textbox', { name: 'Add a skill we missed' }), 'Python')
    await user.click(screen.getByRole('button', { name: 'Add' }))
    expect(screen.getByRole('alert')).toHaveTextContent('python is already in your skills.')
  })

  it('adds an experience, an award and a note, and sends them on approval', async () => {
    const { user, save } = open()

    await user.click(await screen.findByRole('button', { name: 'Add an experience, degree or project' }))
    const exp = screen.getByRole('form', { name: 'Add an experience' })
    await user.click(within(exp).getByRole('radio', { name: 'Project' }))
    await user.type(within(exp).getByRole('textbox', { name: 'Title' }), 'Bike-share app')
    // The start from the calendar: a year, then a month, then a day.
    await user.click(within(exp).getByRole('button', { name: 'Pick the start from a calendar' }))
    await user.click(await screen.findByRole('button', { name: '2023' }))
    await user.click(screen.getByRole('button', { name: 'March 2023' }))
    await user.click(screen.getByRole('button', { name: '14 March 2023' }))
    expect(within(exp).getByRole('textbox', { name: 'Start' })).toHaveValue('2023-03-14')
    await user.click(within(exp).getByRole('button', { name: 'Add' }))

    await user.click(screen.getByRole('button', { name: 'Add an award or certification' }))
    const award = screen.getByRole('form', { name: 'Add an award or certification' })
    await user.type(within(award).getByRole('textbox', { name: 'Name' }), 'Kaggle top 5%')
    expect(within(award).getByRole('radio', { name: 'Award' })).toBeChecked()
    await user.type(within(award).getByRole('textbox', { name: 'When' }), '2021')
    await user.click(within(award).getByRole('button', { name: 'Add' }))
    // An award with a year shows on the timeline.
    expect(within(screen.getByRole('group', { name: 'Timeline' })).getByRole('button', { name: 'Kaggle top 5% · 2021' })).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Add a note' }))
    await user.type(screen.getByRole('textbox', { name: 'In your own words' }), 'I cycle to work.')
    await user.click(screen.getByRole('button', { name: 'Done' }))
    expect(screen.getAllByText('Added by you').length).toBe(3)

    await user.click(screen.getByRole('button', { name: /approve profile/i }))
    const [, sent] = save.mock.calls[0]
    expect(sent.experiences.at(-1)).toMatchObject({ id: null, keep: true, kind: 'project', title: 'Bike-share app', start: '2023-03-14', end: null })
    expect(sent.achievements).toEqual([
      expect.objectContaining({ id: null, keep: true, kind: 'award', name: 'Kaggle top 5%', received: '2021' }),
    ])
    expect(sent.personal_notes).toEqual([expect.objectContaining({ id: null, keep: true, kind: 'trait', text: 'I cycle to work.' })])
  })

  it('edits and removes an experience, keeping dates as precise as given', async () => {
    const { user, save } = open()
    await user.click(await row(/^Data Scientist/))
    await user.click(screen.getByRole('button', { name: 'Edit' }))
    const edit = screen.getByRole('form', { name: 'Edit Data Scientist' })
    expect(within(edit).getByRole('textbox', { name: 'Start' })).toHaveValue('2020-03')
    await user.type(within(edit).getByRole('textbox', { name: 'End' }), '2024')
    await user.click(within(edit).getByRole('button', { name: 'Done' }))
    expect(screen.getByText(/2020 – 2024/)).toBeInTheDocument()

    await user.click(await row(/^MSc in Statistics/))
    await user.click(screen.getAllByRole('button', { name: 'Remove' })[1])
    expect(screen.getByRole('button', { name: 'Restore' })).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: /approve profile/i }))
    const [, sent] = save.mock.calls[0]
    expect(sent.experiences[0]).toMatchObject({ start: '2020-03', end: '2024' })
    expect(sent.experiences[1].keep).toBe(false)
  })

  it('crosses out an added skill that is removed, and can bring it back', async () => {
    const { user, save } = open()
    await user.click(await screen.findByRole('button', { name: 'Add a skill we missed' }))
    await user.type(screen.getByRole('textbox', { name: 'Add a skill we missed' }), 'Prophet')
    await user.click(screen.getByRole('button', { name: 'Add' }))
    await user.click(within(section('Skills')).getByRole('button', { name: 'Open all' }))
    await user.click(screen.getByRole('button', { name: 'Remove prophet' }))
    const removed = screen.getByText('prophet')
    expect(removed).toHaveClass('line-through')
    await user.click(within(removed.closest('li')!).getByRole('button', { name: 'Undo' }))
    expect(screen.getByRole('button', { name: 'Remove prophet' })).toBeInTheDocument()

    // Removed again, it is left out when approving.
    await user.click(screen.getByRole('button', { name: 'Remove prophet' }))
    await user.click(screen.getByRole('button', { name: /approve profile/i }))
    expect(save.mock.calls[0][1].add_skills).toEqual([])
  })

  it("doesn't count a student job towards the years of work experience", async () => {
    const { user } = open()
    await user.click(await row(/^Data Scientist/))
    const years = () => screen.getByText('work experience').parentElement!
    expect(years()).toHaveTextContent(/^\d+ yrs/)
    expect(years()).not.toHaveTextContent(/^0 yrs/)
    await user.click(screen.getByRole('button', { name: 'Edit' }))
    await user.selectOptions(screen.getByRole('combobox', { name: 'Kind' }), 'Student job')
    await user.click(screen.getByRole('button', { name: 'Done' }))
    expect(years()).toHaveTextContent(/^0 yrs/)
    expect(screen.getByText(/2020 – now/)).toBeInTheDocument()
  })

  it('counts what is left, saves the levels and approves', async () => {
    const { user, save, location } = open()
    await user.click(await row(/^Data Scientist/))
    expect(screen.getByText('2 skills to rate · 2 experiences unchecked')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Looks right' }))
    expect(screen.getByText('2 skills to rate · 1 experience unchecked')).toBeInTheDocument()
    expect(screen.getByText('Checked')).toBeInTheDocument()

    await user.click(within(section('Skills')).getByRole('button', { name: 'Open all' }))
    const python = screen.getByRole('radiogroup', { name: 'python level' })
    await user.click(within(python).getByRole('radio', { name: '3 Working' }))
    await user.click(screen.getByRole('button', { name: /approve profile/i }))
    const [name, sent] = save.mock.calls[0]
    expect(name).toBe('alex')
    expect(sent.approve).toBe(true)
    expect(sent.skills.find((s) => s.name === 'python')?.level).toBe(3)
    await waitFor(() => expect(location()).toBe('/v2/candidate/setup/preferences'))
  })

  it('shows support as quotes counted, never a skill estimate', async () => {
    const { user } = open()
    await screen.findByRole('heading', { name: 'Skills' })
    await user.click(within(section('Skills')).getByRole('button', { name: 'Open all' }))
    expect(screen.getAllByText('Some support').length).toBe(2)
    expect(screen.getByText('Your word only')).toBeInTheDocument()
    expect(document.querySelector('[aria-label*="evidence"]')).toBeNull()
  })

  it("fills in John's review from the demo banner, so his recorded interview fits", async () => {
    const { user } = open()
    vi.spyOn(api, 'demoReview').mockResolvedValue(form({ headline: "John's own headline" }))
    const banner = await screen.findByRole('note', { name: 'Demo only' })
    await user.click(within(banner).getByRole('button', { name: "Fill in John's review" }))
    expect(await screen.findByDisplayValue("John's own headline")).toBeInTheDocument()
  })
})
