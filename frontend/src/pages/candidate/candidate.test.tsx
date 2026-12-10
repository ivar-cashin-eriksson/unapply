import { screen, waitFor, within } from '@testing-library/react'

import { api, ApiError } from '@/lib/api'
import type { ReviewForm } from '@/lib/types'
import { candidate, profile, questions, reviewForm } from '@/test/fixtures'
import { renderApp } from '@/test/render'

// Words for the assessment, which a candidate never sees.
const ASSESSMENT = /estimat|confidence|claim support|overclaim/i

// The profile page asks for the contact details shown when revealed.
beforeEach(() => {
  vi.spyOn(api, 'contact').mockResolvedValue({ name: 'John Doe', email: null, phone: null })
})

describe('the steps', () => {
  it('locks the steps that need an earlier one', async () => {
    vi.spyOn(api, 'candidate').mockResolvedValue(candidate({ demo: false }))
    renderApp('/candidates/john-doe/material')
    const steps = await screen.findByRole('navigation', { name: 'Your steps' })
    expect(within(steps).getByRole('link', { name: /Material/ })).toBeInTheDocument()
    for (const step of ['Review', 'Questions', 'Profile']) {
      expect(within(steps).queryByRole('link', { name: new RegExp(step) })).toBeNull()
      expect(within(steps).getByText(step)).toBeInTheDocument()
    }
  })

  it('marks finished steps as done', async () => {
    vi.spyOn(api, 'candidate').mockResolvedValue(
      candidate({ has_profile: true, approved: true, history: ['extracted', 'approved', 'interviewed'] }),
    )
    vi.spyOn(api, 'profile').mockResolvedValue(profile())
    renderApp('/candidates/john-doe/profile')
    const steps = await screen.findByRole('navigation', { name: 'Your steps' })
    expect(within(steps).getByRole('link', { name: /^Questions\s*\(done\)$/ })).toBeInTheDocument()
  })

  it('says when a candidate cannot be opened', async () => {
    vi.spyOn(api, 'candidate').mockRejectedValue(new ApiError(404, 'No candidate called nobody.'))
    renderApp('/candidates/nobody')
    expect(await screen.findByText("Couldn't open nobody")).toBeInTheDocument()
    expect(screen.getByText('No candidate called nobody.')).toBeInTheDocument()
  })
})

describe('material', () => {
  it('keeps the demo material fixed and builds the profile for free', async () => {
    const summary = vi
      .spyOn(api, 'candidate')
      .mockResolvedValueOnce(candidate())
      .mockResolvedValue(candidate({ has_profile: true, history: ['extracted'] }))
    const extract = vi.spyOn(api, 'extract').mockResolvedValue({
      profile: profile({ approved_by_candidate_at: null }),
      rejected_quotes: 0,
      unsupported: [],
    })
    vi.spyOn(api, 'review').mockResolvedValue(reviewForm())
    const { user, location } = renderApp('/candidates/john-doe/material')

    expect(await screen.findByText('This is the John Doe demo')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Upload files' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Remove cv.md' })).toBeNull()
    expect(screen.getByText('cv.md')).toBeInTheDocument()
    // The demo's files can't change, but they can still be downloaded.
    const download = screen.getByRole('link', { name: 'Download cv.md' })
    expect(download).toHaveAttribute('href', '/api/candidates/john-doe/material/cv.md')
    expect(download).toHaveAttribute('download', 'cv.md')
    expect(screen.getByLabelText('GitHub username')).toBeDisabled()

    await user.click(screen.getByRole('button', { name: 'Build my profile' }))
    expect(extract).toHaveBeenCalledWith('john-doe')
    expect(await screen.findByRole('heading', { name: 'Review your profile' })).toBeInTheDocument()
    expect(location()).toBe('/candidates/john-doe/review')
    expect(summary).toHaveBeenCalledTimes(2)
  })

  it('uploads dropped files and lists them', async () => {
    vi.spyOn(api, 'candidate')
      .mockResolvedValueOnce(candidate({ demo: false, github: null, material: [] }))
      .mockResolvedValue(candidate({ demo: false, github: null, material: [{ name: 'cv.md', size: 4 }] }))
    const upload = vi.spyOn(api, 'upload').mockResolvedValue([{ name: 'cv.md', size: 4 }])
    const { user } = renderApp('/candidates/jane/material')

    expect(await screen.findByText(/No files yet/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Build my profile' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Build my profile' })).toHaveAccessibleDescription(
      'Add a file or your GitHub first',
    )
    await user.upload(screen.getByTestId('file-input'), new File(['# CV'], 'cv.md'))
    expect(upload).toHaveBeenCalledWith('jane', [expect.objectContaining({ name: 'cv.md' })])
    expect(await screen.findByRole('button', { name: 'Remove cv.md' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Build my profile' })).toBeEnabled()
  })

  it('explains a refused paid call', async () => {
    vi.spyOn(api, 'candidate').mockResolvedValue(candidate({ demo: false }))
    vi.spyOn(api, 'extract').mockRejectedValue(new ApiError(403, 'Paid API calls are disabled.'))
    const { user } = renderApp('/candidates/jane/material')
    await user.click(await screen.findByRole('button', { name: 'Build my profile' }))
    expect(await screen.findByText(/paid calls are off on this server/)).toBeInTheDocument()
  })
})

