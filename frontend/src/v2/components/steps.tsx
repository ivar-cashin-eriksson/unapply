import { ArrowLeft, LoaderCircle } from 'lucide-react'
import type { ReactNode } from 'react'
import { Link } from 'react-router'

import { Button } from '@/components/ui/button'

/** Pieces every step of the setup shares. */

export function StepTitle({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="space-y-1">
      <h1 className="text-3xl font-semibold tracking-tight">{title}</h1>
      <p className="text-muted-foreground">{children}</p>
    </div>
  )
}

/**
 * The bar at the bottom of every step, across the whole window: back, what is left
 * to do (`status`), an error if the last action failed, and the way on. The setup
 * leaves room for it under the page.
 */
export function StepFooter({ back, status, error, children }: { back: string; status?: ReactNode; error?: string; children: ReactNode }) {
  return (
    <div className="fixed inset-x-0 bottom-0 z-20 border-t bg-card/95 backdrop-blur">
      <div className="mx-auto max-w-3xl space-y-2 px-6 py-3">
        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}
        <div className="flex items-center gap-3">
          <Button asChild variant="ghost" size="sm">
            <Link to={back}>
              <ArrowLeft aria-hidden /> Back
            </Link>
          </Button>
          <span className="flex-1 text-sm text-muted-foreground">{status}</span>
          <div className="flex gap-2">{children}</div>
        </div>
      </div>
    </div>
  )
}

/** A button that shows it is working while `busy`. */
export function ActionButton({
  busy,
  busyLabel,
  children,
  ...props
}: { busy: boolean; busyLabel: string } & React.ComponentProps<typeof Button>) {
  return (
    <Button size="lg" disabled={busy} {...props}>
      {busy ? (
        <>
          <LoaderCircle className="animate-spin" aria-hidden /> {busyLabel}
        </>
      ) : (
        children
      )}
    </Button>
  )
}

export function LoadingStep({ label = 'Loading' }: { label?: string }) {
  return (
    <div className="flex items-center gap-2 py-10 text-muted-foreground" role="status">
      <LoaderCircle className="size-5 animate-spin" aria-hidden /> {label}
    </div>
  )
}
