import { CalendarDays, ChevronLeft, ChevronRight } from 'lucide-react'
import { Popover } from 'radix-ui'
import { useState } from 'react'

import { cn } from '@/lib/utils'

/*
 * A date known as precisely as the candidate knows it: "2021", "2021-03" or
 * "2021-03-14". Typed, or picked from a small calendar that goes from years to
 * months to days, so stopping at any of them is natural.
 */

/** "YYYY", "YYYY-MM" or "YYYY-MM-DD"; the forms the API accepts. */
const DATE_PATTERN = '\\d{4}(-\\d{2}(-\\d{2})?)?'

const MONTHS = Array.from({ length: 12 }, (_, m) => new Date(2000, m, 1).toLocaleString('en-US', { month: 'short' }))
const MONTHS_LONG = Array.from({ length: 12 }, (_, m) => new Date(2000, m, 1).toLocaleString('en-GB', { month: 'long' }))
const WEEKDAYS = ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su']
const pad = (n: number) => String(n).padStart(2, '0')

type View = 'years' | 'months' | 'days'

/** Read a value into its parts; whatever isn't there is undefined. */
function parts(value: string) {
  const m = /^(\d{4})(?:-(\d{2})(?:-(\d{2}))?)?$/.exec(value.trim())
  return m ? { year: Number(m[1]), month: m[2] ? Number(m[2]) : undefined, day: m[3] ? Number(m[3]) : undefined } : {}
}

/**
 * A date field: type the date, or pick it from the calendar. Picking a year sets the
 * year and offers its months; picking a month offers its days. Stop at any level.
 */
