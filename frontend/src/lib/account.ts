import { useSyncExternalStore } from 'react'

import { api, onUnauthorised } from '@/lib/api'

/**
 * Who is signed in on each side.
 *
 * The server decides: each side has its own session cookie, which scripts can't read,
 * so this only holds what `GET /auth/me` said, or what signing in or out changed
 * since. A candidate account is a candidate's name; an employer account is a company,
 * whose jobs it sees.
 */
export type Side = 'candidate' | 'employer'

/** A name, null for signed out, undefined while the server hasn't said. */
type Accounts = Record<Side, string | null | undefined>

const UNKNOWN: Accounts = { candidate: undefined, employer: undefined }

let accounts: Accounts = UNKNOWN
let loading = false
const listeners = new Set<() => void>()

function set(changes: Partial<Accounts>) {
  accounts = { ...accounts, ...changes }
  for (const listener of listeners) listener()
}

/** Ask the server who is signed in, as after a demo signed the browser in. */
export async function refreshAccounts(): Promise<void> {
  try {
    const me = await api.me()
    set({ candidate: me.candidate?.name ?? null, employer: me.employer?.name ?? null })
  } catch {
    // The server can't be reached: keep what we knew, and show the sign-in if nothing.
    set({ candidate: accounts.candidate ?? null, employer: accounts.employer ?? null })
  }
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  if (!loading && (accounts.candidate === undefined || accounts.employer === undefined)) {
    loading = true
    void refreshAccounts().finally(() => {
      loading = false
    })
  }
  return () => {
    listeners.delete(listener)
  }
}

/** The account signed in on a side, or null. */
export function signedIn(side: Side): string | null {
  return accounts[side] ?? null
}

/** Remember that the server signed a side in. */
export function signIn(side: Side, account: string) {
  set({ [side]: account })
}

/** Sign a side out, here and on the server. */
export function signOut(side: Side) {
  set({ [side]: null })
  // If the server can't be reached, the next load shows the session again.
  api.logout(side).catch(() => {})
}

/** Set both sides at once, without asking the server: for tests. */
export function resetAccounts(to: null | undefined = undefined) {
  accounts = { candidate: to, employer: to }
}

/** The account signed in on a side, kept up to date; undefined until known. */
export function useAccount(side: Side): string | null | undefined {
  return useSyncExternalStore(
    subscribe,
    () => accounts[side],
    () => undefined,
  )
}

// A session that ended (expired, or signed out in another tab) shows as signed out.
onUnauthorised((side) => set({ [side]: null }))
