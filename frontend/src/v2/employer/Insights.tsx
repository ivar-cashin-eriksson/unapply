import { ChartColumn } from 'lucide-react'

import { FILTERS } from '@/lib/format'
import type { Overview } from '@/lib/types'
import { MeterList, ScoreBins } from '@/v2/components/hiring'
import { EmptyState, Panel, Section, StatTile } from '@/v2/components/layout'
import { SkillChip } from '@/v2/components/review'

/**
 * A job's candidates in numbers: how they score, which requirements they miss and
 * which skills they have. Counts only: no one is named, and nothing is recorded.
 */
export function InsightsTab({ overview: o }: { overview: Overview }) {
  if (o.matched === 0)
    return (
      <EmptyState icon={ChartColumn} title="Nothing to sum up yet">
        Insights sum up everyone ranked. Rank your candidates first.
      </EmptyState>
    )
  const top = Math.max(...o.totals.bins, ...o.own.bins, ...o.estimated.bins)
  const percent = (x: number | null) => (x === null ? '–' : `${Math.round(x * 100)} %`)
  return (
    <div className="space-y-8">
      <p className="text-sm text-muted-foreground">Counts only: no one is named here.</p>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <StatTile label="Connected" value={o.connected} />
        <StatTile label="Ranked" value={o.matched} hint={o.connected > o.matched ? `${o.connected - o.matched} not yet` : 'Everyone'} />
        <StatTile label="Meet every requirement" value={o.passed_hard_filters} hint={`of ${o.matched} ranked`} />
        <StatTile label="Median score" value={percent(o.totals.median)} />
      </div>
      <Section title="How they score" description="Candidates per tenth of the score, all on one scale.">
        <Panel className="grid gap-8 md:grid-cols-3">
          <ScoreBins distribution={o.totals} label="Their score, which ranks them" max={top} />
          <ScoreBins distribution={o.own} label="On the levels they gave themselves" max={top} />
          <ScoreBins distribution={o.estimated} label="On the levels their evidence supports" max={top} />
        </Panel>
      </Section>
      <div className="grid gap-8 md:grid-cols-2">
        <Section title="Requirements they don't meet" description="Those who miss one rank after everyone who meets them all.">
          <Panel>
            {o.filters.length === 0 ? (
              <p className="text-sm text-muted-foreground">Your rubric sets no requirements.</p>
            ) : (
              <MeterList
                label="Requirements they don't meet"
                items={o.filters.map((f) => ({
                  key: f.name,
                  label: FILTERS[f.name],
                  value: f.failed,
                  of: o.matched,
                  figure: `${f.failed} of ${o.matched} don't`,
                  note: f.unknown ? `${f.unknown} ${f.unknown === 1 ? "doesn't" : "don't"} say` : undefined,
                }))}
              />
            )}
          </Panel>
        </Section>
        <Section title="Your rubric's skills" description="How many have each; a related skill counts apart.">
          <Panel>
            <MeterList
              label="Your rubric's skills"
              items={o.rubric_skills.map((s) => ({
                key: s.skill,
                label: <SkillChip name={s.skill} category={o.skill_categories[s.skill] ?? null} />,
                value: s.candidates,
                of: o.matched,
                figure: `${s.candidates} of ${o.matched}${s.related ? ` · ${s.related} related` : ''}`,
              }))}
            />
          </Panel>
        </Section>
      </div>
      {o.other_skills.length > 0 && (
        <Section title="Other skills they bring" description="Outside your rubric, most common first: worth asking about, or adding.">
          <Panel>
            <MeterList
              label="Other skills they bring"
              className="grid gap-x-8 md:grid-cols-2 md:space-y-0 md:gap-y-3"
              items={o.other_skills.map((s) => ({
                key: s.skill,
                label: <SkillChip name={s.skill} category={o.skill_categories[s.skill] ?? null} />,
                value: s.candidates,
                of: o.matched,
              }))}
            />
          </Panel>
        </Section>
      )}
    </div>
  )
}
