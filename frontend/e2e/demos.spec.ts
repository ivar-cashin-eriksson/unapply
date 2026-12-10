import { expect, test } from '@playwright/test'

import { ASSESSMENT, HIDDEN_FROM_CANDIDATES, shot } from './helpers.js'

// Both demos end to end in a real browser, against the real API, for free: the
// demos replay recorded answers. Screenshots of each step go to e2e/screenshots/.
// The specs are split in two files so CI can run them as two shards.

test('the John Doe demo: material, review, questions, profile and dashboard', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Upload your material once')
  await shot(page, '01-home')

  await page.getByRole('button', { name: 'Try the John Doe demo' }).click()
  await expect(page).toHaveURL(/\/candidates\/john-doe-demo[-\d]*\/material$/)
  await expect(page.getByText('This is the John Doe demo')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Upload files' })).toHaveCount(0)
  await shot(page, '02-candidate-material')
  // John's own files can be downloaded as uploaded, even in the demo.
  const cv = page.waitForEvent('download')
  await page.getByRole('link', { name: 'Download cv.md' }).click()
  expect((await cv).suggestedFilename()).toBe('cv.md')

  // Step 1: build the draft profile from John's material.
  await page.getByRole('button', { name: 'Build my profile' }).click()
  await expect(page.getByRole('heading', { name: 'Review your profile' })).toBeVisible()
  await expect(page).toHaveURL(/\/review$/)
  const steps = page.getByRole('navigation', { name: 'Your steps' })
  await expect(steps.getByRole('link', { name: /Material/ })).toContainText('(done)')

  // Step 2: rate a skill by hand, then fill in John's whole review and approve it.
  // Here one click on a dot of the level's pill rates a skill (issue #169).
  const python = page.getByRole('radiogroup', { name: 'Your level in python', exact: true })
  await python.getByRole('radio', { name: '4 Advanced' }).click()
  await expect(python).toHaveText(/4 Advanced/)
  await shot(page, '03-candidate-review', { fullPage: false })
  await page.getByRole('tab', { name: /Experience/ }).click()
  await expect(page.getByLabel('Title').first()).not.toHaveValue('')
  await shot(page, '04-candidate-review-experience', { fullPage: false })
  await page.getByRole('tab', { name: /Skills/ }).click()
  await page.getByRole('button', { name: "Fill in John's review" }).click()
  await expect(page.getByLabel(/I approve this profile/)).toBeChecked()
  // A skill the material misses is added in the Skills tab, with a level and why:
  // John's Looker, taken out of his filled-in review and added again by hand.
  const missing = page.getByRole('region', { name: 'Skills you add' })
  await missing.getByRole('button', { name: 'Remove looker' }).click()
  await expect(missing.getByRole('button', { name: 'Remove looker' })).toHaveCount(0)
  await missing.getByRole('combobox', { name: 'Add a skill' }).fill('look')
  await missing.getByRole('option', { name: 'looker', exact: true }).click()
  await missing.getByRole('combobox', { name: 'Your level in looker' }).click()
  await page.getByRole('option', { name: /^3 / }).click()
  await missing
    .getByLabel('Where you used it')
    .last()
    .fill('Used Looker daily for two years before Nordlys Retail moved to Tableau.')
  await shot(page, '04b-candidate-review-add-skill')
  expect(await page.locator('main').textContent()).not.toMatch(ASSESSMENT)
  // Awards and certifications have their own tab (issue #41).
  await page.getByRole('tab', { name: /Awards and certifications/ }).click()
  await page.getByRole('button', { name: 'Add a certification' }).click()
  await page.getByLabel('Name').fill('Tableau Desktop Specialist')
  await page.getByLabel('Issued by').fill('Tableau')
  await page.getByLabel('Received').fill('2022-09')
  await shot(page, '04c-candidate-review-awards', { fullPage: false })
  // Notes about John as a person have their own tab, never used to rank (issue #77).
  await page.getByRole('tab', { name: /About you/ }).click()
  await page.getByRole('button', { name: 'Add something about you' }).click()
  await page.getByLabel('Text of the personality note you added').fill('Curious, and the first to laugh in a meeting.')
  await shot(page, '04d-candidate-review-about', { fullPage: false })
  await page.getByRole('button', { name: 'Save and approve' }).click()

  // Step 3: questions about skills the material says little about.
  await expect(page.getByRole('heading', { name: 'A few questions' })).toBeVisible()
  await expect(page).toHaveURL(/\/questions$/)
  await page.getByRole('button', { name: 'Prepare my questions' }).click()
  const answers = page.getByPlaceholder('Your answer')
  await expect(answers.first()).toBeVisible()
  await page.getByRole('button', { name: "Fill in John's answers" }).click()
  await expect(answers.first()).not.toHaveValue('')
  expect(await page.locator('main').textContent()).not.toMatch(ASSESSMENT)
  await shot(page, '05-candidate-questions')
  await page.getByRole('button', { name: /^Send \d+ answers?$/ }).click()

  // Step 4: the profile, as employers will see it.
  await expect(page).toHaveURL(/\/profile$/)
  await expect(page.getByText(/Approved on/)).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Skills' })).toBeVisible()
  await expect(page.getByText('looker', { exact: true })).toBeVisible()
  await expect(page.getByText('Tableau Desktop Specialist')).toBeVisible()
  await expect(page.getByText('Curious, and the first to laugh in a meeting.')).toBeVisible()
  await expect(steps.getByRole('link', { name: /Questions/ })).toContainText('(done)')
  // The profile in numbers, with a chart of the level by area (issues #43, #163).
  await expect(page.getByLabel('Your profile in numbers')).toContainText(/Years of work\d+(\.\d)? years/)
  await expect(page.getByRole('img', { name: /^Average own level by area: Technology [1-5]/ })).toBeVisible()
  expect(await page.locator('main').textContent()).not.toMatch(ASSESSMENT)
  // Work, education and projects each have their own timeline (issue #40), and
  // each experience's dot sits centred on its timeline's line (issue #47).
  const timelines = await page.getByTestId('timeline').all()
  expect(timelines).toHaveLength(3)
  for (const timeline of timelines) {
    const line = await timeline.evaluate((ol) => {
      const box = ol.getBoundingClientRect()
      return box.left + ol.clientLeft / 2
    })
    const dots = await timeline.locator('li > span[aria-hidden]').evaluateAll((spans) =>
      spans.map((s) => {
        const box = s.getBoundingClientRect()
        return box.left + box.width / 2
      }),
    )
    expect(dots.length).toBeGreaterThan(0)
    for (const dot of dots) expect(Math.abs(dot - line)).toBeLessThan(0.5)
  }
  await shot(page, '06-candidate-profile')
  // Levels change on the profile too, saved only once confirmed, all at once (issue #45).
  const looker = page.getByRole('combobox', { name: 'Your level in looker' })
  await expect(looker).toHaveText(/3 Working/)
  const setLooker = async (level: RegExp) => {
    await looker.click()
    await page.getByRole('option', { name: level }).click()
    await page.getByRole('region', { name: 'Unsaved levels' }).getByRole('button', { name: 'Save…' }).click()
  }
  // Leaving with a level changed and not saved asks first (issue #68).
  await looker.click()
  await page.getByRole('option', { name: /^4 Advanced/ }).click()
  await steps.getByRole('link', { name: /Dashboard/ }).click()
  const leaving = page.getByRole('alertdialog', { name: 'Leave without saving?' })
  await expect(leaving).toContainText('1 changed level will be lost.')
  await shot(page, '06a-candidate-profile-leave-unsaved', { fullPage: false })
  await leaving.getByRole('button', { name: 'Stay' }).click()
  await expect(page).toHaveURL(/\/profile$/)
  await page.getByRole('region', { name: 'Unsaved levels' }).getByRole('button', { name: 'Discard' }).click()
  await setLooker(/^4 Advanced/)
  const confirm = page.getByRole('alertdialog', { name: 'Save this level?' })
  await expect(confirm.getByRole('list', { name: 'Changed levels' })).toContainText('looker')
  await shot(page, '06b-candidate-profile-confirm-levels', { fullPage: false })
  await confirm.getByRole('button', { name: 'Save 1 level' }).click()
  await expect(page.getByRole('region', { name: 'Unsaved levels' })).toHaveCount(0)
  await page.reload()
  await expect(looker).toHaveText(/4 Advanced/)
  await expect(page.getByText(/Approved on/)).toBeVisible()
  // Back as John rated it, so the rest of the demo is as before.
  await setLooker(/^3 Working/)
  await page.getByRole('button', { name: 'Save 1 level' }).click()
  await expect(page.getByRole('region', { name: 'Unsaved levels' })).toHaveCount(0)
  await expect(looker).toHaveText(/3 Working/)

  // Step 5: the dashboard. With the demo jobs on the board, the synthetic pool is
  // who John is compared with, and the jobs' skills are what tips draw on.
  expect((await page.request.post('/api/demos/board')).ok()).toBe(true)
  await steps.getByRole('link', { name: /Dashboard/ }).click()
  await expect(page.getByRole('heading', { name: 'Your dashboard' })).toBeVisible()
  const numbers = page.getByLabel('Your profile in numbers')
  await expect(numbers).toContainText('12')
  await expect(numbers).toContainText('other candidates')
  const technology = page.getByRole('list', { name: 'Technology' })
  await expect(technology.getByText('python', { exact: true })).toBeVisible()
  await expect(page.getByRole('img', { name: /Other candidates' own levels in python/ })).toBeVisible()
  await expect(page.getByText(/^Fewer than 5 others rated it$/).first()).toBeVisible()
  await expect(page.getByRole('list', { name: 'Asked for on the job board' }).getByRole('listitem').first()).toBeVisible()
  await expect(page.getByRole('list', { name: 'Follow from your skills' })).toContainText('machine learning')
  expect(await page.locator('main').textContent()).not.toMatch(HIDDEN_FROM_CANDIDATES)
  await shot(page, '25-candidate-dashboard')

  // The questions page now shows the answers given.
  await steps.getByRole('link', { name: /Questions/ }).click()
  await expect(page.getByRole('heading', { name: 'Your answers' })).toBeVisible()

  // An earlier answer can be rewritten.
  await page.getByRole('button', { name: /^Edit your answer about/ }).first().click()
  const field = page.locator('main').getByRole('textbox')
  await field.fill('I rewrote this answer.')
  await shot(page, '26-candidate-edit-answer', { fullPage: false })
  await page.getByRole('button', { name: 'Save' }).click()
  await expect(page.getByText('I rewrote this answer.')).toBeVisible()
  await expect(field).toHaveCount(0)
})

test('the Fjord Grocery demo: job ad and rubric', async ({ page }) => {
  await page.goto('/jobs')
  await page.getByRole('button', { name: 'Try the Fjord Grocery demo' }).click()
  await expect(page).toHaveURL(/\/jobs\/fjord-grocery-demo[-\d]*\/ad$/)
  await expect(page.getByText('This is the Fjord Grocery demo')).toBeVisible()
  await expect(page.getByLabel('Ad')).not.toHaveValue('')
  await shot(page, '07-job-ad')

  // Step 1: draft the rubric from the ad.
  await page.getByRole('button', { name: 'Draft the rubric' }).click()
  await expect(page.getByRole('heading', { name: 'Rubric', exact: true })).toBeVisible()
  await expect(page).toHaveURL(/\/rubric$/)
  await expect(page.getByText('Version 1')).toBeVisible()
  const must = page.getByRole('region', { name: 'Must-haves' })
  await expect(must.getByPlaceholder('What is asked for').first()).not.toHaveValue('')
  await shot(page, '08-job-rubric', { fullPage: false })

  // Step 2: change a weight, add a criterion, and approve. A change is a new version.
  const first = must.getByRole('radiogroup', { name: /^Weight of / }).first()
  await first.getByRole('radio', { name: '2 small' }).click()
  await page.getByRole('button', { name: 'Add a nice-to-have' }).click()
  const nice = page.getByRole('region', { name: 'Nice-to-haves' })
  await nice.getByPlaceholder('What is asked for').last().fill('Speaks a Scandinavian language')
  await page.getByLabel(/I approve this rubric/).check()
  await page.getByRole('button', { name: 'Save and approve' }).click()
  await expect(page.getByText('Version 2', { exact: true })).toBeVisible()
  await expect(page.getByText('Approved', { exact: true })).toBeVisible()
  await expect(nice.getByPlaceholder('What is asked for').last()).toHaveValue('Speaks a Scandinavian language')
  await expect(nice.getByText('Added by you: no quote from the ad.').last()).toBeVisible()
  await shot(page, '09-job-rubric-approved', { fullPage: false })
  const steps = page.getByRole('navigation', { name: 'Job steps' })
  await expect(steps.getByRole('link', { name: /Shortlist/ })).toBeVisible()
})

// The pool's candidates by first name: none may appear on the employer's shortlist.
const POOL_NAMES = /astrid|clara|emil|freja|henrik|ida |jonas|lars|mikkel|nadia|priya|sofie|john doe/i

test('the shortlist demo: ranked, explained, compared, revealed', async ({ page }) => {
  await page.goto('/jobs')
  await page.getByRole('button', { name: 'Try the shortlist demo' }).click()
  await expect(page).toHaveURL(/\/jobs\/fjord-grocery-shortlist[-\d]*\/shortlist$/)
  await expect(page.getByText('No one is ranked yet')).toBeVisible()

  // Match the synthetic pool with the free baseline.
  await page.getByRole('button', { name: 'Match candidates' }).click()
  const ranked = page.getByRole('heading', { name: /^\d+ ranked$/ })
  await expect(ranked).toBeVisible()
  // The 12 of the pool, connected to every demo job. The John Doe demo approved by
  // an earlier test isn't: only candidates who connect to a job are ranked.
  await expect(ranked).toHaveText('12 ranked')
  await expect(page.getByRole('meter', { name: /^Total for [A-Z][a-z]+ [A-Z][a-z]+$/ }).first()).toBeVisible()
  // Each card: the scorer's total, and the baseline on own and on estimated levels.
  await expect(page.getByRole('meter', { name: /^Own rating for [A-Z][a-z]+ [A-Z][a-z]+$/ }).first()).toBeVisible()
  await expect(page.getByRole('meter', { name: /^Estimated from evidence for [A-Z][a-z]+ [A-Z][a-z]+$/ }).first()).toBeVisible()
  // Each candidate has a two-word alias and an avatar, none shared.
  const aliases = await page.getByRole('heading', { level: 3 }).allTextContents()
  expect(aliases.every((a) => /^[A-Z][a-z]+ [A-Z][a-z]+$/.test(a))).toBe(true)
  expect(new Set(aliases).size).toBe(aliases.length)
  const avatars = await page.locator('svg[data-avatar]').evaluateAll((all) => all.map((a) => a.getAttribute('data-avatar')))
  expect(avatars).toHaveLength(aliases.length)
  expect(new Set(avatars).size).toBe(aliases.length)
  await shot(page, '11-shortlist', { fullPage: false })

  // The three who fail a hard filter: below a divider, scored, with the filter named.
  const divider = page.getByRole('separator', { name: /Don't meet the requirements/ })
  await expect(divider).toContainText('3')
  const failing = page.getByRole('list', { name: "Don't meet the requirements" })
  await expect(failing.getByRole('listitem')).toHaveCount(3)
  await expect(failing.getByText(/^Doesn't meet/)).toHaveCount(4) // One fails two filters.
  await expect(failing.getByRole('meter', { name: /^Total for [A-Z][a-z]+ [A-Z][a-z]+$/ })).toHaveCount(3)
  await divider.scrollIntoViewIfNeeded()
  await shot(page, '15-shortlist-failed', { fullPage: false })
  await page.getByRole('heading', { name: 'Shortlist', exact: true }).scrollIntoViewIfNeeded()

  // Why the first is first: a score per criterion, and how many quotes support it.
  // The quotes themselves stay hidden until the candidate is revealed.
  const first = page.getByRole('listitem').filter({ has: page.getByLabel('Rank 1') }).first()
  await first.getByRole('button', { name: /^Why for/ }).click()
  const reasons = page.getByRole('region', { name: /^Reasons for/ })
  await expect(reasons.getByRole('meter').first()).toBeVisible()
  await expect(reasons.getByText(/quotes? supports? this, shown once you reveal the candidate/).first()).toBeVisible()
  await expect(reasons.locator('blockquote')).toHaveCount(0)
  await reasons.scrollIntoViewIfNeeded()
  await shot(page, '12-shortlist-reasons', { fullPage: false })
  await first.getByRole('button', { name: /^Hide for/ }).click()

  // Compare the top three on the rubric's skills, own and estimated levels.
  const boxes = page.getByRole('checkbox', { name: /^Compare [A-Z][a-z]+ [A-Z][a-z]+$/ })
  for (const i of [0, 1, 2]) await boxes.nth(i).click()
  await expect(boxes.nth(3)).toBeDisabled()
  const chart = page.getByRole('img', { name: /^Levels in \d+ skills/ })
  await expect(chart).toBeVisible()
  await expect(page.getByRole('table').filter({ hasText: 'estimated / own' })).toBeVisible()
  // Experience criteria have no level: held or not, with years, beside the chart.
  const record = page.getByRole('table', { name: 'Track record' })
  await expect(record.getByRole('rowheader', { name: /retail/ })).toBeVisible()
  await record.scrollIntoViewIfNeeded()
  await shot(page, '13b-shortlist-track-record', { fullPage: false })
  await page.getByRole('heading', { name: 'Shortlist', exact: true }).scrollIntoViewIfNeeded()
  await shot(page, '13-shortlist-compare', { fullPage: false })
  await page.getByRole('radio', { name: 'Estimated' }).click()
  await expect(page.getByTestId('shape-own-0')).toHaveCount(0)
  await expect(page.getByTestId('shape-estimated-0')).toBeVisible()

  // No one is named before a reveal, and asking to apply comes only after one.
  expect(await page.locator('main').textContent()).not.toMatch(POOL_NAMES)
  const second = page.getByRole('listitem').filter({ has: page.getByLabel('Rank 2') }).first()
  await expect(second.getByRole('button', { name: /^Request application/ })).toHaveCount(0)

  // Reveal the first: their name, contact details and quotes; no payment is taken.
  await first.getByRole('button', { name: /^Reveal: [A-Z][a-z]+ [A-Z][a-z]+$/ }).click()
  await expect(page.getByText(/is revealed\. No payment is taken/)).toBeVisible()
  await expect(page.getByText('Reveals used: 1 of 10')).toBeVisible()
  await expect(first.getByRole('heading', { level: 3 })).toHaveText(POOL_NAMES)
  await expect(first.getByRole('link', { name: /@example\.com$/ })).toBeVisible()
  await first.getByRole('button', { name: /^Why for/ }).click()
  await expect(first.locator('blockquote').first()).toBeVisible()
  await expect(first.getByText(/shown once you reveal/)).toHaveCount(0)
  // Only the one revealed is named.
  const named = (await page.locator('main').textContent())!.match(new RegExp(POOL_NAMES.source, 'g')) ?? []
  expect(new Set(named.map((n) => n.toLowerCase())).size).toBe(1)
  // The card's top below the fixed header, so the name shows with the quotes.
  await first.evaluate((el) => el.scrollIntoView({ block: 'start' }))
  await page.mouse.wheel(0, -72)
  await shot(page, '21-shortlist-revealed', { fullPage: false })
  await first.getByRole('button', { name: /^Hide for/ }).click()

  // The same button now asks them to apply, then waits for their answer.
  await first.getByRole('button', { name: /^Request application: / }).click()
  await expect(first.getByRole('button', { name: /^Waiting for application: / })).toBeDisabled()
  await expect(page.getByRole('group', { name: 'How far candidates got' })).toContainText('1 asked to apply')

  // Decline one who fails a hard filter: off the list, folded away at the end, and back.
  const last = failing.getByRole('listitem').last()
  const declinedAlias = (await last.getByRole('heading', { level: 3 }).textContent())!
  await last.getByRole('button', { name: `Decline: ${declinedAlias}` }).click()
  await expect(page.getByText(/is declined and off the list/)).toBeVisible()
  await expect(ranked).toHaveText('11 ranked')
  await expect(failing.getByRole('listitem')).toHaveCount(2)
  await page.getByRole('button', { name: 'Declined by you · 1' }).click()
  const declinedList = page.getByRole('list', { name: 'Declined by you' })
  await expect(declinedList.getByRole('heading', { level: 3 })).toHaveText(declinedAlias)
  await declinedList.scrollIntoViewIfNeeded()
  await shot(page, '31-shortlist-declined', { fullPage: false })
  await declinedList.getByRole('button', { name: `Undo decline: ${declinedAlias}` }).click()
  await expect(ranked).toHaveText('12 ranked')
  await expect(page.getByRole('button', { name: /^Declined by you/ })).toHaveCount(0)
  await page.getByRole('heading', { name: 'Shortlist', exact: true }).scrollIntoViewIfNeeded()

  // The LLM scorer replays recorded answers in the demo, so it is free too.
  await page.getByRole('radio', { name: 'AI' }).click()
  await expect(page.getByText(/replays recorded answers/)).toBeVisible()
  await page.getByRole('button', { name: 'Match candidates' }).click()
  await expect(ranked).toBeVisible()
  await expect(page.getByRole('meter', { name: /^Total for [A-Z][a-z]+ [A-Z][a-z]+$/ }).first()).toBeVisible()
  // The comparison stays: the same people, scored another way.
  await expect(chart).toBeVisible()
  // Reveals are the job's, whichever scorer ranks.
  await expect(page.getByText('Reveals used: 1 of 10')).toBeVisible()
  await shot(page, '14-shortlist-llm', { fullPage: false })

  // The overview: the same pool in aggregate, with no one named or aliased.
  await page.getByRole('navigation', { name: 'Job steps' }).getByRole('link', { name: /Overview/ }).click()
  await expect(page).toHaveURL(/\/overview$/)
  const stats = page.getByLabel('Candidates', { exact: true })
  await expect(stats).toContainText('Connected12')
  await expect(stats).toContainText('Matched12')
  await expect(stats).toContainText('Meet every requirement9')
  const funnel = page.getByRole('list', { name: 'How far candidates got' })
  await expect(funnel.getByRole('meter', { name: 'Revealed' })).toHaveAttribute('aria-valuenow', '1')
  await expect(funnel.getByRole('meter', { name: 'Asked to apply' })).toHaveAttribute('aria-valuenow', '1')
  await expect(page.getByRole('img', { name: /^Baseline total: .* median \d\.\d\d/ })).toBeVisible()
  await expect(page.getByRole('list', { name: 'Requirements not met' }).getByRole('meter').first()).toBeVisible()
  await expect(page.getByRole('list', { name: "The rubric's skills" }).getByRole('meter').first()).toBeVisible()
  const main = (await page.locator('main').textContent())!
  expect(main).not.toMatch(POOL_NAMES)
  for (const alias of aliases) expect(main).not.toContain(alias)
  await shot(page, '25-overview')
  // The LLM scorer's totals, from the matches just replayed.
  await page.getByRole('radio', { name: 'AI' }).click()
  await expect(page.getByRole('img', { name: /^AI total: .* median \d\.\d\d/ })).toBeVisible()
  await expect(stats).toContainText('Matched12')

  // Messages in the header: the threads of all the company's jobs (issue #92).
  const job = new URL(page.url()).pathname.split('/')[2]
  await page.getByRole('link', { name: 'Messages' }).click()
  await expect(page).toHaveURL(/\/jobs\/messages$/)
  const thread = page.getByRole('article').filter({ has: page.locator(`a[href="/jobs/${job}/shortlist"]`) })
  await thread.getByRole('button', { name: /^Open the thread with/ }).click()
  await thread.getByRole('textbox').fill('Could we talk on Tuesday?')
  await thread.getByRole('button', { name: 'Send' }).click()
  await expect(thread.getByRole('list', { name: 'Messages' })).toContainText('Could we talk on Tuesday?')
  await expect(thread).toContainText('Last message')
  await shot(page, '33-employer-messages', { fullPage: false })
})

test('the Review shows the quote behind an extracted certification', async ({ page }) => {
  // The shortlist demo stores the pool; Jonas's material names a certification.
  await page.goto('/jobs')
  await page.getByRole('button', { name: 'Try the shortlist demo' }).click()
  await expect(page).toHaveURL(/\/shortlist$/)
  await page.goto('/candidates/pool-jonas-friis/review?tab=achievements')
  const card = page.getByRole('listitem').filter({ has: page.getByRole('checkbox', { name: 'Keep Deep Learning Specialization' }) })
  const toggle = card.getByRole('button', { name: /From your material: 1 quote/ })
  await toggle.click()
  await expect(toggle).toHaveAttribute('aria-expanded', 'true')
  await expect(card.getByText('“Deep Learning Specialization (online course), 2022”')).toBeVisible()
  await shot(page, '32-review-achievement-quotes')
})

test('asking about a revealed candidate: demo questions replay, with their quotes', async ({ page }) => {
  await page.goto('/jobs')
  await page.getByRole('button', { name: 'Try the shortlist demo' }).click()
  await expect(page).toHaveURL(/\/jobs\/fjord-grocery-shortlist[-\d]*\/shortlist$/)
  await page.getByRole('button', { name: 'Match candidates' }).click()
  await expect(page.getByRole('heading', { name: '12 ranked' })).toBeVisible()
  const first = page.getByRole('listitem').filter({ has: page.getByLabel('Rank 1') }).first()

  // Nothing to ask before the reveal, in the app or the API.
  await expect(page.getByRole('button', { name: /^Ask about/ })).toHaveCount(0)
  const job = page.url().split('/jobs/')[1].split('/')[0]
  const ranking = await (await page.request.get(`/api/jobs/${job}/ranking`)).json()
  const id = ranking.candidates[0].profile_id
  const before = await page.request.post(`/api/jobs/${job}/candidates/${id}/ask`, {
    data: { question: 'Has this candidate deployed models to production?' },
  })
  expect(before.status()).toBe(409)

  // Revealed: Astrid Holm, whom the baseline ranks first, has two demo questions.
  await first.getByRole('button', { name: /^Reveal: / }).click()
  await expect(first.getByRole('heading', { level: 3 })).toContainText('Astrid Holm')
  await first.getByRole('button', { name: 'Ask about Astrid Holm' }).click()
  const region = first.getByRole('region', { name: 'Questions about Astrid Holm' })
  await expect(region).toContainText("Answers come from Astrid Holm's own material only")
  const suggested = region.getByRole('group', { name: 'Suggested questions' })
  await suggested.getByRole('button', { name: 'Has this candidate deployed models to production?' }).click()
  const answers = region.getByRole('list', { name: 'Answers' })
  await expect(answers.getByRole('listitem')).toHaveCount(1)
  await expect(answers).toContainText('Yes.')
  await expect(answers.locator('blockquote').first()).toContainText('in production since 2022')
  await suggested.getByRole('button', { name: 'Has this candidate managed a team?' }).click()
  await expect(answers.getByRole('listitem')).toHaveCount(2)
  const team = answers.getByRole('listitem').nth(1)
  await expect(team).toContainText("The material doesn't answer this")
  await expect(team).toContainText('Nothing in the material')
  await expect(team.locator('blockquote').first()).toContainText('Mentor three data scientists.')

  // A question of one's own would be a paid call, which is off.
  await region.getByLabel('Question about Astrid Holm').fill('Has she used Kubernetes?')
  await region.getByRole('button', { name: 'Ask', exact: true }).click()
  await expect(region.getByRole('alert')).toContainText('needs a paid model call')
  await region.evaluate((el) => el.scrollIntoView({ block: 'end' }))
  await shot(page, '30-shortlist-ask', { fullPage: false })

  // Nothing is kept: a fresh page has no answers.
  await page.reload()
  await first.getByRole('button', { name: 'Ask about Astrid Holm' }).click()
  await expect(first.getByRole('group', { name: 'Suggested questions' })).toBeVisible()
  await expect(first.getByRole('list', { name: 'Answers' })).toHaveCount(0)
})

test('the job board in John Doe\'s demo: search, read, connect and withdraw', async ({ page }) => {
  // John approves his profile first: only approved profiles connect.
  await page.goto('/candidates')
  await page.getByRole('button', { name: 'Try the John Doe demo' }).click()
  await expect(page).toHaveURL(/\/material$/)
  const candidate = page.url().match(/\/candidates\/([^/]+)\//)![1]
  await page.getByRole('button', { name: 'Build my profile' }).click()
  await page.getByRole('button', { name: "Fill in John's review" }).click()
  await page.getByRole('button', { name: 'Save and approve' }).click()
  await expect(page).toHaveURL(/\/questions$/)

  const steps = page.getByRole('navigation', { name: 'Your steps' })
  await steps.getByRole('link', { name: /Jobs/ }).click()
  await expect(page.getByRole('heading', { name: 'Find jobs' })).toBeVisible()
  // Demo candidates can add the demo jobs. The board may already list the Fjord
  // Grocery demo jobs that earlier tests approved; adding twice changes nothing.
  await page.getByRole('button', { name: 'Add the demo jobs' }).click()
  await expect(page.getByText('11 demo jobs are on the board.')).toBeVisible()
  const jobs = page.getByRole('list', { name: 'Jobs' })
  await expect(jobs.getByRole('link', { name: 'Senior Machine Learning Engineer' })).toBeVisible()
  const total = await jobs.getByRole('listitem').count()
  expect(total).toBeGreaterThanOrEqual(11)
  await expect(page.getByText(`${total} jobs`, { exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Add the demo jobs' }).click()
  await expect(jobs.getByRole('listitem')).toHaveCount(total)
  // How well John fits each job, from his own levels, and requirements he misses.
  const lynfjord = jobs.getByRole('listitem').filter({ hasText: 'Lynfjord Power' })
  await expect(lynfjord.getByRole('group', { name: 'Your fit' })).toContainText('Strong fit')
  const kaveri = jobs.getByRole('listitem').filter({ hasText: 'Bengaluru' })
  const missed = kaveri.getByRole('group', { name: "Requirements you don't meet" })
  await expect(missed).toContainText('Location: Bengaluru')
  await expect(missed).toContainText('Work permit: IN required')
  await expect(
    jobs.getByRole('listitem').filter({ hasText: 'Kløvermark' }).getByRole('group', { name: 'Your fit' }),
  ).toContainText('Low fit')
  expect(await page.locator('main').textContent()).not.toMatch(HIDDEN_FROM_CANDIDATES)
  await shot(page, '16-job-board')

  // By fit: a band, the requirements he doesn't meet, and best fit first.
  const fitOf = async () =>
    (await jobs.getByRole('group', { name: 'Your fit' }).allTextContents()).map(
      (t) => ['Strong fit', 'Good fit', 'Partial fit', 'Low fit'].findIndex((b) => t.includes(b)),
    )
  await page.getByLabel('Fit', { exact: true }).selectOption('strong')
  await expect(page.getByText(/· searching…/)).toHaveCount(0)
  await expect(page.getByText(new RegExp(`^[0-9]+ of ${total} jobs$`))).toBeVisible()
  await expect(lynfjord).toBeVisible()
  await expect(jobs.getByRole('listitem').filter({ hasText: 'Kløvermark' })).toHaveCount(0)
  expect(new Set(await fitOf())).toEqual(new Set([0]))
  await page.getByLabel('Fit', { exact: true }).selectOption('not_met')
  await expect(kaveri).toBeVisible()
  await expect(lynfjord).toHaveCount(0)
  for (const card of await jobs.getByRole('listitem').all()) {
    await expect(card.getByRole('group', { name: "Requirements you don't meet" })).toBeVisible()
  }
  await page.getByRole('button', { name: 'Clear filters' }).first().click()
  await page.getByLabel('Sort', { exact: true }).selectOption('fit')
  await expect(page.getByText(/· searching…/)).toHaveCount(0)
  await expect(jobs.getByRole('listitem').first().getByRole('group', { name: 'Your fit' })).toContainText('Strong fit')
  await expect(jobs.getByRole('listitem')).toHaveCount(total)
  const ordered = await fitOf()
  expect(ordered).toEqual([...ordered].sort((a, b) => a - b))
  expect(ordered.at(-1)).toBe(3) // Kløvermark is a low fit.
  expect(await page.locator('main').textContent()).not.toMatch(HIDDEN_FROM_CANDIDATES)
  await shot(page, '16b-job-board-best-fit-first')
  // Closing soonest first (Tidevand closes in 5 days), then the other way round.
  await page.getByLabel('Sort', { exact: true }).selectOption('closing')
  await expect(jobs.getByRole('listitem').first()).toContainText('Closes in 5 days')
  await expect(page).toHaveURL(/\?sort=closing$/)
  await page.getByRole('button', { name: 'Reverse the order' }).click()
  await expect(page).toHaveURL(/\?sort=closing&reverse=1$/)
  await expect(page.getByLabel('Sort', { exact: true }).locator('option:checked')).toHaveText('Closing latest')
  await expect(jobs.getByRole('listitem').first()).toContainText(/Closes [0-9]+ [A-Z][a-z]{2} [0-9]{4}/)
  await page.getByRole('button', { name: 'Reverse the order' }).click()
  await page.getByLabel('Sort', { exact: true }).selectOption('newest')
  await expect(jobs.getByRole('listitem').first().getByRole('group', { name: 'Your fit' })).toBeVisible()

  // Advanced filters: skills the ads name (through the taxonomy), work permit, vacancies.
  await page.getByRole('button', { name: 'Advanced' }).click()
  await page.getByRole('combobox', { name: 'Skills in the ad' }).fill('pyt')
  await page.getByRole('option', { name: 'pytorch', exact: true }).click()
  await expect(jobs.getByRole('listitem')).toHaveCount(1)
  await expect(jobs.getByRole('link', { name: 'Senior Machine Learning Engineer' })).toBeVisible()
  const chips = page.getByRole('list', { name: 'Active filters' })
  await expect(chips).toHaveText('Skill: pytorch')
  await chips.getByRole('button', { name: 'Remove Skill: pytorch' }).click()
  await expect(chips).toHaveCount(0)
  await page.getByLabel('Vacancies').selectOption('3')
  await expect(page.getByText(/· searching…/)).toHaveCount(0)
  await expect(jobs.getByRole('listitem').filter({ hasText: 'Havnelys' })).toBeVisible()
  for (const card of await jobs.getByRole('listitem').all()) await expect(card).toContainText(/[3-9] vacancies/)
  await page.getByRole('button', { name: 'Clear filters' }).first().click()
  await expect(jobs.getByRole('listitem')).toHaveCount(total)

  // Every pill on a card adds its filter, shown as a chip that can be removed.
  await kaveri.getByRole('link', { name: 'IN work permit' }).click()
  await expect(chips).toHaveText('Work permit: IN')
  await expect(page.getByLabel('Work permit', { exact: true })).toHaveValue('IN')
  await expect(kaveri).toBeVisible()
  await expect(lynfjord).toHaveCount(0)
  await kaveri.getByRole('link', { name: 'Hybrid' }).click()
  await expect(chips.getByRole('listitem')).toHaveText(['Work mode: Hybrid', 'Work permit: IN'])
  await expect(kaveri).toBeVisible()
  expect(await page.locator('main').textContent()).not.toMatch(HIDDEN_FROM_CANDIDATES)
  await shot(page, '17b-job-board-advanced-filters')
  await chips.getByRole('button', { name: 'Remove Work permit: IN' }).click()
  await chips.getByRole('button', { name: 'Remove Work mode: Hybrid' }).click()
  await expect(chips).toHaveCount(0)
  await expect(jobs.getByRole('listitem')).toHaveCount(total)

  // Search: words, then filters.
  await page.getByLabel('Search').fill('forecasting')
  await expect(page.getByText(new RegExp(`^[0-9]+ of ${total} jobs$`))).toBeVisible()
  await page.getByLabel('Seniority').selectOption('junior')
  await expect(jobs.getByRole('listitem')).toHaveCount(1)
  await expect(jobs.getByRole('link', { name: 'Junior Data Scientist' })).toBeVisible()
  await page.getByRole('button', { name: 'Clear filters' }).first().click()
  await page.getByLabel('Work mode').selectOption('remote')
  await expect(jobs.getByRole('listitem')).toHaveCount(2)
  await page.getByRole('button', { name: 'Clear filters' }).first().click()
  await page.getByLabel('Search').fill('energy')
  await expect(jobs.getByRole('listitem')).toHaveCount(1)
  await shot(page, '17-job-board-search')

  // Read a listing in full: the ad and the vacancies, not the rubric.
  await page.getByLabel('Sort', { exact: true }).selectOption('closing')
  await jobs.getByRole('link', { name: 'Data Scientist, Energy Demand Forecasting' }).click()
  await expect(page).toHaveURL(/\/jobs\/board-lynfjord-power$/)
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Data Scientist, Energy Demand Forecasting')
  await expect(page.getByText('2 vacancies')).toBeVisible()
  await expect(page.getByText('Strong experience with time series forecasting.')).toBeVisible()
  const fit = page.getByRole('region', { name: 'How well you fit' })
  await expect(fit).toContainText('Strong fit')
  await expect(fit).toContainText('Connect to see your place among the connected candidates.')
  expect(await page.locator('main').textContent()).not.toMatch(HIDDEN_FROM_CANDIDATES)

  // The back button returns to the board in the same order, also after a reload.
  await page.goBack()
  await expect(page.getByLabel('Sort', { exact: true })).toHaveValue('closing')
  await page.reload()
  await expect(page.getByLabel('Sort', { exact: true })).toHaveValue('closing')
  await page.goForward()
  await expect(page).toHaveURL(/\/jobs\/board-lynfjord-power$/)

  // Connect: John is now matched and ranked by the job, anonymously.
  await page.getByRole('button', { name: 'Connect my profile' }).click()
  await expect(page.getByRole('region', { name: 'Your connection' })).toContainText('Connected on')
  await expect(fit).toContainText('Not ranked yet')
  // Preparing for an interview: the employer's links, and questions from the ad and John's own profile.
  const prep = page.getByRole('region', { name: 'Prepare for an interview' })
  await expect(prep.getByRole('link', { name: 'How we forecast demand' })).toBeVisible()
  await expect(prep).toContainText('Why Lynfjord Power A/S?')
  expect(await page.locator('main').textContent()).not.toMatch(HIDDEN_FROM_CANDIDATES)
  await shot(page, '18-job-listing-connected')
  const profile = await (await page.request.get(`/api/candidates/${candidate}/profile`)).json()
  type Ranked = { profile_id: string; rank: number }
  const ranked = async () => {
    const response = await page.request.post('/api/jobs/board-lynfjord-power/match')
    expect(response.ok()).toBe(true)
    const body = await response.json()
    return body.candidates as Ranked[]
  }
  const withJohn = await ranked()
  expect(withJohn).toHaveLength(13)
  const john = withJohn.find((c) => c.profile_id === profile.id)
  expect(john).toBeDefined()

  // Ranked: John sees his place among the connected candidates.
  await page.reload()
  await expect(fit).toContainText(`You're #${john!.rank} of 13 connected candidates`)
  expect(await page.locator('main').textContent()).not.toMatch(HIDDEN_FROM_CANDIDATES)
  await shot(page, '20-job-listing-place')

  // Back on the board, the job is marked as connected.
  await page.getByRole('link', { name: 'All jobs' }).click()
  const card = jobs.getByRole('listitem').filter({ hasText: 'Lynfjord Power' })
  await expect(card.getByText('Connected', { exact: true })).toBeVisible()

  // Withdraw: out of the job's next ranking.
  await expect(card.getByRole('group', { name: 'Your fit' })).toContainText(`You're #${john!.rank} of 13`)
  await card.getByRole('link').first().click()
  await page.getByRole('button', { name: 'Withdraw' }).click()
  await expect(page.getByRole('button', { name: 'Connect my profile' })).toBeEnabled()
  await expect(fit).toContainText('Connect to see your place among the connected candidates.')
  await shot(page, '19-job-listing-withdrawn')
  const without = (await ranked()).map((c) => c.profile_id)
  expect(without).toHaveLength(12)
  expect(without).not.toContain(profile.id)

  // Connect and withdraw from the card on the board, the same action as on the listing.
  await page.getByRole('link', { name: 'All jobs' }).click()
  const title = 'Data Scientist, Energy Demand Forecasting'
  await card.getByRole('button', { name: `Connect my profile: ${title}` }).click()
  await expect(page.getByText('Your profile is connected to Lynfjord Power A/S.')).toBeVisible()
  await expect(card.getByText('Connected', { exact: true })).toBeVisible()
  await expect(card.getByRole('button', { name: `Withdraw: ${title}` })).toBeEnabled()
  await expect(card.getByRole('group', { name: 'Your fit' })).toBeVisible()
  expect((await ranked()).map((c) => c.profile_id)).toContain(profile.id)
  await card.scrollIntoViewIfNeeded()
  await shot(page, '20b-job-board-card-connected', { fullPage: false })
  await card.getByRole('button', { name: `Withdraw: ${title}` }).click()
  await expect(card.getByRole('button', { name: `Connect my profile: ${title}` })).toBeEnabled()
  await expect(card.getByText('Connected', { exact: true })).toHaveCount(0)
  expect((await ranked()).map((c) => c.profile_id)).not.toContain(profile.id)
})