describe('review', () => {
  function openReview(form = reviewForm(), query = '') {
    const summary = candidate({ has_profile: true, history: ['extracted'] })
    vi.spyOn(api, 'candidate').mockResolvedValue(summary)
    vi.spyOn(api, 'review').mockResolvedValue(form)
    if (!vi.isMockFunction(api.skills)) vi.spyOn(api, 'skills').mockResolvedValue([])
    return renderApp(`/candidates/john-doe/review${query}`)
  }

  const dot = (skill: string, level: number) =>
    within(screen.getByRole('radiogroup', { name: `Your level in ${skill}` })).getByRole('radio', {
      name: new RegExp(`^${level} `),
    })

  it('suggests known skills, found by their other names, but not ones already there', async () => {
    vi.spyOn(api, 'skills').mockResolvedValue([
      { name: 'python', category: 'technology', synonyms: ['py3'] },
      { name: 'pytorch', category: 'technology', synonyms: ['torch'] },
    ])
    const save = vi.spyOn(api, 'saveReview').mockResolvedValue(profile({ approved_by_candidate_at: null }))
    const { user } = openReview()
    await user.click(await screen.findByRole('button', { name: 'Add skill' }))
    const picker = screen.getByRole('combobox', { name: 'Add a skill' })

    // python is in the profile, under any of its names.
    await user.type(picker, 'Py3')
    expect(screen.getByRole('status')).toHaveTextContent('python is already in your skills')
    expect(screen.queryByRole('option')).toBeNull()

    await user.clear(picker)
    await user.type(picker, 'torch')
    await user.click(screen.getByRole('option', { name: 'pytorch' }))
    expect(screen.getByRole('heading', { name: 'pytorch' })).toBeInTheDocument()
    // Once added, it isn't offered again.
    await user.type(picker, 'torch')
    expect(screen.queryByRole('option', { name: 'pytorch' })).toBeNull()
    await user.clear(picker)
    await user.click(screen.getByRole('button', { name: 'Remove pytorch' }))
    // Another name picked as typed is saved under the known one.
    await user.type(picker, 'torch')
    await user.click(screen.getByRole('option', { name: 'Add “torch” as typed' }))
    await user.type(screen.getByLabelText('Where you used it'), 'Thesis, 2018')
    await user.click(screen.getByRole('button', { name: 'Save' }))

    const sent = save.mock.calls[0][1] as ReviewForm
    expect(sent.add_skills).toEqual([{ name: 'pytorch', level: null, note: 'Thesis, 2018' }])
  })

  it('rates and removes skills, approves, and saves the whole form', async () => {
    const save = vi.spyOn(api, 'saveReview').mockResolvedValue(profile())
    vi.spyOn(api, 'questions').mockResolvedValue(questions())
    const { user, location } = openReview()
    // Once saved, the summary says the profile is approved.
    vi.mocked(api.candidate).mockResolvedValue(
      candidate({ has_profile: true, approved: true, history: ['extracted', 'approved'] }),
    )

    await screen.findByRole('checkbox', { name: 'Keep python' })
    await user.click(dot('python', 3))
    await user.click(screen.getByRole('checkbox', { name: 'Keep cobol' }))
    expect(screen.getByText(/2 of 2 skills rated/)).toBeInTheDocument()
    await user.click(screen.getByLabelText(/I approve this profile/))
    await user.click(screen.getByRole('button', { name: 'Save and approve' }))

    const sent = save.mock.calls[0][1] as ReviewForm
    expect(sent.approve).toBe(true)
    expect(sent.skills.find((s) => s.name === 'python')?.level).toBe(3)
    expect(sent.skills.find((s) => s.name === 'cobol')?.keep).toBe(false)
    expect(sent.skills.find((s) => s.name === 'forecasting')?.level).toBe(4)
    expect(await screen.findByRole('heading', { name: 'A few questions' })).toBeInTheDocument()
    expect(location()).toBe('/candidates/john-doe/questions')
  })

  it('lists a subskill under every skill it builds on, and edits it once', async () => {
    const skill = (name: string, category: 'technology' | 'method', parents: string[] = []) => ({
      name,
      category,
      level: null,
      keep: true,
      evidence: [],
      parents,
    })
    const form = reviewForm({
      skills: [
        skill('deep learning', 'method'),
        skill('python', 'technology'),
        skill('pytorch', 'technology', ['deep learning', 'python']),
      ],
    })
    const save = vi.spyOn(api, 'saveReview').mockResolvedValue(profile())
    const { user } = openReview(form)

    // Subskills start folded, and the parent says what is under it.
    const python = await screen.findByRole('button', { name: 'Show skills under python' })
    expect(python).toHaveAttribute('aria-expanded', 'false')
    expect(screen.queryByRole('list', { name: 'Skills that build on python' })).toBeNull()
    expect(python.closest('li')).toHaveTextContent('1 under, 1 unrated')
    await user.click(python)
    // Method is the second category with something to rate, so it starts folded.
    await user.click(screen.getByRole('button', { name: /^Method/ }))
    await user.click(screen.getByRole('button', { name: 'Show skills under deep learning' }))
    const underPython = screen.getByRole('list', { name: 'Skills that build on python' })
    expect(within(underPython).getByText('pytorch')).toBeInTheDocument()
    const underDl = screen.getByRole('list', { name: 'Skills that build on deep learning' })
    expect(within(underDl).getByText('pytorch')).toBeInTheDocument()
    // Each row's edge has its own category's colour; in another category's group
    // it also has that category's dot.
    const row = (name: string) => screen.getByRole('checkbox', { name: `Keep ${name}` }).closest<HTMLElement>('.border-l-2')!
    const underMethod = row('pytorch, under deep learning')
    expect(underMethod).toHaveClass('border-l-blue-500')
    expect(underMethod).not.toHaveClass('border-l-violet-500')
    expect(underMethod.querySelector('[data-category="technology"]')).not.toBeNull()
    expect(within(underMethod).getByTitle('Technology')).toHaveTextContent('pytorch')
    expect(row('deep learning')).toHaveClass('border-l-violet-500')
    expect(row('deep learning').querySelector('[data-category]')).toBeNull()
    expect(row('pytorch, under python')).toHaveClass('border-l-blue-500')
    expect(row('pytorch, under python').querySelector('[data-category]')).toBeNull()
    // Not at the top of its own category as well; counted once there.
    expect(screen.queryByRole('checkbox', { name: 'Keep pytorch' })).toBeNull()
    expect(screen.getByRole('button', { name: /^Method 0 of 2 rated/ })).toBeInTheDocument()

    // A level set under one parent shows under the other too.
    await user.click(dot('pytorch, under python', 4))
    expect(dot('pytorch, under deep learning', 4)).toBeChecked()
    // Filtering lists matches flat.
    await user.type(screen.getByLabelText('Filter skills'), 'torch')
    expect(screen.getByRole('checkbox', { name: 'Keep pytorch' })).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: /^Save/ }))
    const sent = save.mock.calls[0][1] as ReviewForm
    expect(sent.skills.filter((s) => s.name === 'pytorch').map((s) => s.level)).toEqual([4])
  })

  it('filters skills by name', async () => {
    const { user } = openReview()
    await user.type(await screen.findByLabelText('Filter skills'), 'fore')
    expect(screen.getByRole('checkbox', { name: 'Keep forecasting' })).toBeInTheDocument()
    expect(screen.queryByRole('checkbox', { name: 'Keep python' })).toBeNull()
    await user.clear(screen.getByLabelText('Filter skills'))
    await user.type(screen.getByLabelText('Filter skills'), 'rust')
    expect(screen.getByText('No skill matches “rust”.')).toBeInTheDocument()
  })

  it('opens the tab and the skill the profile page links to', async () => {
    openReview(reviewForm(), '?tab=skills&skill=forecasting')
    expect(await screen.findByLabelText('Filter skills')).toHaveValue('forecasting')
    expect(screen.getByRole('checkbox', { name: 'Keep forecasting' })).toBeInTheDocument()
    expect(screen.queryByRole('checkbox', { name: 'Keep python' })).toBeNull()
  })

  it('opens the experience tab from the URL', async () => {
    openReview(reviewForm(), '?tab=experience')
    expect(await screen.findByRole('tab', { name: /Experience/ })).toHaveAttribute('aria-selected', 'true')
  })

  it('starts on the skills tab for an unknown tab', async () => {
    openReview(reviewForm(), '?tab=nonsense')
    expect(await screen.findByRole('tab', { name: /Skills/ })).toHaveAttribute('aria-selected', 'true')
  })

  it('groups skills by category, with only the first one left to rate open', async () => {
    const { user } = openReview()
    await screen.findByRole('checkbox', { name: 'Keep python' })
    const groups = screen.getAllByRole('region').filter((r) => r.hasAttribute('data-category'))
    expect(groups.map((g) => g.getAttribute('aria-label'))).toEqual(['Technology', 'Method'])
    const technology = screen.getByRole('region', { name: 'Technology' })
    expect(within(technology).getByRole('checkbox', { name: 'Keep cobol' })).toBeInTheDocument()
    const fold = within(technology).getByRole('button', { name: /^Technology 0 of 2 rated/ })
    const method = screen.getByRole('button', { name: /^Method 1 of 1 rated/ })
    expect(method).toHaveAttribute('aria-expanded', 'false')
    expect(screen.queryByRole('checkbox', { name: 'Keep forecasting' })).toBeNull()

    await user.click(method)
    expect(screen.getByRole('checkbox', { name: 'Keep forecasting' })).toBeInTheDocument()
    await user.click(fold)
    expect(fold).toHaveAttribute('aria-expanded', 'false')
    expect(screen.queryByRole('checkbox', { name: 'Keep python' })).toBeNull()
    // A filter shows every match, folded or not.
    await user.type(screen.getByLabelText('Filter skills'), 'py')
    expect(screen.getByRole('checkbox', { name: 'Keep python' })).toBeInTheDocument()
    await user.clear(screen.getByLabelText('Filter skills'))
    await user.click(fold)
    expect(screen.getByRole('checkbox', { name: 'Keep python' })).toBeInTheDocument()
  })

  it('opens the first category when everything is rated', async () => {
    const rated = reviewForm().skills.map((s) => ({ ...s, level: 3 as const }))
    openReview(reviewForm({ skills: rated }))
    expect(await screen.findByRole('checkbox', { name: 'Keep python' })).toBeInTheDocument()
    expect(screen.queryByRole('checkbox', { name: 'Keep forecasting' })).toBeNull()
  })

  it('shows only what is left to rate, or unticked, in a flat list', async () => {
    const skill = (name: string, level: 3 | null, parents: string[] = [], keep = true) => ({
      name,
      category: 'technology' as const,
      level,
      keep,
      evidence: [],
      parents,
    })
    const { user } = openReview(
      reviewForm({
        skills: [skill('python', 3), skill('pytorch', null, ['python']), skill('cobol', null, [], false)],
      }),
    )
    const found = () => screen.queryAllByRole('checkbox', { name: /^Keep / }).map((c) => c.ariaLabel)
    expect(await screen.findByText('3 skills · 1 of 2 rated · 1 unticked')).toBeInTheDocument()

    await user.click(screen.getByRole('radio', { name: 'Unticked 1' }))
    expect(found()).toEqual(['Keep cobol'])
    await user.click(screen.getByRole('radio', { name: 'Unrated 1' }))
    expect(found()).toEqual(['Keep pytorch'])
    // The category's progress still counts all of it.
    expect(screen.getByRole('button', { name: /^Technology 1 of 2 rated/ })).toBeDisabled()
    // Choosing the view again keeps it.
    await user.click(screen.getByRole('radio', { name: 'Unrated 1' }))
    expect(found()).toEqual(['Keep pytorch'])

    await user.click(dot('pytorch', 3))
    expect(screen.getByText('Nothing left to rate.')).toBeInTheDocument()
    await user.click(screen.getByRole('radio', { name: 'All' }))
    expect(found()).toEqual(['Keep python', 'Keep cobol'])
  })

  it('shows the search for a skill to add once asked for', async () => {
    const { user } = openReview()
    await screen.findByRole('checkbox', { name: 'Keep python' })
    expect(screen.queryByRole('combobox', { name: 'Add a skill' })).toBeNull()
    await user.click(screen.getByRole('button', { name: 'Add skill' }))
    expect(screen.getByRole('combobox', { name: 'Add a skill' })).toHaveFocus()
    // Removing what was added leaves the search in place.
    await user.keyboard('matlab{Enter}')
    await user.click(screen.getByRole('button', { name: 'Remove matlab' }))
    expect(screen.getByRole('region', { name: 'Skills you add' })).toBeInTheDocument()
  })

  it("doesn't let the candidate change a skill's category", async () => {
    const { user } = openReview()
    await screen.findByRole('checkbox', { name: 'Keep python' })
    expect(screen.queryByRole('combobox', { name: /^Category/ })).toBeNull()
    await user.click(screen.getByRole('button', { name: 'Add skill' }))
    await user.keyboard('matlab{Enter}')
    expect(screen.queryByRole('combobox', { name: /^Category/ })).toBeNull()
    expect(screen.queryByText('Category')).toBeNull()
  })

  it('shows the quotes behind a skill when asked', async () => {
    const { user } = openReview()
    const python = (await screen.findByRole('checkbox', { name: 'Keep python' })).closest('li')!
    const toggle = within(python).getByRole('button', { name: 'Quotes for python' })
    expect(toggle).toHaveAttribute('aria-expanded', 'false')
    await user.click(toggle)
    expect(within(python).getByText('“Python (pandas, scikit-learn)”')).toBeInTheDocument()
    expect(within(screen.getByRole('checkbox', { name: 'Keep cobol' }).closest('li')!).getByText(/your own statement/)).toBeInTheDocument()
  })

  it('shows the quotes behind extracted awards and certifications, and marks added ones', async () => {
    const extracted = {
      id: 'ach-1',
      keep: true,
      kind: 'certification' as const,
      name: 'Deep Learning Specialization',
      issuer: '',
      received: '2022',
      description: '',
      evidence: ['cv.md: Deep Learning Specialization (online course), 2022'],
    }
    const added = { ...extracted, id: null, kind: 'award' as const, name: 'Best thesis award', evidence: [] }
    const save = vi.spyOn(api, 'saveReview').mockResolvedValue(profile({ approved_by_candidate_at: null }))
    const { user } = openReview(reviewForm({ achievements: [extracted, added] }), '?tab=achievements')

    const card = (await screen.findByRole('checkbox', { name: 'Keep Deep Learning Specialization' })).closest('li')!
    const toggle = within(card).getByRole('button', { name: /From your material: 1 quote/ })
    expect(toggle).toHaveAttribute('aria-expanded', 'false')
    await user.click(toggle)
    expect(within(card).getByText('“Deep Learning Specialization (online course), 2022”')).toBeInTheDocument()
    expect(within(card).getByText('cv.md')).toBeInTheDocument()
    const own = screen.getByRole('button', { name: 'Remove Best thesis award' }).closest('li')!
    expect(within(own).getByText('No quote: your own statement.')).toBeInTheDocument()

    // The quotes are only shown: they go back as they came.
    await user.click(screen.getByRole('button', { name: 'Save' }))
    const sent = save.mock.calls[0][1] as ReviewForm
    expect(sent.achievements.map((a) => a.evidence)).toEqual([extracted.evidence, []])
  })

  it('edits experience and preferences, and adds a skill', async () => {
    const save = vi.spyOn(api, 'saveReview').mockResolvedValue(profile({ approved_by_candidate_at: null }))
    const { user } = openReview()

    await user.click(await screen.findByRole('tab', { name: /Experience/ }))
    const end = screen.getByLabelText('End')
    await user.type(end, '2024-06')
    await user.click(screen.getByRole('tab', { name: /Preferences/ }))
    const locations = screen.getByLabelText('Locations')
    await user.clear(locations)
    await user.type(locations, 'Copenhagen, Aarhus')
    await user.click(screen.getByRole('button', { name: 'Remote' }))
    // Skills are added in the Skills tab, next to the ones found; there is no other tab.
    expect(screen.queryByRole('tab', { name: /Add skills/ })).toBeNull()
    await user.click(screen.getByRole('tab', { name: /Skills/ }))
    // The picker comes before the skills found, so a long list doesn't hide it.
    await user.click(screen.getByRole('button', { name: 'Add skill' }))
    const add = screen.getByRole('combobox', { name: 'Add a skill' })
    const firstFound = screen.getAllByRole('checkbox', { name: /^Keep / })[0]
    expect(add.compareDocumentPosition(firstFound) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    await user.type(add, 'matlab')
    await user.click(screen.getByRole('option', { name: 'Add “matlab” as typed' }))
    await user.click(screen.getByRole('combobox', { name: 'Your level in matlab' }))
    await user.click(screen.getByRole('option', { name: /^3 / }))
    await user.type(screen.getByLabelText('Where you used it'), 'Thesis, 2018')
    await user.click(screen.getByRole('button', { name: 'Save' }))

    const sent = save.mock.calls[0][1] as ReviewForm
    expect(sent.approve).toBe(false)
    expect(sent.experiences[0].end).toBe('2024-06')
    expect(sent.preferences.locations).toEqual(['Copenhagen', 'Aarhus'])
    expect(sent.preferences.work_modes).toEqual(['hybrid', 'remote'])
    // A skill's category is unapply's, not the candidate's: none is sent (#75).
    expect(sent.add_skills).toEqual([{ name: 'matlab', level: 3, note: 'Thesis, 2018' }])
  })

  it('groups experience by kind, and edits the right entry', async () => {
    const work = reviewForm().experiences[0]
    const degree = { ...work, id: 'exp-2', title: 'MSc in Statistics', organisation: 'DTU', kind: 'education' as const }
    const save = vi.spyOn(api, 'saveReview').mockResolvedValue(profile({ approved_by_candidate_at: null }))
    // The degree comes first in the form, but work is shown first.
    const { user } = openReview(reviewForm({ experiences: [degree, work] }))

    await user.click(await screen.findByRole('tab', { name: /Experience/ }))
    const groups = screen.getAllByRole('region', { name: /^(Work|Education|Projects)$/ })
    expect(groups.map((g) => g.getAttribute('aria-label'))).toEqual(['Work', 'Education'])
    await user.type(within(groups[1]).getByLabelText('End'), '2018')
    await user.click(screen.getByRole('button', { name: 'Save' }))

    const sent = save.mock.calls[0][1] as ReviewForm
    expect(sent.experiences.map((x) => [x.title, x.end])).toEqual([
      ['MSc in Statistics', '2018'],
      ['Data Scientist', null],
    ])
  })

  it('lets the candidate change the kind of an experience', async () => {
    const save = vi.spyOn(api, 'saveReview').mockResolvedValue(profile({ approved_by_candidate_at: null }))
    const { user } = openReview(reviewForm(), '?tab=experience')

    await user.click(await screen.findByRole('combobox', { name: /^Kind of Data Scientist/ }))
    await user.click(screen.getByRole('option', { name: 'Education' }))
    // The entry moves to its new group.
    expect(screen.getByRole('region', { name: 'Education' })).toBeInTheDocument()
    expect(screen.queryByRole('region', { name: 'Work' })).toBeNull()
    await user.click(screen.getByRole('button', { name: 'Save' }))

    const sent = save.mock.calls[0][1] as ReviewForm
    expect(sent.experiences.map((x) => x.kind)).toEqual(['education'])
  })

  it('adds education the extraction missed', async () => {
    const save = vi.spyOn(api, 'saveReview').mockResolvedValue(profile({ approved_by_candidate_at: null }))
    const { user } = openReview(reviewForm({ experiences: [] }), '?tab=experience')

    expect(await screen.findByText('No experience was found in your material.')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Add education' }))
    const card = within(screen.getByRole('region', { name: 'Education' }))
    // A new entry is removed, not unticked.
    expect(card.queryByRole('checkbox', { name: /^Keep / })).toBeNull()
    await user.type(card.getByLabelText('Title'), 'MSc Statistics')
    await user.type(card.getByLabelText('Organisation'), 'DTU')
    await user.type(card.getByLabelText('Start'), '2014')
    await user.click(screen.getByRole('button', { name: 'Add a job' }))
    await user.click(screen.getByRole('button', { name: 'Remove the new work entry' }))
    await user.click(screen.getByRole('button', { name: 'Save' }))

    const sent = save.mock.calls[0][1] as ReviewForm
    expect(sent.experiences).toMatchObject([
      { id: null, kind: 'education', title: 'MSc Statistics', organisation: 'DTU', start: '2014', end: null },
    ])
  })

  it("fills in John's review in the demo", async () => {
    const filled = reviewForm({ approve: true, headline: 'Filled in' })
    vi.spyOn(api, 'demoReview').mockResolvedValue(filled)
    const { user } = openReview()
    await user.click(await screen.findByRole('button', { name: "Fill in John's review" }))
    expect(screen.getByLabelText('Headline')).toHaveValue('Filled in')
    expect(screen.getByRole('button', { name: 'Save and approve' })).toBeInTheDocument()
  })

  it('shows why a review was refused', async () => {
    vi.spyOn(api, 'saveReview').mockRejectedValue(
      new ApiError(422, 'add_skills: matlab needs a note saying where you used it.'),
    )
    const { user } = openReview()
    await user.click(await screen.findByRole('button', { name: 'Save' }))
    expect(await screen.findByText("Couldn't save your review")).toBeInTheDocument()
    expect(screen.getByText(/needs a note/)).toBeInTheDocument()
  })

  it('points to the material when there is no profile yet', async () => {
    vi.spyOn(api, 'candidate').mockResolvedValue(candidate())
    renderApp('/candidates/john-doe/review')
    expect(await screen.findByText('No profile to review yet')).toBeInTheDocument()
  })

  it('adds, edits and removes awards and certifications in their own tab', async () => {
    const listed = {
      id: 'ach-1',
      keep: true,
      kind: 'certification' as const,
      name: 'Certified Scrum Master',
      issuer: 'Scrum Alliance',
      received: '2020',
      description: '',
      evidence: [],
    }
    const save = vi.spyOn(api, 'saveReview').mockResolvedValue(profile({ approved_by_candidate_at: null }))
    const { user } = openReview(reviewForm({ achievements: [listed] }), '?tab=achievements')

    expect(await screen.findByRole('tab', { name: 'Awards and certifications (1)' })).toHaveAttribute(
      'aria-selected',
      'true',
    )
    await user.click(screen.getByRole('checkbox', { name: 'Keep Certified Scrum Master' }))
    await user.click(screen.getByRole('button', { name: 'Add an award' }))
    const names = screen.getAllByLabelText('Name')
    await user.type(names[1], 'Best thesis award')
    await user.type(screen.getAllByLabelText('Issued by')[1], 'DTU')
    await user.type(screen.getAllByLabelText('Received')[1], '2019-06')
    // A new one is removed with its button; a listed one is unticked instead.
    await user.click(screen.getByRole('button', { name: 'Add a certification' }))
    await user.click(screen.getByRole('button', { name: 'Remove the new certification' }))
    await user.click(screen.getByRole('button', { name: 'Save' }))

    const sent = save.mock.calls[0][1] as ReviewForm
    expect(sent.achievements).toEqual([
      { ...listed, keep: false },
      {
        id: null,
        keep: true,
        kind: 'award',
        name: 'Best thesis award',
        issuer: 'DTU',
        received: '2019-06',
        description: '',
        evidence: [],
      },
    ])
  })

  it('adds, edits and removes notes about the candidate as a person', async () => {
    const listed = { id: 'note-1', keep: true, kind: 'interest' as const, text: 'I bake sourdough.', evidence: ['material: Interests: baking'] }
    const save = vi.spyOn(api, 'saveReview').mockResolvedValue(profile({ approved_by_candidate_at: null }))
    const { user } = openReview(reviewForm({ personal_notes: [listed] }), '?tab=about')

    expect(await screen.findByRole('tab', { name: 'About you (1)' })).toHaveAttribute('aria-selected', 'true')
    expect(screen.getByText(/never used to match or rank you/)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'From your material: 1 quote' }))
    expect(screen.getByText(/Interests: baking/)).toBeInTheDocument()
    await user.click(screen.getByRole('checkbox', { name: 'Keep the interests note' }))
    await user.click(screen.getByRole('button', { name: 'Add something about you' }))
    await user.type(screen.getByLabelText('Text of the personality note you added'), 'Curious and calm.')
    await user.click(screen.getByRole('button', { name: 'Add something about you' }))
    await user.click(screen.getAllByRole('button', { name: 'Remove the personality note you added' })[1])
    await user.click(screen.getByRole('button', { name: 'Save' }))

    const sent = save.mock.calls[0][1] as ReviewForm
    expect(sent.personal_notes).toEqual([
      { ...listed, keep: false },
      { id: null, keep: true, kind: 'trait', text: 'Curious and calm.', evidence: [] },
    ])
  })

  it('attaches documents to an added award and skill, uploading them to the material', async () => {
    const save = vi.spyOn(api, 'saveReview').mockResolvedValue(profile({ approved_by_candidate_at: null }))
    const upload = vi.spyOn(api, 'upload').mockResolvedValue([{ name: 'diploma.pdf', size: 9 }])
    const summary = candidate({ demo: false, has_profile: true, history: ['extracted'] })
    vi.spyOn(api, 'candidate').mockResolvedValue(summary)
    vi.spyOn(api, 'review').mockResolvedValue(reviewForm())
    const { user } = renderApp('/candidates/john-doe/review?tab=achievements')

    await user.click(await screen.findByRole('button', { name: 'Add an award' }))
    await user.type(screen.getByLabelText('Name'), 'Best thesis award')
    const diploma = new File(['%PDF'], 'diploma.pdf', { type: 'application/pdf' })
    await user.upload(screen.getByLabelText('Attach documents to Best thesis award'), diploma)
    expect(upload).toHaveBeenCalledWith('john-doe', [diploma])
    const attached = await screen.findByRole('list', { name: 'Documents for Best thesis award' })
    expect(within(attached).getByText('diploma.pdf')).toBeInTheDocument()

    await user.click(screen.getByRole('tab', { name: /Skills/ }))
    await user.click(screen.getByRole('button', { name: 'Add skill' }))
    await user.keyboard('matlab{Enter}')
    await user.type(screen.getByLabelText(/Where you used it/), 'Thesis, 2019.')
    await user.upload(screen.getByLabelText('Attach documents to matlab'), diploma)
    await screen.findByRole('list', { name: 'Documents for matlab' })
    await user.click(screen.getByRole('button', { name: 'Save' }))

    const sent = save.mock.calls[0][1] as ReviewForm
    expect(sent.achievements.map((a) => a.documents)).toEqual([['diploma.pdf']])
    expect(sent.add_skills.map((s) => s.documents)).toEqual([['diploma.pdf']])
  })

  it('detaches a document', async () => {
    vi.spyOn(api, 'upload').mockResolvedValue([{ name: 'cert.pdf', size: 4 }])
    vi.spyOn(api, 'candidate').mockResolvedValue(candidate({ demo: false, has_profile: true, history: ['extracted'] }))
    vi.spyOn(api, 'review').mockResolvedValue(reviewForm())
    const { user } = renderApp('/candidates/john-doe/review?tab=achievements')
    await user.click(await screen.findByRole('button', { name: 'Add a certification' }))
    const input = screen.getByLabelText('Attach documents to the new certification')
    await user.upload(input, new File(['%PDF'], 'cert.pdf'))
    await user.click(await screen.findByRole('button', { name: 'Detach cert.pdf' }))
    expect(screen.queryByText('cert.pdf')).not.toBeInTheDocument()
  })

  it('offers no attaching in the demo, whose material is fixed', async () => {
    const { user } = openReview(reviewForm(), '?tab=achievements')
    await user.click(await screen.findByRole('button', { name: 'Add an award' }))
    expect(screen.queryByRole('button', { name: 'Attach a document' })).not.toBeInTheDocument()
  })

  it('shows no assessment', async () => {
    openReview()
    await screen.findByRole('heading', { name: 'Review your profile' })
    expect(document.body.textContent).not.toMatch(ASSESSMENT)
  })
})

