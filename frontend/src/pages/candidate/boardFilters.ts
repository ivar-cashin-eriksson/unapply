import { FIT_FILTERS, minVacancies, seniorityLabel, workModeLabel } from '@/lib/format'
import type { BoardQuery, BoardSort, FitFilter, Seniority, WorkMode } from '@/lib/types'

/**
 * The job board's search words, filters and sort, kept in the address
 * (`?q=energy&seniority=junior&skill=python&sort=closing&reverse=1`), so a pill on a
 * listing can link to the board filtered by it, and the back button, a reload or a
 * shared link give the same board. A listing's "All jobs" link returns there too.
 *
 * Every filter is something a listing shows candidates; none is from the rubric, and
 * there is no filter by skill level.
 */
export type FilterKey = 'location' | 'work_mode' | 'seniority' | 'fit' | 'work_permit' | 'min_vacancies' | 'skill'

/** Filters in the order their chips show. `skill` may repeat; the others hold one value. */
export const FILTER_KEYS: FilterKey[] = ['fit', 'location', 'work_mode', 'seniority', 'work_permit', 'min_vacancies', 'skill']

/** One active filter. */
export interface ActiveFilter {
  key: FilterKey
  value: string
}

/** The filters in an address's search params, in chip order. */
export function activeFilters(params: URLSearchParams): ActiveFilter[] {
  return FILTER_KEYS.flatMap((key) => {
    const values = key === 'skill' ? params.getAll(key) : [params.get(key) ?? '']
    return values.filter(Boolean).map((value) => ({ key, value }))
  })
}

/** The params with a filter added: a skill joins the others, any other key is replaced. */
export function withFilter(params: URLSearchParams, key: FilterKey, value: string): URLSearchParams {
  const next = new URLSearchParams(params)
  if (key === 'skill') {
    if (!next.getAll(key).includes(value)) next.append(key, value)
  } else if (value) {
    next.set(key, value)
  } else {
    next.delete(key)
  }
  return next
}

/** The params without one filter. */
export function withoutFilter(params: URLSearchParams, key: FilterKey, value: string): URLSearchParams {
  return new URLSearchParams([...params].filter(([k, v]) => !(k === key && v === value)))
}

/** The search words in an address. */
export function searchWords(params: URLSearchParams): string {
  return params.get('q')?.trim() ?? ''
}

/** The params with the search words set; no words stay out of the address. */
export function withSearch(params: URLSearchParams, words: string): URLSearchParams {
  const next = new URLSearchParams(params)
  if (words.trim()) next.set('q', words.trim())
  else next.delete('q')
  return next
}

/** The board's API query for the filters in the address (without the search words). */
export function filterQuery(params: URLSearchParams): BoardQuery {
  const skills = params.getAll('skill').filter(Boolean)
  const vacancies = Number(params.get('min_vacancies'))
  return {
    location: params.get('location') || undefined,
    work_mode: (params.get('work_mode') as WorkMode | null) || undefined,
    seniority: (params.get('seniority') as Seniority | null) || undefined,
    work_permit: params.get('work_permit') || undefined,
    min_vacancies: Number.isInteger(vacancies) && vacancies > 0 ? vacancies : undefined,
    skill: skills.length ? skills : undefined,
  }
}

/** What a filter's chip says, such as "Seniority: Junior" or "At least 2 vacancies". */
export function filterLabel({ key, value }: ActiveFilter): string {
  switch (key) {
    case 'fit':
      return `Fit: ${FIT_FILTERS.find((f) => f.value === (value as FitFilter))?.label ?? value}`
    case 'location':
      return `Location: ${value}`
    case 'work_mode':
      return `Work mode: ${workModeLabel(value as WorkMode)}`
    case 'seniority':
      return `Seniority: ${seniorityLabel(value as Seniority)}`
    case 'work_permit':
      return `Work permit: ${value}`
    case 'min_vacancies':
      return minVacancies(Number(value))
    case 'skill':
      return `Skill: ${value}`
  }
}

const SORT_VALUES: BoardSort[] = ['newest', 'closing', 'fit', 'applicants', 'vacancies']

/** The board's order in an address; newest first, not reversed, unless it says otherwise. */
export function boardSort(params: URLSearchParams): { sort: BoardSort; reverse: boolean } {
  const sort = SORT_VALUES.find((s) => s === params.get('sort')) ?? 'newest'
  return { sort, reverse: params.get('reverse') === '1' }
}

/** The params with the board's order set; the defaults stay out of the address. */
export function withSort(params: URLSearchParams, sort: BoardSort, reverse: boolean): URLSearchParams {
  const next = new URLSearchParams(params)
  if (sort === 'newest') next.delete('sort')
  else next.set('sort', sort)
  if (reverse) next.set('reverse', '1')
  else next.delete('reverse')
  return next
}

/** Only the board's order from the params, which clearing the filters keeps. */
export function sortParams(params: URLSearchParams): URLSearchParams {
  const { sort, reverse } = boardSort(params)
  return withSort(new URLSearchParams(), sort, reverse)
}

/** What a link from the board to a listing remembers, so the listing can lead back. */
export interface FromBoard {
  board: string
}

/**
 * Where a listing's "All jobs" link leads: the board as the candidate left it, or the
 * whole board for a listing opened from elsewhere. `state` is the router's, so unchecked.
 */
export function backToBoard(state: unknown): string {
  const board = (state as Partial<FromBoard> | null)?.board
  return typeof board === 'string' && board.startsWith('?') ? `..${board}` : '..'
}
