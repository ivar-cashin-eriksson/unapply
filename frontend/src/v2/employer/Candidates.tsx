import { ChevronDown, Columns3, Mail, Search, Users, X } from 'lucide-react'
import { useState } from 'react'
import { Link, useSearchParams } from 'react-router'

import { ErrorAlert, Loading } from '@/components/states'
import { Button } from '@/components/ui/button'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { api } from '@/lib/api'
import { FILTERS } from '@/lib/format'
import type { EmployerProgress, JobSummary, Overview, Shortlist, ShortlistCandidate } from '@/lib/types'
import { useResource } from '@/lib/useResource'
import { cn } from '@/lib/utils'
import { CandidateRow, CompareTable, RevealButton, SetAsideRow } from '@/v2/components/hiring'
import { freeSlot, MAX_COMPARED } from '@/v2/components/series'
import { SkillSpider, type SpiderSeries } from '@/v2/components/spider'
import { EmptyState, Panel } from '@/v2/components/layout'
import { ActionButton } from '@/v2/components/steps'
import { candidatePage, jobPage } from '@/v2/employer/context'
import { asksFor, count, criterionName, inFilter, nameOf, STAGE_FILTERS, strengths, type StageFilter } from '@/v2/hiring'
import { useAction } from '@/v2/useAction'

/**
 * A job's candidates, best first: anonymous until revealed, each with what they fit
 * best, where they fall short and the next step. Those connected since the last
 * ranking wait for "Rank them"; those set aside fold away, to undo.
 */
