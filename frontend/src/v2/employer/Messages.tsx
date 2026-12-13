import { ArrowLeft, ArrowRight, MessageSquare } from 'lucide-react'
import { Link, useSearchParams } from 'react-router'

import { ErrorAlert, Loading } from '@/components/states'
import { Button } from '@/components/ui/button'
import { api } from '@/lib/api'
import type { EmployerThread } from '@/lib/types'
import { useResource } from '@/lib/useResource'
import { cn } from '@/lib/utils'
import { MessageThread } from '@/v2/components/activity'
import { Avatar } from '@/v2/components/brand'
import { EmptyState, PageHeader, Panel } from '@/v2/components/layout'
import { initials, threadUrl, useEmployer } from '@/v2/employer/context'
import { ago } from '@/v2/listing'

const keyOf = (t: EmployerThread) => `${t.job}/${t.profile_id}`

/**
 * Every conversation with a revealed candidate, newest first, and the one picked.
 * On a phone, the list and the conversation take turns.
 */
export function EmployerMessages() {
  const { company, refreshUnread } = useEmployer()
  const [params, setParams] = useSearchParams()
  const threads = useResource(() => api.employerThreads(company), company)
  if (threads.error) return <ErrorAlert error={threads.error} title="Couldn't load your messages" />
  if (!threads.data) return <Loading />
  const last = (t: EmployerThread) => t.messages.at(-1)?.sent_at ?? t.revealed_at
  const all = [...threads.data].sort((a, b) => last(b).localeCompare(last(a)))
  const picked = all.find((t) => keyOf(t) === params.get('thread')) ?? null
  const shown = picked ?? all[0] ?? null

  return (
    <div>
      <PageHeader title="Messages" description="With the candidates you revealed. They see your messages on their Home; no email is sent." />
      {all.length === 0 ? (
        <EmptyState icon={MessageSquare} title="No conversations yet">
          Reveal a candidate on one of your jobs to message them.
        </EmptyState>
      ) : (
        <div className="grid grid-cols-1 gap-6 md:grid-cols-[18rem_minmax(0,1fr)]">
          <ul className={cn('space-y-1', picked && 'max-md:hidden')} aria-label="Conversations">
            {all.map((t) => {
              const end = t.messages.at(-1)
              const on = shown !== null && keyOf(t) === keyOf(shown)
              return (
                <li key={keyOf(t)}>
                  <button
                    type="button"
                    onClick={() => setParams({ thread: keyOf(t) })}
                    aria-current={on ? 'true' : undefined}
                    className={cn(
                      'flex w-full items-start gap-3 rounded-lg px-3 py-2.5 text-left outline-none transition-colors hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50',
                      on && 'bg-accent text-accent-foreground hover:bg-accent',
                    )}
                  >
                    <Avatar initials={initials(t.name)} />
                    <span className="min-w-0 flex-1">
                      <span className="flex items-baseline justify-between gap-2">
                        <span className={cn('truncate text-sm', t.unread ? 'font-semibold' : 'font-medium')}>{t.name}</span>
                        {end && <span className="shrink-0 text-xs text-muted-foreground">{ago(end.sent_at)}</span>}
                      </span>
                      <span className="block truncate text-xs text-muted-foreground">{t.title ?? t.job}</span>
                      <span className={cn('block truncate text-xs', t.unread ? 'text-foreground' : 'text-muted-foreground')}>
                        {end ? `${end.sender === 'employer' ? 'You: ' : ''}${end.text}` : t.invitation_pending ? 'Found: invite them to connect' : 'No messages yet'}
                      </span>
                    </span>
                    {t.unread > 0 && (
                      <span className="mt-1 grid h-4.5 min-w-4.5 place-items-center rounded-full bg-ring px-1 text-[11px] leading-none font-semibold text-primary-foreground">
                        {t.unread}
                        <span className="sr-only"> unread</span>
                      </span>
                    )}
                  </button>
                </li>
              )
            })}
          </ul>
          {shown && (
            <Panel className={cn('min-w-0 space-y-4', !picked && 'max-md:hidden')}>
              <div className="flex flex-wrap items-center gap-3 border-b pb-3">
                <Button variant="ghost" size="icon-sm" className="md:hidden" aria-label="All conversations" onClick={() => setParams({})}>
                  <ArrowLeft aria-hidden />
                </Button>
                <Avatar initials={initials(shown.name)} />
                <div className="min-w-0 flex-1">
                  <div className="font-medium">{shown.name}</div>
                  <div className="truncate text-xs text-muted-foreground">
                    {shown.title ?? shown.job}
                    {shown.found && ' · found in a search'}
                  </div>
                </div>
                <Button variant="outline" size="sm" asChild>
                  <Link to={threadUrl(shown)}>
                    {shown.found ? 'See in Find' : 'Their profile'} <ArrowRight aria-hidden />
                  </Link>
                </Button>
              </div>
              <MessageThread
                key={keyOf(shown)}
                them={shown.name}
                me="employer"
                threadKey={keyOf(shown)}
                load={() => api.employerThread(shown.job, shown.profile_id)}
                markRead={() => api.employerRead(shown.job, shown.profile_id)}
                send={(text) => api.employerSend(shown.job, shown.profile_id, text)}
                onRead={() => {
                  refreshUnread()
                  void threads.reload()
                }}
                onSent={() => void threads.reload()}
                sendLabel={shown.invitation_pending ? 'Send invitation' : 'Send'}
                empty={
                  shown.invitation_pending
                    ? `Write ${shown.name} why the job could suit them: your first message is the invitation to connect.`
                    : undefined
                }
              />
            </Panel>
          )}
        </div>
      )}
    </div>
  )
}
