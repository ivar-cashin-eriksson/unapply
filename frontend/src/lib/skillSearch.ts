import type { SkillCategory, TaxonomySkill } from '@/lib/types'

/** Show at most this many matches, so the list stays short. */
const MAX_MATCHES = 8

/** Suggest at most this many close names, so a guess stays a short question. */
const MAX_CLOSE = 3

/**
 * The skills that match what was typed: those that start with it first, then those
 * with a word that starts with it, then those that contain it, each alphabetically.
 *
 * @param skills The skills to pick from.
 * @param text What was typed; case doesn't matter.
 * @param aliases Other names by skill; a skill also matches by one of these, ranked
 *   as if it were its name.
 * @returns At most `MAX_MATCHES` skills, none if nothing was typed.
 */
export function matchSkills(
  skills: string[],
  text: string,
  aliases: Partial<Record<string, string[]>> = {},
): string[] {
  const q = text.trim().toLowerCase()
  if (!q) return []
  const rankName = (s: string) => {
    const l = s.toLowerCase()
    if (l.startsWith(q)) return 0
    if (l.split(/[\s\-/_.]+/).some((w) => w.startsWith(q))) return 1
    return l.includes(q) ? 2 : -1
  }
  // The best of the name and the other names; -1 if none matches.
  const rank = (s: string) => {
    const ranks = [s, ...(aliases[s] ?? [])].map(rankName).filter((r) => r >= 0)
    return ranks.length ? Math.min(...ranks) : -1
  }
  return skills
    .map((s) => ({ s, r: rank(s) }))
    .filter((x) => x.r >= 0)
    .sort((a, b) => a.r - b.r || a.s.localeCompare(b.s))
    .slice(0, MAX_MATCHES)
    .map((x) => x.s)
}

/** A name with spaces, hyphens, underscores and full stops removed, in lower case. */
const squash = (name: string) => name.toLowerCase().replace(/[\s\-_.]+/g, '')

/**
 * The number of letters to insert, delete, change or swap with their neighbour to turn
 * one text into the other (the optimal string alignment distance).
 */
function editDistance(a: string, b: string): number {
  let before: number[] = []
  let previous = Array.from({ length: b.length + 1 }, (_, j) => j)
  for (let i = 1; i <= a.length; i++) {
    const row = [i]
    for (let j = 1; j <= b.length; j++) {
      const change = a[i - 1] === b[j - 1] ? 0 : 1
      let best = Math.min(previous[j] + 1, row[j - 1] + 1, previous[j - 1] + change)
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        best = Math.min(best, before[j - 2] + 1)
      }
      row.push(best)
    }
    before = previous
    previous = row
  }
  return previous[b.length]
}

/**
 * The skills a near miss may have meant, for when `matchSkills` finds nothing: those
 * spelled the same but for spaces and punctuation, then those a typo or two away.
 * One typo is allowed from four letters, two from eight.
 *
 * @param skills The skills to pick from.
 * @param text What was typed; case doesn't matter.
 * @param aliases Other names by skill, which a skill can be close to as well.
 * @returns At most `MAX_CLOSE` skills, the closest first.
 */
export function closeSkills(
  skills: string[],
  text: string,
  aliases: Partial<Record<string, string[]>> = {},
): string[] {
  const q = squash(text)
  if (!q) return []
  const typos = q.length < 4 ? 0 : q.length < 8 ? 1 : 2
  const distance = (s: string) =>
    Math.min(...[s, ...(aliases[s] ?? [])].map((n) => editDistance(q, squash(n))))
  return skills
    .map((s) => ({ s, d: distance(s) }))
    .filter((x) => x.d <= typos)
    .sort((a, b) => a.d - b.d || a.s.localeCompare(b.s))
    .slice(0, MAX_CLOSE)
    .map((x) => x.s)
}

/** The names, categories and synonyms of the taxonomy's skills, as `SkillSearch` takes them. */
export function skillOptions(known: TaxonomySkill[]) {
  const categories: Partial<Record<string, SkillCategory>> = {}
  const aliases: Partial<Record<string, string[]>> = {}
  for (const k of known) {
    if (k.category) categories[k.name] = k.category
    aliases[k.name] = k.synonyms
  }
  return { names: known.map((k) => k.name), categories, aliases }
}
