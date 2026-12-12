import { describe, expect, it } from 'vitest'

import { ago, closingSoon, lead, rankCheer, stepOf } from '@/v2/listing'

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

describe('closingSoon: only good fits not connected to, within a week', () => {
  const now = new Date('2026-12-12T12:00:00')
  it.each([
    ['2026-12-15', 'strong', false, 3],
    ['2026-12-12', 'good', false, 0],
    ['2026-12-19', 'strong', false, 7],
    ['2026-12-20', 'strong', false, null],
    ['2026-12-15', 'partial', false, null],
    ['2026-12-15', 'strong', true, null],
    ['2026-12-10', 'strong', false, null],
    [null, 'strong', false, null],
  ] as const)('closes %s, %s fit, connected %s: %s', (closes, band, connected, days) => {
    expect(closingSoon(closes, band, connected, now)).toBe(days)
  })
})

describe('stepOf', () => {
  it.each([
    [null, 0, false],
    [{ revealed_at: 'x', requested_at: null, answer: null }, 1, false],
    [{ revealed_at: 'x', requested_at: 'y', answer: null }, 2, false],
    [{ revealed_at: 'x', requested_at: 'y', answer: 'applied' }, 3, false],
    [{ revealed_at: 'x', requested_at: 'y', answer: 'declined' }, 2, true],
  ])('%o is step %i', (progress, step, declined) => {
    expect(stepOf(progress)).toEqual({ step, declined })
  })
})
