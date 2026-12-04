import type { Criterion, ShortlistCandidate, TrackRecordFit } from '@/lib/types'

/** The criteria judged as held or not: experience, and certifications. */
export function trackRecordRows(criteria: Criterion[], candidates: ShortlistCandidate[]): Criterion[] {
  const judged = new Set(candidates.flatMap((c) => (c.track_record ?? []).map((f) => f.criterion_id)))
  return criteria.filter((c) => judged.has(c.id))
}

/** "6 yrs · 2 roles"; empty for a certification, which has neither. */
export function heldFor(fit: TrackRecordFit): string {
  const years = fit.years === null ? null : `${fit.years} ${fit.years === 1 ? 'yr' : 'yrs'}`
  const roles = fit.roles ? `${fit.roles} ${fit.roles === 1 ? 'role' : 'roles'}` : null
  return [years, roles].filter(Boolean).join(' · ')
}
