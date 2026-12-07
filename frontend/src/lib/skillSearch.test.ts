import { closeSkills, matchSkills } from '@/lib/skillSearch'

const SKILLS = ['sql', 'python', 'pytorch', 'time series forecasting', 'demand forecasting', 'graphql']

describe('matchSkills', () => {
  it('puts skills that start with the text first, then words, then anywhere', () => {
    expect(matchSkills(SKILLS, 'py')).toEqual(['python', 'pytorch'])
    expect(matchSkills(SKILLS, 'FORE')).toEqual(['demand forecasting', 'time series forecasting'])
    expect(matchSkills(SKILLS, 'ql')).toEqual(['graphql', 'sql'])
    expect(matchSkills(SKILLS, 's')).toEqual(['sql', 'time series forecasting', 'demand forecasting'])
  })

  it('also matches a skill by its other names, ranked like its name', () => {
    const aliases = { pytorch: ['torch'], sql: ['structured query language'] }
    expect(matchSkills(SKILLS, 'torch', aliases)).toEqual(['pytorch'])
    expect(matchSkills(SKILLS, 'struct', aliases)).toEqual(['sql'])
    expect(matchSkills(SKILLS, 'torch')).toEqual(['pytorch'])
    expect(matchSkills(SKILLS, 'struct')).toEqual([])
  })

  it('shows nothing before anything is typed, and at most eight', () => {
    expect(matchSkills(SKILLS, '  ')).toEqual([])
    const many = Array.from({ length: 20 }, (_, i) => `skill ${i}`)
    expect(matchSkills(many, 'skill')).toHaveLength(8)
  })
})

describe('closeSkills', () => {
  it('ignores spaces and punctuation, whatever the length', () => {
    expect(closeSkills(SKILLS, 'Py-torch')).toEqual(['pytorch'])
    expect(closeSkills(SKILLS, 'S.Q.L')).toEqual(['sql'])
  })

  it('allows a swapped, missing, extra or wrong letter', () => {
    for (const typo of ['pytroch', 'pytrch', 'pytorrch', 'pytorcj']) {
      expect(closeSkills(SKILLS, typo)).toEqual(['pytorch'])
    }
  })

  it('allows more typos in longer names, and none in very short ones', () => {
    expect(closeSkills(SKILLS, 'pytrcj')).toEqual([])
    expect(closeSkills(SKILLS, 'demnad forcasting')).toEqual(['demand forecasting'])
    expect(closeSkills(SKILLS, 'sqk')).toEqual([])
    expect(closeSkills(SKILLS, 'cobol')).toEqual([])
    expect(closeSkills(SKILLS, ' - ')).toEqual([])
  })

  it('also compares other names, and puts the closest three first', () => {
    expect(closeSkills(SKILLS, 'trochh', { pytorch: ['torch'] })).toEqual([])
    expect(closeSkills(SKILLS, 'torhc', { pytorch: ['torch'] })).toEqual(['pytorch'])
    expect(closeSkills(['spark', 'spare', 'spank', 'sparks', 'spar k'], 'spark')).toEqual(['spar k', 'spark', 'spank'])
  })
})