export function DateField({
  value,
  onChange,
  label,
  placeholder = 'YYYY',
}: {
  value: string
  onChange: (value: string) => void
  /** Names the field and its calendar button for screen readers. */
  label: string
  placeholder?: string
}) {
  const [open, setOpen] = useState(false)
  const [view, setView] = useState<View>('years')
  const [year, setYear] = useState(() => new Date().getFullYear())
  const [month, setMonth] = useState(1)

  const opened = (next: boolean) => {
    if (next) {
      const now = new Date()
      // Start where the value is: its days, its months, or the years around it.
      const p = parts(value)
      setYear(p.year ?? now.getFullYear())
      setMonth(p.month ?? 1)
      setView(p.month ? 'days' : p.year ? 'months' : 'years')
    }
    setOpen(next)
  }
  const picked = parts(value)
  const decade = year - (year % 12)
  /** Page back (-1) or on (1): twelve years, a year, or a month. */
  const step = (by: -1 | 1) => {
    if (view === 'years') return setYear(year + 12 * by)
    if (view === 'months') return setYear(year + by)
    const next = month + by
    setYear(year + (next < 1 ? -1 : next > 12 ? 1 : 0))
    setMonth(((next + 11) % 12) + 1)
  }

  const cell = (on: boolean) =>
    cn(
      'h-8 rounded-md text-sm tabular-nums outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50',
      on && 'bg-primary text-primary-foreground hover:bg-primary/90',
    )

  return (
    <Popover.Root open={open} onOpenChange={opened}>
      <div className="flex h-8 w-full min-w-0 items-center rounded-lg border border-input bg-card transition-colors focus-within:border-ring focus-within:ring-3 focus-within:ring-ring/50">
        <input
          aria-label={label}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder}
          inputMode="numeric"
          size={10}
          pattern={DATE_PATTERN}
          title="A year, or a year and month (2021-03), or a full date (2021-03-14)"
          className="h-full min-w-0 flex-1 bg-transparent px-2.5 font-mono text-sm text-foreground outline-none placeholder:text-muted-foreground"
        />
        <Popover.Trigger
          aria-label={`Pick the ${label.toLowerCase()} from a calendar`}
          className="mr-1 inline-flex size-6 items-center justify-center rounded-md text-muted-foreground outline-none hover:bg-muted hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50"
        >
          <CalendarDays className="size-4" aria-hidden />
        </Popover.Trigger>
      </div>
      <Popover.Portal>
        <Popover.Content
          align="end"
          sideOffset={6}
          aria-label={`${label}: calendar`}
          className="z-50 w-64 rounded-xl border bg-popover p-2 text-popover-foreground shadow-lg data-open:animate-in data-open:fade-in-0 data-open:zoom-in-95"
        >
          <div className="mb-1.5 flex items-center gap-1">
            <button
              type="button"
              aria-label="Earlier"
              onClick={() => step(-1)}
              className="inline-flex size-7 items-center justify-center rounded-md hover:bg-muted"
            >
              <ChevronLeft className="size-4" aria-hidden />
            </button>
            <button
              type="button"
              disabled={view === 'years'}
              onClick={() => setView(view === 'days' ? 'months' : 'years')}
              className="flex-1 rounded-md py-1 font-heading text-sm font-semibold hover:bg-muted disabled:hover:bg-transparent"
            >
              {view === 'years' ? `${decade} – ${decade + 11}` : view === 'months' ? year : `${MONTHS_LONG[month - 1]} ${year}`}
            </button>
            <button
              type="button"
              aria-label="Later"
              onClick={() => step(1)}
              className="inline-flex size-7 items-center justify-center rounded-md hover:bg-muted"
            >
              <ChevronRight className="size-4" aria-hidden />
            </button>
          </div>

          {view === 'years' && (
            <div className="grid grid-cols-4 gap-1">
              {Array.from({ length: 12 }, (_, i) => decade + i).map((y) => (
                <button
                  key={y}
                  type="button"
                  className={cell(picked.year === y)}
                  onClick={() => {
                    onChange(String(y))
                    setYear(y)
                    setView('months')
                  }}
                >
                  {y}
                </button>
              ))}
            </div>
          )}

          {view === 'months' && (
            <div className="grid grid-cols-4 gap-1">
              {MONTHS.map((name, i) => (
                <button
                  key={name}
                  type="button"
                  aria-label={`${MONTHS_LONG[i]} ${year}`}
                  className={cell(picked.year === year && picked.month === i + 1)}
                  onClick={() => {
                    onChange(`${year}-${pad(i + 1)}`)
                    setMonth(i + 1)
                    setView('days')
                  }}
                >
                  {name}
                </button>
              ))}
            </div>
          )}

          {view === 'days' && (
            <Days
              year={year}
              month={month}
              picked={picked}
              cell={cell}
              onPick={(d) => {
                onChange(`${year}-${pad(month)}-${pad(d)}`)
                setOpen(false)
              }}
            />
          )}

          <div className="mt-2 flex items-center justify-between gap-2 border-t pt-2 text-xs text-muted-foreground">
            <span>Stop at the year or month if that's all you know.</span>
            <button
              type="button"
              onClick={() => {
                onChange('')
                setOpen(false)
              }}
              className="shrink-0 rounded px-1.5 py-1 hover:bg-muted hover:text-foreground"
            >
              Clear
            </button>
          </div>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  )
}

function Days({
  year,
  month,
  picked,
  cell,
  onPick,
}: {
  year: number
  month: number
  picked: { year?: number; month?: number; day?: number }
  cell: (on: boolean) => string
  onPick: (day: number) => void
}) {
  const days = new Date(year, month, 0).getDate()
  // Monday first: how many blanks before the 1st.
  const blanks = (new Date(year, month - 1, 1).getDay() + 6) % 7
  return (
    <div className="grid grid-cols-7 gap-0.5 text-center">
      {WEEKDAYS.map((d) => (
        <span key={d} className="py-1 text-xs text-muted-foreground" aria-hidden>
          {d}
        </span>
      ))}
      {Array.from({ length: blanks }, (_, i) => (
        <span key={`b${i}`} />
      ))}
      {Array.from({ length: days }, (_, i) => i + 1).map((d) => (
        <button
          key={d}
          type="button"
          aria-label={`${d} ${MONTHS_LONG[month - 1]} ${year}`}
          className={cell(picked.year === year && picked.month === month && picked.day === d)}
          onClick={() => onPick(d)}
        >
          {d}
        </button>
      ))}
    </div>
  )
}
