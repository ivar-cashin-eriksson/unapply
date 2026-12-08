// Simple counts and averages of a candidate's own profile, for the statistics on the profile page.
// They use only what the candidate entered and approved, never the assessment.

import { CATEGORIES } from '@/lib/format'
import type { CandidateSkill, SkillCategory } from '@/lib/types'

export interface AreaCount {
  /** The skill category; null for skills without one ("Other"). */
  category: SkillCategory | null
  /** Skills listed in the area. */
  skills: number
  /** Of those, the skills the candidate gave a level. */
  rated: number
  /** Mean of the rated skills' own levels (1 to 5), to one decimal; null when none is rated. */
  level: number | null
}

/**
 * The candidate's skills and average own level in each area, in the categories' order.
 * Every category is there, even with no skills, so the chart keeps the same axes
 * from one profile to the next; "Other" only when a skill has no category.
 *
 * @param skills - The profile's skills.
 */
export function skillsByArea(skills: CandidateSkill[]): AreaCount[] {
  const count = (category: SkillCategory | null): AreaCount => {
    const inArea = skills.filter((s) => s.category === category)
    const levels = inArea.flatMap((s) => (s.self_level === null ? [] : [s.self_level]))
    const sum = levels.reduce<number>((total, level) => total + level, 0)
    const level = levels.length ? Math.round((sum / levels.length) * 10) / 10 : null
    return { category, skills: inArea.length, rated: levels.length, level }
  }
  const areas = CATEGORIES.map((c) => count(c.value))
  const other = count(null)
  return other.skills ? [...areas, other] : areas
}

/** Years as "8.9 years" or "1 year", to one decimal; a dash when unknown. */
export function yearsText(years: number | null): string {
  if (years === null) return '–'
  const rounded = Math.round(years * 10) / 10
  return `${rounded} year${rounded === 1 ? '' : 's'}`
}
