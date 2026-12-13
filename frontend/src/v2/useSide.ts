import { useEffect } from 'react'

import type { Side } from '@/lib/account'

/**
 * Give the page a side's look while the component is mounted: the employer side
 * has its own accent (`theme.css`). Set on <html>, so dialogs, menus and tooltips,
 * which render outside the page, take it too.
 */
export function useSide(side: Side) {
  useEffect(() => {
    const root = document.documentElement
    const before = root.dataset.side
    root.dataset.side = side
    return () => {
      if (before) root.dataset.side = before
      else delete root.dataset.side
    }
  }, [side])
}
