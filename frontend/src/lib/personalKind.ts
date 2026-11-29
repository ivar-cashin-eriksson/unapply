import { Home, MessageCircle, Smile, Sparkles, type LucideIcon } from 'lucide-react'

import type { PersonalKind } from '@/lib/types'

/**
 * How each kind of personal note is named and drawn. The name is always written
 * next to the icon, so the icon is never the only cue.
 */
export const PERSONAL_KINDS: Record<PersonalKind, { label: string; icon: LucideIcon; placeholder: string }> = {
  trait: { label: 'Personality', icon: Smile, placeholder: 'Curious, and quick to laugh.' },
  interest: { label: 'Interests', icon: Sparkles, placeholder: 'I bake sourdough and go bouldering.' },
  family: { label: 'Family and life', icon: Home, placeholder: 'Two kids and a very loud dog.' },
  other: { label: 'Other', icon: MessageCircle, placeholder: 'Anything else you want employers to know.' },
}

/** The kinds in the order they are shown. */
export const PERSONAL_ORDER: PersonalKind[] = ['trait', 'interest', 'family', 'other']
