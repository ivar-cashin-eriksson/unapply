import { useState } from 'react'

import { ErrorAlert, Loading } from '@/components/states'
import { Button } from '@/components/ui/button'
import { api } from '@/lib/api'
import type { JobSummary, Rubric, TaxonomySkill } from '@/lib/types'
import { useResource } from '@/lib/useResource'
import { AdPanel } from '@/v2/components/hiring'
import { Panel, Section } from '@/v2/components/layout'
import { LaterPanel } from '@/v2/components/later'
import { ActionButton } from '@/v2/components/steps'
import { BoardFields } from '@/v2/employer/BoardFields'
import { RubricEditor } from '@/v2/employer/RubricEditor'
import { boardChanged, boardDraft, boardProblem, cleanForm, jobTitle, rubricForm, rubricProblem, withBoard } from '@/v2/hiring'
import { useAction } from '@/v2/useAction'

/**
 * A posted job's ad and rubric. What shows on the board changes at once; a changed
 * rubric is a new version, which everyone is ranked on again. A filled job only shows them.
 */
export function JobSettings({ summary, onSaved }: { summary: JobSummary; onSaved: () => void }) {
  const rubric = useResource(() => api.rubric(summary.name), `${summary.name}:${summary.rubric_version}`)
  const known = useResource(() => api.skills(), 'skills').data ?? []
  const experiences = useResource(() => api.trackRecord(), 'track-record').data ?? []
  const filled = !!summary.filled_at
  return (
    <div className="space-y-10">
      <Section title="On the job board" description={filled ? 'The job is filled, so these no longer change.' : 'Changes show at once.'}>
        <BoardForm key={JSON.stringify(summary.ad)} summary={summary} disabled={filled} onSaved={onSaved} />
      </Section>
      <Section title="The ad">
        <AdPanel ad={summary.ad.ad} title={jobTitle(summary)} />
        {summary.demo && <LaterPanel title="Edit the ad">A demo job keeps the Fjord Grocery ad, so its rubric stays a free recording.</LaterPanel>}
      </Section>
      <Section
        title="The rubric"
        description="What candidates are ranked on, which they never see. A change makes a new version, and everyone is ranked on it again."
      >
        {rubric.error ? (
          <ErrorAlert error={rubric.error} title="Couldn't load the rubric" />
        ) : !rubric.data ? (
          <Loading label="Loading the rubric" />
        ) : (
          <RubricSettings
            key={rubric.data.version}
            summary={summary}
            rubric={rubric.data}
            known={known}
            experiences={experiences}
            disabled={filled}
            onSaved={onSaved}
          />
        )}
      </Section>
    </div>
  )
}

function BoardForm({ summary, disabled, onSaved }: { summary: JobSummary; disabled: boolean; onSaved: () => void }) {
  const [draft, setDraft] = useState(() => boardDraft(summary.ad))
  const { busy, error, run } = useAction()
  const problem = boardProblem(draft)
  const changed = boardChanged(summary.ad, draft)
  const save = () =>
    run(async () => {
      await api.setAd(summary.name, withBoard(summary.ad, draft))
      onSaved()
    })
  return (
    <Panel className="space-y-5">
      <BoardFields value={draft} onChange={setDraft} disabled={disabled} />
      {!disabled && (
        <div className="flex flex-wrap items-center justify-end gap-3 border-t pt-4">
          {(problem || error) && (
            <p role={error ? 'alert' : undefined} className="mr-auto text-sm text-destructive">
              {error ?? problem}
            </p>
          )}
          <ActionButton onClick={save} busy={busy} busyLabel="Saving" disabled={!changed || !!problem}>
            Save
          </ActionButton>
        </div>
      )}
    </Panel>
  )
}

function RubricSettings({
  summary,
  rubric,
  known,
  experiences,
  disabled,
  onSaved,
}: {
  summary: JobSummary
  rubric: Rubric
  known: TaxonomySkill[]
  experiences: string[]
  disabled: boolean
  onSaved: () => void
}) {
  const [form, setForm] = useState(() => rubricForm(rubric, summary))
  const { busy, error, run } = useAction()
  const problem = rubricProblem(form)
  const changed = JSON.stringify(cleanForm(form)) !== JSON.stringify(cleanForm(rubricForm(rubric, summary)))
  const save = () =>
    run(async () => {
      await api.saveRubric(summary.name, { ...cleanForm(form), approve: true })
      onSaved()
    })
  return (
    <div className="space-y-6">
      <RubricEditor
        form={form}
        onChange={setForm}
        quotes={new Map(rubric.criteria.map((c) => [c.id, c.source_quote]))}
        known={known}
        experiences={experiences}
        disabled={disabled}
      />
      {!disabled && (
        <div className="sticky bottom-0 z-10 -mx-1 flex flex-wrap items-center justify-end gap-3 rounded-xl border bg-background/95 px-4 py-3 backdrop-blur max-sm:bottom-16">
          <p className={problem || error ? 'mr-auto text-sm text-destructive' : 'mr-auto text-sm text-muted-foreground'} role={error ? 'alert' : undefined}>
            {error ?? problem ?? (changed ? `Saving makes version ${rubric.version + 1}. Rank again to score everyone on it.` : `Version ${rubric.version}, approved.`)}
          </p>
          {changed && (
            <Button variant="outline" size="lg" onClick={() => setForm(rubricForm(rubric, summary))} disabled={busy}>
              Undo changes
            </Button>
          )}
          <ActionButton onClick={save} busy={busy} busyLabel="Saving" disabled={!changed || !!problem}>
            Save the rubric
          </ActionButton>
        </div>
      )}
    </div>
  )
}
