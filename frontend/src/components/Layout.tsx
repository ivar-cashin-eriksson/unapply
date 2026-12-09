import { Briefcase, Building2, LogOut, MessagesSquare, UserRound } from 'lucide-react'
import { useEffect } from 'react'
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router'

import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Toaster } from '@/components/ui/sonner'
import { signOut, useAccount, type Side } from '@/lib/account'
import { refreshUnread, useUnread } from '@/lib/unread'
import { cn } from '@/lib/utils'

const NAV = [
  { to: '/candidates', label: 'Candidates', icon: UserRound },
  { to: '/jobs', label: 'Employers', icon: Briefcase },
]

const SIDES: Record<Side, { home: string; label: string; icon: typeof UserRound }> = {
  candidate: { home: '/candidates', label: 'for candidates', icon: UserRound },
  employer: { home: '/jobs', label: 'for employers', icon: Building2 },
}

/**
 * The page frame: a header, and the page below.
 *
 * On the start page the header leads to both sides. Each side is its own app: its
 * header names the side and the account signed in, with no way across to the other
 * side, so a candidate never wanders into employers' pages or the other way round.
 */
export function Layout({ side }: { side?: Side }) {
  return (
    <div className="min-h-svh">
      <a
        href="#main"
        className="sr-only z-50 rounded-md bg-primary px-3 py-2 text-primary-foreground focus:not-sr-only focus:fixed focus:top-3 focus:left-3"
      >
        Skip to content
      </a>
      <header className="sticky top-0 z-40 border-b bg-background/80 backdrop-blur">
        <div className="mx-auto flex h-14 max-w-5xl items-center justify-between px-6">
          <Link
            to="/"
            className="flex items-center gap-2 rounded-md font-semibold tracking-tight outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
          >
            <span
              aria-hidden
              className="flex size-7 items-center justify-center rounded-lg bg-primary text-sm text-primary-foreground"
            >
              u
            </span>
            unapply
            {side && <span className="font-normal text-muted-foreground">{SIDES[side].label}</span>}
          </Link>
          {side ? <AccountMenu side={side} /> : <SideNav />}
        </div>
      </header>
      <main id="main" className="mx-auto max-w-5xl px-6 py-10">
        <Outlet />
      </main>
      <Toaster position="top-right" offset={{ top: '4.5rem' }} richColors closeButton />
    </div>
  )
}

/** The way in to each side, on the start page. */
function SideNav() {
  return (
    <nav aria-label="Main" className="flex gap-1">
      {NAV.map(({ to, label, icon: Icon }) => (
        <NavLink
          key={to}
          to={to}
          className={({ isActive }) =>
            cn(
              'flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm outline-none transition-colors focus-visible:ring-3 focus-visible:ring-ring/50',
              isActive
                ? 'bg-accent font-medium text-accent-foreground'
                : 'text-muted-foreground hover:bg-muted hover:text-foreground',
            )
          }
        >
          <Icon className="size-4" aria-hidden />
          {label}
        </NavLink>
      ))}
    </nav>
  )
}

/** Who is signed in on this side, and the way out. */
function AccountMenu({ side }: { side: Side }) {
  const account = useAccount(side)
  const navigate = useNavigate()
  const { pathname } = useLocation()
  const unread = useUnread(side === 'employer' ? account : null)
  const { home, icon: Icon } = SIDES[side]
  // Reloaded on each page change, so the count follows the messages read on other pages.
  useEffect(() => {
    if (side === 'employer' && account) void refreshUnread(account)
  }, [side, account, pathname])
  if (!account) return null
  return (
    <div className="flex min-w-0 items-center gap-2">
      {side === 'employer' && (
        <Button asChild variant="ghost" size="sm">
          <NavLink
            to="/jobs/messages"
            aria-label={unread > 0 ? `Messages, ${unread} unread` : undefined}
          >
            <MessagesSquare aria-hidden />
            <span className="sr-only sm:not-sr-only">Messages</span>
            {unread > 0 && (
              <Badge aria-hidden className="border-primary/40 text-primary" variant="secondary">
                {unread}
              </Badge>
            )}
          </NavLink>
        </Button>
      )}
      <Link
        to={home}
        aria-label={`Signed in as ${account}`}
        className="flex min-w-0 items-center gap-1.5 rounded-lg px-2 py-1 text-sm font-medium outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50"
      >
        <Icon className="size-4 shrink-0 text-primary" aria-hidden />
        <span className="truncate">{account}</span>
      </Link>
      <Button
        variant="ghost"
        size="sm"
        onClick={() => {
          signOut(side)
          navigate(home)
        }}
      >
        <LogOut aria-hidden /> Sign out
      </Button>
    </div>
  )
}
