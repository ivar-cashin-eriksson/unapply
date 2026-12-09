import type { Invitation } from '@/lib/types'

/** Invitations still waiting for an answer, and unread messages in them. */
export function invitationNews(invitations: Invitation[] | undefined) {
  const open = (invitations ?? []).filter((i) => !i.filled_at)
  const unanswered = open.filter((i) => i.answer === null).length
  const unread = open.reduce((n, i) => n + i.unread_messages, 0)
  const parts = [
    unanswered > 0 && `${unanswered} unanswered ${unanswered === 1 ? 'invitation' : 'invitations'}`,
    unread > 0 && `${unread} unread ${unread === 1 ? 'message' : 'messages'} from employers`,
  ]
  return { unanswered, unread, label: parts.filter(Boolean).join(' and ') }
}
