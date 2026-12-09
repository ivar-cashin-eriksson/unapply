import { Eye, Loader2, Mail, Phone, Search, UserSearch } from 'lucide-react'
import { useId, useState, type FormEvent } from 'react'
import { Link, useSearchParams } from 'react-router'
import { toast } from 'sonner'

import { AchievementList } from '@/components/AchievementList'
import { CandidateAvatar } from '@/components/CandidateAvatar'
import { SkillName } from '@/components/CategoryColour'
import { Field } from '@/components/fields'
import { LevelChip } from '@/components/LevelChips'
import { MessageThread, UnreadBadge } from '@/components/MessageThread'
import { PersonalNoteList } from '@/components/PersonalNoteList'
import { TrackRecordTable } from '@/components/TrackRecordTable'
import { WhyDisabled } from '@/components/WhyDisabled'
import { EmptyState, ErrorAlert, Loading, PageHeader } from '@/components/states'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { api, describeError } from '@/lib/api'
import { LEVELS, WORK_MODES } from '@/lib/format'
import type { FoundCandidate, SearchQuery, SearchResults, SkillLevel, WorkMode } from '@/lib/types'
import { useResource } from '@/lib/useResource'
import { useJob } from '@/pages/employer/context'

const SELECT = 'h-9 w-full rounded-md border bg-background px-2 text-sm'

/** Find candidates who let employers find them, reveal them and invite them to connect. */
export function Find() {
  const { summary } = useJob()
  if (!summary.approved) {
    return (
      <EmptyState
        icon={UserSearch}
        title="Approve the rubric first"
        action={
          <Button asChild>
            <Link to="../rubric">Go to the rubric</Link>
          </Button>
        }
      >
        Candidates are found for the job on the board, so it needs an approved rubric.
      </EmptyState>
    )
  }
  return <FindPage />
}

interface Asked {
  query: SearchQuery
  ranked: boolean
}

/** Read the search in the address. Ranking is only asked for by a click, so it isn't read here. */
function queryFrom(params: URLSearchParams): SearchQuery {
  const query: SearchQuery = {}
  const q = params.get('q')?.trim()
  const skill = params.get('skill')?.trim()
  const location = params.get('location')?.trim()
  const level = Number(params.get('level'))
  const mode = params.get('mode')
  if (q) query.q = q
  if (skill) {
    query.skill = skill
    if (LEVELS.some((l) => l.value === level)) query.min_level = level as SkillLevel
  }
  if (location) query.location = location
  if (WORK_MODES.some((m) => m.value === mode)) query.work_mode = mode as WorkMode
  return query
}

function FindPage() {
  const { name, summary } = useJob()
  const [params, setParams] = useSearchParams()
  // Ranking stores matches, so a loaded address only fills the checkbox; the search is ranked after a click.
  const [ranked, setRanked] = useState(false)
  const asked: Asked = { query: queryFrom(params), ranked }
  function search(next: Asked) {
    const p = new URLSearchParams()
    const { q, skill, min_level, location, work_mode } = next.query
    if (q) p.set('q', q)
    if (skill) p.set('skill', skill)
    if (min_level) p.set('level', String(min_level))
    if (location) p.set('location', location)
    if (work_mode) p.set('mode', work_mode)
    if (next.ranked) p.set('rank', '1')
    setParams(p)
    setRanked(next.ranked)
  }
  const loaded = useResource(
    () => api.search(name, asked.query, asked.ranked),
    `${name}:${JSON.stringify(asked)}`,
  )
  return (
    <div className="space-y-8">
      <PageHeader title="Find candidates">
        Candidates who let employers find them for jobs like this one and haven't connected to it. They are anonymised
        until you reveal them, which uses one of the job's reveals. Then you can invite them to connect.
      </PageHeader>
      {summary.filled_at ? (
        <p role="status" className="rounded-lg border bg-accent/40 px-4 py-3 text-sm">
          <span className="font-medium">The position is filled,</span> so there is no one to search for. Messages with
          those you revealed stay open.
        </p>
      ) : (
        <SearchForm onSearch={search} initial={params} />
      )}
      {loaded.data ? (
        <Results data={loaded.data} reload={loaded.reload} />
      ) : loaded.error ? (
        <ErrorAlert error={loaded.error} title="Couldn't search" />
      ) : (
        <Loading label="Searching" />
      )}
    </div>
  )
}

