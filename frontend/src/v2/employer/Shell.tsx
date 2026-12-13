import { Briefcase, Building2, House, LogOut, MessagesSquare } from 'lucide-react'
import { Suspense } from 'react'
import { Navigate, NavLink, Outlet, useLocation, useNavigate } from 'react-router'

import { Loading } from '@/components/states'
import { Button } from '@/components/ui/button'
import { signOut, useAccount } from '@/lib/account'
import { api } from '@/lib/api'
import { useResource } from '@/lib/useResource'
import { cn } from '@/lib/utils'
import { CompanyMark, Logo, ThemeToggle } from '@/v2/components/brand'
import type { EmployerContext } from '@/v2/employer/context'
import { useSide } from '@/v2/useSide'

const NAV = [
  { to: '/v2/employer', label: 'Home', icon: House, end: true },
  { to: '/v2/employer/jobs', label: 'Jobs', icon: Briefcase },
  { to: '/v2/employer/messages', label: 'Messages', icon: MessagesSquare },
  { to: '/v2/employer/company', label: 'Company', icon: Building2 },
]

/**
 * The employer app's frame: Home · Jobs · Messages · Company, in the employer's
 * accent, with a stripe of it along the top so either side is told apart at a glance.
 */
export function EmployerShell() {
  useSide('employer')
  const navigate = useNavigate()
  const company = useAccount('employer')
  const { pathname, search } = useLocation()
  // Counted again on every page, so reading a thread clears the badge.
  const threads = useResource(() => (company ? api.employerThreads(company) : Promise.resolve([])), `${company}:${pathname}${search}`)
  if (!company) return <Navigate to="/v2/employer/sign-in" replace />
  const unread = threads.data?.reduce((n, t) => n + t.unread, 0) ?? 0
  const context: EmployerContext = { company, refreshUnread: () => void threads.reload() }
  return (
    <div data-side="employer" className="min-h-svh">
      {/* No blur on phones: it would trap the fixed bottom nav inside the header. */}
      <header className="sticky top-0 z-40 border-t-[3px] border-b border-t-ring bg-background sm:bg-background/85 sm:backdrop-blur">
        <div className="mx-auto flex h-16 max-w-6xl items-center gap-6 px-6">
          <Logo side="employer" to="/v2/employer" />
          <nav
            aria-label="Main"
            className="flex flex-1 gap-1 max-sm:fixed max-sm:inset-x-0 max-sm:bottom-0 max-sm:justify-around max-sm:border-t max-sm:bg-background max-sm:p-1"
          >
            {NAV.map(({ to, label, icon: Icon, end }) => (
              <NavLink
                key={to}
                to={to}
                end={end}
                className={({ isActive }) =>
                  cn(
                    'relative flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium outline-none transition-colors focus-visible:ring-3 focus-visible:ring-ring/50 max-sm:flex-col max-sm:gap-0.5 max-sm:text-xs',
                    isActive ? 'bg-accent text-accent-foreground' : 'text-muted-foreground hover:bg-muted hover:text-foreground',
                  )
                }
              >
                <Icon className="size-4" aria-hidden />
                {label}
                {label === 'Messages' && unread > 0 && (
                  <span className="grid h-4.5 min-w-4.5 place-items-center rounded-full bg-ring px-1 text-[11px] leading-none font-semibold text-primary-foreground max-sm:absolute max-sm:top-0.5 max-sm:right-1/4">
                    {unread}
                    <span className="sr-only"> unread</span>
                  </span>
                )}
              </NavLink>
            ))}
          </nav>
          <div className="ml-auto flex items-center gap-1">
            <ThemeToggle />
            <span className="flex items-center gap-2 px-2 text-sm font-medium" aria-label={`Signed in as ${company}`}>
              <CompanyMark name={company} size="sm" />
              <span className="max-w-40 truncate max-md:sr-only">{company}</span>
            </span>
            <Button
              variant="ghost"
              size="icon"
              aria-label="Sign out"
              onClick={() => {
                signOut('employer')
                navigate('/v2')
              }}
            >
              <LogOut aria-hidden />
            </Button>
          </div>
        </div>
      </header>
      <main id="main" className="mx-auto max-w-6xl px-6 py-10 max-sm:pb-24">
        <Suspense fallback={<Loading />}>
          <Outlet context={context} />
        </Suspense>
      </main>
    </div>
  )
}