describe('questions', () => {
  function openQuestions(data = questions(), history = ['extracted', 'approved']) {
    vi.spyOn(api, 'candidate').mockResolvedValue(candidate({ has_profile: true, approved: true, history }))
    vi.spyOn(api, 'questions').mockResolvedValue(data)
    vi.spyOn(api, 'profile').mockResolvedValue(profile())
    return renderApp('/candidates/john-doe/questions')
  }

  it('sends only the questions answered', async () => {
    const answer = vi.spyOn(api, 'answer').mockResolvedValue({ answered: 1 })
    const { user, location } = openQuestions()
    const send = await screen.findByRole('button', { name: /Send/ })
    expect(send).toBeDisabled()
    expect(screen.getByText('Tell us about a SQL query you wrote that you are proud of.')).toBeInTheDocument()
    await user.type(screen.getByLabelText(/SQL query/), 'A churn model in BigQuery.')
    expect(screen.getByRole('button', { name: 'Send 1 answer' })).toBeEnabled()
    await user.click(screen.getByRole('button', { name: 'Send 1 answer' }))
    expect(answer).toHaveBeenCalledWith('john-doe', { answers: { sql: 'A churn model in BigQuery.' } })
    expect(await screen.findByRole('heading', { name: 'Data scientist in retail forecasting' })).toBeInTheDocument()
    expect(location()).toBe('/candidates/john-doe/profile')
  })

  it("shows the candidate's own level in each skill asked about", async () => {
    openQuestions()
    expect(await screen.findByText('4 Advanced')).toBeInTheDocument()
    expect(screen.getByText('Not rated')).toBeInTheDocument()
  })

  it('shows the levels of the skills that build on one not in the profile', async () => {
    openQuestions(
      questions({
        waiting: [
          {
            skill: 'deep learning',
            why: 'Some of your skills build on it, but your profile does not list it.',
            text: 'How have you used deep learning?',
            category: 'method',
            level: null,
            builds_on: [{ name: 'pytorch', category: 'technology', level: 3 }],
          },
        ],
      }),
    )
    const list = await screen.findByRole('list', { name: 'Your skills that build on deep learning' })
    expect(list).toHaveTextContent(/pytorch.*3 Working/)
    expect(screen.queryByText('Not rated')).not.toBeInTheDocument()
  })

  it("fills in John's answers in the demo", async () => {
    vi.spyOn(api, 'demoAnswers').mockResolvedValue({ answers: { sql: 'S', spark: 'P' } })
    const { user } = openQuestions()
    await user.click(await screen.findByRole('button', { name: "Fill in John's answers" }))
    expect(screen.getByRole('button', { name: 'Send 2 answers' })).toBeEnabled()
  })

  it('prepares questions, and says when there are none', async () => {
    const prepare = vi
      .spyOn(api, 'prepareQuestions')
      .mockResolvedValueOnce(questions({ waiting: [] }))
      .mockResolvedValueOnce(questions())
    const { user } = openQuestions(questions({ waiting: [] }))
    await user.click(await screen.findByRole('button', { name: 'Prepare my questions' }))
    expect(await screen.findByText('No questions for now')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Prepare my questions' }))
    expect(await screen.findByText('Where have you used Spark, and on how much data?')).toBeInTheDocument()
    expect(prepare).toHaveBeenCalledTimes(2)
  })

  it('shows earlier answers, and offers more questions', async () => {
    openQuestions(
      questions({
        waiting: [],
        answered: [{ id: 1, skill: 'sql', text: 'About SQL?', answer: 'Lots of it.', category: 'technology', level: 4 }],
      }),
      ['extracted', 'approved', 'interviewed'],
    )
    expect(await screen.findByText('Lots of it.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Ask me more questions' })).toBeInTheDocument()
    expect(screen.getByText(/You can ask for that assessment at any time/)).toBeInTheDocument()
  })

  it('edits an earlier answer', async () => {
    const answered = { id: 4, skill: 'sql', text: 'About SQL?', answer: 'Lots of it.', category: 'technology' as const, level: null }
    const edit = vi
      .spyOn(api, 'editAnswer')
      .mockResolvedValue(questions({ waiting: [], answered: [{ ...answered, answer: 'Daily, in BigQuery.' }] }))
    const { user } = openQuestions(questions({ waiting: [], answered: [answered] }), ['approved', 'interviewed'])
    const open = () => user.click(screen.getByRole('button', { name: 'Edit your answer about sql' }))

    await screen.findByText('Lots of it.')
    await open()
    const field = screen.getByRole('textbox', { name: 'About SQL?' })
    expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled()
    await user.clear(field)
    expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled()
    await user.type(field, 'Never mind')
    await user.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(screen.getByText('Lots of it.')).toBeInTheDocument()
    expect(edit).not.toHaveBeenCalled()

    await open()
    expect(screen.getByRole('textbox', { name: 'About SQL?' })).toHaveValue('Lots of it.')
    await user.clear(screen.getByRole('textbox', { name: 'About SQL?' }))
    await user.type(screen.getByRole('textbox', { name: 'About SQL?' }), 'Daily, in BigQuery.')
    await user.click(screen.getByRole('button', { name: 'Save' }))
    expect(edit).toHaveBeenCalledWith('john-doe', 4, 'Daily, in BigQuery.')
    expect(await screen.findByText('Daily, in BigQuery.')).toBeInTheDocument()
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument()
  })

  it('keeps typed drafts when an earlier answer is edited between waiting questions', async () => {
    const answered = { id: 4, skill: 'sql', text: 'About SQL?', answer: 'Lots of it.', category: 'technology' as const, level: null }
    const edited = questions({ answered: [{ ...answered, answer: 'Daily, in BigQuery.' }] })
    vi.spyOn(api, 'editAnswer').mockResolvedValue(edited)
    const { user } = openQuestions(questions({ answered: [answered] }), ['approved', 'interviewed'])
    const draft = await screen.findByLabelText(/SQL query/)
    await user.type(draft, 'A churn model.')
    // Saving adds a history entry, which loads the questions again.
    vi.mocked(api.candidate).mockResolvedValue(
      candidate({ has_profile: true, approved: true, history: ['approved', 'interviewed', 'interviewed'] }),
    )
    const reload = vi.mocked(api.questions).mockResolvedValue(edited)
    reload.mockClear()

    await user.click(screen.getByRole('button', { name: 'Edit your answer about sql' }))
    await user.clear(screen.getByRole('textbox', { name: 'About SQL?' }))
    await user.type(screen.getByRole('textbox', { name: 'About SQL?' }), 'Daily, in BigQuery.')
    await user.click(screen.getByRole('button', { name: 'Save' }))

    expect(await screen.findByText('Daily, in BigQuery.')).toBeInTheDocument()
    await waitFor(() => expect(reload).toHaveBeenCalled())
    // The same field, never taken off the page.
    expect(draft).toBeInTheDocument()
    expect(draft).toHaveValue('A churn model.')
    expect(screen.getByRole('button', { name: 'Send 1 answer' })).toBeEnabled()
  })

  it('drops the waiting questions on "Not now" without a reload', async () => {
    const discard = vi.spyOn(api, 'discardQuestions').mockResolvedValue(undefined)
    const { user } = openQuestions()
    await user.type(await screen.findByLabelText(/SQL query/), 'A churn model.')
    vi.mocked(api.questions).mockResolvedValue(questions({ waiting: [] }))

    await user.click(screen.getByRole('button', { name: 'Not now' }))

    expect(discard).toHaveBeenCalledWith('john-doe')
    expect(await screen.findByRole('button', { name: 'Prepare my questions' })).toBeInTheDocument()
    expect(screen.queryByText('Tell us about a SQL query you wrote that you are proud of.')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Send/ })).not.toBeInTheDocument()
  })

  it('waits for an approved profile', async () => {
    vi.spyOn(api, 'candidate').mockResolvedValue(candidate({ has_profile: true }))
    renderApp('/candidates/john-doe/questions')
    expect(await screen.findByText('Approve your profile first')).toBeInTheDocument()
  })
})