export function CandidatesTab({ summary, overview, onChanged }: { summary: JobSummary; overview: Overview; onChanged: () => void }) {
  const [params, setParams] = useSearchParams()
  const filter = (STAGE_FILTERS.find((f) => f.value === params.get('stage'))?.value ?? 'all') as StageFilter
  // Every read of the shortlist goes in the audit log: load it once, and again only after a change.
  const shortlist = useResource(() => api.shortlist(summary.name, 'baseline'), `${summary.name}:${overview.rubric_version}`)
  // The candidates ticked to compare, each with the colour slot they keep while compared.
  const [picked, setPicked] = useState<{ id: string; slot: number }[]>([])
  const [showSetAside, setShowSetAside] = useState(false)
  const action = useAction()
  const filled = !!summary.filled_at
  const unranked = overview.connected - overview.matched

  if (shortlist.error) return <ErrorAlert error={shortlist.error} title="Couldn't load the candidates" />
  if (!shortlist.data) return <Loading label="Loading the candidates" />
  const s = shortlist.data

  /** Put a candidate's new progress in, without reading the shortlist again. */
  const update = (progress: EmployerProgress) => {
    shortlist.set({
      ...s,
      candidates: s.candidates.map((c) => (c.profile_id === progress.profile_id ? { ...c, progress } : c)),
    })
    onChanged()
  }
  const rank = () =>
    action.run(async () => {
      await api.match(summary.name, 'baseline')
      await shortlist.reload()
      onChanged()
    })

  if (overview.connected === 0)
    return (
      <EmptyState icon={Users} title="No one has connected yet">
        Candidates it fits find it on the board, and connect in one click. You can also{' '}
        <Link to={jobPage(summary.name, 'find')} className="underline">
          find candidates
        </Link>{' '}
        who let employers find them.
      </EmptyState>
    )

  const ranked = new Map(s.ranking.candidates.map((r) => [r.profile_id, r]))
  const active = s.candidates.filter((c) => !c.progress.declined_at)
  const setAside = s.candidates.filter((c) => c.progress.declined_at)
  const shown = active.filter((c) => inFilter(c.progress.stage, filter))
  const left = s.reveal_quota - s.counts.revealed
  const byId = new Map(active.map((c) => [c.profile_id, c]))
  // Those ticked, or else the top three, best first.
  const compared: { candidate: ShortlistCandidate; slot: number }[] = picked.length
    ? picked.flatMap((p) => (byId.has(p.id) ? [{ candidate: byId.get(p.id)!, slot: p.slot }] : []))
    : [...s.ranking.candidates]
        .sort((a, b) => a.rank - b.rank)
        .flatMap((r) => (byId.has(r.profile_id) ? [byId.get(r.profile_id)!] : []))
        .slice(0, MAX_COMPARED)
        .map((candidate, slot) => ({ candidate, slot }))
  const pick = (id: string, on: boolean) => {
    const slot = freeSlot(picked.map((p) => p.slot))
    setPicked(on ? (slot === null ? picked : [...picked, { id, slot }]) : picked.filter((p) => p.id !== id))
  }

  return (
    <div className="space-y-6">
      {unranked > 0 && !filled && (
        <Panel className="flex flex-wrap items-center gap-4 border-ring/40 bg-accent/40">
          <div className="min-w-0 flex-1">
            <div className="font-medium">
              {s.candidates.length === 0 ? `${count(unranked, 'candidate')} connected` : `${count(unranked, 'new candidate')} since you last ranked`}
            </div>
            <p className="text-sm text-muted-foreground">
              Ranking scores everyone on your rubric and explains each score. It's free: the baseline scorer reads their profiles, no model is called.
            </p>
          </div>
          <ActionButton onClick={rank} busy={action.busy} busyLabel="Ranking">
            Rank them
          </ActionButton>
        </Panel>
      )}
      {action.error && (
        <p role="alert" className="text-sm text-destructive">
          {action.error}
        </p>
      )}
      {s.candidates.length > 0 && (
        <>
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <h2 className="text-lg font-semibold tracking-tight">{count(active.length, 'candidate')}, best first</h2>
              <p className="text-sm text-muted-foreground">
                Anonymous until you reveal them. {left > 0 ? `${count(left, 'reveal')} left of ${s.reveal_quota}.` : `All ${s.reveal_quota} reveals are used.`}
              </p>
            </div>
            <ToggleGroup
              type="single"
              variant="outline"
              size="sm"
              value={filter}
              onValueChange={(v) => v && setParams(v === 'all' ? {} : { stage: v })}
              aria-label="Show candidates"
              className="flex-wrap"
            >
              {STAGE_FILTERS.map((f) => (
                <ToggleGroupItem key={f.value} value={f.value} className="px-3">
                  {f.label} <span className="text-muted-foreground tabular-nums">{active.filter((c) => inFilter(c.progress.stage, f.value)).length}</span>
                </ToggleGroupItem>
              ))}
            </ToggleGroup>
          </div>

          {compared.length > 0 && (
            <SideBySide
              shortlist={s}
              compared={compared}
              totals={new Map(compared.map(({ candidate: c }) => [c.profile_id, ranked.get(c.profile_id)?.total ?? 0]))}
              picked={picked.length > 0}
              onClear={() => setPicked([])}
            />
          )}

          {shown.length === 0 ? (
            <p className="rounded-xl border border-dashed px-6 py-8 text-center text-sm text-muted-foreground">No one at this step.</p>
          ) : (
            <ul className="divide-y overflow-hidden rounded-xl border bg-card" aria-label="Candidates">
              {shown.map((c) => {
                const r = ranked.get(c.profile_id)
                if (!r) return null
                const name = nameOf(c)
                const { best, short } = strengths(s.rubric.criteria, r.criterion_scores)
                return (
                  <CandidateRow
                    key={c.profile_id}
                    rank={r.rank}
                    avatar={c.avatar}
                    name={name}
                    headline={c.headline}
                    total={r.total}
                    failed={(r.hard_filters ?? []).filter((f) => f.outcome === 'fail').map((f) => FILTERS[f.name].toLowerCase())}
                    best={best.map(criterionName)}
                    short={short.map(criterionName)}
                    stage={c.progress.stage}
                    hired={summary.hired.includes(c.profile_id)}
                    unread={c.progress.unread_messages}
                    to={candidatePage(summary.name, c.profile_id)}
                    compare={{
                      checked: picked.some((p) => p.id === c.profile_id),
                      disabled: picked.length >= MAX_COMPARED,
                      onChange: (on) => pick(c.profile_id, on),
                    }}
                    action={
                      !filled && (
                        <NextStep
                          candidate={c}
                          job={summary.name}
                          left={left}
                          quota={s.reveal_quota}
                          busy={action.busy}
                          onReveal={() =>
                            action.run(async () => {
                              await api.reveal(summary.name, c.profile_id)
                              await shortlist.reload()
                              onChanged()
                            })
                          }
                          onAsk={() => action.run(async () => update(await api.requestApplication(summary.name, c.profile_id)))}
                        />
                      )
                    }
                    aside={
                      !filled && (
                        <Button
                          variant="ghost"
                          size="icon-sm"
                          aria-label={`Not a fit: ${name}`}
                          title="Not a fit: set them aside. They aren't told, and you can undo it."
                          disabled={action.busy}
                          onClick={() => {
                            pick(c.profile_id, false)
                            void action.run(async () => update(await api.declineCandidate(summary.name, c.profile_id)))
                          }}
                        >
                          <X aria-hidden />
                        </Button>
                      )
                    }
                  />
                )
              })}
            </ul>
          )}

          {setAside.length > 0 && (
            <section aria-label="Set aside" className="space-y-2">
              <Button variant="ghost" size="sm" className="-ml-2.5 text-muted-foreground" aria-expanded={showSetAside} onClick={() => setShowSetAside(!showSetAside)}>
                <ChevronDown className={cn('transition-transform', showSetAside && 'rotate-180')} aria-hidden /> Set aside as not a fit ({setAside.length})
              </Button>
              {showSetAside && (
                <ul className="divide-y rounded-xl border bg-card">
                  {setAside.map((c) => (
                    <SetAsideRow
                      key={c.profile_id}
                      avatar={c.avatar}
                      name={nameOf(c)}
                      when={c.progress.declined_at!}
                      busy={action.busy || filled}
                      onUndo={() => action.run(async () => update(await api.undoDeclineCandidate(summary.name, c.profile_id)))}
                    />
                  ))}
                </ul>
              )}
              <p className="text-xs text-muted-foreground">They aren't told, and stay connected: undo it any time.</p>
            </section>
          )}
        </>
      )}
      {s.candidates.length === 0 && unranked === 0 && (
        <EmptyState icon={Search} title="No one ranked yet">
          Rank the candidates who connected to see who fits best.
        </EmptyState>
      )}
    </div>
  )
}

