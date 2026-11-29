/** Show at most this many matches, so the list stays short. */
const MAX_MATCHES = 8

/**
 * The skills that match what was typed: those that start with it first, then those
 * with a word that starts with it, then those that contain it, each alphabetically.
 *
 * @param skills The skills to pick from.
 * @param text What was typed; case doesn't matter.
 * @returns At most `MAX_MATCHES` skills, none if nothing was typed.
 */
export function matchSkills(skills: string[], text: string): string[] {
  const q = text.trim().toLowerCase()
  if (!q) return []
  const rank = (s: string) => {
    const l = s.toLowerCase()
    if (l.startsWith(q)) return 0
    if (l.split(/[\s\-/_.]+/).some((w) => w.startsWith(q))) return 1
    return l.includes(q) ? 2 : -1
  }
  return skills
    .map((s) => ({ s, r: rank(s) }))
    .filter((x) => x.r >= 0)
    .sort((a, b) => a.r - b.r || a.s.localeCompare(b.s))
    .slice(0, MAX_MATCHES)
    .map((x) => x.s)
}
