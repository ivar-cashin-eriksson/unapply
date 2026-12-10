import { Briefcase, Check, Eye, Link2, Mail, PartyPopper, X } from 'lucide-react'

import { Badge } from '@/components/ui/badge'
import type { Stage } from '@/lib/types'

/** What a candidate's stage on a job is called, and its badge's icon. */
const STAGES: Record<Stage, { label: string; icon: typeof Link2 }> = {
  connected: { label: 'Connected', icon: Link2 },
  revealed: { label: 'Revealed', icon: Eye },
  requested: { label: 'Asked to apply', icon: Mail },
  applied: { label: 'Applied', icon: Check },
  declined: { label: 'Declined', icon: X },
}

/**
 * How far the candidate got on a job, as a badge. Once the position is filled it says
 * only whether they were hired, so everyone else looks the same.
 */
export function StageBadge({ stage, filled, hired }: { stage: Stage; filled?: boolean; hired?: boolean }) {
  if (filled) {
    const Icon = hired ? PartyPopper : Briefcase
    return (
      <Badge variant={hired ? 'default' : 'secondary'}>
        <Icon aria-hidden /> {hired ? 'Hired' : 'Filled'}
      </Badge>
    )
  }
  const { label, icon: Icon } = STAGES[stage]
  return (
    <Badge variant={stage === 'declined' ? 'outline' : 'default'}>
      <Icon aria-hidden /> {label}
    </Badge>
  )
}
