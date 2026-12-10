import { ChevronDown, FileText } from 'lucide-react'
import { useState } from 'react'

import { cn } from '@/lib/utils'
import type { Claim, Support } from '@/v2/dummy'

const SUPPORT: Record<Support, { label: string; className: string }> = {
  strong: { label: 'Well supported', className: 'bg-accent text-accent-foreground' },
  some: { label: 'Some support', className: 'bg-secondary text-secondary-foreground' },
  self: { label: 'Your word only', className: 'border text-muted-foreground' },
}

/** How well a claim is backed by evidence. Not a judgment of the person. */
export function SupportBadge({ support }: { support: Support }) {
  const { label, className } = SUPPORT[support]
  return (
    <span className={cn('inline-flex h-5 shrink-0 items-center rounded-full px-2 text-xs font-medium', className)}>{label}</span>
  )
}

/** A claim in the profile, which opens to show the evidence behind it. */
export function ClaimItem({ claim }: { claim: Claim }) {
  const [open, setOpen] = useState(false)
  const has = claim.evidence.length > 0
  return (
    <li className="rounded-lg border bg-card">
      <button
        type="button"
        onClick={() => setOpen(!open)}
        disabled={!has}
        aria-expanded={has ? open : undefined}
        className="flex w-full items-center gap-3 p-3 text-left text-sm outline-none focus-visible:ring-3 focus-visible:ring-ring/50 disabled:cursor-default"
      >
        <span className="flex-1">{claim.text}</span>
        <SupportBadge support={claim.support} />
        {has && <ChevronDown className={cn('size-4 text-muted-foreground transition-transform', open && 'rotate-180')} aria-hidden />}
      </button>
      {open && (
        <ul className="space-y-2 border-t px-3 py-3">
          {claim.evidence.map((e) => (
            <li key={e.quote} className="flex gap-2 text-sm">
              <FileText className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden />
              <div>
                <span className="text-muted-foreground">{e.source}: </span>
                <span className="italic">"{e.quote}"</span>
              </div>
            </li>
          ))}
        </ul>
      )}
    </li>
  )
}

/**
 * A skill level from 1 to 5: what the candidate says (filled) and what the evidence
 * supports (the outlined mark), side by side.
 */
export function LevelMeter({ self, estimated }: { self: number; estimated?: number }) {
  return (
    <div className="flex items-center gap-1" aria-label={`You say level ${self}${estimated ? `, evidence supports ${estimated}` : ''}`}>
      {[1, 2, 3, 4, 5].map((n) => (
        <span
          key={n}
          className={cn(
            'h-2 w-5 rounded-full',
            n <= self ? 'bg-ring' : 'bg-muted',
            estimated === n && 'outline-2 outline-offset-1 outline-foreground/70',
          )}
        />
      ))}
    </div>
  )
}