/**
 * A few candidates side by side: a spider chart of their levels in the rubric's skills,
 * against what the rubric asks for, and a table with every level and their scores.
 */
function SideBySide({
  shortlist: s,
  compared,
  totals,
  picked,
  onClear,
}: {
  shortlist: Shortlist
  compared: { candidate: ShortlistCandidate; slot: number }[]
  totals: Map<string, number>
  /** Whether the employer ticked these, rather than seeing the top three. */
  picked: boolean
  onClear: () => void
}) {
  const [view, setView] = useState<'estimated' | 'own'>('estimated')
  const asks = asksFor(s.rubric.criteria, s.skills)
  const series: SpiderSeries[] = compared.map(({ candidate: c, slot }) => {
    const levels = s.skills.map((skill) => c.skills.find((x) => x.skill === skill))
    return {
      id: c.profile_id,
      label: nameOf(c),
      slot,
      levels: levels.map((l) => (view === 'own' ? l?.own_level : l?.estimated_level) ?? null),
      inferred: levels.map((l) => view === 'estimated' && !!l?.inferred_from),
    }
  })
  const n = compared.length
  return (
    <Panel className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="flex items-center gap-2 font-medium">
            <Columns3 className="size-4 text-muted-foreground" aria-hidden /> Side by side
          </h3>
          <p className="text-sm text-muted-foreground">
            {picked
              ? `The ${n === 1 ? 'one' : n} you ticked. Tick up to ${MAX_COMPARED} in the list.`
              : `Your top ${n === 1 ? 'candidate' : n}. Tick candidates in the list to compare others, up to ${MAX_COMPARED}.`}
          </p>
        </div>
        {picked && (
          <Button variant="ghost" size="sm" onClick={onClear}>
            <X aria-hidden /> Show the top {MAX_COMPARED}
          </Button>
        )}
      </div>
      <div className="grid grid-cols-1 items-start gap-x-8 gap-y-6 lg:grid-cols-[minmax(0,30rem)_minmax(0,1fr)]">
        <div className="space-y-3">
          <ToggleGroup
            type="single"
            variant="outline"
            size="sm"
            value={view}
            onValueChange={(v) => v && setView(v as 'estimated' | 'own')}
            aria-label="Levels on the chart"
            className="flex-wrap"
          >
            <ToggleGroupItem value="estimated" className="px-3">
              Supported by their material
            </ToggleGroupItem>
            <ToggleGroupItem value="own" className="px-3">
              Their own rating
            </ToggleGroupItem>
          </ToggleGroup>
          <SkillSpider
            skills={s.skills}
            categories={s.skill_categories}
            series={series}
            reference={{ label: 'Your rubric asks for', levels: asks.map((a) => a.level) }}
            label={`${view === 'own' ? 'The levels they rate themselves' : 'The levels their material supports'} in ${count(s.skills.length, 'skill')}, 0 to 5, for ${series.map((x) => x.label).join(', ')}, with what your rubric asks for. The table has every level.`}
          />
          <p className="text-xs text-muted-foreground">
            Dashed: what your rubric asks for in each skill, or working (3) where it sets no lowest level. A level above it adds nothing to the score.
          </p>
        </div>
        <CompareTable
          skills={s.skills}
          categories={s.skill_categories}
          candidates={compared.map(({ candidate, slot }) => ({ ...candidate, slot }))}
          totals={totals}
          asks={asks}
        />
      </div>
    </Panel>
  )
}

/** The next step with a candidate: reveal, ask to apply, wait, or read what they sent. */
function NextStep({
  candidate: c,
  job,
  left,
  quota,
  busy,
  onReveal,
  onAsk,
}: {
  candidate: ShortlistCandidate
  job: string
  left: number
  quota: number
  busy: boolean
  onReveal: () => void
  onAsk: () => void
}) {
  switch (c.progress.stage) {
    case 'connected':
      return <RevealButton name={c.alias} left={left} quota={quota} busy={busy} onReveal={onReveal} />
    case 'revealed':
      return (
        <Button size="sm" disabled={busy} onClick={onAsk} title="They're asked to send a letter and files, if they want the job.">
          <Mail aria-hidden /> Ask to apply
        </Button>
      )
    case 'requested':
      return <span className="px-2 text-xs text-muted-foreground">Waiting for them</span>
    case 'applied':
      return (
        <Button size="sm" variant="outline" asChild>
          <Link to={`${candidatePage(job, c.profile_id)}#application`}>Read application</Link>
        </Button>
      )
    case 'declined':
      return null
  }
}
