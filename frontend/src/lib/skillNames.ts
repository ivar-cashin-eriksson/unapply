import type { TaxonomySkill } from '@/lib/types'

/** A skill name as compared: case, hyphens, underscores and extra spaces don't count. */
export const skillKey = (name: string) => name.toLowerCase().replace(/[-_\s]+/g, ' ').trim()

/** Find the known name of a typed skill, through names and synonyms; else the text, trimmed. */
export function skillResolver(known: TaxonomySkill[]): (text: string) => string {
  const canonical = new Map(known.flatMap((k) => [k.name, ...k.synonyms].map((n) => [skillKey(n), k.name])))
  return (text) => canonical.get(skillKey(text)) ?? text.trim()
}
