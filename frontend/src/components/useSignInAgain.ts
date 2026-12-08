import { useEffect, useRef } from 'react'
import { useNavigate } from 'react-router'

import { useAccount, type Side } from '@/lib/account'
import { ApiError } from '@/lib/api'

const HOME: Record<Side, string> = { candidate: '/candidates', employer: '/jobs' }

/**
 * Go to the side's sign-in when a page needs a session there is none of: the page
 * couldn't load without one, or the one it had ended.
 */
export function useSignInAgain(side: Side, error: unknown) {
  const account = useAccount(side)
  const navigate = useNavigate()
  const had = useRef(false)
  const refused = error instanceof ApiError && error.status === 401
  useEffect(() => {
    if (account) had.current = true
    else if (account === null && (had.current || refused)) navigate(HOME[side])
  }, [account, refused, side, navigate])
}
