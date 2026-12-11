import { describe, expect, it } from 'vitest'

import { ago, lead, rankCheer } from '@/v2/listing'

describe('rankCheer: a good place, never a number', () => {
  it.each([
    [1, 2, "You're the top candidate"],
    [1, 500, "You're the top candidate"],
    [3, 6, "You're in the top 3"],
    [2, 30, "You're in the top 3"],
    [5, 120, "You're in the top 5 %"],
    [12, 120, "You're in the top 10 %"],
    [8, 40, "You're in the top 10"],
  ])('rank %i of %i: %s', (rank, of, cheer) => {
    expect(rankCheer(rank, of)).toBe(cheer)
  })

  it.each([
    [1, 1],
    [3, 5],
    [7, 9],
    [10, 20],
    [11, 40],
    [20, 120],
  ])('says nothing for rank %i of %i', (rank, of) => {
    expect(rankCheer(rank, of)).toBeNull()
  })
})

describe('lead', () => {
  it("skips the heading and the company's bold line", () => {
    expect(lead('# Data Engineer\n\n**Kornmod** · Aarhus\n\nKornmod bakes *bread*.\n\n## More')).toBe('Kornmod bakes bread.')
  })
})

describe('ago', () => {
  const now = new Date('2026-12-12T12:00:00')
  it.each([
    ['2026-12-12T11:59:40', 'Just now'],
    ['2026-12-12T11:30:00', '30 min ago'],
    ['2026-12-12T09:00:00', '3 h ago'],
    ['2026-12-11T10:00:00', 'Yesterday'],
    ['2026-12-08T12:00:00', '4 days ago'],
    ['2026-11-27T12:00:00', '27 Nov'],
  ])('%s is %s', (iso, said) => {
    expect(ago(iso, now)).toBe(said)
  })
})
