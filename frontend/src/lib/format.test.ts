import { closing, fileSize, month, NAME_PATTERN, period, splitList, today, typedName } from '@/lib/format'

describe('dates', () => {
  it('shows a month and year', () => {
    expect(month('2022-03-01')).toBe('Mar 2022')
  })

  it('shows only the year for a date known only to the year', () => {
    expect(month('2019-01-01', 'year')).toBe('2019')
  })

  it('shows January for a date known to the month', () => {
    expect(month('2019-01-01')).toBe('Jan 2019')
    expect(month('2019-01-01', 'month')).toBe('Jan 2019')
  })

  it('shows nothing for an unknown date', () => {
    expect(month(null)).toBe('')
  })

  it('says "now" for a period without an end, and nothing when both are unknown', () => {
    expect(period('2020-03-01', null)).toBe('Mar 2020 – now')
    expect(period(null, '2021-06-01')).toBe('? – Jun 2021')
    expect(period(null, null)).toBe('')
  })

  it('writes each end of a period as precisely as it is known', () => {
    expect(period('2017-01-01', '2019-01-01', 'year', 'year')).toBe('2017 – 2019')
    expect(period('2018-01-01', '2019-07-01', 'month', 'month')).toBe('Jan 2018 – Jul 2019')
    expect(period('2019-08-01', '2021-01-01', 'month', 'year')).toBe('Aug 2019 – 2021')
  })

  it('says when a job closes: in days for two weeks, then the date', () => {
    const now = '2026-11-29'
    expect(closing('2026-11-28', now)).toBe('Closed 28 Nov 2026')
    expect(closing('2026-11-29', now)).toBe('Closes today')
    expect(closing('2026-11-30', now)).toBe('Closes tomorrow')
    expect(closing('2026-12-13', now)).toBe('Closes in 14 days')
    expect(closing('2026-12-14', now)).toBe('Closes 14 Dec 2026')
  })

  it("gives today's date in local time", () => {
    expect(today(new Date(2026, 0, 5, 23, 30))).toBe('2026-01-05')
  })
})

describe('typed text', () => {
  it('splits a comma-separated list and drops empty items', () => {
    expect(splitList(' Copenhagen, Aarhus ,, ')).toEqual(['Copenhagen', 'Aarhus'])
  })

  it('makes a typed name into one the API accepts', () => {
    expect(typedName('Jane Doe!')).toBe('jane-doe')
    expect(NAME_PATTERN.test(typedName('Jane Doe!'))).toBe(true)
    expect(NAME_PATTERN.test('-jane')).toBe(false)
    expect(typedName('x'.repeat(80))).toHaveLength(64)
  })

  it('shows file sizes in bytes, KB and MB', () => {
    expect(fileSize(512)).toBe('512 B')
    expect(fileSize(2048)).toBe('2 KB')
    expect(fileSize(3 * 1024 * 1024)).toBe('3.0 MB')
  })
})
