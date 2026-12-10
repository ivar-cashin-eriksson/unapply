import { Award, BadgeCheck, type LucideIcon } from 'lucide-react'

import type { AchievementKind } from '@/lib/types'

/**
 * How each kind of achievement looks: its name, icon and colours. The name is
 * always written next to the colour, so the colour is never the only cue.
 *
 * Classes are written out in full so Tailwind finds them.
 */
export const ACHIEVEMENT_KINDS: Record<
  AchievementKind,
  { label: string; plural: string; icon: LucideIcon; text: string; border: string }
> = {
  award: {
    label: 'Award',
    plural: 'Awards',
    icon: Award,
    text: 'text-amber-700 dark:text-amber-400',
    border: 'border-l-amber-500',
  },
  certification: {
    label: 'Certification',
    plural: 'Certifications',
    icon: BadgeCheck,
    text: 'text-cyan-700 dark:text-cyan-400',
    border: 'border-l-cyan-500',
  },
}

/** The kinds in the order they are shown: awards, then certifications. */
export const ACHIEVEMENT_ORDER: AchievementKind[] = ['award', 'certification']
