import { Search, UserSearch } from 'lucide-react'
import { useId, useState, type FormEvent } from 'react'

import { ErrorAlert, Loading } from '@/components/states'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { api } from '@/lib/api'
import { LEVELS } from '@/lib/format'
import type { FoundCandidate, JobSummary, SearchQuery, SearchResults, SkillLevel, WorkMode } from '@/lib/types'
import { useResource } from '@/lib/useResource'
import { MessageThread } from '@/v2/components/activity'
import { ContactLines, FoundCard, RevealButton } from '@/v2/components/hiring'
import { EmptyState, Panel, Section } from '@/v2/components/layout'
import { WORK_MODE_LABEL } from '@/v2/listing'
import { count, nameOf } from '@/v2/hiring'
import { useAction } from '@/v2/useAction'

interface Asked {
  query: SearchQuery
  ranked: boolean
}

/**
 * Find candidates who let employers find them, for jobs like this one: search,
 * reveal those worth it, and invite them to connect with a first message. A plain
 * search is free and records nothing; ranking one stores the matches, like any.
 */
export function FindTab({ summary, onChanged }: { summary: JobSummary; onChanged: () => void }) {
  const [asked, setAsked] = useState<Asked>({ query: {}, ranked: false })
  const results = useResource(() => api.search(summary.name, asked.query, asked.ranked), `${summary.name}:${JSON.stringify(asked)}`)
  const filled = !!summary.filled_at
  return (
    <div className="space-y-8">
      <SearchForm skills={results.data?.skills ?? []} busy={results.loading} onSearch={setAsked} />
      {results.error ? (
        <ErrorAlert error={results.error} title="Couldn't search" />
      ) : !results.data ? (
        <Loading label="Searching" />
      ) : (
        <Found
          summary={summary}
          data={results.data}
          searched={Object.keys(asked.query).length > 0}
          filled={filled}
          reload={results.reload}
          onChanged={onChanged}
        />
      )}
    </div>
  )
}

