import { useState } from 'react'

import { api } from '@/lib/api'
import type { SkillLevel } from '@/lib/types'

/** One level the candidate changed on a page and hasn't saved yet. */
export interface LevelChange {
  skill: string
  from: SkillLevel | null
  to: SkillLevel | null
}

export interface LevelEdits {
  /** The changes not saved yet, in the order they were first made. */
  changes: LevelChange[]
  /** The level to show for a skill: the changed one, or the saved one. */
  level: (skill: string, saved: SkillLevel | null) => SkillLevel | null
  /** Change a skill's level; changing it back to the saved level drops the change. */
  set: (skill: string, saved: SkillLevel | null, level: SkillLevel | null) => void
  discard: () => void
}

/**
 * The candidate's own levels changed on a page, kept until they confirm them all at
 * once, so one stray click can't change what employers see.
 */
export function useLevelEdits(): LevelEdits {
  const [changes, setChanges] = useState<LevelChange[]>([])
  return {
    changes,
    level: (skill, saved) => {
      const c = changes.find((x) => x.skill === skill)
      return c ? c.to : saved
    },
    set: (skill, saved, level) =>
      setChanges((all) => {
        const from = all.find((x) => x.skill === skill)?.from ?? saved
        const rest = all.filter((x) => x.skill !== skill)
        if (level === from) return rest
        const i = all.findIndex((x) => x.skill === skill)
        const next = { skill, from, to: level }
        return i < 0 ? [...all, next] : all.map((x) => (x.skill === skill ? next : x))
      }),
    discard: () => setChanges([]),
  }
}

/** What leaving a page loses: "1 changed level", "3 changed levels". */
export function changedLevels(n: number): string {
  return n === 1 ? '1 changed level' : `${n} changed levels`
}

/**
 * Save the candidate's changed levels through the review, as the Review page would:
 * the rest of the review is sent back as it is, so approval and everything else stay.
 */
export async function saveLevels(candidate: string, changes: LevelChange[]): Promise<void> {
  const form = await api.review(candidate)
  const names = new Set(form.skills.map((s) => s.name))
  const missing = changes.filter((c) => !names.has(c.skill)).map((c) => c.skill)
  if (missing.length) throw new Error(`Not in your profile any more: ${missing.join(', ')}. Reload the page.`)
  const to = new Map(changes.map((c) => [c.skill, c.to]))
  await api.saveReview(candidate, {
    ...form,
    skills: form.skills.map((s) => (to.has(s.name) ? { ...s, level: to.get(s.name) ?? null } : s)),
  })
}
