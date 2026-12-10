import { screen, within } from '@testing-library/react'

import { api, ApiError } from '@/lib/api'
import type { Shortlist } from '@/lib/types'
import { job, revealed, shortlist } from '@/test/fixtures'
import { renderApp } from '@/test/render'

function open(data: Shortlist = shortlist(), summary = job({ approved: true, history: ['extracted', 'rubric'] })) {
  vi.spyOn(api, 'job').mockResolvedValue(summary)
  const load = vi.spyOn(api, 'shortlist').mockResolvedValue(data)
  return { load, ...renderApp('/jobs/fjord-grocery/shortlist') }
}

function card(alias: string) {
  return screen.getByRole('heading', { name: alias }).closest('li') as HTMLElement
}

describe('shortlist', () => {
  it('closes the position, naming who was hired', async () => {
    vi.spyOn(api, 'fillState').mockResolvedValue({
      filled_at: null,
      candidates: [{ profile_id: 'p-1', name: 'Astrid Holm', hired: false }],
    })
    const fill = vi.spyOn(api, 'fillJob').mockResolvedValue({ filled_at: '2026-12-05T10:00:00', candidates: [] })
    const { user } = open()
    await user.click(await screen.findByRole('button', { name: 'Mark as filled' }))
    const dialog = await screen.findByRole('alertdialog', { name: 'Who did you hire?' })
    expect(dialog).toHaveTextContent('Everyone else connected will see that it has been filled.')
    const close = within(dialog).getByRole('button', { name: 'Close the position' })
    expect(close).toBeDisabled()
    await user.click(await within(dialog).findByRole('checkbox', { name: 'Astrid Holm' }))
    await user.click(close)
    expect(fill).toHaveBeenCalledWith('fjord-grocery', ['p-1'])
  })

  it('offers no more actions on a filled job', async () => {
    open(shortlist(), job({ approved: true, filled_at: '2026-12-05T10:00:00' }))
    await screen.findByRole('heading', { name: '3 ranked' })
    expect(screen.getByText(/The position is closed/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /^(Mark as filled|Reveal:|Decline)/ })).toBeNull()
    const match = screen.getByRole('button', { name: 'Match again' })
    expect(match).toBeDisabled()
    expect(match).toHaveAccessibleDescription('The position is filled')
  })

  it('waits for an approved rubric', async () => {
    vi.spyOn(api, 'job').mockResolvedValue(job({ approved: false }))
    const load = vi.spyOn(api, 'shortlist')
    renderApp('/jobs/fjord-grocery/shortlist')
    expect(await screen.findByText('Approve the rubric first')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Go to the rubric' })).toBeInTheDocument()
    expect(load).not.toHaveBeenCalled()
    const steps = screen.getByRole('navigation', { name: 'Job steps' })
    expect(within(steps).queryByRole('link', { name: /Shortlist/ })).toBeNull()
  })

  it('lists anonymised candidates in rank order with their totals', async () => {
    open()
    expect(await screen.findByRole('heading', { name: '3 ranked' })).toBeInTheDocument()
    const names = screen.getAllByRole('heading', { level: 3 }).map((h) => h.textContent)
    expect(names).toEqual(['Candidate A1A1', 'Candidate B0B0', 'Candidate C2C2'])
    expect(screen.getByRole('meter', { name: 'Total for Candidate A1A1' })).toHaveAttribute('aria-valuenow', '90')
    expect(within(card('Candidate A1A1')).getByLabelText('Rank 1')).toBeInTheDocument()
    // Unknown filters are said, but don't exclude.
    expect(within(card('Candidate A1A1')).getByText(/Not known: work permit/)).toBeInTheDocument()
    expect(screen.getByText('Reveals used: 0 of 10')).toBeInTheDocument()
    // How far candidates got, beside the vacancies.
    const counts = screen.getByRole('group', { name: 'How far candidates got' })
    expect(counts).toHaveTextContent('1 vacancy')
    expect(counts).toHaveTextContent('3 connected')
    expect(counts).toHaveTextContent('0 applications')
  })

  it("gives each skill in the chart's table its category's dot", async () => {
    const { user } = open()
    await screen.findByRole('heading', { name: '3 ranked' })
    if (!screen.queryByRole('rowheader', { name: 'python' })) {
      await user.click(screen.getAllByRole('checkbox', { name: /Compare/ })[0])
    }
    const dot = (skill: string) => screen.getByRole('rowheader', { name: skill }).querySelector('[data-category]')
    expect(dot('python')).toHaveAttribute('data-category', 'technology')
    const others = shortlist().skills.filter((s) => !shortlist().skill_categories[s])
    for (const s of others) expect(dot(s)).toHaveAttribute('data-category', 'other')
  })

  it("shows each candidate's own avatar beside the alias", async () => {
    const data = shortlist()
    open(data)
    await screen.findByRole('heading', { name: '3 ranked' })
    for (const c of data.candidates) {
      const avatar = card(c.alias).querySelector('svg[data-avatar]')
      expect(avatar).toHaveAttribute('data-avatar', String(c.avatar))
      expect(avatar).toHaveAttribute('aria-hidden', 'true')
    }
  })

  it('shows the scorer’s total beside the own rating and the estimate', async () => {
    open()
    const first = within(await screen.findByRole('heading', { name: 'Candidate B0B0' }).then((h) => h.closest('li') as HTMLElement))
    expect(first.getByText('Baseline total')).toBeInTheDocument()
    expect(first.getByRole('meter', { name: 'Total for Candidate B0B0' })).toHaveAttribute('aria-valuenow', '60')
    expect(first.getByRole('meter', { name: 'Own rating for Candidate B0B0' })).toHaveAttribute('aria-valuenow', '80')
    expect(first.getByRole('meter', { name: 'Estimated from evidence for Candidate B0B0' })).toHaveAttribute(
      'aria-valuenow',
      '40',
    )
    expect(screen.getByText(/sets the rank/)).toBeInTheDocument()
    // Without the profile the match was made on, the two baseline scores aren't shown.
    const failed = within(card('Candidate C2C2'))
    expect(failed.getAllByText('Profile changed since matching')).toHaveLength(2)
  })

  it('puts candidates who fail a hard filter below a divider, scored and named', async () => {
    const { user } = open()
    const divider = await screen.findByRole('separator', { name: /Don't meet the requirements/ })
    expect(divider).toHaveTextContent('1')
    const passing = screen.getByRole('list', { name: 'Meet the requirements' })
    const failing = screen.getByRole('list', { name: "Don't meet the requirements" })
    expect(within(passing).getAllByRole('heading', { level: 3 }).map((h) => h.textContent)).toEqual([
      'Candidate A1A1',
      'Candidate B0B0',
    ])
    const failed = card('Candidate C2C2')
    expect(failing).toContainElement(failed)
    expect(failed).not.toBeNull()
    expect(within(failed).getByText(/Doesn't meet work permit:/).closest('p')).toHaveTextContent(
      "Doesn't meet work permit: No permit to work in the EU.",
    )
    // Scored like the rest, and still last, though its total is the highest.
    expect(within(failed).getByRole('meter', { name: 'Total for Candidate C2C2' })).toHaveAttribute('aria-valuenow', '95')
    expect(within(failed).getByLabelText('Rank 3')).toBeInTheDocument()
    expect(failed.querySelector('[data-failed]')).toHaveClass('bg-destructive/5')
    expect(card('Candidate A1A1').querySelector('[data-failed]')).toBeNull()
    // Its reasons are there too.
    await user.click(within(failed).getByRole('button', { name: /Why/ }))
    expect(screen.getByRole('region', { name: 'Reasons for Candidate C2C2' })).toHaveTextContent('python: level used for c2c2.')
  })

  it('has no divider when everyone meets the requirements', async () => {
    const data = shortlist()
    data.ranking.candidates = data.ranking.candidates.filter((c) => c.passed_hard_filters)
    open(data)
    await screen.findByRole('heading', { name: '2 ranked' })
    expect(screen.queryByRole('separator', { name: /Don't meet/ })).toBeNull()
    expect(screen.queryByRole('list', { name: "Don't meet the requirements" })).toBeNull()
  })

  it('explains each criterion, with how many quotes support it but not the quotes, before a reveal', async () => {
    const { user } = open()
    await user.click(within(await screen.findByRole('heading', { name: 'Candidate A1A1' }).then((h) => h.closest('li') as HTMLElement)).getByRole('button', { name: /Why/ }))
    const reasons = screen.getByRole('region', { name: 'Reasons for Candidate A1A1' })
    expect(within(reasons).getByText('python: level used for a1a1.')).toBeInTheDocument()
    expect(within(reasons).getByText(/1 quote supports this, shown once you reveal the candidate/)).toBeInTheDocument()
    expect(within(reasons).queryByText(/Built forecasts/)).toBeNull()
    expect(document.body.textContent).not.toMatch(/Built forecasts|Forecasts demand/)
  })

  it('marks a criterion scored from an inferred level, and words its quotes accordingly', async () => {
    const data = shortlist()
    const python = data.candidates[0].skills.find((s) => s.skill === 'python')
    if (python) python.inferred_from = ['rust', 'go']
    const { user } = open(data)
    await user.click(within(await screen.findByRole('heading', { name: 'Candidate A1A1' }).then((h) => h.closest('li') as HTMLElement)).getByRole('button', { name: /Why/ }))
    const reasons = screen.getByRole('region', { name: 'Reasons for Candidate A1A1' })
    expect(within(reasons).getByText('Inferred')).toBeInTheDocument()
    expect(within(reasons).getByText(/1 quote on the skills it is inferred from, shown once/)).toBeInTheDocument()
    expect(within(reasons).queryByText(/supports this/)).toBeNull()
  })

  it('does not mark a criterion whose skill is held', async () => {
    const { user } = open()
    await user.click(within(await screen.findByRole('heading', { name: 'Candidate A1A1' }).then((h) => h.closest('li') as HTMLElement)).getByRole('button', { name: /Why/ }))
    expect(within(screen.getByRole('region', { name: 'Reasons for Candidate A1A1' })).queryByText('Inferred')).toBeNull()
  })

  it('explains each criterion with the quotes it cites, once revealed', async () => {
    const data = shortlist()
    data.candidates[0] = revealed(data.candidates[0])
    const { user } = open(data)
    const first = await screen.findByRole('heading', { name: /Candidate A1A1/ })
    const why = within(first.closest('li') as HTMLElement).getByRole('button', { name: /Why/ })
    expect(why).toHaveAttribute('aria-expanded', 'false')
    await user.click(why)
    expect(why).toHaveAttribute('aria-expanded', 'true')
    const reasons = screen.getByRole('region', { name: 'Reasons for Candidate A1A1' })
    expect(within(reasons).getByText('Strong Python')).toBeInTheDocument()
    expect(within(reasons).getByText('python: level used for a1a1.')).toBeInTheDocument()
    expect(within(reasons).getByText(/Built forecasts in Python \(a1a1\)/)).toBeInTheDocument()
    expect(within(reasons).queryByText(/shown once you reveal/)).toBeNull()
    expect(within(reasons).getByRole('meter', { name: 'Strong Python: score' })).toHaveAttribute('aria-valuenow', '90')
    // The baseline doesn't read criteria without a skill, and says so.
    expect(within(reasons).getByText(/it names no skill/)).toBeInTheDocument()
    expect(screen.getByRole('region', { name: 'Hard filters' })).toHaveTextContent('Location: meets it')
    expect(screen.getByRole('region', { name: 'Experience' })).toHaveTextContent('Data Scientist · Example Retail · Mar 2019 – now')
  })

  it('badges each reason with its skill’s category, certifications dotted in the track record', async () => {
    const data = shortlist()
    data.rubric.criteria.push({
      id: 'c-cert',
      kind: 'nice_to_have',
      description: 'PRINCE2 certified',
      skill: 'prince2',
      min_level: null,
      weight: 1,
      source_quote: null,
    })
    data.skill_categories.prince2 = 'certification'
    data.candidates[0].track_record = [{ criterion_id: 'c-cert', held: true, years: null, roles: 0 }]
    const { user } = open(data)
    await screen.findByRole('heading', { name: 'Candidate A1A1' })
    const line = screen.getByLabelText('Track record of Candidate A1A1')
    expect(line).toHaveTextContent('✓ prince2')
    expect(line.querySelector('[data-category]')).toHaveAttribute('data-category', 'certification')

    await user.click(within(card('Candidate A1A1')).getByRole('button', { name: /Why/ }))
    const reasons = screen.getByRole('region', { name: 'Reasons for Candidate A1A1' })
    const reason = (description: string) => within(reasons).getByText(description).closest('li') as HTMLElement
    expect(within(reason('Strong Python')).getByTitle('Technology')).toHaveTextContent('python')
    expect(reason('Strong Python').querySelector('[data-category]')).toHaveAttribute('data-category', 'technology')
    expect(reason('Retail experience').querySelector('[data-category]')).toBeNull()
  })

  it('shows awards and certifications with the details of a revealed candidate', async () => {
    const data = shortlist()
    data.candidates[0] = {
      ...revealed(data.candidates[0]),
      achievements: [
        {
          kind: 'award',
          name: 'Best thesis award',
          issuer: 'DTU',
          received: '2019-01-01',
          received_precision: 'year',
          description: '',
        },
      ],
    }
    const { user } = open(data)
    const first = await screen.findByRole('heading', { name: /Candidate A1A1/ })
    await user.click(within(first.closest('li') as HTMLElement).getByRole('button', { name: /Why/ }))
    expect(screen.getByRole('region', { name: 'Awards and certifications' })).toHaveTextContent(
      'AwardBest thesis award · DTU · 2019',
    )
  })

  it('shows what a revealed candidate says about themselves, saying it is never used to rank', async () => {
    const data = shortlist()
    data.candidates[0] = {
      ...revealed(data.candidates[0]),
      personal_notes: [{ kind: 'family', text: 'Two kids and a loud dog.' }],
    }
    const { user } = open(data)
    const first = await screen.findByRole('heading', { name: /Candidate A1A1/ })
    await user.click(within(first.closest('li') as HTMLElement).getByRole('button', { name: /Why/ }))
    const about = screen.getByRole('region', { name: 'About them' })
    expect(about).toHaveTextContent('Family and lifeTwo kids and a loud dog.')
    expect(about).toHaveTextContent('Never used to rank them.')
  })

  it('compares up to three candidates, keeping each one’s colour', async () => {
    const { user } = open()
    await screen.findByRole('heading', { name: '3 ranked' })
    expect(screen.getByText(/Tick “Compare” on up to 3 candidates/)).toBeInTheDocument()

    await user.click(screen.getByRole('checkbox', { name: 'Compare Candidate A1A1' }))
    await user.click(screen.getByRole('checkbox', { name: 'Compare Candidate B0B0' }))
    const chart = screen.getByRole('img', { name: /Levels in 3 skills.*Candidate A1A1, Candidate B0B0/ })
    expect(chart).toBeInTheDocument()
    // Both levels by default: a solid estimated and a dashed own shape each.
    expect(screen.getByTestId('shape-estimated-0')).toBeInTheDocument()
    expect(screen.getByTestId('shape-own-1')).toHaveAttribute('stroke-dasharray', '5 4')

    // The table has every value, including where a level comes from a related skill.
    const table = screen.getByRole('table')
    const sql = within(table).getByRole('row', { name: /^sql/ })
    expect(sql).toHaveTextContent('4/4')
    expect(sql).toHaveTextContent(/3\/3\s*via dbt/)
    expect(within(table).getByRole('row', { name: /^spark/ })).toHaveTextContent('–/–')

    // Only own levels, in the chart and the table.
    await user.click(screen.getByRole('radio', { name: 'Own' }))
    expect(screen.queryByTestId('shape-estimated-0')).toBeNull()
    expect(screen.getByTestId('shape-own-0')).toBeInTheDocument()
    expect(screen.getByRole('table')).toHaveTextContent('Levels (own)')
    expect(within(screen.getByRole('table')).getByRole('row', { name: /^sql/ })).not.toHaveTextContent('/')

    // Taking the first out leaves the second in its own colour slot.
    await user.click(screen.getByRole('checkbox', { name: 'Compare Candidate A1A1' }))
    expect(screen.queryByTestId('shape-own-0')).toBeNull()
    expect(screen.getByTestId('shape-own-1')).toBeInTheDocument()
  })

  it('keeps the comparison when switching scorers', async () => {
    const { load, user } = open()
    await screen.findByRole('heading', { name: '3 ranked' })
    await user.click(screen.getByRole('checkbox', { name: 'Compare Candidate B0B0' }))
    await user.click(screen.getByRole('radio', { name: 'Estimated' }))
    await user.click(screen.getByRole('radio', { name: 'AI' }))
    expect(load).toHaveBeenLastCalledWith('fjord-grocery', 'llm')
    expect(await screen.findByRole('checkbox', { name: 'Compare Candidate B0B0' })).toBeChecked()
    expect(screen.getByRole('radio', { name: 'Estimated' })).toHaveAttribute('aria-checked', 'true')
    expect(screen.getByTestId('shape-estimated-0')).toBeInTheDocument()
  })

  it('stops at three compared', async () => {
    const data = shortlist()
    const extra = { ...data.candidates[0], profile_id: 'd3d3', alias: 'Candidate D3D3' }
    data.candidates.push(extra)
    data.ranking.candidates.push({ ...data.ranking.candidates[0], profile_id: 'd3d3', match_id: 'm-d3d3', rank: 4 })
    const { user } = open(data)
    await screen.findByRole('heading', { name: '4 ranked' })
    for (const alias of ['A1A1', 'B0B0', 'C2C2']) {
      await user.click(screen.getByRole('checkbox', { name: `Compare Candidate ${alias}` }))
    }
    expect(screen.getByRole('checkbox', { name: 'Compare Candidate D3D3' })).toBeDisabled()
    expect(screen.getByRole('checkbox', { name: 'Compare Candidate D3D3' })).toHaveAccessibleDescription(
      'You can compare at most 3 people',
    )
    await user.click(screen.getByRole('checkbox', { name: 'Compare Candidate B0B0' }))
    expect(screen.getByRole('checkbox', { name: 'Compare Candidate D3D3' })).toBeEnabled()
  })

  it('reveals, then requests an application, through one button', async () => {
    const reveal = vi.spyOn(api, 'reveal').mockResolvedValue(shortlist().candidates[0].progress)
    const request = vi.spyOn(api, 'requestApplication').mockResolvedValue(shortlist().candidates[0].progress)
    const { load, user } = open()
    await screen.findByRole('heading', { name: '3 ranked' })
    expect(within(card('Candidate A1A1')).queryByRole('button', { name: /Request application/ })).toBeNull()
    expect(document.body.textContent).not.toMatch(/Kim Berg|@/)

    // Reveal: the shortlist is read again, now with who it is.
    const afterReveal = shortlist({ counts: { connected: 3, revealed: 1, requested: 0, applied: 0 } })
    afterReveal.candidates[0] = revealed(afterReveal.candidates[0])
    load.mockResolvedValue(afterReveal)
    await user.click(screen.getByRole('button', { name: 'Reveal: Candidate A1A1' }))
    expect(reveal).toHaveBeenCalledWith('fjord-grocery', 'a1a1')
    expect(await screen.findByText(/Candidate A1A1 is revealed\. No payment is taken/)).toBeInTheDocument()
    const shown = await screen.findByRole('heading', { name: 'Kim Berg (Candidate A1A1)' })
    const li = within(shown.closest('li') as HTMLElement)
    expect(li.getByRole('link', { name: 'kim@example.org' })).toHaveAttribute('href', 'mailto:kim@example.org')
    expect(li.getByText('+45 11 22 33 44')).toBeInTheDocument()
    expect(li.getByText('Revealed', { selector: '[data-slot=badge]' })).toBeInTheDocument()
    expect(screen.getByText('Reveals used: 1 of 10')).toBeInTheDocument()

    // Then the same button asks them to apply.
    const afterRequest = shortlist({ counts: { connected: 3, revealed: 1, requested: 1, applied: 0 } })
    afterRequest.candidates[0] = revealed(afterRequest.candidates[0], 'requested')
    load.mockResolvedValue(afterRequest)
    await user.click(li.getByRole('button', { name: 'Request application: Kim Berg' }))
    expect(request).toHaveBeenCalledWith('fjord-grocery', 'a1a1')
    expect(await screen.findByText('Kim Berg is asked to apply.')).toBeInTheDocument()
    expect(await screen.findByRole('button', { name: 'Waiting for application: Kim Berg' })).toBeDisabled()
    expect(screen.getByRole('group', { name: 'How far candidates got' })).toHaveTextContent('1 asked to apply')
  })

  it('shows an application, a decline, and stops reveals at the quota', async () => {
    const data = shortlist({ reveal_quota: 2, counts: { connected: 3, revealed: 2, requested: 2, applied: 1 } })
    data.candidates[0] = revealed(data.candidates[0], 'applied')
    data.candidates[1] = revealed(data.candidates[1], 'declined', 'Sam Lund')
    open(data)
    expect(await screen.findByText('Reveals used: 2 of 2')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Applied: Kim Berg' })).toBeDisabled()
    const application = screen.getByRole('region', { name: 'Application from Kim Berg' })
    expect(application).toHaveTextContent('Dear Fjord Grocery, I would like to apply.')
    expect(within(application).getByRole('link', { name: 'cv.pdf' })).toHaveAttribute(
      'href',
      '/api/jobs/fjord-grocery/candidates/a1a1/files/7',
    )
    expect(screen.getByRole('button', { name: 'Declined: Sam Lund' })).toBeDisabled()
    expect(screen.queryByRole('region', { name: 'Application from Sam Lund' })).toBeNull()
    const other = screen.getByRole('button', { name: 'Reveal: Candidate C2C2' })
    expect(other).toBeDisabled()
    expect(other).toHaveAccessibleDescription('All reveals for this job are used')
  })

  it('declines a candidate, taking them off the list, and takes it back', async () => {
    const decline = vi.spyOn(api, 'declineCandidate').mockResolvedValue(shortlist().candidates[1].progress)
    const undo = vi.spyOn(api, 'undoDeclineCandidate').mockResolvedValue(shortlist().candidates[1].progress)
    const { load, user } = open()
    await screen.findByRole('heading', { name: '3 ranked' })
    await user.click(screen.getByRole('checkbox', { name: 'Compare Candidate B0B0' }))

    const after = shortlist()
    after.candidates[1].progress.declined_at = '2026-11-29T12:00:00'
    load.mockResolvedValue(after)
    await user.click(screen.getByRole('button', { name: 'Decline: Candidate B0B0' }))
    expect(decline).toHaveBeenCalledWith('fjord-grocery', 'b0b0')
    expect(await screen.findByText(/Candidate B0B0 is declined and off the list/)).toBeInTheDocument()
    expect(await screen.findByRole('heading', { name: '2 ranked' })).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Candidate B0B0' })).toBeNull()
    // Off the comparison too.
    expect(screen.getByText(/Tick “Compare” on up to 3 candidates/)).toBeInTheDocument()

    // Folded away at the end, to take back.
    const fold = screen.getByRole('button', { name: 'Declined by you · 1' })
    expect(fold).toHaveAttribute('aria-expanded', 'false')
    await user.click(fold)
    const list = screen.getByRole('list', { name: 'Declined by you' })
    expect(within(list).getByRole('heading', { name: 'Candidate B0B0' })).toBeInTheDocument()
    expect(within(list).queryByRole('button', { name: /Reveal/ })).toBeNull()
    load.mockResolvedValue(shortlist())
    await user.click(within(list).getByRole('button', { name: 'Undo decline: Candidate B0B0' }))
    expect(undo).toHaveBeenCalledWith('fjord-grocery', 'b0b0')
    expect(await screen.findByRole('heading', { name: '3 ranked' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Declined by you/ })).toBeNull()
  })

  it('says why a step was refused', async () => {
    vi.spyOn(api, 'reveal').mockRejectedValue(new ApiError(409, 'all 10 reveals for this job are used'))
    const { user } = open()
    await user.click(await screen.findByRole('button', { name: 'Reveal: Candidate B0B0' }))
    expect(await screen.findByText('all 10 reveals for this job are used')).toBeInTheDocument()
  })

  it('matches when no one is ranked yet, and switches scorers', async () => {
    const empty = shortlist({ ranking: { ...shortlist().ranking, candidates: [] }, candidates: [] })
    const { load, user } = open(empty)
    const match = vi.spyOn(api, 'match').mockResolvedValue(shortlist().ranking)
    expect(await screen.findByText('No one is ranked yet')).toBeInTheDocument()
    expect(screen.getByText(/The baseline is plain code/)).toBeInTheDocument()

    load.mockResolvedValue(shortlist())
    await user.click(screen.getByRole('button', { name: 'Match candidates' }))
    expect(match).toHaveBeenCalledWith('fjord-grocery', 'baseline')
    expect(await screen.findByRole('heading', { name: '3 ranked' })).toBeInTheDocument()
    expect(await screen.findByText('Ranked 3 candidates.')).toBeInTheDocument()

    load.mockResolvedValue(empty)
    await user.click(screen.getByRole('radio', { name: 'AI' }))
    expect(load).toHaveBeenLastCalledWith('fjord-grocery', 'llm')
    expect(await screen.findByText(/the AI scorer replays recorded answers/)).toBeInTheDocument()
    // Employers see "AI" with a sparkle, never the technical "LLM".
    expect(screen.getByRole('radio', { name: 'AI' }).querySelector('svg')).toBeInTheDocument()
    expect(document.body.textContent).not.toMatch(/LLM/)
  })

  it('says how to go on when matching is refused', async () => {
    const empty = shortlist({ ranking: { ...shortlist().ranking, candidates: [] }, candidates: [] })
    const { user } = open(empty, job({ demo: false, approved: true }))
    vi.spyOn(api, 'match').mockRejectedValue(new ApiError(403, 'Paid calls are off.'))
    await user.click(await screen.findByRole('radio', { name: 'AI' }))
    expect(await screen.findByText(/makes paid model calls/)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Match candidates' }))
    expect(await screen.findByText(/Try the demo/)).toBeInTheDocument()
  })
})
