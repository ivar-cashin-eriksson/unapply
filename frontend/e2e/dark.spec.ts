import path from 'node:path'

import { expect, test } from '@playwright/test'

// The app follows the system's colour scheme: with a dark system the page is dark.

test.use({ colorScheme: 'dark' })

test('a dark system gets a dark page', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Upload your material once')
  const [bg, fg] = await page.evaluate<string[]>(
    '[getComputedStyle(document.body).backgroundColor, getComputedStyle(document.body).color]',
  )
  // Chromium reports the oklch tokens as written: the first number is the lightness.
  const lightness = (c: string) => Number(c.match(/\d+(\.\d+)?/)![0])
  expect(lightness(bg)).toBeLessThan(0.4)
  expect(lightness(fg)).toBeGreaterThan(0.8)
  await page.screenshot({ path: path.join(import.meta.dirname, 'screenshots', 'dark-home.png') })
})
