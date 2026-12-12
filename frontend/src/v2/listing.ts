/** Helpers for real jobs on the board, as the candidate's pages show them. */

export const WORK_MODE_LABEL: Record<string, string> = { onsite: 'On site', hybrid: 'Hybrid', remote: 'Remote' }

/**
 * The ad's first paragraph, as plain text: what the job is, in a line or two. Skips
 * headings and the bold line naming the company and place, which a card shows.
 */
export function lead(ad: string): string {
  const paragraph = ad
    .split(/\n\s*\n/)
    .map((p) => p.trim())
    .find((p) => p && !p.startsWith('#') && !p.startsWith('**'))
  return (paragraph ?? '').replace(/[*_`>#-]+/g, '').replace(/\s+/g, ' ').trim()
}

/**
 * A celebration of a good place in a job's ranking, or null when the place isn't one
 * to celebrate: a rank is only ever shown when it is good, and never as a number.
 *
 * - First: "You're the top candidate".
 * - Top 3, among at least 6.
 * - With 100 or more, the top 5 % or 10 %.
 * - Top 10, among at least 25.
 */
export function rankCheer(rank: number, of: number): string | null {
  if (of < 2 || rank < 1) return null
  if (rank === 1) return "You're the top candidate"
  if (rank <= 3 && of >= 6) return "You're in the top 3"
  if (of >= 100 && rank / of <= 0.05) return "You're in the top 5 %"
  if (of >= 100 && rank / of <= 0.1) return "You're in the top 10 %"
  if (rank <= 10 && of >= 25) return "You're in the top 10"
  return null
}

/** "Just now", "5 min ago", "3 h ago", "Yesterday", "4 days ago", or "3 Dec". */
export function ago(iso: string, now: Date = new Date()): string {
  const then = new Date(iso)
  const minutes = Math.round((now.getTime() - then.getTime()) / 60_000)
  if (minutes < 1) return 'Just now'
  if (minutes < 60) return `${minutes} min ago`
  const hours = Math.round(minutes / 60)
  if (hours < 24) return `${hours} h ago`
  const days = Math.round(hours / 24)
  if (days === 1) return 'Yesterday'
  if (days < 7) return `${days} days ago`
  return then.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })
}

/** Whole days from `now` to an ISO date (a day, or a time); negative once past. */
export function daysUntil(iso: string, now: Date): number {
  const day = (d: Date) => Date.UTC(d.getFullYear(), d.getMonth(), d.getDate())
  return Math.round((day(new Date(iso)) - day(now)) / 86_400_000)
}

/** How many days a job is open for at most to count as closing soon. */
export const CLOSING_SOON_DAYS = 7

/**
 * Days left on a job worth hurrying for: one that fits well (strong or good), isn't
 * connected to yet, and closes within a week. Null for any other job.
 */
export function closingSoon(closesOn: string | null, band: string | null | undefined, connected: boolean, now: Date): number | null {
  if (!closesOn || connected || (band !== 'strong' && band !== 'good')) return null
  const days = daysUntil(closesOn, now)
  return days >= 0 && days <= CLOSING_SOON_DAYS ? days : null
}

/** "Closes today", "Closes tomorrow", "Closes in 5 days". */
export function closesLabel(days: number): string {
  return days === 0 ? 'Closes today' : days === 1 ? 'Closes tomorrow' : `Closes in ${days} days`
}

/** The steps of a connection, as the candidate follows them. */
export const STEPS = ['Connected', 'Revealed', 'Asked to apply', 'Applied'] as const

/** How far a connection got: an index into STEPS, and whether it ended in a decline. */
export function stepOf(progress: { revealed_at: string | null; requested_at: string | null; answer: string | null } | null): {
  step: number
  declined: boolean
} {
  if (!progress) return { step: 0, declined: false }
  if (progress.answer === 'applied') return { step: 3, declined: false }
  if (progress.answer === 'declined') return { step: 2, declined: true }
  if (progress.requested_at) return { step: 2, declined: false }
  if (progress.revealed_at) return { step: 1, declined: false }
  return { step: 0, declined: false }
}

/*
 * What the browser remembers per candidate, until the API has somewhere to keep it:
 * the last visit, jobs passed on with "Not for me", milestones celebrated.
 */
export type Remembered = 'visit' | 'dismissed' | 'celebrated'
export const rememberKey = (name: string, what: Remembered) => `unapply.v2.home.${what}.${name}`
export function recall(name: string, what: 'dismissed' | 'celebrated'): Set<string> {
  try {
    return new Set(JSON.parse(localStorage.getItem(rememberKey(name, what)) ?? '[]') as string[])
  } catch {
    return new Set()
  }
}
export const remember = (name: string, what: 'dismissed' | 'celebrated', set: Set<string>) =>
  localStorage.setItem(rememberKey(name, what), JSON.stringify([...set]))

/** Where a job is: its places, how it works and how senior, joined for a card. */
export function placeLine(l: { locations: string[]; work_modes: string[] }): string {
  return [l.locations.join(', '), l.work_modes.map((m) => WORK_MODE_LABEL[m] ?? m).join(' or ')].filter(Boolean).join(' · ')
}

/** A job's own page. */
export const jobUrl = (job: string) => `/v2/candidate/jobs/${encodeURIComponent(job)}`

/** What a line in "What's new" is about, for its icon. */
export type FeedKind = 'job' | 'message' | 'stage' | 'filled' | 'rank'
