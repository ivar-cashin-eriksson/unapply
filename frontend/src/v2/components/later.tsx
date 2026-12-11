import { Sparkles } from 'lucide-react'
import type { ReactNode } from 'react'

import { cn } from '@/lib/utils'

/** Marks a feature that is only a placeholder for now. */
export function LaterBadge({ className }: { className?: string }) {
  return (
    <span
      className={cn(
        'inline-flex h-5 items-center gap-1 rounded-full border border-dashed px-2 text-xs font-medium text-muted-foreground',
        className,
      )}
    >
      <Sparkles className="size-3" aria-hidden />
      Later
    </span>
  )
}

/**
 * A placeholder for a feature we plan but haven't built: shows what it will be,
 * so the page's layout is complete without pretending it works.
 */
export function LaterPanel({ title, children, className }: { title: string; children?: ReactNode; className?: string }) {
  return (
    <div className={cn('rounded-xl border border-dashed bg-muted/40 p-5', className)}>
      <div className="flex items-center justify-between gap-2">
        <div className="font-medium">{title}</div>
        <LaterBadge />
      </div>
      {children && <div className="mt-2 text-sm text-muted-foreground">{children}</div>}
    </div>
  )
}

/**
 * Marks what only the demo has: a note about the demo, or a control that fakes
 * something. It is deliberately off-theme (amber stripes, a dashed border) so nobody
 * takes it for part of the product; the one place hard-coded colours are allowed.
 */
export function DemoBanner({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    <div
      role="note"
      aria-label="Demo only"
      className="flex flex-wrap items-center gap-2.5 rounded-xl border-[1.5px] border-dashed border-[#D69A1E] bg-[repeating-linear-gradient(135deg,rgba(245,184,61,.16)_0_12px,rgba(245,184,61,.07)_12px_24px)] px-3.5 py-2.5 text-foreground"
    >
      <span className="rounded-md bg-[#F5B83D] px-1.5 py-1 font-mono text-[11px] leading-none font-bold tracking-wider text-[#3A2A00]">
        DEMO ONLY
      </span>
      <span className="min-w-48 flex-1 text-[13px]">{children}</span>
      {action}
    </div>
  )
}

/** The amber button that goes in the demo banner. */
export function DemoButton({ children, ...props }: React.ComponentProps<'button'>) {
  return (
    <button
      type="button"
      className="h-9 rounded-[9px] bg-[#F5B83D] px-3.5 text-sm font-semibold text-[#3A2A00] outline-none hover:bg-[#EAAA2A] focus-visible:ring-3 focus-visible:ring-[#D69A1E]/50 disabled:opacity-60"
      {...props}
    >
      {children}
    </button>
  )
}