function SearchForm({ skills, busy, onSearch }: { skills: string[]; busy: boolean; onSearch: (asked: Asked) => void }) {
  const id = useId()
  const [q, setQ] = useState('')
  const [skill, setSkill] = useState('')
  const [level, setLevel] = useState('any')
  const [location, setLocation] = useState('')
  const [mode, setMode] = useState('any')
  const [ranked, setRanked] = useState(false)
  const submit = (e: FormEvent) => {
    e.preventDefault()
    const query: SearchQuery = {}
    if (q.trim()) query.q = q.trim()
    if (skill.trim()) query.skill = skill.trim()
    if (skill.trim() && level !== 'any') query.min_level = Number(level) as SkillLevel
    if (location.trim()) query.location = location.trim()
    if (mode !== 'any') query.work_mode = mode as WorkMode
    onSearch({ query, ranked })
  }
  return (
    <form onSubmit={submit} aria-label="Search candidates">
      <Panel className="space-y-4">
        <div>
          <h2 className="font-medium">Candidates who let employers find them</h2>
          <p className="text-sm text-muted-foreground">
            Only those who chose to be found for jobs like this one, and aren't connected to it. Anonymous until you reveal them; your first message invites
            them to connect.
          </p>
        </div>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
          <div className="space-y-1.5 lg:col-span-2">
            <Label htmlFor={`${id}-q`}>Words</Label>
            <Input id={`${id}-q`} value={q} onChange={(e) => setQ(e.target.value)} placeholder="forecasting, retail" />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor={`${id}-skill`}>Skill</Label>
            <Input id={`${id}-skill`} list={`${id}-skills`} value={skill} onChange={(e) => setSkill(e.target.value)} placeholder="python" />
            <datalist id={`${id}-skills`}>
              {skills.map((s) => (
                <option key={s} value={s} />
              ))}
            </datalist>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor={`${id}-level`}>At least</Label>
            <Select value={level} onValueChange={setLevel} disabled={!skill.trim()}>
              <SelectTrigger id={`${id}-level`} className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="any">Any level</SelectItem>
                {LEVELS.map((l) => (
                  <SelectItem key={l.value} value={String(l.value)}>
                    {l.value} {l.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor={`${id}-mode`}>Work mode</Label>
            <Select value={mode} onValueChange={setMode}>
              <SelectTrigger id={`${id}-mode`} className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="any">Any</SelectItem>
                {Object.entries(WORK_MODE_LABEL).map(([value, label]) => (
                  <SelectItem key={value} value={value}>
                    {label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5 lg:col-span-2">
            <Label htmlFor={`${id}-location`}>Location</Label>
            <Input id={`${id}-location`} value={location} onChange={(e) => setLocation(e.target.value)} placeholder="Copenhagen" />
          </div>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3 border-t pt-4">
          <div className="flex items-center gap-2">
            <Checkbox id={`${id}-ranked`} checked={ranked} onCheckedChange={(v) => setRanked(v === true)} />
            <Label htmlFor={`${id}-ranked`} className="font-normal">
              Rank them against your rubric <span className="text-muted-foreground">(free, with the baseline scorer)</span>
            </Label>
          </div>
          <Button type="submit" disabled={busy}>
            <Search aria-hidden /> Search
          </Button>
        </div>
      </Panel>
    </form>
  )
}

function Found({
  summary,
  data,
  searched,
  filled,
  reload,
  onChanged,
}: {
  summary: JobSummary
  data: SearchResults
  /** Whether the search asks for anything, or lists everyone findable. */
  searched: boolean
  filled: boolean
  reload: () => Promise<void>
  onChanged: () => void
}) {
  const left = data.reveal_quota - data.reveals_used
  const card = (c: FoundCandidate) => (
    <FoundRow key={c.profile_id} summary={summary} data={data} candidate={c} left={left} filled={filled} reload={reload} onChanged={onChanged} />
  )
  return (
    <div className="space-y-8">
      {data.revealed.length > 0 && (
        <Section title="Found and revealed" description="Your first message to each is the invitation to connect. They can reply without connecting.">
          <ul className="space-y-3">{data.revealed.map(card)}</ul>
        </Section>
      )}
      <Section
        title={data.candidates.length ? `${count(data.candidates.length, 'candidate')} found` : 'Found'}
        description={`${data.ranked ? 'Best first, on your rubric.' : 'In no order: tick “Rank them” to order them.'} ${left > 0 ? `${count(left, 'reveal')} left of ${data.reveal_quota}.` : `All ${data.reveal_quota} reveals are used.`}`}
      >
        {data.candidates.length === 0 ? (
          <EmptyState icon={UserSearch} title={searched ? 'No one fits this search' : 'No one to find yet'}>
            {searched
              ? 'Try fewer words, or none.'
              : "No one who lets employers find them fits this job yet. Candidates choose to be found for jobs like yours, and show up here when they do."}
          </EmptyState>
        ) : (
          <ul className="space-y-3">{data.candidates.map(card)}</ul>
        )}
      </Section>
    </div>
  )
}

function FoundRow({
  summary,
  data,
  candidate: c,
  left,
  filled,
  reload,
  onChanged,
}: {
  summary: JobSummary
  data: SearchResults
  candidate: FoundCandidate
  left: number
  filled: boolean
  reload: () => Promise<void>
  onChanged: () => void
}) {
  const { busy, error, run } = useAction()
  const revealed = c.progress.revealed_at !== null
  const name = nameOf(c)
  const invited = c.invited_at !== null
  const status = !revealed ? null : (
    <span className="inline-flex h-5 items-center rounded-full bg-secondary px-2 text-xs font-medium text-secondary-foreground">
      {c.invitation_answer === 'declined' ? 'Declined your invitation' : c.invitation_answer === 'connected' ? 'Connected' : invited ? 'Invited' : 'Not invited yet'}
    </span>
  )
  return (
    <FoundCard
      avatar={c.avatar}
      name={name}
      alias={revealed ? c.alias : undefined}
      headline={c.headline}
      rank={c.rank}
      total={c.total}
      skills={c.skills}
      categories={data.skill_categories}
      status={status}
      action={
        !revealed &&
        !filled && (
          <RevealButton
            name={c.alias}
            left={left}
            quota={data.reveal_quota}
            busy={busy}
            onReveal={() =>
              run(async () => {
                await api.reveal(summary.name, c.profile_id)
                await reload()
                onChanged()
              })
            }
          />
        )
      }
    >
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      {revealed && c.contact && <ContactLines contact={c.contact} />}
      {revealed && (
        <MessageThread
          them={name}
          me="employer"
          threadKey={`${summary.name}:${c.profile_id}`}
          load={() => api.employerThread(summary.name, c.profile_id)}
          markRead={() => api.employerRead(summary.name, c.profile_id)}
          send={(text) => api.employerSend(summary.name, c.profile_id, text)}
          onSent={() => {
            if (!invited) void reload()
          }}
          sendLabel={invited || filled ? 'Send' : 'Send invitation'}
          empty={
            invited || filled
              ? undefined
              : `Write ${name} why the job could suit them: your first message is the invitation to connect. They see it on their Home.`
          }
        />
      )}
    </FoundCard>
  )
}
