import { useSyncExternalStore } from 'react'

/**
 * Who is signed in on each side, kept in this browser.
 *
 * There are no passwords yet: signing in only remembers which candidate or which
 * company this browser is, so each side's pages show one account's own things. A
 * candidate account is a candidate's name; an employer account is a company, whose
 * jobs it sees (see `GET /employers`).
 */
export type Side = 'candidate' | 'employer'

const KEYS: Record<Side, string> = {
  candidate: 'unapply.account.candidate',
  employer: 'unapply.account.employer',
}

const listeners = new Set<() => void>()

function notify() {
  for (const listener of listeners) listener()
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  // Another tab signing in or out changes this one too.
  window.addEventListener('storage', listener)
  return () => {
    listeners.delete(listener)
    window.removeEventListener('storage', listener)
  }
}

/** The account signed in on a side, or null. */
export function signedIn(side: Side): string | null {
  try {
    return window.localStorage.getItem(KEYS[side])
  } catch {
    // Storage can be off (private windows in some browsers): then no one is remembered.
    return null
  }
}

/** Sign a side in as an account, replacing whoever was signed in. */
export function signIn(side: Side, account: string) {
  if (signedIn(side) === account) return
  try {
    window.localStorage.setItem(KEYS[side], account)
  } catch {
    return
  }
  notify()
}

/** Sign a side out. */
export function signOut(side: Side) {
  try {
    window.localStorage.removeItem(KEYS[side])
  } catch {
    return
  }
  notify()
}

/** The account signed in on a side, kept up to date. */
export function useAccount(side: Side): string | null {
  return useSyncExternalStore(
    subscribe,
    () => signedIn(side),
    () => null,
  )
}
