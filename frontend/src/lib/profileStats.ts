// Simple counts of a candidate's own profile, for the statistics on the profile page.
// They count what the candidate entered and approved, never the assessment.

import { CATEGORIES } from '@/lib/format'
import type { CandidateSkill, SkillCategory } from '@/lib/types'

export interface AreaCount {
  /** The skill category; null for skills without one ("Other"). */
  category: SkillCategory | null
  /** Skills listed in the area. */
  skills: number
  /** Of those, the skills the candidate gave a level. */
  rated: number
}

/**
 * How many skills the candidate lists in each area, in the categories' order.
 * Every category is there, even with no skills, so the chart keeps the same axes
 * from one profile to the next; "Other" only when a skill has no category.
 *
 * @param skills - The profile's skills.
 */
export function skillsByArea(skills: CandidateSkill[]): AreaCount[] {
  const count = (category: SkillCategory | null): AreaCount => {
    const inArea = skills.filter((s) => s.category === category)
    return { category, skills: inArea.length, rated: inArea.filter((s) => s.self_level !== null).length }
  }
  const areas = CATEGORIES.map((c) => count(c.value))
  const other = count(null)
  return other.skills ? [...areas, other] : areas
}

/**
 * A chart scale for counts up to `max`: at most four rings, a whole number apart,
 * the outer ring at or just above `max`.
 *
 * @param max - The largest count; 0 or less gives one ring at 1.
 * @returns The value of the outer ring and the step between rings.
 */
export function countScale(max: number): { top: number; step: number } {
  if (max <= 0) return { top: 1, step: 1 }
  const step = Math.ceil(max / 4)
  return { top: step * Math.ceil(max / step), step }
}

/** Years as "8.9 years" or "1 year", to one decimal; a dash when unknown. */
export function yearsText(years: number | null): string {
  if (years === null) return '–'
  const rounded = Math.round(years * 10) / 10
  return `${rounded} year${rounded === 1 ? '' : 's'}`
}
