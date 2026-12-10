import { useSyncExternalStore } from 'react'

import { api } from '@/lib/api'

/**
 * How many messages the signed-in company hasn't read, for the header's Messages link.
 *
 * The header needs the count on every employer page, so it is kept here rather than
 * loaded by each page. It is for one company at a time: a count of another company
 * is never shown.
 */
type Count = { company: string; count: number }

let current: Count | null = null
const listeners = new Set<() => void>()

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

/** The unread count for a company, or 0 when it isn't known (or no one is signed in). */
export function useUnread(company: string | null): number {
  const snapshot = useSyncExternalStore(
    subscribe,
    () => current,
    () => null,
  )
  return company && snapshot?.company === company ? snapshot.count : 0
}

/**
 * Reload the unread count of a company from the server, which counts it without the threads.
 *
 * A failed load keeps the count shown before: the count is a convenience in the header,
 * and the Messages page reports its own errors.
 */
export async function refreshUnread(company: string): Promise<void> {
  let unread
  try {
    ;({ unread } = await api.employerUnread(company))
  } catch {
    return
  }
  current = { company, count: unread }
  for (const listener of listeners) listener()
}
