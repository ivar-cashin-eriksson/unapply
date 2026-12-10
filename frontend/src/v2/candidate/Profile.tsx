import { CircleCheck, FileText, Link2, Pencil, Plus } from 'lucide-react'
import { useState } from 'react'

import { Button } from '@/components/ui/button'
import { PageHeader, Panel, Section } from '@/v2/components/layout'
import { LevelHelp, LevelMeter, type Level } from '@/v2/components/level'
import { ClaimItem } from '@/v2/components/profile'
import { CANDIDATE, EXPERIENCES, PREFERENCES, SKILLS, SOURCES } from '@/v2/dummy'

/** Profile: everything employers' rankings are based on, with the evidence behind it. */
export function Profile() {
  return (
    <div className="space-y-10">
      <PageHeader
        title="Your profile"
        description="This is what we rank you on. Every claim shows the evidence behind it. Employers never see it until they reveal you."
        actions={<Button variant="outline"><Pencil aria-hidden /> Edit</Button>}
      />

      <Panel className="flex flex-wrap items-center gap-4 border-ring/40 bg-accent/30">
        <CircleCheck className="size-6 text-accent-foreground" aria-hidden />
        <div className="flex-1">
          <div className="font-medium">Approved and live</div>
          <div className="text-sm text-muted-foreground">Changes you make need your approval again before rankings use them.</div>
        </div>
        <div className="text-sm">
          <span className="font-heading text-xl font-semibold">{CANDIDATE.completeness}%</span>{' '}
          <span className="text-muted-foreground">complete</span>
        </div>
      </Panel>

      <div className="grid gap-10 lg:grid-cols-[3fr_2fr]">
        <div className="space-y-10">
          <Section title="Experience">
            <div className="space-y-6">
              {EXPERIENCES.map((e) => (
                <div key={e.title + e.org} className="space-y-2">
                  <div className="flex items-baseline justify-between gap-2">
                    <div>
                      <span className="font-medium">{e.title}</span>
                      <span className="text-muted-foreground">, {e.org}</span>
                    </div>
                    <span className="text-sm text-muted-foreground">{e.period}</span>
                  </div>
                  <ul className="space-y-2">
                    {e.claims.map((c) => <ClaimItem key={c.text} claim={c} />)}
                  </ul>
                </div>
              ))}
            </div>
          </Section>

          <Skills />
        </div>

        <div className="space-y-10">
          <Section title="Preferences">
            <Panel className="space-y-4">
              <div>
                <div className="mb-2 text-sm font-medium">Looking for</div>
                <div className="flex flex-wrap gap-2">
                  {PREFERENCES.wants.map((w) => (
                    <span key={w} className="rounded-full bg-secondary px-3 py-1 text-sm">{w}</span>
                  ))}
                </div>
              </div>
              <div>
                <div className="mb-2 text-sm font-medium">Dealbreakers</div>
                <div className="flex flex-wrap gap-2">
                  {PREFERENCES.dealbreakers.map((d) => (
                    <span key={d} className="rounded-full border border-destructive/40 px-3 py-1 text-sm text-destructive">{d}</span>
                  ))}
                </div>
              </div>
            </Panel>
          </Section>

          <Section title="Material">
            <Panel className="space-y-1 p-2">
              {SOURCES.map((s) => (
                <div key={s.name} className="flex items-center gap-3 rounded-lg px-3 py-2">
                  {s.kind === 'File' ? <FileText className="size-4 text-muted-foreground" aria-hidden /> : <Link2 className="size-4 text-muted-foreground" aria-hidden />}
                  <span className="flex-1 text-sm font-medium">{s.name}</span>
                  <span className="text-xs text-muted-foreground">{s.kind} · {s.added}</span>
                </div>
              ))}
              <Button variant="ghost" className="w-full justify-start"><Plus aria-hidden /> Add material</Button>
            </Panel>
          </Section>
        </div>
      </div>
    </div>
  )
}

/**
 * Your skills, with levels you can change. Changes wait until you confirm them all
 * at once, since the profile then needs approving again (docs/decisions.md).
 */
function Skills() {
  const saved = Object.fromEntries(SKILLS.map((s) => [s.name, s.self]))
  const [levels, setLevels] = useState<Record<string, number>>(saved)
  const changed = SKILLS.filter((s) => levels[s.name] !== saved[s.name]).length
  const set = (name: string) => (l: Level) => setLevels({ ...levels, [name]: l })

  return (
    <Section
      title={<span className="flex items-center gap-1">Skills <LevelHelp /></span>}
      description="Click a level to change it. Filled: what you say. Outlined: what the evidence supports."
    >
      <Panel className="divide-y p-0">
        {SKILLS.map((s) => (
          <div key={s.name} className="flex items-center gap-4 px-5 py-3">
            <span className="flex-1 text-sm font-medium">{s.name}</span>
            <span className="text-xs text-muted-foreground max-sm:hidden">{s.area}</span>
            <span className="max-sm:hidden">
              <LevelMeter self={levels[s.name]} estimated={s.estimated} onChange={set(s.name)} label={s.name} />
            </span>
            <span className="sm:hidden">
              <LevelMeter size="compact" self={levels[s.name]} estimated={s.estimated} onChange={set(s.name)} label={s.name} />
            </span>
          </div>
        ))}
      </Panel>
      {changed > 0 && (
        <div className="flex flex-wrap items-center gap-3 rounded-xl border border-ring/50 bg-accent/40 px-4 py-3 text-sm">
          <span className="flex-1">
            {changed} {changed === 1 ? 'change' : 'changes'} waiting. Confirming sends your profile for approval again.
          </span>
          <Button variant="ghost" size="sm" onClick={() => setLevels(saved)}>Undo</Button>
          <Button size="sm">Confirm changes</Button>
        </div>
      )}
    </Section>
  )
}
