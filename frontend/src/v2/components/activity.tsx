import { BadgeCheck, Briefcase, MessageSquare, Send, Sparkles, Trophy, type LucideIcon } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router'

import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import { describeError } from '@/lib/api'
import { MAX_MESSAGE_CHARS, type Message, type Sender, type Thread } from '@/lib/types'
import { useResource } from '@/lib/useResource'
import { cn } from '@/lib/utils'
import type { FeedKind } from '@/v2/listing'

const FEED_ICON: Record<FeedKind, LucideIcon> = {
  job: Sparkles,
  message: MessageSquare,
  stage: BadgeCheck,
  filled: Briefcase,
  rank: Trophy,
}

/** One line in "What's new". */
export function FeedItem({ kind, text, when, to }: { kind: FeedKind; text: string; when: string; to?: string }) {
  const Icon = FEED_ICON[kind]
  const body = (
    <>
      <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-secondary">
        <Icon className="size-4 text-muted-foreground" aria-hidden />
      </span>
      <span className="flex-1 text-sm">{text}</span>
      <span className="shrink-0 text-xs text-muted-foreground">{when}</span>
    </>
  )
  const className = 'flex items-center gap-3 rounded-lg px-2 py-2'
  return to ? (
    <Link to={to} className={cn(className, 'outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50')}>
      {body}
    </Link>
  ) : (
    <div className={className}>{body}</div>
  )
}

/** "14:05" today, else "3 Dec, 14:05". */
function sentAt(iso: string, now = new Date()): string {
  const d = new Date(iso)
  const time = d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })
  return d.toDateString() === now.toDateString() ? time : `${d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}, ${time}`
}

/**
 * A conversation between a candidate and an employer that revealed them, kept inside
 * the job it is about: oldest first, a box to write in. `me` says whose side the
 * page is on. Opening it marks the other side's messages read; those that were
 * unread say "New" until it is opened again.
 */
export function MessageThread({
  them,
  me = 'candidate',
  threadKey,
  load,
  markRead,
  send,
  onRead,
  onSent,
  sendLabel = 'Send',
  empty,
}: {
  /** What to call the other side, such as "Fjord Grocery ApS" or a candidate's name. */
  them: string
  /** Whose side the page is on. */
  me?: Sender
  /** Changes when the thread does. */
  threadKey: string
  load: () => Promise<Thread>
  markRead: () => Promise<Thread>
  send: (text: string) => Promise<Message>
  /** Called once the other side's messages are marked read, to update unread counts. */
  onRead?: () => void
  /** Called with a message once it is sent. */
  onSent?: (message: Message) => void
  /** Names the send button for screen readers, such as "Send invitation". */
  sendLabel?: string
  /** What to say while there are no messages. */
  empty?: string
}) {
  const thread = useResource(load, threadKey)
  const [fresh, setFresh] = useState<Set<number>>(new Set())
  const [draft, setDraft] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const list = useRef<HTMLOListElement>(null)

  const data = thread.data
  useEffect(() => {
    if (!data || data.unread === 0) return
    const unread = data.messages.filter((m) => m.sender !== me && m.read_at === null)
    markRead().then(
      (read) => {
        setFresh(new Set(unread.map((m) => m.id)))
        thread.set(read)
        onRead?.()
      },
      () => undefined, // Still unread: marked next time.
    )
    // Only when the thread itself changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data])
  const count = data?.messages.length ?? 0
  useEffect(() => {
    if (list.current) list.current.scrollTop = list.current.scrollHeight
  }, [count])

  const submit = async () => {
    if (!draft.trim() || busy || !data) return
    setBusy(true)
    setError(null)
    try {
      const sent = await send(draft.trim())
      thread.set({ messages: [...data.messages, sent], unread: 0 })
      setDraft('')
      onSent?.(sent)
    } catch (e) {
      setError(describeError(e))
    } finally {
      setBusy(false)
    }
  }

  if (thread.error) return <p role="alert" className="text-sm text-destructive">{describeError(thread.error)}</p>
  if (!data) return <p className="text-sm text-muted-foreground">Loading the messages…</p>
  const tooLong = draft.trim().length > MAX_MESSAGE_CHARS
  return (
    <div className="space-y-3">
      {data.messages.length === 0 ? (
        <p className="text-sm text-muted-foreground">{empty ?? `No messages yet. Write the first to ${them}: they see it here, no email is sent.`}</p>
      ) : (
        <ol ref={list} className="max-h-96 space-y-2 overflow-y-auto pr-1" aria-label={`Messages with ${them}`}>
          {data.messages.map((m) => {
            const mine = m.sender === me
            return (
              <li key={m.id} className={cn('flex flex-col', mine ? 'items-end' : 'items-start')}>
                <div
                  className={cn(
                    'max-w-[85%] rounded-2xl px-3.5 py-2 text-sm break-words whitespace-pre-wrap',
                    mine ? 'rounded-br-md bg-primary text-primary-foreground' : 'rounded-bl-md bg-secondary',
                  )}
                >
                  <span className="sr-only">{mine ? 'You' : them} wrote: </span>
                  {m.text}
                </div>
                <span className="mt-0.5 px-1 text-xs text-muted-foreground">
                  {mine ? 'You' : them} · {sentAt(m.sent_at)}
                  {fresh.has(m.id) && <span className="ml-1.5 font-semibold text-accent-foreground">New</span>}
                </span>
              </li>
            )
          })}
        </ol>
      )}
      <form
        className="space-y-1.5"
        onSubmit={(e) => {
          e.preventDefault()
          void submit()
        }}
      >
        <div className="flex items-end gap-2">
          <Textarea
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) void submit()
            }}
            placeholder={`Write to ${them}`}
            aria-label={`Message to ${them}`}
            rows={2}
            className="min-h-0"
          />
          <Button type="submit" size="icon-lg" aria-label={sendLabel} disabled={busy || !draft.trim() || tooLong}>
            <Send aria-hidden />
          </Button>
        </div>
        {tooLong && <p className="text-xs text-destructive">A message is at most {MAX_MESSAGE_CHARS} characters.</p>}
        {error && <p role="alert" className="text-xs text-destructive">{error}</p>}
      </form>
    </div>
  )
}
