import { PERSONAL_KINDS, PERSONAL_ORDER } from '@/lib/personalKind'
import type { PersonalKind } from '@/lib/types'

/** What the list needs of a personal note: the candidate's or the employer's view. */
export interface ShownPersonalNote {
  kind: PersonalKind
  text: string
}

/** The candidate's notes about themselves as a person, grouped by kind, in their own words. */
export function PersonalNoteList({ notes }: { notes: ShownPersonalNote[] }) {
  return (
    <dl className="space-y-3 text-sm">
      {PERSONAL_ORDER.filter((k) => notes.some((n) => n.kind === k)).map((k) => {
        const look = PERSONAL_KINDS[k]
        const Icon = look.icon
        return (
          <div key={k} data-kind={k}>
            <dt className="inline-flex items-center gap-1 text-xs font-medium text-muted-foreground">
              <Icon className="size-3.5" aria-hidden />
              {look.label}
            </dt>
            {notes
              .filter((n) => n.kind === k)
              .map((n, i) => (
                <dd key={i} className="mt-0.5 whitespace-pre-line">
                  {n.text}
                </dd>
              ))}
          </div>
        )
      })}
    </dl>
  )
}
