import { Briefcase, House, LogOut, Sprout, UserRound } from 'lucide-react'
import { Suspense } from 'react'
import { Navigate, NavLink, Outlet, useNavigate } from 'react-router'

import { Loading } from '@/components/states'
import { Button } from '@/components/ui/button'
import { signOut, useAccount } from '@/lib/account'
import { cn } from '@/lib/utils'
import { Avatar, Logo, ThemeToggle } from '@/v2/components/brand'

const NAV = [
  { to: '/v2/candidate', label: 'Home', icon: House, end: true },
  { to: '/v2/candidate/jobs', label: 'Jobs', icon: Briefcase },
  { to: '/v2/candidate/grow', label: 'Grow', icon: Sprout },
  { to: '/v2/candidate/profile', label: 'Profile', icon: UserRound },
]

/** The candidate app's frame for everyday use: Home · Jobs · Grow · Profile. */
export function CandidateShell() {
  const navigate = useNavigate()
  const name = useAccount('candidate')
  if (!name) return <Navigate to="/v2/sign-in" replace />
  return (
    <div className="min-h-svh">
      {/* No blur on phones: it would trap the fixed bottom nav inside the header. */}
      <header className="sticky top-0 z-40 border-t-[3px] border-b border-t-ring bg-background sm:bg-background/85 sm:backdrop-blur">
        <div className="mx-auto flex h-16 max-w-6xl items-center gap-6 px-6">
          <Logo to="/v2/candidate" />
          <nav aria-label="Main" className="flex flex-1 gap-1 max-sm:fixed max-sm:inset-x-0 max-sm:bottom-0 max-sm:justify-around max-sm:border-t max-sm:bg-background max-sm:p-1">
            {NAV.map(({ to, label, icon: Icon, end }) => (
              <NavLink
                key={to}
                to={to}
                end={end}
                className={({ isActive }) =>
                  cn(
                    'flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium outline-none transition-colors focus-visible:ring-3 focus-visible:ring-ring/50 max-sm:flex-col max-sm:gap-0.5 max-sm:text-xs',
                    isActive ? 'bg-accent text-accent-foreground' : 'text-muted-foreground hover:bg-muted hover:text-foreground',
                  )
                }
              >
                <Icon className="size-4" aria-hidden />
                {label}
              </NavLink>
            ))}
          </nav>
          <div className="ml-auto flex items-center gap-1">
            <ThemeToggle />
            <NavLink
              to="/v2/candidate/settings"
              aria-label={`Settings: signed in as ${name}`}
              title="Settings"
              className={({ isActive }) =>
                cn(
                  'flex items-center gap-2 rounded-lg px-2 py-1 text-sm font-medium outline-none transition-colors hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50',
                  isActive && 'bg-accent text-accent-foreground',
                )
              }
            >
              <Avatar initials={name.slice(0, 2).toUpperCase()} />
              <span className="max-md:sr-only">{name}</span>
            </NavLink>
            <Button variant="ghost" size="icon" aria-label="Sign out" onClick={() => {
                signOut('candidate')
                navigate('/v2')
              }}>
              <LogOut aria-hidden />
            </Button>
          </div>
        </div>
      </header>
      <main id="main" className="mx-auto max-w-6xl px-6 py-10 max-sm:pb-24">
        <Suspense fallback={<Loading />}>
          <Outlet />
        </Suspense>
      </main>
    </div>
  )
}
