import { ChevronDown, FileText } from 'lucide-react'
import { useState } from 'react'

import { cn } from '@/lib/utils'
import type { Claim, Support } from '@/v2/dummy'
import { StatusPill } from '@/v2/components/review'

/** How well a claim is backed by evidence. Not a judgment of the person. */
export function SupportBadge({ support }: { support: Support }) {
  return <StatusPill status={support} />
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
        {claim.support && <SupportBadge support={claim.support} />}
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
