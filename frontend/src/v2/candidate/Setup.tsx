import { ArrowLeft, ArrowRight, FileText, GitBranch, X } from 'lucide-react'
import { useState } from 'react'
import { Link, Navigate, useNavigate, useParams } from 'react-router'

import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { Logo, ThemeToggle } from '@/v2/components/brand'
import { Panel } from '@/v2/components/layout'
import { LevelHelp, LevelMeter } from '@/v2/components/level'
import { ClaimItem } from '@/v2/components/profile'
import { DropZone, SourceTile, Stepper } from '@/v2/components/setup'
import { EXPERIENCES, QUESTIONS, SKILLS } from '@/v2/dummy'

const STEPS = [
  { path: 'account', label: 'Account' },
  { path: 'material', label: 'Material' },
  { path: 'review', label: 'Review profile' },
  { path: 'questions', label: 'Questions' },
] as const

/** LinkedIn has no icon in lucide: its "in" mark, drawn as text. */
function LinkedInMark({ className }: { className?: string }) {
  return (
    <span className={`flex items-center justify-center rounded bg-chart-2 text-xs font-bold text-white ${className ?? ''}`}>in</span>
  )
}

/** Creating an account, once: sign up, add material, approve the profile, answer questions. */
export function Setup() {
  const { step } = useParams()
  const navigate = useNavigate()
  const index = STEPS.findIndex((s) => s.path === step)
  if (index < 0) return <Navigate to="/v2/candidate/setup/account" replace />
  const next = () => navigate(index + 1 < STEPS.length ? `/v2/candidate/setup/${STEPS[index + 1].path}` : '/v2/candidate')
  const back = index > 0 ? `/v2/candidate/setup/${STEPS[index - 1].path}` : '/v2'

  return (
    <div className="min-h-svh">
      <header className="mx-auto flex h-16 max-w-3xl items-center justify-between px-6">
        <Logo />
        <ThemeToggle />
      </header>
      <main id="main" className="mx-auto max-w-3xl space-y-8 px-6 py-8">
        <Stepper steps={STEPS.map((s) => s.label)} current={index} />
        {step === 'account' && <Account />}
        {step === 'material' && <Material />}
        {step === 'review' && <Review />}
        {step === 'questions' && <Questions />}
        <div className="flex items-center justify-between border-t pt-6">
          <Button asChild variant="ghost">
            <Link to={back}><ArrowLeft aria-hidden /> Back</Link>
          </Button>
          <div className="flex gap-2">
            {step === 'questions' && <Button variant="outline" onClick={next}>Skip for now</Button>}
            <Button onClick={next} size="lg">
              {{ account: 'Create account', material: 'Build my profile', review: 'Approve profile', questions: 'Finish' }[step!]}
              <ArrowRight aria-hidden />
            </Button>
          </div>
        </div>
      </main>
    </div>
  )
}

function StepTitle({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="space-y-1">
      <h1 className="text-3xl font-semibold tracking-tight">{title}</h1>
      <p className="text-muted-foreground">{children}</p>
    </div>
  )
}

function Account() {
  return (
    <div className="space-y-6">
      <StepTitle title="Create your account">Upload once, and stop writing applications nobody reads.</StepTitle>
      <Panel className="space-y-4">
        <div className="space-y-2">
          <Label htmlFor="username">Username</Label>
          <Input id="username" placeholder="alexl" />
        </div>
        <div className="space-y-2">
          <Label htmlFor="email">Email</Label>
          <Input id="email" type="email" placeholder="alex@example.com" />
        </div>
        <div className="space-y-2">
          <Label htmlFor="password">Password</Label>
          <Input id="password" type="password" />
        </div>
      </Panel>
    </div>
  )
}

function Material() {
  const [files, setFiles] = useState<string[]>(['CV_2026.pdf'])
  const [linkedin, setLinkedin] = useState(false)
  const [github, setGithub] = useState(false)
  return (
    <div className="space-y-6">
      <StepTitle title="Add your material">The more we have, the better we can show what you can do. You can add more later.</StepTitle>
      <DropZone onAdd={(name) => setFiles([...files, name])} />
      {files.length > 0 && (
        <ul className="space-y-2">
          {files.map((f) => (
            <li key={f} className="flex items-center gap-3 rounded-lg border bg-card px-4 py-2 text-sm">
              <FileText className="size-4 text-muted-foreground" aria-hidden />
              <span className="flex-1">{f}</span>
              <Button variant="ghost" size="icon-sm" aria-label={`Remove ${f}`} onClick={() => setFiles(files.filter((x) => x !== f))}>
                <X aria-hidden />
              </Button>
            </li>
          ))}
        </ul>
      )}
      <div className="grid gap-3 sm:grid-cols-2">
        <SourceTile icon={LinkedInMark} name="LinkedIn" description="Your profile export" connected={linkedin} onToggle={() => setLinkedin(!linkedin)} />
        <SourceTile icon={GitBranch} name="GitHub" description="Your public repositories" connected={github} onToggle={() => setGithub(!github)} />
      </div>
    </div>
  )
}

function Review() {
  const [levels, setLevels] = useState<Record<string, number>>(Object.fromEntries(SKILLS.map((s) => [s.name, s.self])))
  return (
    <div className="space-y-6">
      <StepTitle title="Is this you?">
        This is what we built from your material. Open a claim to see the evidence. Correct anything that's wrong: employers see
        nothing until you approve.
      </StepTitle>
      {EXPERIENCES.map((e) => (
        <div key={e.title + e.org} className="space-y-2">
          <div className="font-medium">
            {e.title}<span className="font-normal text-muted-foreground">, {e.org} · {e.period}</span>
          </div>
          <ul className="space-y-2">
            {e.claims.map((c) => <ClaimItem key={c.text} claim={c} />)}
          </ul>
        </div>
      ))}
      <div className="flex items-center gap-1 font-medium">Your skills <LevelHelp /></div>
      <Panel className="divide-y p-0">
        {SKILLS.slice(0, 4).map((s) => (
          <div key={s.name} className="flex items-center justify-between px-5 py-3">
            <span className="text-sm font-medium">{s.name}</span>
            <LevelMeter self={levels[s.name]} estimated={s.estimated} label={s.name} onChange={(l) => setLevels({ ...levels, [s.name]: l })} />
          </div>
        ))}
      </Panel>
    </div>
  )
}

function Questions() {
  return (
    <div className="space-y-6">
      <StepTitle title="A few questions">
        These fill the biggest gaps in your profile. Skip them now and answer them any time from Home.
      </StepTitle>
      {QUESTIONS.map((q, i) => (
        <div key={q} className="space-y-2">
          <Label htmlFor={`q${i}`}>{q}</Label>
          <Textarea id={`q${i}`} rows={3} />
        </div>
      ))}
    </div>
  )
}
