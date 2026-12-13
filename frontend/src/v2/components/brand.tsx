import { Moon, Sun } from 'lucide-react'
import { Link } from 'react-router'

import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { useDarkMode } from '@/v2/useDarkMode'

/**
 * The unapply mark and wordmark. A placeholder until the real logo exists. On the
 * employer side the mark takes the side's accent and the wordmark says so.
 */
export function Logo({ to = '/v2', suffix, side, className }: { to?: string; suffix?: string; side?: 'employer'; className?: string }) {
  const tag = suffix ?? (side === 'employer' ? 'for employers' : undefined)
  return (
    <Link
      to={to}
      className={cn(
        'flex items-center gap-2 rounded-md font-heading text-lg font-semibold tracking-tight outline-none focus-visible:ring-3 focus-visible:ring-ring/50',
        className,
      )}
    >
      <span
        aria-hidden
        className={cn(
          'flex size-7 items-center justify-center rounded-lg text-sm',
          side === 'employer' ? 'bg-ring text-primary-foreground' : 'bg-primary text-primary-foreground',
        )}
      >
        u
      </span>
      unapply
      {tag && <span className="font-sans text-sm font-normal text-muted-foreground max-sm:hidden">{tag}</span>}
    </Link>
  )
}

export function ThemeToggle() {
  const [dark, setDark] = useDarkMode()
  return (
    <Button variant="ghost" size="icon" onClick={() => setDark(!dark)} aria-label={dark ? 'Use light mode' : 'Use dark mode'}>
      {dark ? <Sun aria-hidden /> : <Moon aria-hidden />}
    </Button>
  )
}

/** A company's initials in a coloured square, until companies have logos. */
export function CompanyMark({ name, size = 'md' }: { name: string; size?: 'sm' | 'md' | 'lg' }) {
  const initials = name
    .split(' ')
    .slice(0, 2)
    .map((w) => w[0])
    .join('')
  // The same company always gets the same chart colour.
  const n = ([...name].reduce((a, c) => a + c.charCodeAt(0), 0) % 5) + 1
  return (
    <span
      aria-hidden
      style={{ backgroundColor: `color-mix(in oklab, var(--chart-${n}) 18%, transparent)`, color: `var(--chart-${n})` }}
      className={cn(
        'flex shrink-0 items-center justify-center rounded-lg font-heading font-semibold',
        { sm: 'size-7 text-xs', md: 'size-10 text-sm', lg: 'size-14 text-lg' }[size],
      )}
    >
      {initials}
    </span>
  )
}

/** A person's initials in a circle. */
export function Avatar({ initials, className }: { initials: string; className?: string }) {
  return (
    <span
      aria-hidden
      className={cn(
        'flex size-8 shrink-0 items-center justify-center rounded-full bg-accent text-xs font-semibold text-accent-foreground',
        className,
      )}
    >
      {initials}
    </span>
  )
}
