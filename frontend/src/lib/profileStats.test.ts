import { countScale, skillsByArea, yearsText } from '@/lib/profileStats'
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
    expect(areas.at(-1)).toEqual({ category: null, skills: 1, rated: 1 })
  })

  it('picks at most four whole-number rings that reach the largest count', () => {
    expect(countScale(0)).toEqual({ top: 1, step: 1 })
    expect(countScale(3)).toEqual({ top: 3, step: 1 })
    expect(countScale(4)).toEqual({ top: 4, step: 1 })
    expect(countScale(9)).toEqual({ top: 9, step: 3 })
    expect(countScale(10)).toEqual({ top: 12, step: 3 })
    expect(countScale(13)).toEqual({ top: 16, step: 4 })
  })

  it('writes years to one decimal', () => {
    expect(yearsText(107 / 12)).toBe('8.9 years')
    expect(yearsText(1)).toBe('1 year')
    expect(yearsText(0)).toBe('0 years')
    expect(yearsText(null)).toBe('–')
  })
})
