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
