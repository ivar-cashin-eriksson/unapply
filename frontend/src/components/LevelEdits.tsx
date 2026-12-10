import { useState } from 'react'
import { ArrowRight } from 'lucide-react'
import { toast } from 'sonner'

import { SkillName } from '@/components/CategoryColour'
import { LevelChip, LevelPicker } from '@/components/LevelChips'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '@/components/ui/alert-dialog'
import { Button } from '@/components/ui/button'
import { describeError } from '@/lib/api'
import { type LevelEdits, saveLevels } from '@/lib/levelEdits'
import type { SkillCategory, SkillLevel } from '@/lib/types'

/** A skill's own level on a page that confirms changes: the pill, which can be changed. */
export function EditableLevel({
  edits,
  skill,
  saved,
  label = `Your level in ${skill}`,
}: {
  edits: LevelEdits
  skill: string
  saved: SkillLevel | null
  label?: string
}) {
  const changed = edits.changes.some((c) => c.skill === skill)
  return (
    <LevelPicker
      value={edits.level(skill, saved)}
      label={label}
      none="Not rated"
      changed={changed}
      onChange={(level) => edits.set(skill, saved, level)}
    />
  )
}

/**
 * While levels are changed and not saved: how many, Discard, and Save, which first
 * lists every change and asks to confirm them all at once.
 */
export function PendingLevels({
  edits,
  candidate,
  onSaved,
  categories,
}: {
  edits: LevelEdits
  candidate: string
  /** The category of each of the page's skills that has one. */
  categories: Partial<Record<string, SkillCategory>>
  /** Called once saved, to load the page again. */
  onSaved: () => Promise<void>
}) {
  const [open, setOpen] = useState(false)
  const [saving, setSaving] = useState(false)
  const n = edits.changes.length
  if (!n) return null
  const what = n === 1 ? '1 level changed' : `${n} levels changed`

  async function save() {
    setSaving(true)
    try {
      await saveLevels(candidate, edits.changes)
      toast.success(n === 1 ? 'Your level is saved.' : 'Your levels are saved.')
      edits.discard()
      setOpen(false)
      await onSaved()
    } catch (e) {
      toast.error(describeError(e))
    } finally {
      setSaving(false)
    }
  }

  return (
    <div
      role="region"
      aria-label="Unsaved levels"
      className="sticky bottom-4 z-30 mt-6 flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-background/95 px-4 py-3 shadow-lg backdrop-blur"
    >
      <p className="text-sm">
        <span className="font-medium">{what}</span>{' '}
        <span className="text-muted-foreground">and not saved yet.</span>
      </p>
      <div className="flex gap-2">
        <Button variant="outline" onClick={edits.discard} disabled={saving}>
          Discard
        </Button>
        <AlertDialog open={open} onOpenChange={(o) => !saving && setOpen(o)}>
          <AlertDialogTrigger asChild>
            <Button>Save…</Button>
          </AlertDialogTrigger>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Save {n === 1 ? 'this level' : `these ${n} levels`}?</AlertDialogTitle>
              <AlertDialogDescription>
                Your own levels are what jobs match you on, and what employers see once your profile is approved.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <ul aria-label="Changed levels" className="space-y-2 text-sm">
              {edits.changes.map((c) => (
                <li key={c.skill} className="flex flex-wrap items-center gap-2">
                  <span className="font-medium">
                    <SkillName skill={c.skill} category={categories[c.skill] ?? null} />
                  </span>
                  <LevelChip level={c.from} none="Not rated" />
                  <ArrowRight className="size-3.5 text-muted-foreground" aria-label="to" />
                  <LevelChip level={c.to} none="Not rated" />
                </li>
              ))}
            </ul>
            <AlertDialogFooter>
              <AlertDialogCancel disabled={saving}>Keep editing</AlertDialogCancel>
              <AlertDialogAction
                disabled={saving}
                onClick={(e) => {
                  // Stay open until saved, so a failure can be read and tried again.
                  e.preventDefault()
                  void save()
                }}
              >
                {saving ? 'Saving…' : n === 1 ? 'Save 1 level' : `Save ${n} levels`}
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </div>
    </div>
  )
}
