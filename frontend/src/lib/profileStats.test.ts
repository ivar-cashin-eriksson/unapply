import { skillsByArea, yearsText } from '@/lib/profileStats'
import type { CandidateSkill } from '@/lib/types'

const skill = (name: string, category: CandidateSkill['category'], self_level: CandidateSkill['self_level']) => ({
  name,
  category,
  self_level,
  evidence_ids: [],
})

describe('profile statistics', () => {
  it('counts skills and rated skills in every area, in a fixed order', () => {
    const areas = skillsByArea([
      skill('python', 'technology', 4),
      skill('git', 'technology', null),
      skill('forecasting', 'method', 5),
    ])
    expect(areas.map((a) => [a.category, a.skills, a.rated])).toEqual([
      ['technology', 2, 1],
      ['method', 1, 1],
      ['domain', 0, 0],
      ['soft_skill', 0, 0],
      ['language', 0, 0],
      ['certification', 0, 0],
    ])
  })

  it('adds "Other" only when a skill has no category', () => {
    expect(skillsByArea([]).map((a) => a.category)).not.toContain(null)
    const areas = skillsByArea([skill('juggling', null, 2)])
    expect(areas.at(-1)).toEqual({ category: null, skills: 1, rated: 1, level: 2 })
  })

  it('averages the own levels in each area, to one decimal, leaving out unrated skills', () => {
    const areas = skillsByArea([
      skill('python', 'technology', 4),
      skill('git', 'technology', null),
      skill('forecasting', 'method', 4),
      skill('statistics', 'method', 3),
      skill('english', 'language', 4),
      skill('swedish', 'language', 4),
      skill('danish', 'language', 5),
      skill('mentoring', 'soft_skill', null),
    ])
    expect(Object.fromEntries(areas.map((a) => [a.category, a.level]))).toEqual({
      technology: 4,
      method: 3.5,
      domain: null,
      soft_skill: null,
      language: 4.3,
      certification: null,
    })
  })

  it('writes years to one decimal', () => {
    expect(yearsText(107 / 12)).toBe('8.9 years')
    expect(yearsText(1)).toBe('1 year')
    expect(yearsText(0)).toBe('0 years')
    expect(yearsText(null)).toBe('–')
  })
})
