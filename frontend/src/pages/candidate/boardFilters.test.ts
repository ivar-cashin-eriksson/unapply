import {
  activeFilters,
  boardSort,
  filterLabel,
  filterQuery,
  viewParams,
  withFilter,
  withoutFilter,
  withSort,
} from '@/pages/candidate/boardFilters'

describe('the board filters in the address', () => {
  it('lists the active filters in chip order, every skill on its own', () => {
    const params = new URLSearchParams('skill=sql&seniority=junior&fit=strong&skill=python&q=ignored')
    expect(activeFilters(params)).toEqual([
      { key: 'fit', value: 'strong' },
      { key: 'seniority', value: 'junior' },
      { key: 'skill', value: 'sql' },
      { key: 'skill', value: 'python' },
    ])
  })

  it('adds skills alongside each other and replaces any other filter', () => {
    let params = withFilter(new URLSearchParams(), 'skill', 'python')
    params = withFilter(params, 'skill', 'sql')
    params = withFilter(params, 'skill', 'python')
    params = withFilter(params, 'seniority', 'junior')
    params = withFilter(params, 'seniority', 'senior')
    expect(params.toString()).toBe('skill=python&skill=sql&seniority=senior')
    expect(withoutFilter(params, 'skill', 'python').toString()).toBe('skill=sql&seniority=senior')
    expect(withFilter(params, 'seniority', '').toString()).toBe('skill=python&skill=sql')
  })

  it('makes the API query, dropping what it cannot use', () => {
    expect(
      filterQuery(new URLSearchParams('location=Aarhus&work_permit=EU&min_vacancies=2&skill=sql&skill=dbt')),
    ).toEqual({
      location: 'Aarhus',
      work_mode: undefined,
      seniority: undefined,
      work_permit: 'EU',
      min_vacancies: 2,
      skill: ['sql', 'dbt'],
    })
    expect(filterQuery(new URLSearchParams('min_vacancies=lots')).min_vacancies).toBeUndefined()
    expect(filterQuery(new URLSearchParams('min_vacancies=0')).min_vacancies).toBeUndefined()
    expect(filterQuery(new URLSearchParams()).skill).toBeUndefined()
  })

  it('names each chip', () => {
    expect(filterLabel({ key: 'fit', value: 'not_met' })).toBe('Fit: Requirements not met')
    expect(filterLabel({ key: 'work_mode', value: 'remote' })).toBe('Work mode: Remote')
    expect(filterLabel({ key: 'seniority', value: 'mid' })).toBe('Seniority: Mid-level')
    expect(filterLabel({ key: 'work_permit', value: 'EU' })).toBe('Work permit: EU')
    expect(filterLabel({ key: 'min_vacancies', value: '2' })).toBe('At least 2 vacancies')
    expect(filterLabel({ key: 'min_vacancies', value: '1' })).toBe('At least 1 vacancy')
    expect(filterLabel({ key: 'skill', value: 'python' })).toBe('Skill: python')
  })
})

describe("the board's sort in the address", () => {
  it('reads newest first unless the address says otherwise', () => {
    expect(boardSort(new URLSearchParams())).toEqual({ sort: 'newest', reverse: false })
    expect(boardSort(new URLSearchParams('sort=foo&reverse=yes'))).toEqual({ sort: 'newest', reverse: false })
    expect(boardSort(new URLSearchParams('sort=closing&reverse=1'))).toEqual({ sort: 'closing', reverse: true })
  })

  it('keeps the filters, and leaves the defaults out', () => {
    const sorted = withSort(new URLSearchParams('skill=sql'), 'closing', true)
    expect(sorted.toString()).toBe('skill=sql&sort=closing&reverse=1')
    expect(withSort(sorted, 'newest', false).toString()).toBe('skill=sql')
  })

  it('is all that stays when the filters are cleared, and is not a filter', () => {
    const params = new URLSearchParams('skill=sql&sort=fit&seniority=junior&reverse=1')
    expect(viewParams(params).toString()).toBe('sort=fit&reverse=1')
    expect(viewParams(new URLSearchParams('skill=sql')).toString()).toBe('')
    expect(viewParams(new URLSearchParams('skill=sql&closed=1')).toString()).toBe('closed=1')
    expect(activeFilters(params).map((f) => f.key)).toEqual(['seniority', 'skill'])
  })
})
