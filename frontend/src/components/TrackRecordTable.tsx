import { Check, Minus } from 'lucide-react'

import { CandidateAvatar } from '@/components/CandidateAvatar'
import { SkillName } from '@/components/CategoryColour'
import { Badge } from '@/components/ui/badge'
import { heldFor, trackRecordRows } from '@/lib/trackRecord'
import type { Criterion, Shortlist, ShortlistCandidate } from '@/lib/types'

/**
 * The experience and certification criteria as held or not, beside the spider
 * chart: they have no levels. Names no organisation or certificate holder.
 */
export function TrackRecordTable({
  criteria,
  candidates,
  categories,
}: {
  criteria: Criterion[]
  candidates: ShortlistCandidate[]
  /** The category of each certification the criteria name; one missing is "Other". */
  categories: Shortlist['skill_categories']
}) {
  const rows = trackRecordRows(criteria, candidates)
  if (!rows.length || !candidates.length) return null
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm" aria-label="Track record">
        <thead>
          <tr className="border-b">
            <th scope="col" className="py-2 pr-2 text-left font-medium">
              Track record
            </th>
            {candidates.map((c) => (
              <th key={c.profile_id} scope="col" className="px-1 py-2">
                <span className="flex justify-center" title={c.alias}>
                  <CandidateAvatar avatar={c.avatar} className="size-7" />
                  <span className="sr-only">{c.alias}</span>
                </span>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.id} className="border-b last:border-0">
              <th scope="row" className="space-y-1 py-2 pr-2 text-left font-normal">
                <span className="block">
                  {row.experience ??
                    (row.skill && <SkillName skill={row.skill} category={categories[row.skill] ?? null} />)}
                </span>
                <span className="flex flex-wrap items-center gap-1.5">
                  <Badge variant={row.kind === 'must_have' ? 'default' : 'secondary'}>
                    {row.kind === 'must_have' ? 'Must-have' : 'Nice-to-have'}
                  </Badge>
                  {row.min_years != null && (
                    <span className="text-xs text-muted-foreground">≥ {row.min_years} years</span>
                  )}
                </span>
              </th>
              {candidates.map((c) => {
                const fit = c.track_record?.find((f) => f.criterion_id === row.id)
                return (
                  <td key={c.profile_id} className="px-1 py-2 text-center align-middle">
                    {fit?.held ? (
                      <>
                        <Check className="mx-auto size-4 text-primary" aria-label="Yes" />
                        <span className="block text-xs text-muted-foreground">{heldFor(fit)}</span>
                      </>
                    ) : (
                      <Minus className="mx-auto size-4 text-muted-foreground" aria-label="No" />
                    )}
                  </td>
                )
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
