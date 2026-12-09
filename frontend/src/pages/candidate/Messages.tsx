import { ChevronDown, ChevronUp, MessagesSquare } from 'lucide-react'
import { useId, useState } from 'react'
import { Link } from 'react-router'

import { MessageThread, UnreadBadge } from '@/components/MessageThread'
import { EmptyState, ErrorAlert, Loading, PageHeader } from '@/components/states'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { api } from '@/lib/api'
import { day } from '@/lib/format'
import type { CandidateThread } from '@/lib/types'
import { useResource } from '@/lib/useResource'
import { useCandidate } from '@/pages/candidate/context'

/** Every thread of the candidate, across the jobs that revealed them. */
export function Messages() {
  const { name } = useCandidate()
  // Keyed by the candidate, so no thread of another stays open.
  return <Threads key={name} name={name} />
}

/** Unread first, then the newest message (or reveal) first. */
function sortThreads(threads: CandidateThread[]): CandidateThread[] {
  const latest = (t: CandidateThread) => t.messages.at(-1)?.sent_at ?? t.revealed_at
  return [...threads].sort(
    (a, b) => Number(b.unread > 0) - Number(a.unread > 0) || latest(b).localeCompare(latest(a)),
  )
}

/** The threads keep their order while the page is open, so one doesn't move as it is read. */
function Threads({ name }: { name: string }) {
  const threads = useResource(async () => sortThreads(await api.candidateThreads(name)), name)
  const [open, setOpen] = useState<string | null>(null)

  function change(job: string, changed: (t: CandidateThread) => CandidateThread) {
    if (threads.data) threads.set(threads.data.map((t) => (t.job === job ? changed(t) : t)))
  }

  return (
    <>
      <PageHeader title="Messages">Your conversations with the employers that revealed you, across all jobs.</PageHeader>
      {!threads.data ? (
        threads.error ? (
          <ErrorAlert error={threads.error} title="Couldn't load the messages" />
        ) : (
          <Loading label="Loading the messages" />
        )
      ) : threads.data.length === 0 ? (
        <EmptyState
          icon={MessagesSquare}
          title="No conversations yet"
          action={
            <Button asChild>
              <Link to={`/candidates/${encodeURIComponent(name)}/jobs`}>See the jobs</Link>
            </Button>
          }
        >
          A thread starts once an employer reveals you.
        </EmptyState>
      ) : (
        <ul className="space-y-3" aria-label="Threads">
          {threads.data.map((t) => (
            <ThreadRow
              key={t.job}
              name={name}
              thread={t}
              open={open === t.job}
              onToggle={() => setOpen(open === t.job ? null : t.job)}
              onRead={() => change(t.job, (now) => ({ ...now, unread: 0 }))}
            />
          ))}
        </ul>
      )}
    </>
  )
}

function ThreadRow({
  name,
  thread,
  open,
  onToggle,
  onRead,
}: {
  name: string
  thread: CandidateThread
  open: boolean
  onToggle: () => void
  onRead: () => void
}) {
  const { job, company, title, messages } = thread
  const panelId = useId()
  const last = messages.at(-1)
  const who = company ?? 'An employer'
  const jobName = title ?? job
  return (
    <li>
      <Card className="gap-0 py-0" role="article" aria-label={`${who}, ${jobName}`}>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 px-5 py-4">
          <div className="min-w-0 flex-1 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="font-medium">{who}</h2>
              <UnreadBadge count={thread.unread} />
            </div>
            <p className="text-sm text-muted-foreground">
              {company ? (
                <Link
                  to={`/candidates/${encodeURIComponent(name)}/jobs/${encodeURIComponent(job)}`}
                  className="underline underline-offset-4 hover:text-foreground"
                >
                  {jobName}
                </Link>
              ) : (
                jobName
              )}
              {' · '}
              {last ? `Last message ${day(last.sent_at)}` : `No messages yet, revealed ${day(thread.revealed_at)}`}
            </p>
          </div>
          <Button
            variant="outline"
            size="sm"
            aria-expanded={open}
            aria-controls={panelId}
            aria-label={`${open ? 'Close' : 'Open'} the thread with ${who} about ${jobName}`}
            onClick={onToggle}
          >
            {open ? <ChevronUp aria-hidden /> : <ChevronDown aria-hidden />}
            {open ? 'Close' : 'Open'}
          </Button>
        </div>
        {open && (
          <div id={panelId} className="space-y-2 border-t px-5 py-4">
            <MessageThread
              label={`Thread with ${who}`}
              me="candidate"
              other={who}
              threadKey={`${name}:${job}`}
              load={() => api.candidateThread(name, job)}
              markRead={async () => {
                const read = await api.candidateRead(name, job)
                onRead()
                return read
              }}
              send={(text) => api.candidateSend(name, job, text)}
            />
          </div>
        )}
      </Card>
    </li>
  )
}