function SearchForm({ onSearch, initial }: { onSearch: (asked: Asked) => void; initial: URLSearchParams }) {
  const [q, setQ] = useState(initial.get('q') ?? '')
  const [skill, setSkill] = useState(initial.get('skill') ?? '')
  const [level, setLevel] = useState(initial.get('level') ?? '')
  const [location, setLocation] = useState(initial.get('location') ?? '')
  const [mode, setMode] = useState(initial.get('mode') ?? '')
  const [ranked, setRanked] = useState(initial.get('rank') === '1')
  const rankId = useId()

  function submit(e: FormEvent) {
    e.preventDefault()
    const query: SearchQuery = {}
    if (q.trim()) query.q = q.trim()
    if (skill.trim()) query.skill = skill.trim()
    if (skill.trim() && level) query.min_level = Number(level) as SkillLevel
    if (location.trim()) query.location = location.trim()
    if (mode) query.work_mode = mode as WorkMode
    onSearch({ query, ranked })
  }

  return (
    <form onSubmit={submit} role="search" aria-label="Search candidates" className="space-y-3 rounded-xl border bg-card p-4">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        <Field label="Words">
          {(id) => <Input id={id} value={q} placeholder="Skills or role titles" onChange={(e) => setQ(e.target.value)} />}
        </Field>
        <Field label="Skill">
          {(id) => <Input id={id} value={skill} placeholder="python" onChange={(e) => setSkill(e.target.value)} />}
        </Field>
        <Field label="Own level at least">
          {(id) => (
            <select id={id} className={SELECT} value={level} onChange={(e) => setLevel(e.target.value)}>
              <option value="">Any</option>
              {LEVELS.map((l) => (
                <option key={l.value} value={l.value}>
                  {l.value} {l.name}
                </option>
              ))}
            </select>
          )}
        </Field>
        <Field label="Open to location">
          {(id) => <Input id={id} value={location} onChange={(e) => setLocation(e.target.value)} />}
        </Field>
        <Field label="Open to work mode">
          {(id) => (
            <select id={id} className={SELECT} value={mode} onChange={(e) => setMode(e.target.value)}>
              <option value="">Any</option>
              {WORK_MODES.map((m) => (
                <option key={m.value} value={m.value}>
                  {m.label}
                </option>
              ))}
            </select>
          )}
        </Field>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Checkbox id={rankId} checked={ranked} onCheckedChange={(v) => setRanked(v === true)} />
          <Label htmlFor={rankId}>Rank against the rubric</Label>
          <span className="text-xs text-muted-foreground">Baseline scorer, free. This locks the rubric version.</span>
        </div>
        <Button type="submit">
          <Search aria-hidden /> Search
        </Button>
      </div>
    </form>
  )
}

function Results({ data, reload }: { data: SearchResults; reload: () => Promise<void> }) {
  const filled = Boolean(useJob().summary.filled_at)
  const left = data.reveal_quota - data.reveals_used
  const card = (c: FoundCandidate) => <FoundCard key={c.profile_id} data={data} candidate={c} reload={reload} />
  return (
    <>
      {!filled && (
        <p className="text-sm text-muted-foreground">
          Reveals used: {data.reveals_used} of {data.reveal_quota}
        </p>
      )}
      {data.revealed.length > 0 && (
        <section aria-labelledby="found-revealed" className="space-y-3">
          <h2 id="found-revealed" className="text-lg font-semibold">
            Revealed, not connected yet
          </h2>
          <ul className="space-y-3">{data.revealed.map(card)}</ul>
        </section>
      )}
      {!filled && (
        <section aria-labelledby="found" className="space-y-3">
          <h2 id="found" className="text-lg font-semibold">
            {data.candidates.length} found
          </h2>
          {data.candidates.length ? (
            <ul className="space-y-3">
              {data.candidates.map((c) => (
                <FoundCard key={c.profile_id} data={data} candidate={c} reload={reload} quotaUsed={left <= 0} />
              ))}
            </ul>
          ) : (
            <EmptyState icon={UserSearch} title="Nobody found">
              Only candidates who turned on "Let employers find me" for jobs like this one show up. To try it with a demo
              candidate, turn it on in their Profile.
            </EmptyState>
          )}
        </section>
      )}
    </>
  )
}

