import { useEffect, type ReactNode } from 'react'
import { useLocation, useNavigate } from 'react-router'

import { signOut, type Side } from '@/lib/account'

/**
 * A side's start page, which signs out when "Sign out" brought you here. Signing out
 * only after leaving means a page that asks about unsaved changes can still be kept,
 * with its session.
 */
export function SignOutFirst({ side, children }: { side: Side; children: ReactNode }) {
  const location = useLocation()
  const navigate = useNavigate()
  const leaving = (location.state as { signOut?: boolean } | null)?.signOut === true
  useEffect(() => {
    if (!leaving) return
    signOut(side)
    navigate(location.pathname, { replace: true, state: null })
  }, [leaving, side, navigate, location.pathname])
  return leaving ? null : children
}
