import { Plus, X } from 'lucide-react'

import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import type { JobLink } from '@/lib/types'
import { MAX_LINKS, type BoardDraft } from '@/v2/hiring'

/**
 * What shows on the job board besides the ad: how many people the job hires, when it
 * closes, the highest salary (kept from candidates, for searches) and pages for
 * candidates to read. They change at once, without drafting the rubric again.
 */
export function BoardFields({ value, onChange, disabled }: { value: BoardDraft; onChange: (value: BoardDraft) => void; disabled?: boolean }) {
  const set = (patch: Partial<BoardDraft>) => onChange({ ...value, ...patch })
  const setLink = (i: number, patch: Partial<JobLink>) => set({ links: value.links.map((x, j) => (j === i ? { ...x, ...patch } : x)) })
  return (
    <fieldset disabled={disabled} className="min-w-0 space-y-5">
      <div className="grid gap-5 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="vacancies">Vacancies</Label>
          <Input
            id="vacancies"
            type="number"
            inputMode="numeric"
            min={1}
            max={1000}
            value={value.vacancies}
            onChange={(e) => set({ vacancies: e.target.value })}
            className="w-28"
          />
          <p className="text-xs text-muted-foreground">How many people you hire. Candidates see it.</p>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="closes-on">Closing date</Label>
          <Input id="closes-on" type="date" value={value.closesOn} onChange={(e) => set({ closesOn: e.target.value })} className="w-44" />
          <p className="text-xs text-muted-foreground">Optional. Candidates see it, and can still connect after it.</p>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="salary">Highest yearly salary</Label>
          <div className="flex gap-2">
            <Input
              id="salary"
              type="number"
              inputMode="numeric"
              min={0}
              value={value.salary}
              onChange={(e) => set({ salary: e.target.value })}
              className="w-40"
              placeholder="650000"
            />
            <Input
              aria-label="Currency"
              value={value.currency}
              maxLength={3}
              onChange={(e) => set({ currency: e.target.value.toUpperCase() })}
              className="w-20"
              placeholder="DKK"
            />
          </div>
          <p className="text-xs text-muted-foreground">Optional, and never shown to candidates. Searches skip those who want more.</p>
        </div>
      </div>
      <div className="space-y-2">
        <div>
          <span className="text-sm font-medium">Links for candidates</span>
          <p className="text-xs text-muted-foreground">Optional. Pages to read before an interview, such as about the team.</p>
        </div>
        {value.links.length > 0 && (
          <ul className="space-y-2" aria-label="Links for candidates">
            {value.links.map((x, i) => (
              <li key={i} className="flex flex-wrap items-center gap-2">
                <Input
                  aria-label={`Link ${i + 1}: label`}
                  placeholder="About the team"
                  maxLength={80}
                  value={x.label}
                  onChange={(e) => setLink(i, { label: e.target.value })}
                  className="w-48"
                />
                <Input
                  aria-label={`Link ${i + 1}: address`}
                  type="url"
                  placeholder="https://"
                  value={x.url}
                  onChange={(e) => setLink(i, { url: e.target.value })}
                  className="min-w-48 flex-1"
                />
                <Button variant="ghost" size="icon" aria-label={`Remove link ${i + 1}`} onClick={() => set({ links: value.links.filter((_, j) => j !== i) })}>
                  <X aria-hidden />
                </Button>
              </li>
            ))}
          </ul>
        )}
        {value.links.length < MAX_LINKS && (
          <Button
            variant="ghost"
            size="sm"
            className="-ml-2.5 text-muted-foreground hover:text-foreground"
            onClick={() => set({ links: [...value.links, { label: '', url: '' }] })}
          >
            <Plus aria-hidden /> Add a link
          </Button>
        )}
      </div>
    </fieldset>
  )
}
