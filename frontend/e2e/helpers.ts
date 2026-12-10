import path from 'node:path'

import type { Page } from '@playwright/test'

// Shared by the end-to-end specs. Each spec file is one CI shard's unit of work.

export const SHOTS = path.join(import.meta.dirname, 'screenshots')
// Words for the assessment, which a candidate never sees.
export const ASSESSMENT = /estimat|confidence|claim support|overclaim/i
// The assessment and the rubric: neither is ever shown on a candidate page.
export const HIDDEN_FROM_CANDIDATES = /estimat|confidence|claim support|overclaim|rubric|criteri|weight|min.?level/i

/** A screenshot of the whole page; of the window only where a bar is fixed at the bottom. */
export async function shot(page: Page, name: string, { fullPage = true } = {}) {
  // Let toasts and transitions settle so the pictures are stable.
  await page.waitForTimeout(300)
  await page.screenshot({ path: path.join(SHOTS, `${name}.png`), fullPage })
}
