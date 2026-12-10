import { expect, test } from '@playwright/test'

import { HIDDEN_FROM_CANDIDATES, shot } from './helpers.js'

// The second half of the end-to-end tests of the demos (see demos.spec.ts); it runs
// as its own CI shard, against its own API and empty database.

test('reveal, request and apply: John Doe applies to one job and declines another', async ({ page }) => {
  // John approves his profile and connects to two demo jobs.
  await page.goto('/candidates')
  await page.getByRole('button', { name: 'Try the John Doe demo' }).click()
  await expect(page).toHaveURL(/\/material$/)
  const candidate = page.url().match(/\/candidates\/([^/]+)\//)![1]
  await page.getByRole('button', { name: 'Build my profile' }).click()
  await page.getByRole('button', { name: "Fill in John's review" }).click()
  await page.getByRole('button', { name: 'Save and approve' }).click()
  await expect(page).toHaveURL(/\/questions$/)
  expect((await page.request.post('/api/demos/board')).ok()).toBe(true)
  const jobs = ['board-fjord-grocery', 'board-lynfjord-power']
  for (const job of jobs) {
    await page.goto(`/candidates/${candidate}/jobs/${job}`)
    await page.getByRole('button', { name: 'Connect my profile' }).click()
    await expect(page.getByRole('region', { name: 'Your connection' })).toContainText('Connected on')
  }
  const glance = page.getByRole('group', { name: 'How far candidates got' })
  const profile = await (await page.request.get(`/api/candidates/${candidate}/profile`)).json()

  // The employer matches each job, and finds John only by his alias.
  const aliasOn = async (job: string) => {
    const shortlist = await (await page.request.get(`/api/jobs/${job}/shortlist`)).json()
    const card = shortlist.candidates.find((c: { profile_id: string }) => c.profile_id === profile.id)
    expect(card.contact).toBeNull()
    expect(card.evidence).toEqual([])
    expect(JSON.stringify(shortlist)).not.toMatch(/John Doe|john\.doe@example\.com/)
    return card.alias as string
  }
  const employer = async (job: string) => {
    await page.goto(`/jobs/${job}/shortlist`)
    await page.getByRole('button', { name: /^(Match candidates|Match again)$/ }).click()
    await expect(page.getByText(/^Ranked \d+ candidates\.$/)).toBeVisible()
    const alias = await aliasOn(job)
    const card = page.getByRole('listitem').filter({ has: page.getByRole('heading', { level: 3, name: alias }) })
    await expect(card).toBeVisible()
    expect(await page.locator('main').textContent()).not.toMatch(/John Doe|john\.doe@example\.com/)
    return card
  }

  // Fjord Grocery: reveal John, then ask him to apply.
  let card = await employer(jobs[0])
  const counts = page.getByRole('group', { name: 'How far candidates got' })
  await expect(counts).toContainText('13 connected')
  await expect(counts).toContainText('0 revealed')
  await card.getByRole('button', { name: /^Reveal: / }).click()
  await expect(card.getByRole('heading', { level: 3 })).toContainText('John Doe')
  await expect(card.getByRole('link', { name: 'john.doe@example.com' })).toBeVisible()
  await expect(counts).toContainText('1 revealed')
  await card.getByRole('button', { name: 'Request application: John Doe' }).click()
  await expect(card.getByRole('button', { name: 'Waiting for application: John Doe' })).toBeDisabled()
  await expect(counts).toContainText('1 asked to apply')
  await expect(counts).toContainText('0 applications')

  // John sees the request on the board and on the listing, and can't withdraw now.
  await page.goto(`/candidates/${candidate}/jobs`)
  const requests = page.getByRole('region', { name: 'Asked to apply' })
  await expect(requests).toContainText('Fjord Grocery ApS asked you to apply for Senior Data Scientist')
  const board = page.getByRole('list', { name: 'Jobs' })
  await expect(board.getByText('Asked to apply', { exact: true })).toHaveCount(1)
  await shot(page, '22-job-board-asked-to-apply', { fullPage: false })
  await requests.getByRole('link', { name: 'Answer' }).click()
  await expect(page).toHaveURL(new RegExp(`/jobs/${jobs[0]}$`))
  await expect(page.getByRole('region', { name: 'Your connection' })).toContainText('Revealed on')
  await expect(page.getByRole('button', { name: 'Withdraw' })).toHaveCount(0)
  await expect(glance).toContainText('1 revealed')
  await expect(glance).toContainText('1 asked to apply')
  const asked = page.getByRole('region', { name: 'Asked to apply' })
  await expect(asked).toContainText('Fjord Grocery ApS asks you to apply')
  await expect(asked.getByRole('button', { name: 'Apply' })).toBeDisabled()
  // A CV drafted for this job (John's recorded one), then discarded for the plain one.
  await asked.getByRole('button', { name: 'Draft one for this job' }).click()
  await expect(asked.getByLabel('Your CV draft')).toHaveValue(/# John Doe[\s\S]*18% against/)
  await shot(page, '22b-job-listing-cv-draft', { fullPage: false })
  await asked.getByRole('button', { name: 'Discard draft' }).click()
  await asked.getByRole('button', { name: 'Draft a CV' }).click()
  await expect(asked.getByLabel('Your CV draft')).toHaveValue(/# John Doe[\s\S]*## Skills/)
  await asked.getByRole('button', { name: 'Discard draft' }).click()
  await asked.getByLabel('Cover letter').fill('Dear Fjord Grocery, I would love to build your demand forecasts.')
  await asked.getByLabel('Files').setInputFiles({
    name: 'john-doe-cv.md',
    mimeType: 'text/markdown',
    buffer: Buffer.from('# John Doe\n\nData scientist in Copenhagen.\n'),
  })
  await asked.scrollIntoViewIfNeeded()
  await shot(page, '23-job-listing-apply', { fullPage: false })
  await asked.getByRole('button', { name: 'Apply' }).click()
  const sent = page.getByRole('region', { name: 'Your application' })
  await expect(sent).toContainText('You applied')
  await expect(sent.getByRole('link', { name: 'john-doe-cv.md' })).toBeVisible()
  await expect(glance).toContainText('1 application')
  expect(await page.locator('main').textContent()).not.toMatch(HIDDEN_FROM_CANDIDATES)

  // The employer sees the application, and can download its file.
  card = page.getByRole('listitem').filter({ hasText: 'John Doe' })
  await page.goto(`/jobs/${jobs[0]}/shortlist`)
  await expect(card.getByRole('button', { name: 'Applied: John Doe' })).toBeDisabled()
  const application = page.getByRole('region', { name: 'Application from John Doe' })
  await expect(application).toContainText('I would love to build your demand forecasts.')
  const download = page.waitForEvent('download')
  await application.getByRole('link', { name: 'john-doe-cv.md' }).click()
  expect((await download).suggestedFilename()).toBe('john-doe-cv.md')
  await expect(counts).toContainText('1 application')
  await application.scrollIntoViewIfNeeded()
  await shot(page, '24-shortlist-application', { fullPage: false })

  // Lynfjord Power: revealed and asked, John declines.
  card = await employer(jobs[1])
  await card.getByRole('button', { name: /^Reveal: / }).click()
  await card.getByRole('button', { name: 'Request application: John Doe' }).click()
  await expect(card.getByRole('button', { name: 'Waiting for application: John Doe' })).toBeDisabled()
  await page.goto(`/candidates/${candidate}/jobs/${jobs[1]}`)
  await page.getByRole('region', { name: 'Asked to apply' }).getByRole('button', { name: 'Decline' }).click()
  await expect(page.getByRole('region', { name: 'Your application' })).toContainText('You declined')
  await expect(glance).toContainText('1 asked to apply')
  await expect(glance).toContainText('0 applications')
  await page.goto(`/jobs/${jobs[1]}/shortlist`)
  await expect(page.getByRole('button', { name: 'Declined: John Doe' })).toBeDisabled()
  await expect(page.getByRole('region', { name: 'Application from John Doe' })).toHaveCount(0)

  // Smørblomst Mejeri: John connects, and the employer reveals five others, so his
  // dashboard compares him with those revealed.
  const dairy = 'board-smoerblomst-dairy'
  await page.goto(`/candidates/${candidate}/jobs/${dairy}`)
  await page.getByRole('button', { name: 'Connect my profile' }).click()
  await expect(page.getByRole('region', { name: 'Your connection' })).toContainText('Connected on')
  expect((await page.request.post(`/api/jobs/${dairy}/match`)).ok()).toBe(true)
  const shortlist = await (await page.request.get(`/api/jobs/${dairy}/shortlist`)).json()
  const others = shortlist.candidates
    .map((c: { profile_id: string }) => c.profile_id)
    .filter((id: string) => id !== profile.id)
    .slice(0, 5)
  for (const id of others) {
    expect((await page.request.post(`/api/jobs/${dairy}/candidates/${id}/reveal`)).ok()).toBe(true)
  }

  // His dashboard: three jobs, revealed on two, asked to apply on two.
  await page.goto(`/candidates/${candidate}/dashboard`)
  await page.getByRole('tab', { name: 'Your jobs' }).click()
  await expect(page).toHaveURL(/\?sheet=jobs$/)
  const yours = page.getByRole('list', { name: 'Jobs you connected to' })
  await expect(yours.locator(':scope > li')).toHaveCount(3)
  const rate = page.getByLabel('Your success rate')
  await expect(rate).toContainText('Revealed67%2 of 3')
  await expect(rate).toContainText('Asked to apply67%2 of 3')
  const dairyRow = yours.locator(':scope > li').filter({ hasText: 'Smørblomst Mejeri' })
  await expect(dairyRow).toContainText('Connected')
  await expect(dairyRow.getByRole('button', { name: /Compare with others/ })).toBeVisible()
  await expect(yours.locator(':scope > li').filter({ hasText: 'Fjord Grocery' })).toContainText('Applied')
  await expect(yours.locator(':scope > li').filter({ hasText: 'Lynfjord' })).toContainText('Declined')
  expect(await page.locator('main').textContent()).not.toMatch(HIDDEN_FROM_CANDIDATES)
  await shot(page, '26-candidate-jobs', { fullPage: false })

  // Compared with the five revealed on Smørblomst Mejeri, though he wasn't: where
  // he stands out, where they're ahead, and a spider chart of own levels.
  await dairyRow.getByRole('button', { name: /Compare with others/ }).click()
  await expect(page).toHaveURL(new RegExp(`sheet=compare&job=${dairy}$`))
  const compared = page.getByRole('group', { name: 'Compared with: Revealed' })
  await expect(compared).toBeVisible()
  await expect(compared.getByText('Where you stand out')).toBeVisible()
  await expect(compared.getByText("Where they're ahead")).toBeVisible()
  await expect(compared.getByRole('img', { name: /Your own levels and the median of revealed/ })).toBeVisible()
  await expect(page.getByLabel('Compare with').getByRole('radio', { name: 'Applied' })).toBeDisabled()
  expect(await page.locator('main').textContent()).not.toMatch(HIDDEN_FROM_CANDIDATES)
  await shot(page, '29-candidate-compared')
})

test('messages after a reveal: the employer and John Doe write to each other', async ({ page }) => {
  // John approves his profile and connects to a demo job no other test reveals him on.
  await page.goto('/candidates')
  await page.getByRole('button', { name: 'Try the John Doe demo' }).click()
  await expect(page).toHaveURL(/\/material$/)
  const candidate = page.url().match(/\/candidates\/([^/]+)\//)![1]
  await page.getByRole('button', { name: 'Build my profile' }).click()
  await page.getByRole('button', { name: "Fill in John's review" }).click()
  await page.getByRole('button', { name: 'Save and approve' }).click()
  await expect(page).toHaveURL(/\/questions$/)
  const created = await (await page.request.post('/api/demos/board')).json()
  const job = (created.jobs as string[]).find((j) => j.includes('havnelys'))!
  const company = (await (await page.request.get(`/api/board/${job}`)).json()).company as string
  await page.goto(`/candidates/${candidate}/jobs/${job}`)
  await page.getByRole('button', { name: 'Connect my profile' }).click()
  await expect(page.getByRole('region', { name: 'Your connection' })).toContainText('Connected on')
  const profile = await (await page.request.get(`/api/candidates/${candidate}/profile`)).json()

  // Before a reveal there is no thread, in the app or the API.
  await expect(page.getByRole('region', { name: `Messages with ${company}` })).toHaveCount(0)
  const early = await page.request.post(`/api/candidates/${candidate}/messages/${job}`, { data: { text: 'Hi' } })
  expect(early.status()).toBe(409)
  expect((await page.request.post(`/api/jobs/${job}/match`)).ok()).toBe(true)
  const thread = `/api/jobs/${job}/candidates/${profile.id}/messages`
  expect((await page.request.get(thread)).status()).toBe(404)
  expect((await page.request.post(thread, { data: { text: 'Hi' } })).status()).toBe(409)

  // The employer reveals John and writes to him from his card.
  await page.goto(`/jobs/${job}/shortlist`)
  const shortlist = await (await page.request.get(`/api/jobs/${job}/shortlist`)).json()
  const alias = shortlist.candidates.find((c: { profile_id: string }) => c.profile_id === profile.id).alias
  let card = page.getByRole('listitem').filter({ has: page.getByRole('heading', { level: 3, name: alias }) })
  await expect(card.getByRole('button', { name: /^Messages with/ })).toHaveCount(0)
  await card.getByRole('button', { name: /^Reveal: / }).click()
  await expect(card.getByRole('heading', { level: 3 })).toContainText('John Doe')
  card = page.getByRole('listitem').filter({ has: page.getByRole('heading', { level: 3, name: /John Doe/ }) })
  await card.getByRole('button', { name: 'Messages with John Doe' }).click()
  let messages = card.getByRole('region', { name: 'Thread with John Doe' })
  await expect(messages).toContainText('No messages yet. Write the first to John Doe.')
  await messages.getByLabel('Message to John Doe').fill('Hi John, thanks for connecting. Could we talk on Tuesday?')
  await messages.getByRole('button', { name: 'Send' }).click()
  await expect(messages.getByRole('list', { name: 'Messages' })).toContainText('Could we talk on Tuesday?')
  await expect(messages.getByLabel('Message to John Doe')).toHaveValue('')
  await messages.scrollIntoViewIfNeeded()
  await shot(page, '27-shortlist-messages', { fullPage: false })

  // John sees one new message on the board, reads it on the listing, and answers.
  await page.goto(`/candidates/${candidate}/jobs`)
  const board = page.getByRole('list', { name: 'Jobs' })
  const listing = board.getByRole('listitem').filter({ hasText: company })
  await expect(listing.getByText('1 new message')).toBeVisible()
  await listing.getByRole('link').first().click()
  await expect(page).toHaveURL(new RegExp(`/jobs/${job}$`))
  messages = page.getByRole('region', { name: `Thread with ${company}` })
  await expect(messages).toContainText('Could we talk on Tuesday?')
  await expect(messages.getByText('New', { exact: true })).toBeVisible()
  await messages.getByLabel(`Message to ${company}`).fill('Yes, Tuesday works. Any time after ten.')
  await messages.getByRole('button', { name: 'Send' }).click()
  const items = messages.getByRole('list', { name: 'Messages' }).getByRole('listitem')
  await expect(items).toHaveCount(2)
  await expect(items.last()).toContainText('Any time after ten.')
  expect(await page.locator('main').textContent()).not.toMatch(HIDDEN_FROM_CANDIDATES)
  await messages.scrollIntoViewIfNeeded()
  await shot(page, '28-job-listing-messages', { fullPage: false })
  // Read now: the board no longer counts it.
  await page.goto(`/candidates/${candidate}/jobs`)
  await expect(page.getByRole('list', { name: 'Jobs' })).toBeVisible()
  await expect(page.getByText(/new message/)).toHaveCount(0)

  // The employer sees the answer as new, newest at the bottom.
  await page.goto(`/jobs/${job}/shortlist`)
  await expect(card.getByText('1 new message')).toBeVisible()
  await card.getByRole('button', { name: 'Messages with John Doe' }).click()
  messages = card.getByRole('region', { name: 'Thread with John Doe' })
  const thread2 = messages.getByRole('list', { name: 'Messages' }).getByRole('listitem')
  await expect(thread2).toHaveCount(2)
  await expect(thread2.first()).toContainText('Could we talk on Tuesday?')
  await expect(thread2.last()).toContainText('Any time after ten.')
  await expect(card.getByText('1 new message')).toHaveCount(0)

  // The messages are John's data: his export has both.
  const exported = await (await page.request.get(`/api/candidates/${candidate}/messages`)).json()
  const mine = exported.find((t: { job: string }) => t.job === job)
  expect(mine.messages.map((m: { sender: string }) => m.sender)).toEqual(['employer', 'candidate'])
})

test('finding candidates: John lets employers find him, is revealed and invited, and connects', async ({ page }) => {
  await page.goto('/candidates')
  await page.getByRole('button', { name: 'Try the John Doe demo' }).click()
  await expect(page).toHaveURL(/\/material$/)
  const candidate = page.url().match(/\/candidates\/([^/]+)\//)![1]
  await page.getByRole('button', { name: 'Build my profile' }).click()
  await page.getByRole('button', { name: "Fill in John's review" }).click()
  await page.getByRole('button', { name: 'Save and approve' }).click()
  await expect(page).toHaveURL(/\/questions$/)
  expect((await page.request.post('/api/demos/board')).ok()).toBe(true)
  const job = 'board-fjord-grocery'
  const company = (await (await page.request.get(`/api/board/${job}`)).json()).company as string

  // Off by default; John turns it on in his profile.
  await page.goto(`/candidates/${candidate}/profile`)
  const findMe = page.getByRole('region', { name: 'Let employers find me' })
  await expect(findMe.getByText('Off', { exact: true })).toBeVisible()
  await findMe.getByRole('button', { name: 'Turn on' }).click()
  await expect(findMe.getByText('On', { exact: true })).toBeVisible()
  expect(await page.locator('main').textContent()).not.toMatch(HIDDEN_FROM_CANDIDATES)
  await findMe.scrollIntoViewIfNeeded()
  await shot(page, '35-profile-find-me', { fullPage: false })

  // The employer finds him, anonymously, and reveals him.
  await page.goto(`/jobs/${job}/find`)
  await expect(page.getByRole('heading', { name: '1 found' })).toBeVisible()
  await expect(page.locator('main')).not.toContainText('John Doe')
  await page.getByRole('checkbox', { name: 'Rank against the rubric' }).click()
  await page.getByRole('button', { name: 'Search' }).click()
  await expect(page.getByText('Rank 1')).toBeVisible()
  await shot(page, '36-find')
  await page.getByRole('button', { name: /^Reveal: / }).click()
  const card = page.getByRole('article', { name: 'John Doe' })
  await card.getByText('Quotes, roles and more').click()
  await expect(card.getByRole('list', { name: 'Quotes' })).toBeVisible()
  await card.getByText('Quotes, roles and more').click()
  await card.getByLabel('Message to John Doe').fill('We think you would fit. Would you connect?')
  await card.getByRole('button', { name: 'Send invitation' }).click()
  await expect(card.getByText('Invited', { exact: true })).toBeVisible()
  await shot(page, '37-find-invited')

  // John replies without connecting, then connects: he stays revealed.
  await page.goto(`/candidates/${candidate}/jobs`)
  await page.getByRole('region', { name: 'Invitations' }).getByRole('link', { name: 'Open' }).click()
  const invitation = page.getByRole('region', { name: `Invitation from ${company}` })
  await invitation.getByLabel(`Message to ${company}`).fill('Thanks. What is the team like?')
  await invitation.getByRole('button', { name: 'Send' }).click()
  await expect(invitation.getByRole('list', { name: 'Messages' }).getByRole('listitem')).toHaveCount(2)
  expect(await page.locator('main').textContent()).not.toMatch(HIDDEN_FROM_CANDIDATES)
  await shot(page, '38-invitation')
  await page.getByRole('button', { name: 'Connect my profile' }).click()
  await expect(page.getByRole('region', { name: 'Your connection' })).toContainText('Revealed on')
  await expect(invitation).toHaveCount(0)
})

test('a real candidate is refused paid calls, and told about the demo', async ({ page }) => {
  await page.goto('/candidates')
  await page.getByLabel('Name').fill('jane-example')
  await page.getByRole('button', { name: 'Create' }).click()
  await expect(page).toHaveURL(/\/candidates\/jane-example\/material$/)
  await expect(page.getByText('No files yet. Your CV is a good start.')).toBeVisible()

  await page.getByTestId('file-input').setInputFiles({
    name: 'cv.md',
    mimeType: 'text/markdown',
    buffer: Buffer.from('# Jane Example\n\nAnalyst at Example Ltd, 2020 to now. SQL and Python.\n'),
  })
  await expect(page.getByRole('button', { name: 'Remove cv.md' })).toBeVisible()
  await shot(page, '10-candidate-upload')

  await page.getByRole('button', { name: 'Build my profile' }).click()
  await expect(page.getByText(/paid calls are off on this server/)).toBeVisible()
  await expect(page).toHaveURL(/\/material$/)

  // Nothing was extracted, so the review stays locked.
  const steps = page.getByRole('navigation', { name: 'Your steps' })
  await expect(steps.getByRole('link', { name: /Review/ })).toHaveCount(0)

  await page.getByRole('button', { name: 'Remove cv.md' }).click()
  await expect(page.getByText('No files yet. Your CV is a good start.')).toBeVisible()
})

test('the keyboard reaches the main actions', async ({ page }) => {
  await page.goto('/')
  await page.keyboard.press('Tab')
  await expect(page.getByRole('link', { name: 'Skip to content' })).toBeFocused()
  await page.keyboard.press('Enter')
  await page.keyboard.press('Tab')
  await expect(page.getByRole('link', { name: /^Start/ })).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(page).toHaveURL(/\/candidates$/)
})

test('accounts: each side signs in on its own, and an employer sees only its jobs', async ({ page }) => {
  await page.goto('/jobs')
  await expect(page.getByRole('heading', { name: 'Sign in as an employer' })).toBeVisible()
  // The demo opens the demo company's account.
  await page.getByRole('button', { name: 'Try the Fjord Grocery demo' }).click()
  await expect(page).toHaveURL(/\/jobs\/fjord-grocery-demo[-\d]*\/ad$/)
  const job = page.url().split('/jobs/')[1].split('/')[0]
  const header = page.getByRole('banner')
  await expect(header.getByRole('link', { name: 'Signed in as Fjord Grocery ApS' })).toBeVisible()
  await expect(header.getByRole('link', { name: 'Candidates' })).toHaveCount(0)

  await header.getByRole('link', { name: 'Signed in as Fjord Grocery ApS' }).click()
  await expect(page.getByRole('heading', { name: 'Your jobs' })).toBeVisible()
  await expect(page.getByRole('link', { name: job, exact: true })).toBeVisible()
  await shot(page, '11-employer-jobs')

  // Another company sees none of Fjord Grocery's jobs.
  await page.getByRole('button', { name: 'Sign out' }).click()
  await page.getByRole('textbox', { name: 'Company' }).fill('Example Analytics')
  await page.getByRole('button', { name: 'Sign in', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Your jobs' })).toBeVisible()
  await expect(page.getByText('No jobs yet')).toBeVisible()
  await expect(page.getByRole('link', { name: job, exact: true })).toHaveCount(0)

  // The candidate side keeps its own account, apart from the employer's.
  await page.goto('/candidates')
  await expect(page.getByRole('heading', { name: 'Sign in as a candidate' })).toBeVisible()
  await expect(page.getByRole('banner').getByRole('button', { name: 'Sign out' })).toHaveCount(0)
})

// Last: a filled job stays closed for the rest of the run.
test('filling a job closes it', async ({ page }) => {
  await page.goto('/jobs')
  await page.getByRole('button', { name: 'Try the shortlist demo' }).click()
  await page.getByRole('button', { name: 'Match candidates' }).click()
  await page.getByRole('button', { name: /^Reveal: / }).first().click()
  await expect(page.getByRole('button', { name: /^Request application: / })).toHaveCount(1)

  await page.getByRole('button', { name: 'Mark as filled' }).click()
  const dialog = page.getByRole('alertdialog', { name: 'Who did you hire?' })
  await dialog.getByRole('checkbox').first().check()
  await shot(page, '19-fill-job', { fullPage: false })
  await dialog.getByRole('button', { name: 'Close the position' }).click()
  await expect(page.getByText(/The position is closed/)).toBeVisible()
  await expect(page.getByText('Hired', { exact: true })).toBeVisible()
  await expect(page.getByRole('button', { name: /^(Reveal|Decline|Request application): / })).toHaveCount(0)

  // Nothing is matched, searched for or edited any more.
  await expect(page.getByRole('button', { name: 'Match again' })).toBeDisabled()
  const steps = page.getByRole('navigation', { name: 'Job steps' })
  await steps.getByRole('link', { name: /Find/ }).click()
  await expect(page.getByText(/there is no one to search for/)).toBeVisible()
  await steps.getByRole('link', { name: /Rubric/ }).click()
  await expect(page.getByText('The rubric can be read, but not changed.')).toBeVisible()
  await expect(page.getByLabel('Job title')).toBeDisabled()
  await expect(page.getByRole('button', { name: /^Save/ })).toHaveCount(0)
  await shot(page, '20-filled-rubric', { fullPage: false })
  await steps.getByRole('link', { name: /ad/i }).click()
  await expect(page.getByRole('button', { name: 'Draft the rubric again' })).toBeDisabled()
  await shot(page, '21-filled-ad', { fullPage: false })
})
