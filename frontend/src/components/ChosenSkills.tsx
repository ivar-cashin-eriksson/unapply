import { X } from 'lucide-react'

import { Badge } from '@/components/ui/badge'

/** The skills chosen so far, each with a button to take it away again. */
export function ChosenSkills({
  skills,
  onRemove,
}: {
  skills: string[]
  onRemove: (skill: string) => void
}) {
  if (skills.length === 0) return null
  return (
    <ul className="flex flex-wrap gap-1.5" aria-label="Chosen skills">
      {skills.map((s) => (
        <li key={s}>
          <Badge variant="secondary" className="gap-1">
            {s}
            <button
              type="button"
              aria-label={`Remove ${s}`}
              className="rounded-full hover:text-destructive"
              onClick={() => onRemove(s)}
            >
              <X className="size-3" aria-hidden />
            </button>
          </Badge>
        </li>
      ))}
    </ul>
  )
}
