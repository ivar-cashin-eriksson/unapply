import type { LucideIcon } from 'lucide-react'
import type { ReactNode } from 'react'
import { Link } from 'react-router'

import { cn } from '@/lib/utils'

/** The title of a page, with an optional line under it and actions on the right. */
export function PageHeader({
  title,
  description,
  actions,
  eyebrow,
}: {
  title: ReactNode
  description?: ReactNode
  actions?: ReactNode
  eyebrow?: ReactNode
}) {
  return (
    <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
      <div className="min-w-0 space-y-1">
        {eyebrow && <div className="text-sm font-medium text-muted-foreground">{eyebrow}</div>}
        <h1 className="text-3xl font-semibold tracking-tight">{title}</h1>
        {description && <p className="max-w-2xl text-muted-foreground">{description}</p>}
      </div>
      {actions && <div className="flex shrink-0 gap-2">{actions}</div>}
    </div>
  )
}

/** A titled part of a page, with an optional "see all" style link. */
export function Section({
  title,
  description,
  link,
  children,
  className,
}: {
  title: ReactNode
  description?: ReactNode
  link?: { to: string; label: string }
  children: ReactNode
  className?: string
}) {
  return (
    <section className={cn('space-y-3', className)}>
      <div className="flex items-baseline justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold tracking-tight">{title}</h2>
          {description && <p className="text-sm text-muted-foreground">{description}</p>}
        </div>
        {link && (
          <Link to={link.to} className="shrink-0 text-sm font-medium text-accent-foreground hover:underline">
            {link.label}
          </Link>
        )}
      </div>
      {children}
    </section>
  )
}

/** A plain surface: the one card style every page uses. */
export function Panel({
  children,
  className,
  interactive,
  ...props
}: { children: ReactNode; className?: string; interactive?: boolean } & React.ComponentProps<'div'>) {
  return (
    <div
      className={cn(
        'rounded-xl border bg-card p-5 text-card-foreground',
        interactive && 'transition-colors hover:border-ring/60',
        className,
      )}
      {...props}
    >
      {children}
    </div>
  )
}

/** Shown where a list is empty. */
export function EmptyState({ icon: Icon, title, children }: { icon: LucideIcon; title: string; children?: ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-2 rounded-xl border border-dashed px-6 py-10 text-center">
      <Icon className="size-8 text-muted-foreground" aria-hidden />
      <div className="font-medium">{title}</div>
      {children && <div className="max-w-sm text-sm text-muted-foreground">{children}</div>}
    </div>
  )
}

/** A number with a label, for summaries. */
export function StatTile({ label, value, hint }: { label: string; value: ReactNode; hint?: ReactNode }) {
  return (
    <div className="rounded-xl border bg-card p-4">
      <div className="text-sm text-muted-foreground">{label}</div>
      <div className="mt-1 font-heading text-2xl font-semibold tabular-nums">{value}</div>
      {hint && <div className="mt-1 text-xs text-muted-foreground">{hint}</div>}
    </div>
  )
}
