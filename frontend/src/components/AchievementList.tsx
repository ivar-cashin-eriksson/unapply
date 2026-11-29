import { ACHIEVEMENT_KINDS } from '@/lib/achievementKind'
import { month } from '@/lib/format'
import type { AchievementKind, DatePrecision } from '@/lib/types'
import { cn } from '@/lib/utils'

/** What the list needs of an award or certification: the candidate's or the employer's view. */
export interface ShownAchievement {
  kind: AchievementKind
  name: string
  issuer: string
  received: string | null
  received_precision: DatePrecision
  description: string
}

/** Awards and certifications, each with its kind, issuer and date, newest first. */
export function AchievementList({ achievements }: { achievements: ShownAchievement[] }) {
  // Undated entries last; the sort is stable, so they keep their order.
  const sorted = [...achievements].sort((a, b) => (b.received ?? '').localeCompare(a.received ?? ''))
  return (
    <ul className="space-y-3">
      {sorted.map((a, i) => {
        const look = ACHIEVEMENT_KINDS[a.kind]
        const Icon = look.icon
        const when = month(a.received, a.received_precision)
        return (
          <li key={i} className="text-sm" data-kind={a.kind}>
            <span className={cn('mr-1.5 inline-flex items-center gap-1 text-xs font-medium', look.text)}>
              <Icon className="size-3.5" aria-hidden />
              {look.label}
            </span>
            <span className="font-medium">{a.name}</span>
            {(a.issuer || when) && (
              <span className="text-muted-foreground"> · {[a.issuer, when].filter(Boolean).join(' · ')}</span>
            )}
            {a.description && <p className="mt-0.5 text-muted-foreground">{a.description}</p>}
          </li>
        )
      })}
    </ul>
  )
}
