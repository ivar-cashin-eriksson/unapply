import { TriangleAlert } from 'lucide-react'
import { useState } from 'react'

import { SkillName } from '@/components/CategoryColour'
import { LevelChip } from '@/components/LevelChips'
import { ErrorAlert, Working } from '@/components/states'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Checkbox } from '@/components/ui/checkbox'
import { api } from '@/lib/api'
import type { LostSkill } from '@/lib/types'
import { useResource } from '@/lib/useResource'

const REASONS: Record<LostSkill['reason'], string> = {
  unsupported: 'Your material no longer supports it.',
  still_quoted: 'Your files still mention it, but the new draft missed it.',
  own: 'You added it yourself; it was never in your material.',
}

/**
 * What a profile built again would drop, for the candidate to accept or reject
 * skill by skill. Until they do, their current profile stays as it is.
 */
export function RebuildChanges({
  name,
  files,
  onApplied,
  onDiscarded,
}: {
  name: string
  /** The material's file names: the reasons are worked out again when they change. */
  files: string
  onApplied: () => Promise<void>
  onDiscarded: () => Promise<void>
}) {
  const { data, error } = useResource(() => api.rebuild(name), `${name}/${files}`)
  // Only what the candidate changed; the rest follows the reason.
  const [choices, setChoices] = useState<Record<string, boolean>>({})
  const [saving, setSaving] = useState(false)
  const [failed, setFailed] = useState<unknown>(null)

  if (error) return <ErrorAlert error={error} />
  if (!data) return <Working>Comparing your profiles…</Working>

  const kept = (s: LostSkill) => choices[s.name] ?? s.reason !== 'unsupported'
  const keep = data.lost.filter(kept).map((s) => s.name)
  const dropped = data.lost.length - keep.length

  async function decide(action: () => Promise<unknown>, done: () => Promise<void>) {
    setSaving(true)
    setFailed(null)
    try {
      await action()
      await done()
    } catch (e) {
      setFailed(e)
      setSaving(false)
    }
  }

  return (
    <Card className="mb-6 border-amber-500/50" role="region" aria-label="Changes to your profile">
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <TriangleAlert className="size-4 text-amber-600" aria-hidden />
          Your new draft doesn't have {data.lost.length === 1 ? 'a skill' : `${data.lost.length} skills`} you
          have now
        </CardTitle>
        <CardDescription>
          Nothing has changed yet. Tick the skills to keep; the others are dropped when
          you use the new draft. You then review and approve it again.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <ul className="divide-y rounded-xl border">
          {data.lost.map((s) => (
            <li key={s.name} className="flex gap-3 px-4 py-3">
              <Checkbox
                className="mt-1"
                aria-label={`Keep ${s.name}`}
                checked={kept(s)}
                disabled={saving}
                onCheckedChange={(on) => setChoices({ ...choices, [s.name]: on === true })}
              />
              <div className="min-w-0 flex-1 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-medium">
                    <SkillName skill={s.name} category={s.category} />
                  </span>
                  <LevelChip level={s.level} />
                  <span className="ml-auto text-xs font-medium text-muted-foreground">
                    {kept(s) ? 'Keep' : 'Drop'}
                  </span>
                </div>
                <p className="text-sm text-muted-foreground">{REASONS[s.reason]}</p>
                {s.evidence.length > 0 && (
                  <details className="text-sm text-muted-foreground">
                    <summary className="cursor-pointer">What backed it</summary>
                    <ul className="mt-1 list-disc space-y-1 pl-5">
                      {s.evidence.map((line, i) => (
                        <li key={i}>{line}</li>
                      ))}
                    </ul>
                  </details>
                )}
              </div>
            </li>
          ))}
        </ul>
        <div className="flex flex-wrap items-center gap-3">
          <Button
            disabled={saving}
            onClick={() => decide(() => api.applyRebuild(name, keep), onApplied)}
          >
            Use the new draft{dropped > 0 && `, dropping ${dropped}`}
          </Button>
          <Button
            variant="outline"
            disabled={saving}
            onClick={() => decide(() => api.discardRebuild(name), onDiscarded)}
          >
            Keep my current profile
          </Button>
        </div>
        <ErrorAlert error={failed} />
      </CardContent>
    </Card>
  )
}
