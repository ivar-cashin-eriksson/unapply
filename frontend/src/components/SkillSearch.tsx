import { Plus, Search } from 'lucide-react'
import { useId, useState, type KeyboardEvent } from 'react'

import { CategoryDot } from '@/components/CategoryColour'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { categoryLabel } from '@/lib/format'
import { matchSkills } from '@/lib/skillSearch'
import type { SkillCategory } from '@/lib/types'
import { cn } from '@/lib/utils'

/**
 * A search field for one skill: type, and pick one of the matching skills that show
 * below it, with the mouse or the arrow keys and Enter. A combobox by the ARIA
 * pattern, so screen readers hear the matches as they change.
 */
export function SkillSearch({
  label,
  skills,
  categories,
  onPick,
  placeholder = 'Type a skill',
}: {
  label: string
  skills: string[]
  /** Skills' categories by name; when given, each match shows its category's colour and name. */
  categories?: Partial<Record<string, SkillCategory>>
  onPick: (skill: string) => void
  placeholder?: string
}) {
  const id = useId()
  const listId = `${id}-list`
  const [text, setText] = useState('')
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(0)
  const matches = matchSkills(skills, text)
  const shown = open && text.trim() !== ''
  const current = Math.min(active, matches.length - 1)

  function pick(skill: string) {
    onPick(skill)
    setText('')
    setActive(0)
  }

  function onKeyDown(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault()
      setOpen(true)
      if (matches.length) {
        const step = e.key === 'ArrowDown' ? 1 : -1
        setActive((current + step + matches.length) % matches.length)
      }
    } else if (e.key === 'Enter') {
      if (shown && matches[current] !== undefined) {
        e.preventDefault()
        pick(matches[current])
      }
    } else if (e.key === 'Escape') {
      if (shown) {
        e.preventDefault()
        setOpen(false)
      } else {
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
          aria-activedescendant={shown && matches.length ? `${listId}-${current}` : undefined}
          autoComplete="off"
          value={text}
          placeholder={placeholder}
          className="pl-8"
          onChange={(e) => {
            setText(e.target.value)
            setActive(0)
            setOpen(true)
          }}
          onFocus={() => setOpen(true)}
          onBlur={() => setOpen(false)}
          onKeyDown={onKeyDown}
        />
        <ul
          id={listId}
          role="listbox"
          aria-label={`Skills matching “${text.trim()}”`}
          hidden={!shown}
          className="absolute z-20 mt-1 max-h-72 w-full overflow-auto rounded-lg border bg-popover p-1 text-sm text-popover-foreground shadow-md"
        >
          {matches.map((s, i) => (
            <li
              key={s}
              id={`${listId}-${i}`}
              role="option"
              aria-selected={i === current}
              aria-description={categories && categoryLabel(categories[s] ?? null)}
              className={cn(
                'flex cursor-pointer items-center gap-1.5 rounded-md px-2 py-1.5',
                i === current && 'bg-accent text-accent-foreground',
              )}
              // Keep the focus in the field, so the next skill can be typed right away.
              onMouseDown={(e) => e.preventDefault()}
              onMouseEnter={() => setActive(i)}
              onClick={() => pick(s)}
            >
              <Plus className="size-3.5 text-muted-foreground" aria-hidden />
              {categories && <CategoryDot category={categories[s] ?? null} />}
              {s}
              {categories && (
                <span aria-hidden className="ml-auto pl-2 text-xs text-muted-foreground">
                  {categoryLabel(categories[s] ?? null)}
                </span>
              )}
            </li>
          ))}
        </ul>
        {shown && matches.length === 0 && (
          <p
            role="status"
            className="absolute z-20 mt-1 w-full rounded-lg border bg-popover px-3 py-2 text-sm text-muted-foreground shadow-md"
          >
            No skill matches “{text.trim()}”.
          </p>
        )}
      </div>
    </div>
  )
}
