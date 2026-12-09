import { ChevronDown, ChevronUp, MessagesSquare } from 'lucide-react'
import { useId, useState } from 'react'
import { Link, Navigate } from 'react-router'

import { MessageThread, UnreadBadge } from '@/components/MessageThread'
import { EmptyState, ErrorAlert, Loading, PageHeader } from '@/components/states'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { useAccount } from '@/lib/account'
import { api } from '@/lib/api'
import { day } from '@/lib/format'
import type { EmployerThread, Message } from '@/lib/types'
import { refreshUnread } from '@/lib/unread'
import { useResource } from '@/lib/useResource'

/** Every thread on the signed-in company's jobs. */
export function Messages() {
  const account = useAccount('employer')
  if (!account) return <Navigate to="/jobs" replace />
  // Keyed by the account, so no thread of another company stays open.
  return <Threads key={account} company={account} />
}

/**
 * The threads, unread first, then newest. They keep that order while the page is
 * open, so one doesn't move away as it is read or written in.
 */
function Threads({ company }: { company: string }) {
  const threads = useResource(() => api.employerThreads(company), company)
  const [open, setOpen] = useState<string | null>(null)

  function change(key: string, changed: (t: EmployerThread) => EmployerThread) {
    if (threads.data) threads.set(threads.data.map((t) => (keyOf(t) === key ? changed(t) : t)))
  }

  return (
    <>
      <PageHeader title="Messages">
        Your conversations with the candidates you revealed, across the jobs of {company}.
      </PageHeader>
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
              <Link to="/jobs">See your jobs</Link>
            </Button>
          }
        >
          A thread starts once you reveal a candidate, on a job's shortlist or Find step.
        </EmptyState>
      ) : (
        <ul className="space-y-3" aria-label="Threads">
          {threads.data.map((t) => {
            const key = keyOf(t)
            return (
              <ThreadRow
                key={key}
                thread={t}
                open={open === key}
                onToggle={() => setOpen(open === key ? null : key)}
                onRead={(read) => {
                  change(key, (now) => ({ ...now, ...read }))
                  void refreshUnread(company)
                }}
                onSent={(sent) =>
                  change(key, (now) => ({
                    ...now,
                    messages: [...now.messages, sent],
                    invitation_pending: false,
                  }))
                }
              />
            )
          })}
        </ul>
      )}
    </>
  )
}

function ThreadRow({
  thread,
  open,
  onToggle,
  onRead,
  onSent,
}: {
  thread: EmployerThread
  open: boolean
  onToggle: () => void
  onRead: (read: Pick<EmployerThread, 'messages' | 'unread'>) => void
  onSent: (sent: Message) => void
}) {
  const { job, title, profile_id: profileId, name, messages } = thread
  const panelId = useId()
  const last = messages.at(-1)
  const jobName = title ?? job
  return (
    <li>
      <Card className="gap-0 py-0" role="article" aria-label={`${name}, ${jobName}`}>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 px-5 py-4">
          <div className="min-w-0 flex-1 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="font-medium">{name}</h2>
              <UnreadBadge count={thread.unread} />
            </div>
            <p className="text-sm text-muted-foreground">
              <Link
                to={`/jobs/${job}/${thread.found ? 'find' : 'shortlist'}`}
                className="underline underline-offset-4 hover:text-foreground"
              >
                {jobName}
              </Link>
              {title && ` (${job})`}
              {' · '}
              {last ? `Last message ${day(last.sent_at)}` : `No messages yet, revealed ${day(thread.revealed_at)}`}
            </p>
          </div>
          <Button
            variant="outline"
            size="sm"
            aria-expanded={open}
            aria-controls={panelId}
            aria-label={`${open ? 'Close' : 'Open'} the thread with ${name} about ${jobName}`}
            onClick={onToggle}
          >
            {open ? <ChevronUp aria-hidden /> : <ChevronDown aria-hidden />}
            {open ? 'Close' : 'Open'}
          </Button>
        </div>
        {open && (
          <div id={panelId} className="space-y-2 border-t px-5 py-4">
            {thread.invitation_pending && (
              <p className="text-sm">Your first message is the invitation to connect. They can reply without connecting.</p>
            )}
            <MessageThread
              label={`Thread with ${name}`}
              me="employer"
              other={name}
              threadKey={keyOf(thread)}
              load={() => api.employerThread(job, profileId)}
              markRead={async () => {
                const read = await api.employerRead(job, profileId)
                onRead(read)
                return read
              }}
              send={async (text) => {
                const sent = await api.employerSend(job, profileId, text)
                onSent(sent)
                return sent
              }}
              sendLabel={thread.invitation_pending ? 'Send invitation' : 'Send'}
            />
          </div>
        )}
      </Card>
    </li>
  )
}

function keyOf(thread: EmployerThread): string {
  return `${thread.job}:${thread.profile_id}`
}
