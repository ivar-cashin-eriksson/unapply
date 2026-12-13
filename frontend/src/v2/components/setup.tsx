import { Check, Upload } from 'lucide-react'
import type { ComponentType } from 'react'

import { cn } from '@/lib/utils'

/** The steps of a one-time flow, such as creating an account. */
export function Stepper({ steps, current }: { steps: string[]; current: number }) {
  return (
    <ol className="flex flex-wrap items-center gap-x-2 gap-y-2" aria-label="Steps">
      {steps.map((label, i) => {
        const done = i < current
        const here = i === current
        return (
          <li key={label} className="flex items-center gap-2" aria-current={here ? 'step' : undefined}>
            {i > 0 && <span aria-hidden className={cn('h-px w-6', done || here ? 'bg-ring' : 'bg-border')} />}
            <span
              className={cn(
                'flex size-6 items-center justify-center rounded-full text-xs font-semibold',
                done && 'bg-ring text-primary-foreground',
                here && 'bg-primary text-primary-foreground',
                !done && !here && 'bg-muted text-muted-foreground',
              )}
            >
              {done ? <Check className="size-3.5" aria-hidden /> : i + 1}
            </span>
            <span className={cn('text-sm', here ? 'font-medium' : 'text-muted-foreground')}>{label}</span>
          </li>
        )
      })}
    </ol>
  )
}

/** Where to drop files. A placeholder: nothing is uploaded yet. */
export function DropZone({ onAdd, onFiles, hint }: { onAdd?: (name: string) => void; onFiles?: (files: File[]) => void; hint?: string }) {
  return (
    <label className="flex cursor-pointer flex-col items-center gap-2 rounded-xl border-2 border-dashed bg-card px-6 py-10 text-center transition-colors hover:border-ring/60 focus-within:ring-3 focus-within:ring-ring/50">
      <Upload className="size-8 text-muted-foreground" aria-hidden />
      <span className="font-medium">Drop files here, or click to choose</span>
      <span className="text-sm text-muted-foreground">{hint ?? 'CV, cover letters, certificates. PDF or Word.'}</span>
      <input
        type="file"
        multiple
        className="sr-only"
        onChange={(e) => {
          const files = [...(e.target.files ?? [])]
          onFiles?.(files)
          files.forEach((f) => onAdd?.(f.name))
        }}
      />
    </label>
  )
}

/** A source to connect, such as LinkedIn. */
export function SourceTile({
  icon: Icon,
  name,
  description,
  connected,
  onToggle,
}: {
  icon: ComponentType<{ className?: string }>
  name: string
  description: string
  connected: boolean
  onToggle: () => void
}) {
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-pressed={connected}
      className={cn(
        'flex items-center gap-3 rounded-xl border bg-card p-4 text-left outline-none transition-colors hover:border-ring/60 focus-visible:ring-3 focus-visible:ring-ring/50',
        connected && 'border-ring/60 bg-accent/40',
      )}
    >
      <Icon className="size-6 shrink-0" aria-hidden />
      <span className="flex-1">
        <span className="block font-medium">{name}</span>
        <span className="block text-sm text-muted-foreground">{description}</span>
      </span>
      <span className={cn('text-sm font-medium', connected ? 'text-accent-foreground' : 'text-muted-foreground')}>
        {connected ? 'Connected' : 'Connect'}
      </span>
    </button>
  )
}
