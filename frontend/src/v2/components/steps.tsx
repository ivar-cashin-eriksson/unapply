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

/**
 * The bar under a page's editable parts once something changed: what saving does,
 * an error if saving failed, undo and save. It sticks to the bottom of the window
 * (above the phone's bottom nav) while the page scrolls.
 */
export function SaveBar({
  status,
  error,
  busy,
  onUndo,
  onSave,
  saveLabel = 'Save changes',
  disabled,
}: {
  status?: ReactNode
  error?: string
  busy: boolean
  /** Shown when there is something to undo. */
  onUndo?: () => void
  onSave: () => void
  saveLabel?: string
  disabled?: boolean
}) {
  return (
    <div className="sticky bottom-4 z-30 flex flex-wrap items-center justify-end gap-3 rounded-xl border bg-background/95 px-4 py-3 shadow-sm backdrop-blur max-sm:bottom-20">
      <p className={error ? 'mr-auto text-sm text-destructive' : 'mr-auto text-sm text-muted-foreground'} role={error ? 'alert' : undefined}>
        {error ?? status}
      </p>
      {onUndo && (
        <Button variant="outline" size="lg" onClick={onUndo} disabled={busy}>
          Undo changes
        </Button>
      )}
      <ActionButton onClick={onSave} busy={busy} busyLabel="Saving" disabled={disabled}>
        {saveLabel}
      </ActionButton>
    </div>
  )
}
