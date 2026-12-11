import { X, type LucideIcon } from 'lucide-react'
import { useState, type KeyboardEvent } from 'react'

import { cn } from '@/lib/utils'
import type { Tone } from '@/v2/components/kinds'
import { KindTile } from '@/v2/components/review'

/**
 * Tiles to choose any number of, such as the work modes a candidate accepts. Looks
 * like KindPicker, which chooses one.
 */
export function ToggleTiles<K extends string>({
  options,
  value,
  onChange,
  label,
}: {
  options: { value: K; label: string; icon: LucideIcon; tone: Tone; hint?: string }[]
  value: K[]
  onChange: (value: K[]) => void
  label: string
}) {
  const toggle = (k: K) => onChange(value.includes(k) ? value.filter((v) => v !== k) : options.map((o) => o.value).filter((v) => v === k || value.includes(v)))
  return (
    <div role="group" aria-label={label} className="flex flex-wrap gap-1.5">
      {options.map((o) => (
        <label
          key={o.value}
          className={cn(
            'inline-flex cursor-pointer items-center gap-2 rounded-[10px] border bg-card py-1.5 pr-3 pl-1.5 text-[13.5px] font-medium has-[:focus-visible]:ring-3 has-[:focus-visible]:ring-ring/50',
            value.includes(o.value) && 'border-ring bg-accent/40',
          )}
        >
          <input type="checkbox" checked={value.includes(o.value)} onChange={() => toggle(o.value)} className="sr-only" />
          <KindTile icon={o.icon} tone={o.tone} small />
          <span>
            {o.label}
            {o.hint && <span className="block text-xs font-normal text-muted-foreground">{o.hint}</span>}
          </span>
        </label>
      ))}
    </div>
  )
}

/**
 * A list of short texts as chips, such as cities: type one and press Enter (or a
 * comma, unless `sentences`) to add it; × or Backspace in the empty box removes one.
 * What is typed but not added yet is added when the box loses focus.
 */
export function ChipInput({
  value,
  onChange,
  label,
  placeholder,
  sentences = false,
  transform = (s) => s,
}: {
  value: string[]
  onChange: (value: string[]) => void
  label: string
  placeholder?: string
  /** Items may contain commas: only Enter adds one. */
  sentences?: boolean
  transform?: (typed: string) => string
}) {
  const [typed, setTyped] = useState('')
  const add = () => {
    const item = transform(typed.trim())
    if (item && !value.some((v) => v.toLowerCase() === item.toLowerCase())) onChange([...value, item])
    setTyped('')
  }
  const key = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter' || (!sentences && e.key === ',')) {
      e.preventDefault()
      add()
    } else if (e.key === 'Backspace' && !typed && value.length > 0) {
      onChange(value.slice(0, -1))
    }
  }
  return (
    <div className="flex min-h-9 flex-wrap items-center gap-1.5 rounded-lg border bg-card px-1.5 py-1 focus-within:border-ring focus-within:ring-3 focus-within:ring-ring/50">
      <ul className="contents" aria-label={`${label}: added`}>
        {value.map((v) => (
          <li key={v} className="inline-flex max-w-full items-center gap-1 rounded-full bg-muted py-0.5 pr-0.5 pl-2.5 text-[13px]">
            <span className="truncate">{v}</span>
            <button
              type="button"
              onClick={() => onChange(value.filter((x) => x !== v))}
              aria-label={`Remove ${v}`}
              className="grid size-5 place-items-center rounded-full text-muted-foreground outline-none hover:bg-background hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/50"
            >
              <X className="size-3" aria-hidden />
            </button>
          </li>
        ))}
      </ul>
      <input
        aria-label={label}
        value={typed}
        onChange={(e) => setTyped(e.target.value)}
        onKeyDown={key}
        onBlur={add}
        placeholder={value.length === 0 ? placeholder : 'Add another'}
        className="h-7 min-w-32 flex-1 bg-transparent px-1.5 text-sm outline-none placeholder:text-muted-foreground"
      />
    </div>
  )
}