describe('profile', () => {
  it('shows the profile as employers will see it, without any assessment', async () => {
    vi.spyOn(api, 'candidate').mockResolvedValue(candidate({ has_profile: true, approved: true, history: ['approved'] }))
    vi.spyOn(api, 'profile').mockResolvedValue(profile())
    renderApp('/candidates/john-doe/profile')

    expect(await screen.findByRole('heading', { name: 'Data scientist in retail forecasting' })).toBeInTheDocument()
    expect(screen.getByText('Mar 2020 – now')).toBeInTheDocument()
    expect(screen.getByText('5 Expert')).toBeInTheDocument()
    expect(screen.getByText('Not rated')).toBeInTheDocument()
    expect(screen.getByText('Copenhagen')).toBeInTheDocument()
    expect(document.body.textContent).not.toMatch(ASSESSMENT)
  })

  it('sums the profile up in numbers and charts the level by area', async () => {
    vi.spyOn(api, 'candidate').mockResolvedValue(candidate({ has_profile: true, approved: true, history: ['approved'] }))
    vi.spyOn(api, 'profile').mockResolvedValue(profile())
    renderApp('/candidates/john-doe/profile')

    const stats = await screen.findByLabelText('Your profile in numbers')
    expect(stats).toHaveTextContent('Skills3')
    expect(stats).toHaveTextContent('2 with your level')
    expect(stats).toHaveTextContent('Years of work6.8 years')
    expect(stats).toHaveTextContent('Experience11 work')
    expect(stats).toHaveTextContent('Awards and certifications0')

    const areas = screen.getByRole('region', { name: 'Your level by area' })
    expect(within(areas).getByRole('img', { name: /Technology 4, Method 5, Domain no level/ })).toBeInTheDocument()
    expect(within(areas).getByTestId('shape-areas')).toBeInTheDocument()
    const rows = within(areas).getAllByRole('row').slice(1)
    expect(rows.map((r) => r.textContent)).toEqual([
      'Technology421',
      'Method511',
      'Domain–00',
      'Soft skill–00',
      'Language–00',
      'Certification–00',
    ])
    expect(document.body.textContent).not.toMatch(ASSESSMENT)
  })

  it('marks the skills with a waiting question, and opens that question', async () => {
    vi.spyOn(api, 'candidate').mockResolvedValue(
      candidate({ has_profile: true, approved: true, questions_waiting: 1, history: ['approved'] }),
    )
    vi.spyOn(api, 'profile').mockResolvedValue(profile())
    vi.spyOn(api, 'questions').mockResolvedValue(
      questions({
        waiting: [
          { skill: 'sql', why: 'Not on the profile.', text: 'About SQL?', category: 'technology', level: null, builds_on: [] },
          {
            skill: 'python',
            why: 'Your documents say little about how you have used this.',
            text: 'About Python?',
            category: 'technology',
            level: null,
            builds_on: [],
          },
        ],
      }),
    )
    const { user, location } = renderApp('/candidates/john-doe/profile')

    const sign = await screen.findByRole('link', { name: 'Answer the question about python' })
    expect(screen.queryByRole('link', { name: 'Answer the question about forecasting' })).not.toBeInTheDocument()
    expect(screen.getByText(/One skill has a question/)).toBeInTheDocument()
    expect(document.body.textContent).not.toMatch(ASSESSMENT)

    expect(sign).toHaveAttribute('href', '/candidates/john-doe/questions?skill=python')
    await user.click(sign)
    expect(location()).toBe('/candidates/john-doe/questions')
    expect(await screen.findByLabelText('About Python?')).toHaveFocus()
  })

  it('marks no skill when no question is waiting', async () => {
    vi.spyOn(api, 'candidate').mockResolvedValue(candidate({ has_profile: true, approved: true, history: ['approved'] }))
    vi.spyOn(api, 'profile').mockResolvedValue(profile())
    const asked = vi.spyOn(api, 'questions')
    renderApp('/candidates/john-doe/profile')
    expect(await screen.findByRole('heading', { name: 'Skills' })).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: /Answer the question/ })).not.toBeInTheDocument()
    expect(asked).not.toHaveBeenCalled()
  })

  it('says when there is no dated work to count years from', async () => {
    vi.spyOn(api, 'candidate').mockResolvedValue(candidate({ has_profile: true, approved: true, history: ['approved'] }))
    vi.spyOn(api, 'profile').mockResolvedValue(profile({ years_of_experience: null }))
    renderApp('/candidates/john-doe/profile')
    const stats = await screen.findByLabelText('Your profile in numbers')
    expect(stats).toHaveTextContent('Years of work–No dated work yet')
  })

  it('lists awards and certifications, newest first, and links to where they are edited', async () => {
    vi.spyOn(api, 'candidate').mockResolvedValue(candidate({ has_profile: true, approved: true, history: ['approved'] }))
    const achievement = {
      id: 'a-1',
      kind: 'certification' as const,
      name: 'Certified Scrum Master',
      issuer: 'Scrum Alliance',
      received: '2020-01-01',
      received_precision: 'year' as const,
      description: '',
      evidence_ids: [],
    }
    const award = {
      ...achievement,
      id: 'a-2',
      kind: 'award' as const,
      name: 'Best thesis award',
      issuer: 'DTU',
      received: '2021-06-01',
      received_precision: 'month' as const,
      description: 'For the best master’s thesis in statistics.',
    }
    vi.spyOn(api, 'profile').mockResolvedValue(profile({ achievements: [achievement, award] }))
    renderApp('/candidates/john-doe/profile')

    expect(await screen.findByRole('link', { name: 'Edit your awards and certifications' })).toHaveAttribute(
      'href',
      '/candidates/john-doe/review?tab=achievements',
    )
    const items = document.querySelectorAll('li[data-kind="award"], li[data-kind="certification"]')
    expect([...items].map((li) => li.textContent)).toEqual([
      'AwardBest thesis award · DTU · Jun 2021For the best master’s thesis in statistics.',
      'CertificationCertified Scrum Master · Scrum Alliance · 2020',
    ])
  })

  it('shows what the candidate says about themselves, grouped by kind', async () => {
    vi.spyOn(api, 'candidate').mockResolvedValue(candidate({ has_profile: true, approved: true, history: ['approved'] }))
    vi.spyOn(api, 'profile').mockResolvedValue(
      profile({
        personal_notes: [
          { id: 'n-1', kind: 'interest', text: 'I bake sourdough.' },
          { id: 'n-2', kind: 'trait', text: 'Curious.' },
        ],
      }),
    )
    renderApp('/candidates/john-doe/profile')

    expect(await screen.findByRole('link', { name: 'Edit what you say about yourself' })).toHaveAttribute(
      'href',
      '/candidates/john-doe/review?tab=about',
    )
    const groups = document.querySelectorAll('div[data-kind]')
    expect([...groups].map((d) => d.textContent)).toEqual(['PersonalityCurious.', 'InterestsI bake sourdough.'])
    expect(screen.getByText(/never used to match or rank you/)).toBeInTheDocument()
  })

  describe('changing levels on the page', () => {
    // The review as the server returns it for the profile fixture's skills.
    const form = () =>
      reviewForm({
        approve: true,
        skills: [
          { name: 'python', category: 'technology', level: 4, keep: true, evidence: [] },
          { name: 'forecasting', category: 'method', level: 5, keep: true, evidence: ['cv: Built demand forecasts'] },
          { name: 'git', category: 'technology', level: null, keep: true, evidence: [] },
        ],
      })

    function openProfile() {
      vi.spyOn(api, 'candidate').mockResolvedValue(candidate({ has_profile: true, approved: true, history: ['approved'] }))
      vi.spyOn(api, 'profile').mockResolvedValue(profile())
      vi.spyOn(api, 'review').mockResolvedValue(form())
      const save = vi.spyOn(api, 'saveReview').mockResolvedValue(profile())
      return { save, ...renderApp('/candidates/john-doe/profile') }
    }

    async function choose(user: ReturnType<typeof renderApp>['user'], skill: string, level: RegExp) {
      await user.click(screen.getByRole('combobox', { name: `Your level in ${skill}` }))
      await user.click(screen.getByRole('option', { name: level }))
    }

    it('keeps changes until all are confirmed at once, then saves them through the review', async () => {
      const { user, save } = openProfile()
      const python = await screen.findByRole('combobox', { name: 'Your level in python' })
      expect(python).toHaveTextContent('4 Advanced')
      expect(screen.queryByRole('region', { name: 'Unsaved levels' })).toBeNull()

      await choose(user, 'python', /^3 Working/)
      await choose(user, 'git', /^2 Basic/)
      const bar = screen.getByRole('region', { name: 'Unsaved levels' })
      expect(bar).toHaveTextContent('2 levels changed')
      // Changed back to the saved level, a change is no change.
      await choose(user, 'python', /^4 Advanced/)
      expect(bar).toHaveTextContent('1 level changed')
      expect(screen.getByRole('combobox', { name: 'Your level in git' })).toHaveAttribute('data-changed', 'true')

      // Saving asks first, listing every change; going back saves nothing.
      await user.click(within(bar).getByRole('button', { name: 'Save…' }))
      const dialog = screen.getByRole('alertdialog', { name: 'Save this level?' })
      expect(within(dialog).getByRole('list', { name: 'Changed levels' })).toHaveTextContent('gitNot rated2 Basic')
      expect(dialog.querySelector('li [data-category]')).toBeInTheDocument()
      await user.click(within(dialog).getByRole('button', { name: 'Keep editing' }))
      expect(save).not.toHaveBeenCalled()

      await user.click(within(bar).getByRole('button', { name: 'Save…' }))
      await user.click(screen.getByRole('button', { name: 'Save 1 level' }))
      expect(save).toHaveBeenCalledTimes(1)
      const sent = save.mock.calls[0][1] as ReviewForm
      expect(sent).toEqual({
        ...form(),
        skills: form().skills.map((s) => (s.name === 'git' ? { ...s, level: 2 } : s)),
      })
      expect(await screen.findByText('Your level is saved.')).toBeInTheDocument()
      expect(screen.queryByRole('region', { name: 'Unsaved levels' })).toBeNull()
    })

    it('discards the changes', async () => {
      const { user, save } = openProfile()
      await screen.findByRole('combobox', { name: 'Your level in python' })
      await choose(user, 'python', /^1 Aware/)
      await user.click(screen.getByRole('button', { name: 'Discard' }))
      expect(screen.getByRole('combobox', { name: 'Your level in python' })).toHaveTextContent('4 Advanced')
      expect(screen.queryByRole('region', { name: 'Unsaved levels' })).toBeNull()
      expect(save).not.toHaveBeenCalled()
    })

    it('saves nothing if a changed skill is no longer in the profile', async () => {
      const { user, save } = openProfile()
      vi.mocked(api.review).mockResolvedValue(reviewForm({ skills: [] }))
      await screen.findByRole('combobox', { name: 'Your level in python' })
      await choose(user, 'python', /^1 Aware/)
      await user.click(screen.getByRole('button', { name: 'Save…' }))
      await user.click(screen.getByRole('button', { name: 'Save 1 level' }))
      expect(await screen.findByText(/Not in your profile any more: python/)).toBeInTheDocument()
      expect(save).not.toHaveBeenCalled()
      expect(screen.getByRole('alertdialog')).toBeInTheDocument()
    })
  })

  it('links each section and each skill to where it is edited', async () => {
    vi.spyOn(api, 'candidate').mockResolvedValue(candidate({ has_profile: true, approved: true, history: ['approved'] }))
    vi.spyOn(api, 'profile').mockResolvedValue(profile())
    renderApp('/candidates/john-doe/profile')

    const review = '/candidates/john-doe/review'
    expect(await screen.findByRole('link', { name: 'Edit your experience' })).toHaveAttribute(
      'href',
      `${review}?tab=experience`,
    )
    expect(screen.getByRole('link', { name: "Edit what you're looking for" })).toHaveAttribute(
      'href',
      `${review}?tab=preferences`,
    )
    expect(screen.getByRole('link', { name: 'Edit your skills' })).toHaveAttribute('href', `${review}?tab=skills`)
    expect(screen.getByRole('link', { name: 'forecasting' })).toHaveAttribute(
      'href',
      `${review}?tab=skills&skill=forecasting`,
    )
  })

  it('shows work, education and projects apart, each on its own timeline', async () => {
    const work = profile().experiences[0]
    const experiences = [
      { ...work, id: 'exp-2', title: 'Recipe app (personal project)', organisation: 'GitHub', kind: 'project' as const },
      { ...work, id: 'exp-3', title: 'MSc in Statistics', organisation: 'DTU', kind: 'education' as const },
      work,
    ]
    vi.spyOn(api, 'candidate').mockResolvedValue(candidate({ has_profile: true, approved: true, history: ['approved'] }))
    vi.spyOn(api, 'profile').mockResolvedValue(profile({ experiences }))
    renderApp('/candidates/john-doe/profile')

    await screen.findByRole('heading', { name: 'Data scientist in retail forecasting' })
    const groups = screen.getAllByRole('region', { name: /^(Work|Education|Projects)$/ })
    expect(groups.map((g) => g.getAttribute('aria-label'))).toEqual(['Work', 'Education', 'Projects'])
    expect(within(groups[0]).getByRole('heading', { name: 'Work' })).toBeInTheDocument()
    expect(groups[1]).toHaveTextContent('MSc in Statistics')
    expect(groups[2]).toHaveTextContent('Recipe app (personal project)')
    expect(screen.getAllByTestId('timeline')).toHaveLength(3)
  })

  it('sets the contact details an employer sees once they reveal you', async () => {
    vi.spyOn(api, 'candidate').mockResolvedValue(
      candidate({ demo: false, has_profile: true, approved: true, history: ['approved'] }),
    )
    vi.spyOn(api, 'profile').mockResolvedValue(profile())
    const save = vi
      .spyOn(api, 'saveContact')
      .mockResolvedValue({ name: 'John Doe', email: 'john@example.org', phone: null })
    const { user } = renderApp('/candidates/john-doe/profile')
    const card = await screen.findByRole('region', { name: 'Shown when revealed' })
    expect(await within(card).findByLabelText('Full name')).toHaveValue('John Doe')
    await user.type(within(card).getByLabelText('Email'), 'john@example.org')
    await user.click(within(card).getByRole('button', { name: 'Save' }))
    expect(save).toHaveBeenCalledWith('john-doe', { name: 'John Doe', email: 'john@example.org', phone: null })
    expect(await screen.findByText('Your contact details are saved.')).toBeInTheDocument()
  })

  it('shows a demo candidate their details from the CV, read-only', async () => {
    vi.spyOn(api, 'candidate').mockResolvedValue(
      candidate({ demo: true, has_profile: true, approved: true, history: ['approved'] }),
    )
    vi.spyOn(api, 'profile').mockResolvedValue(profile())
    renderApp('/candidates/john-doe/profile')
    const card = await screen.findByRole('region', { name: 'Shown when revealed' })
    expect(await within(card).findByText('John Doe')).toBeInTheDocument()
    expect(within(card).queryByRole('textbox')).toBeNull()
    expect(card).toHaveTextContent('In the demo, these come from the CV.')
  })

  it('says a draft is not seen by employers yet', async () => {
    vi.spyOn(api, 'candidate').mockResolvedValue(candidate({ has_profile: true, history: ['extracted'] }))
    vi.spyOn(api, 'profile').mockResolvedValue(profile({ approved_by_candidate_at: null }))
    renderApp('/candidates/john-doe/profile')
    expect(await screen.findByText('Not approved yet')).toBeInTheDocument()
  })
})