function FoundCard({
  data,
  candidate,
  reload,
  quotaUsed = false,
}: {
  data: SearchResults
  candidate: FoundCandidate
  reload: () => Promise<void>
  quotaUsed?: boolean
}) {
  const { name: job, summary } = useJob()
  const [busy, setBusy] = useState(false)
  const revealed = candidate.progress.stage !== 'connected'
  const who = candidate.contact?.name ?? candidate.alias
  const invited = candidate.invited_at !== null

  async function reveal() {
    setBusy(true)
    try {
      await api.reveal(job, candidate.profile_id)
      toast.success(`${candidate.alias} is revealed. No payment is taken in this version.`)
      await reload()
    } catch (e) {
      toast.error(describeError(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <li>
      <Card aria-label={who} role="article">
        <CardContent className="space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                {candidate.rank !== null && <Badge variant="outline">Rank {candidate.rank}</Badge>}
                <CandidateAvatar avatar={candidate.avatar} className="size-8" />
                <h3 className="font-medium">
                  {who}
                  {candidate.contact && (
                    <span className="text-sm font-normal text-muted-foreground"> ({candidate.alias})</span>
                  )}
                </h3>
                {revealed && (
                  <Badge variant="secondary">
                    {candidate.invitation_answer === 'declined'
                      ? 'Declined your invitation'
                      : invited
                        ? 'Invited'
                        : 'Not invited yet'}
                  </Badge>
                )}
                <UnreadBadge count={candidate.progress.unread_messages} />
              </div>
              {candidate.total !== null && (
                <p className="text-sm">Total on the rubric: {Math.round(candidate.total * 100)}%</p>
              )}
              <p className="text-sm text-muted-foreground">{candidate.headline}</p>
              {candidate.contact && (
                <p className="flex flex-wrap gap-x-4 text-sm" aria-label="Contact details">
                  {candidate.contact.email && (
                    <a href={`mailto:${candidate.contact.email}`} className="inline-flex items-center gap-1.5 text-primary">
                      <Mail className="size-3.5" aria-hidden />
                      {candidate.contact.email}
                    </a>
                  )}
                  {candidate.contact.phone && (
                    <span className="inline-flex items-center gap-1.5">
                      <Phone className="size-3.5" aria-hidden />
                      {candidate.contact.phone}
                    </span>
                  )}
                </p>
              )}
            </div>
            {!revealed && (
              <WhyDisabled reason={quotaUsed && 'All reveals for this job are used'}>
                <Button size="sm" disabled={busy || quotaUsed} aria-label={`Reveal: ${who}`} onClick={reveal}>
                  {busy ? <Loader2 className="animate-spin" aria-hidden /> : <Eye aria-hidden />}
                  Reveal
                </Button>
              </WhyDisabled>
            )}
          </div>

          {candidate.skills.length > 0 && (
            <table className="text-sm" aria-label={`Skills of ${who}`}>
              <thead>
                <tr className="text-left text-xs text-muted-foreground">
                  <th scope="col" className="pr-4 font-normal">
                    Skill the rubric asks for
                  </th>
                  <th scope="col" className="pr-4 font-normal">
                    Own
                  </th>
                  <th scope="col" className="font-normal">
                    Estimated
                  </th>
                </tr>
              </thead>
              <tbody>
                {candidate.skills.map((s) => (
                  <tr key={s.skill}>
                    <th scope="row" className="py-0.5 pr-4 text-left font-normal">
                      <SkillName skill={s.skill} category={data.skill_categories[s.skill] ?? null} />
                    </th>
                    <td className="pr-4">
                      <LevelChip level={s.own_level} none="None" />
                    </td>
                    <td>
                      <LevelChip level={s.estimated_level} none="None" />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          <TrackRecordTable
            criteria={data.rubric.criteria}
            candidates={[candidate]}
            categories={data.skill_categories}
          />
          {candidate.experiences.length > 0 && (
            <p className="text-sm text-muted-foreground">
              Roles: {candidate.experiences.map((e) => e.title).join(' · ')}
            </p>
          )}

          {revealed && <Shared candidate={candidate} />}

          {revealed && (
            <div className="space-y-2 border-t pt-4">
              {!invited && !summary.filled_at && (
                <p className="text-sm">
                  Your first message is the invitation to connect. They can reply without connecting.
                </p>
              )}
              <MessageThread
                label={`Thread with ${who}`}
                me="employer"
                other={who}
                threadKey={`${job}:${candidate.profile_id}`}
                load={() => api.employerThread(job, candidate.profile_id)}
                markRead={() => api.employerRead(job, candidate.profile_id)}
                send={async (text) => {
                  const sent = await api.employerSend(job, candidate.profile_id, text)
                  if (!invited) void reload()
                  return sent
                }}
                onRead={() => void reload()}
                sendLabel={invited || summary.filled_at ? 'Send' : 'Send invitation'}
              />
            </div>
          )}
        </CardContent>
      </Card>
    </li>
  )
}

/** What the reveal added: role summaries, quotes, awards and their notes about themselves. */
function Shared({ candidate }: { candidate: FoundCandidate }) {
  return (
    <details className="text-sm">
      <summary className="cursor-pointer font-medium text-primary">Quotes, roles and more</summary>
      <div className="mt-3 space-y-4">
        <ul className="space-y-1">
          {candidate.experiences.map((x, i) => (
            <li key={i}>
              <span className="font-medium">{x.title}</span>
              <span className="text-muted-foreground"> · {x.organisation}</span>
              {x.summary && <p className="text-muted-foreground">{x.summary}</p>}
            </li>
          ))}
        </ul>
        {candidate.evidence.length > 0 && (
          <ul className="space-y-1.5 border-l-2 border-primary/20 pl-3" aria-label="Quotes">
            {candidate.evidence.map((e) => (
              <li key={e.id}>
                <span className="mr-1.5 rounded bg-muted px-1.5 py-0.5 text-xs text-muted-foreground">{e.source}</span>
                “{e.quote}”
              </li>
            ))}
          </ul>
        )}
        {candidate.achievements.length > 0 && <AchievementList achievements={candidate.achievements} />}
        {candidate.personal_notes.length > 0 && (
          <section aria-label="About them" className="space-y-1">
            <p className="text-xs text-muted-foreground">In their own words. Never used to rank them.</p>
            <PersonalNoteList notes={candidate.personal_notes} />
          </section>
        )}
      </div>
    </details>
  )
}
