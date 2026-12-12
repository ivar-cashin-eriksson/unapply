import { ArrowRight, Building2, Palette, UserRound } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router'

import { Button } from '@/components/ui/button'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { Logo, ThemeToggle } from '@/v2/components/brand'
import { LaterPanel } from '@/v2/components/later'

/** The way in: pick your side, then create an account or sign in. */
export function Start() {
  const [side, setSide] = useState<'candidate' | 'employer'>('candidate')
  return (
    <div className="flex min-h-svh flex-col">
      <header className="mx-auto flex h-16 w-full max-w-6xl items-center justify-between px-6">
        <Logo />
        <div className="flex items-center gap-1">
          <Button asChild variant="ghost" size="sm">
            <Link to="/v2/components"><Palette aria-hidden /> Components</Link>
          </Button>
          <ThemeToggle />
        </div>
      </header>
      <main id="main" className="mx-auto flex w-full max-w-xl flex-1 flex-col justify-center gap-8 px-6 pb-20">
        <div className="space-y-3 text-center">
          <h1 className="text-5xl font-semibold tracking-tight">Apply without applying.</h1>
          <p className="text-lg text-muted-foreground">
            {side === 'candidate'
              ? 'Upload once. Connect to the jobs you want in one click. You write only when an employer asks.'
              : 'A short, explained shortlist instead of a pile of cover letters.'}
          </p>
        </div>
        <ToggleGroup
          type="single"
          value={side}
          onValueChange={(v) => v && setSide(v as typeof side)}
          variant="outline"
          className="mx-auto"
          aria-label="I am"
        >
          <ToggleGroupItem value="candidate" className="px-4"><UserRound aria-hidden /> Looking for a job</ToggleGroupItem>
          <ToggleGroupItem value="employer" className="px-4"><Building2 aria-hidden /> Hiring</ToggleGroupItem>
        </ToggleGroup>
        {side === 'candidate' ? (
          <div className="flex flex-col gap-3 sm:flex-row sm:justify-center">
            <Button asChild size="lg">
              <Link to="/v2/candidate/setup/account">Create an account <ArrowRight aria-hidden /></Link>
            </Button>
            <Button asChild size="lg" variant="outline">
              <Link to="/v2/sign-in">Sign in</Link>
            </Button>
          </div>
        ) : (
          <LaterPanel title="The employer side is next">
            It will share this design with its own accent colour. Until then, the current employer pages are at{' '}
            <Link to="/jobs" className="underline">/jobs</Link>.
          </LaterPanel>
        )}
      </main>
    </div>
  )
}
