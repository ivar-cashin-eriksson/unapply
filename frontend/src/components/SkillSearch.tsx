import { Plus, Search } from 'lucide-react'
import { useId, useState, type KeyboardEvent } from 'react'

import { CategoryDot } from '@/components/CategoryColour'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { categoryLabel } from '@/lib/format'
import { closeSkills, matchSkills } from '@/lib/skillSearch'
import type { SkillCategory } from '@/lib/types'
import { cn } from '@/lib/utils'

/**
 * A search field for one skill: type, and pick one of the matching skills that show
 * below it, with the mouse or the arrow keys and Enter. A combobox by the ARIA
 * pattern, so screen readers hear the matches as they change. With `allowNew`, what
 * was typed can also be picked as it is, and when nothing matches it, the closest
 * skills are suggested first.
 *
 * With `value`, the field instead holds that one skill: what is typed is the value as it
 * stands, known or not, and the matches are only suggestions to replace it with. Both
 * typing and picking call `onPick`.
 */
export function SkillSearch({
  label,
  skills,
  categories,
  aliases,
  onPick,
  value,
  allowNew = false,
  unavailable,
  placeholder = 'Type a skill',
}: {
  label: string
  skills: string[]
  /** Skills' categories by name; when given, each match shows its category's colour and name. */
  categories?: Partial<Record<string, SkillCategory>>
  /** Other names by skill, which also find it. */
  aliases?: Partial<Record<string, string[]>>
  onPick: (skill: string) => void
  /** The skill the field holds, empty for none. Not to be combined with `allowNew`. */
  value?: string
  /** Offer what was typed as a last choice, unless it is exactly one of the matches. */
  allowNew?: boolean
  /** Why the typed text can't be added as it is, shown instead of that choice. */
  unavailable?: (text: string) => string | null
  placeholder?: string
}) {
  const id = useId()
  const listId = `${id}-list`
  const holds = value !== undefined
  const [search, setText] = useState('')
  const text = value ?? search
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(0)
  const typed = text.trim()
  const matches = matchSkills(skills, text, aliases)
  const why = typed ? (unavailable?.(typed) ?? null) : null
  const asTyped = allowNew && !why && typed !== '' && !matches.some((s) => s.toLowerCase() === typed.toLowerCase())
  // Only where the text could otherwise be added as it is: a likely typo.
  const guessed = (asTyped || (holds && typed !== '')) && matches.length === 0
  const found = guessed ? closeSkills(skills, typed, aliases) : matches
  const options = [
    ...found.map((skill) => ({ skill, isNew: false })),
    ...(asTyped ? [{ skill: typed, isNew: true }] : []),
  ]
  // A held value that is already the one match leaves nothing to suggest. Without any
  // skills (loading, or failed), a held value is plain text.
  const settled = holds && (skills.length === 0 || (options.length === 1 && options[0].skill === typed))
  const shown = open && typed !== '' && !settled
  const current = Math.min(active, options.length - 1)
  const unmatched = holds ? `Not a known skill: “${typed}” is kept as typed.` : `No skill matches “${typed}”.`
  const note = why ?? (options.length === 0 ? unmatched : null)

  function pick(skill: string) {
    onPick(skill)
    setText('')
    setActive(0)
    if (holds) setOpen(false)
  }

  function onKeyDown(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault()
      setOpen(true)
      if (options.length) {
        const step = e.key === 'ArrowDown' ? 1 : -1
        setActive((current + step + options.length) % options.length)
      }
    } else if (e.key === 'Enter') {
      if (shown && options[current] !== undefined) {
        e.preventDefault()
        pick(options[current].skill)
      }
    } else if (e.key === 'Escape') {
      if (shown) {
        e.preventDefault()
        setOpen(false)
      } else {
        // Only a search is cleared: a held value is not thrown away by a key press.
        setText('')
      }
    }
  }

  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>{label}</Label>
      <div className="relative">
        <Search
          className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground"
          aria-hidden
        />
        <Input
          id={id}
          role="combobox"
          aria-autocomplete="list"
          aria-expanded={shown}
          aria-controls={listId}
          aria-activedescendant={shown && options.length ? `${listId}-${current}` : undefined}
          autoComplete="off"
          value={text}
          placeholder={placeholder}
          className="pl-8"
          onChange={(e) => {
            if (holds) onPick(e.target.value)
            else setText(e.target.value)
            setActive(0)
            setOpen(true)
          }}
          // A held value gets suggestions once it is edited, not on passing through.
          onFocus={() => setOpen(!holds)}
          onBlur={() => setOpen(false)}
          onKeyDown={onKeyDown}
        />
        {/* One popover: the choices, and below them why something can't be chosen. */}
        <div
          hidden={!shown}
          className="absolute z-20 mt-1 w-max max-w-80 min-w-full rounded-lg border bg-popover text-sm text-popover-foreground shadow-md"
        >
          <ul
            id={listId}
            role="listbox"
            aria-label={`Skills matching “${typed}”`}
            hidden={!shown}
            className={cn('max-h-72 overflow-auto p-1', options.length === 0 && 'sr-only')}
          >
            {shown && options.map(({ skill, isNew }, i) => (
              <li
                key={isNew ? 'as-typed' : `skill-${skill}`}
                id={`${listId}-${i}`}
                role="option"
                aria-selected={i === current}
                aria-description={!isNew && categories ? categoryLabel(categories[skill] ?? null) : undefined}
                className={cn(
                  'flex cursor-pointer items-center gap-1.5 rounded-md px-2 py-1.5',
                  i === current && 'bg-accent text-accent-foreground',
                )}
                // Keep the focus in the field, so the next skill can be typed right away.
                onMouseDown={(e) => e.preventDefault()}
                onMouseEnter={() => setActive(i)}
                onClick={() => pick(skill)}
              >
                {!holds && <Plus className="size-3.5 text-muted-foreground" aria-hidden />}
                {isNew ? (
                  `Add “${skill}” as typed`
                ) : (
                  <>
                    {guessed && <span className="text-muted-foreground">Did you mean</span>}
                    {categories && <CategoryDot category={categories[skill] ?? null} />}
                    {skill}
                    {categories && (
                      <span aria-hidden className="ml-auto pl-2 text-xs text-muted-foreground">
                        {categoryLabel(categories[skill] ?? null)}
                      </span>
                    )}
                  </>
                )}
              </li>
            ))}
          </ul>
          {shown && note && (
            <p role="status" className="px-3 py-2 text-muted-foreground">
              {note}
            </p>
          )}
        </div>
      </div>
    </div>
  )
}
