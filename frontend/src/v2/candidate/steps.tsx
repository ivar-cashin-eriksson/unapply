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

/** The bar under each step: back, an error if the last action failed, and the way on. */
export function StepFooter({ back, error, children }: { back: string; error?: string; children: ReactNode }) {
  return (
    <div className="space-y-3 border-t pt-6">
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      <div className="flex items-center justify-between">
        <Button asChild variant="ghost">
          <Link to={back}>
            <ArrowLeft aria-hidden /> Back
          </Link>
        </Button>
        <div className="flex gap-2">{children}</div>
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
