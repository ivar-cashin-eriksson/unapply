import { BadgeCheck, Briefcase, MessageSquare, Send, Sparkles, Trophy, type LucideIcon } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router'

import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import { cn } from '@/lib/utils'
import type { FeedKind } from '@/v2/dummy'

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

export interface Message {
  from: 'me' | 'them'
  text: string
  when: string
}

/** A conversation with an employer, kept inside the job it is about. */
export function MessageThread({ messages, them }: { messages: Message[]; them: string }) {
  const [list, setList] = useState(messages)
  const [draft, setDraft] = useState('')
  return (
    <div className="space-y-3">
      {list.length === 0 && <p className="text-sm text-muted-foreground">No messages yet. {them} can write once they reveal you.</p>}
      <ul className="space-y-2">
        {list.map((m, i) => (
          <li key={i} className={cn('flex flex-col', m.from === 'me' ? 'items-end' : 'items-start')}>
            <div
              className={cn(
                'max-w-[80%] rounded-2xl px-3.5 py-2 text-sm',
                m.from === 'me' ? 'rounded-br-md bg-primary text-primary-foreground' : 'rounded-bl-md bg-secondary',
              )}
            >
              {m.text}
            </div>
            <span className="mt-0.5 px-1 text-xs text-muted-foreground">
              {m.from === 'me' ? 'You' : them} · {m.when}
            </span>
          </li>
        ))}
      </ul>
      <form
        className="flex items-end gap-2"
        onSubmit={(e) => {
          e.preventDefault()
          if (!draft.trim()) return
          setList([...list, { from: 'me', text: draft.trim(), when: 'now' }])
          setDraft('')
        }}
      >
        <Textarea
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          placeholder={`Write to ${them}`}
          aria-label={`Message to ${them}`}
          rows={2}
          className="min-h-0"
        />
        <Button type="submit" size="icon-lg" aria-label="Send">
          <Send aria-hidden />
        </Button>
      </form>
    </div>
  )
}
