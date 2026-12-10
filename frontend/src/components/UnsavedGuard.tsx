import { useBeforeUnload, useBlocker } from 'react-router'

import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { Button } from '@/components/ui/button'
import { signIn, type Side } from '@/lib/account'

/**
 * While a page has changes that aren't saved, ask before leaving it: a dialog for
 * links and the back button inside the app, and the browser's own question for
 * closing or reloading the tab. Needs a data router.
 */
export function UnsavedGuard({
  dirty,
  what,
  side,
  account,
}: {
  dirty: boolean
  /** What leaving loses, as the start of a sentence: "2 changed levels". */
  what: string
  side: Side
  /** The account the page belongs to, if any. */
  account: string | null | undefined
}) {
  // Only another page loses anything: tabs and filters in the address don't.
  const blocker = useBlocker(
    ({ currentLocation, nextLocation }) => dirty && currentLocation.pathname !== nextLocation.pathname,
  )
  useBeforeUnload((event) => {
    if (dirty) event.preventDefault()
  })

  function stay() {
    // "Sign out" signs out before it leaves; staying on the page means staying signed in.
    if (account) signIn(side, account)
    blocker.reset?.()
  }

  return (
    <AlertDialog open={blocker.state === 'blocked'} onOpenChange={(open) => !open && stay()}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Leave without saving?</AlertDialogTitle>
          <AlertDialogDescription>{what} will be lost.</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Stay</AlertDialogCancel>
          {/* Not an AlertDialogAction, which would also close the dialog as "Stay" does. */}
          <Button variant="destructive" onClick={() => blocker.proceed?.()}>
            Leave
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}
