import { ArrowLeftRight, ArrowRight, Bell, Briefcase, Building2, House, Inbox, Info, Plus } from 'lucide-react'
import { useState, type ReactNode } from 'react'

import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Separator } from '@/components/ui/separator'
import { Skeleton } from '@/components/ui/skeleton'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Textarea } from '@/components/ui/textarea'
import type { Thread } from '@/lib/types'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { FeedItem, MessageThread } from '@/v2/components/activity'
import { Avatar, CompanyMark, Logo, ThemeToggle } from '@/v2/components/brand'
import { FitMeter, FitPill, JobCard, JourneyCounts, JourneyTrack, RankPill, StageBadge } from '@/v2/components/journey'
import { EmptyState, PageHeader, Panel, Section, StatTile } from '@/v2/components/layout'
import { DemoBanner, DemoButton, LaterBadge, LaterPanel } from '@/v2/components/later'
import { LevelHelp, LevelMeter, LevelScale, type Level, type LevelSize } from '@/v2/components/level'
import { ClaimItem, SupportBadge } from '@/v2/components/profile'
import { ChipInput, ToggleTiles } from '@/v2/components/choices'
import { DateField } from '@/v2/components/date'
import { Celebration, ListingCard, RankCheer, StageTrack } from '@/v2/components/listing'
import { rankCheer } from '@/v2/listing'
import { ACHIEVEMENT_KINDS, EXPERIENCE_KINDS } from '@/v2/components/kinds'
import {
  AddButton,
  CategoryBar,
  CategoryDot,
  FoldRow,
  GlanceTile,
  KindPicker,
  KindTile,
  QuoteList,
  RemovedRow,
  SectionHead,
  StatusPill,
  type Status,
} from '@/v2/components/review'
import { DropZone, SourceTile, Stepper } from '@/v2/components/setup'
import { ActionButton, StepFooter } from '@/v2/candidate/steps'
import { Timeline } from '@/v2/components/timeline'
import { EXPERIENCES, JOBS } from '@/v2/dummy'
import { STAGES } from '@/v2/journey'

const COLOURS = [
  'background', 'foreground', 'card', 'primary', 'primary-foreground', 'secondary', 'muted', 'muted-foreground',
  'accent', 'accent-foreground', 'destructive', 'border', 'ring', 'chart-1', 'chart-2', 'chart-3', 'chart-4', 'chart-5',
]

/** A thread for the gallery, as the API returns one. */
const GALLERY_THREAD: Thread = {
  unread: 0,
  messages: [
    { id: 1, sender: 'employer', text: 'Hi! We liked your forecasting work. Could you start in March?', sent_at: '2026-12-10T09:12:00', read_at: '2026-12-10T10:00:00' },
    { id: 2, sender: 'candidate', text: 'Thanks! March works well for me.', sent_at: '2026-12-10T10:03:00', read_at: null },
  ],
}

const GROUPS = ['Theme', 'Primitives', 'Layout', 'Jobs', 'Profile', 'Review', 'Activity', 'Setup'] as const

/** Every component in one place, in light and dark, to keep them looking the same everywhere. */
export function Gallery() {
  return (
    <div className="min-h-svh">
      <header className="sticky top-0 z-40 border-b bg-background/85 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-6xl items-center gap-4 px-6">
          <Logo suffix="components" />
          <nav aria-label="Groups" className="flex flex-1 gap-1 overflow-x-auto">
            {GROUPS.map((g) => (
              <a key={g} href={`#${g.toLowerCase()}`} className="rounded-lg px-2.5 py-1.5 text-sm text-muted-foreground hover:bg-muted hover:text-foreground">
                {g}
              </a>
            ))}
          </nav>
          <ThemeToggle />
        </div>
      </header>
      <main id="main" className="mx-auto max-w-6xl space-y-16 px-6 py-10">
        <PageHeader
          title="Component library"
          description="Pages build from these and nothing else. To restyle the app, change src/theme.css; to change a component, change it here once."
        />

        <Group id="theme" title="Theme" source="src/theme.css">
          <Item name="Colours">
            <div className="grid grid-cols-3 gap-3 sm:grid-cols-6">
              {COLOURS.map((c) => (
                <div key={c} className="space-y-1">
                  <div className="h-12 rounded-lg border" style={{ backgroundColor: `var(--${c})` }} />
                  <div className="font-mono text-xs">{c}</div>
                </div>
              ))}
            </div>
          </Item>
          <Item name="Type">
            <div className="space-y-2">
              <div className="font-heading text-5xl font-semibold tracking-tight">Space Grotesk, headings</div>
              <h2 className="text-2xl font-semibold">A section heading</h2>
              <p>Inter, body text. Candidates upload material once and opt in to the jobs they want.</p>
              <p className="text-sm text-muted-foreground">Muted text for hints and metadata.</p>
              <p className="font-mono text-sm">JetBrains Mono, for numbers and code: #4 of 23</p>
            </div>
          </Item>
          <Item name="Radius">
            <div className="flex gap-3">
              {['rounded-sm', 'rounded-md', 'rounded-lg', 'rounded-xl', 'rounded-2xl', 'rounded-full'].map((r) => (
                <div key={r} className="space-y-1 text-center">
                  <div className={`size-14 border-2 border-ring bg-accent ${r}`} />
                  <div className="font-mono text-xs">{r.replace('rounded-', '')}</div>
                </div>
              ))}
            </div>
          </Item>
        </Group>

        <Group id="primitives" title="Primitives" source="src/components/ui (shadcn)">
          <Item name="Button">
            <div className="flex flex-wrap items-center gap-2">
              <Button>Default</Button>
              <Button variant="secondary">Secondary</Button>
              <Button variant="outline">Outline</Button>
              <Button variant="ghost">Ghost</Button>
              <Button variant="destructive">Destructive</Button>
              <Button variant="link">Link</Button>
              <Button disabled>Disabled</Button>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Button size="xs">Extra small</Button>
              <Button size="sm">Small</Button>
              <Button>Default</Button>
              <Button size="lg">Large</Button>
              <Button size="icon" aria-label="Add"><Plus aria-hidden /></Button>
            </div>
          </Item>
          <Item name="Badge">
            <div className="flex flex-wrap gap-2">
              <Badge>Default</Badge>
              <Badge variant="secondary">Secondary</Badge>
              <Badge variant="outline">Outline</Badge>
              <Badge variant="destructive">Destructive</Badge>
            </div>
          </Item>
          <Item name="Form fields">
            <div className="grid max-w-md gap-4">
              <div className="space-y-2">
                <Label htmlFor="g-input">Input</Label>
                <Input id="g-input" placeholder="Placeholder" />
              </div>
              <div className="space-y-2">
                <Label htmlFor="g-text">Textarea</Label>
                <Textarea id="g-text" placeholder="Write something" />
              </div>
              <div className="flex items-center gap-2">
                <Checkbox id="g-check" defaultChecked />
                <Label htmlFor="g-check">Checkbox</Label>
              </div>
            </div>
          </Item>
          <Item name="Tabs and toggle group">
            <Tabs defaultValue="a">
              <TabsList>
                <TabsTrigger value="a">My jobs</TabsTrigger>
                <TabsTrigger value="b">Find jobs</TabsTrigger>
              </TabsList>
              <TabsContent value="a" className="text-sm text-muted-foreground">First tab</TabsContent>
              <TabsContent value="b" className="text-sm text-muted-foreground">Second tab</TabsContent>
            </Tabs>
            <ToggleGroup type="single" defaultValue="one" variant="outline">
              <ToggleGroupItem value="one">One</ToggleGroupItem>
              <ToggleGroupItem value="two">Two</ToggleGroupItem>
            </ToggleGroup>
          </Item>
          <Item name="Alert, tooltip, skeleton, separator">
            <Alert>
              <Info aria-hidden />
              <AlertTitle>Heads up</AlertTitle>
              <AlertDescription>Alerts tell people something they need to know now.</AlertDescription>
            </Alert>
            <div className="flex items-center gap-4">
              <Tooltip>
                <TooltipTrigger asChild><Button variant="outline">Hover me</Button></TooltipTrigger>
                <TooltipContent>A tooltip</TooltipContent>
              </Tooltip>
              <Skeleton className="h-8 w-40" />
            </div>
            <Separator />
          </Item>
        </Group>

        <Group id="layout" title="Layout and brand" source="src/v2/components/layout.tsx, brand.tsx, later.tsx">
          <Item name="Logo, CompanyMark, Avatar, ThemeToggle">
            <div className="flex flex-wrap items-center gap-4">
              <Logo />
              <CompanyMark name="Northwind Analytics" size="sm" />
              <CompanyMark name="Fjord Energy" />
              <CompanyMark name="Lumen Health" size="lg" />
              <Avatar initials="AL" />
              <ThemeToggle />
            </div>
          </Item>
          <Item name="PageHeader">
            <PageHeader eyebrow="Eyebrow" title="Page title" description="A line saying what the page is for." actions={<Button>Action</Button>} />
          </Item>
          <Item name="Section and Panel">
            <Section title="Section title" description="With a description" link={{ to: '#', label: 'See all' }}>
              <Panel>A panel: the one card style every page uses.</Panel>
            </Section>
          </Item>
          <Item name="StatTile">
            <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
              <StatTile label="Opted in" value={24} />
              <StatTile label="Revealed" value={7} hint="29% of opt-ins" />
            </div>
          </Item>
          <Item name="EmptyState">
            <EmptyState icon={Inbox} title="Nothing here yet">Explains why, and what to do.</EmptyState>
          </Item>
          <Item name="Later: placeholders for planned features">
            <div className="flex items-center gap-2 text-sm">Inline marker <LaterBadge /></div>
            <LaterPanel title="A planned feature">What it will do, so the page is complete without pretending it works.</LaterPanel>
          </Item>
          <Item name="Demo: what only the demo has">
            <div className="space-y-3">
              <DemoBanner>A note about the demo, such as where its data comes from.</DemoBanner>
              <DemoBanner action={<DemoButton>Fill in John's review</DemoButton>}>A control that fakes something, for the demo only.</DemoBanner>
            </div>
            <p className="mt-2 text-sm text-muted-foreground">Off-theme on purpose, so nobody takes it for part of the product.</p>
          </Item>
        </Group>

        <Group id="jobs" title="Jobs and the journey" source="src/v2/components/journey.tsx">
          <Item name="StageBadge">
            <div className="flex flex-wrap gap-2">
              {STAGES.filter((s) => s !== 'outcome').map((s) => <StageBadge key={s} stage={s} />)}
              <StageBadge stage="outcome" outcome="offer" />
              <StageBadge stage="outcome" outcome="not_this_time" />
            </div>
          </Item>
          <Item name="JourneyTrack">
            <Panel><JourneyTrack stage="material" /></Panel>
          </Item>
          <Item name="JourneyCounts">
            <JourneyCounts counts={{ opted_in: 4, ranked: 3, revealed: 1, material: 1, interview: 1, outcome: 2 }} />
          </Item>
          <Item name="FitMeter and RankPill">
            <div className="flex items-center gap-4">
              <FitMeter fit={84} />
              <RankPill position={4} of={23} />
            </div>
          </Item>
          <Item name="FitPill: real fit bands, from own levels">
            <div className="flex items-center gap-2">
              <FitPill band="strong" />
              <FitPill band="good" />
              <FitPill band="partial" />
              <FitPill band="low" />
            </div>
          </Item>
          <Item name="RankCheer: a good place, never a number">
            <div className="flex flex-wrap items-center gap-2">
              {[[1, 40], [2, 30], [5, 120], [12, 120], [8, 40]].map(([rank, of]) => {
                const cheer = rankCheer(rank, of)
                return cheer && <RankCheer key={`${rank}-${of}`}>{cheer}</RankCheer>
              })}
            </div>
            <p className="mt-2 text-sm text-muted-foreground">Shown only when the place is good: first, top 3, top 5 or 10 % of 100 or more, or top 10 of 25 or more. Never on Home except as news.</p>
          </Item>
          <Item name="StageTrack: how far a connection got, no rank">
            <div className="space-y-2">
              <StageTrack label="Connected" progress={null} />
              <StageTrack label="Revealed" progress={{ revealed_at: '2026-12-01', requested_at: null, answer: null }} />
              <StageTrack label="Asked" progress={{ revealed_at: '2026-12-01', requested_at: '2026-12-02', answer: null }} />
              <StageTrack label="Applied" progress={{ revealed_at: '2026-12-01', requested_at: '2026-12-02', answer: 'applied' }} />
              <StageTrack label="Declined" progress={{ revealed_at: '2026-12-01', requested_at: '2026-12-02', answer: 'declined' }} />
            </div>
          </Item>
          <Item name="Celebration: a milestone, once">
            <Celebration title="Smørblomst Mejeri revealed you!" onDismiss={() => undefined}>
              Out of everyone connected to Junior Data Scientist, they want to know who you are.
            </Celebration>
          </Item>
          <Item name="ListingCard: a real job, to connect to">
            <GalleryListing />
          </Item>
          <Item name="JobCard">
            <div className="space-y-2">
              <JobCard job={JOBS[0]} />
              <JobCard job={JOBS[7]} showStage={false} action={<Button>Opt in</Button>} />
            </div>
          </Item>
        </Group>

        <Group id="profile" title="Profile" source="src/v2/components/profile.tsx">
          <Item name="SupportBadge">
            <div className="flex gap-2">
              <SupportBadge support="strong" />
              <SupportBadge support="some" />
              <SupportBadge support="self" />
            </div>
          </Item>
          <Item name="ClaimItem (click to see evidence)">
            <ul className="max-w-xl space-y-2">
              {EXPERIENCES[0].claims.map((c) => <ClaimItem key={c.text} claim={c} />)}
            </ul>
          </Item>
          <Item name="LevelMeter: the rule">
            <p className="max-w-xl text-sm text-muted-foreground">
              Read-only levels sit bare on the page. Levels you can change sit in a box, like any input, with a chevron
              where they open into a list. Hover or focus either to see what the level means. The marks
              for the evidence level (outline, dot) are for employers' pages only: candidates never see estimates.
            </p>
          </Item>
          <Item name="Default">
            <div className="flex flex-wrap items-center gap-x-8 gap-y-3">
              <div className="space-y-1">
                <div className="text-xs text-muted-foreground">Read-only</div>
                <LevelMeter self={4} estimated={3} label="Python" />
              </div>
              <div className="space-y-1">
                <div className="text-xs text-muted-foreground">Changeable: click a bar, or arrow keys</div>
                <EditableLevels size="default" />
              </div>
            </div>
          </Item>
          <Item name="Compact">
            <div className="flex flex-wrap items-center gap-x-8 gap-y-3">
              <div className="space-y-1">
                <div className="text-xs text-muted-foreground">Read-only</div>
                <div className="flex items-center gap-2">
                  <LevelMeter size="compact" self={4} estimated={3} label="Python" />
                  <LevelMeter size="compact" self={2} label="Kubernetes" />
                  <LevelMeter size="compact" self={5} label="SQL" showName />
                </div>
              </div>
              <div className="space-y-1">
                <div className="text-xs text-muted-foreground">Changeable: click to open</div>
                <EditableLevels size="compact" />
              </div>
            </div>
          </Item>
          <Item name="Mini">
            <div className="flex flex-wrap items-center gap-x-8 gap-y-3">
              <div className="space-y-1">
                <div className="text-xs text-muted-foreground">Read-only, side by side</div>
                <div className="flex items-center gap-1">
                  {[1, 2, 3, 4, 5].map((n) => (
                    <LevelMeter key={n} size="mini" self={n} estimated={n === 3 ? 4 : undefined} label={`Skill ${n}`} />
                  ))}
                </div>
              </div>
              <div className="space-y-1">
                <div className="text-xs text-muted-foreground">Changeable: click to open</div>
                <EditableLevels size="mini" />
              </div>
            </div>
          </Item>
          <Item name="Mini in a table">
            <MiniTable />
          </Item>          <Item name="LevelScale and LevelHelp">
            <div className="flex items-center gap-1 text-sm font-medium">Skills <LevelHelp /></div>
            <Panel className="max-w-sm p-1.5"><LevelScale current={3} estimated={4} /></Panel>
          </Item>
        </Group>

        <Group id="activity" title="Activity" source="src/v2/components/activity.tsx">
          <Item name="FeedItem">
            <Panel className="max-w-xl p-2">
              <FeedItem kind="stage" text="Northwind Analytics revealed you" when="2 h ago" to="#" />
              <FeedItem kind="message" text="New message from Fjord Energy" when="5 h ago" />
              <FeedItem kind="job" text="3 new jobs match your profile" when="today" />
            </Panel>
          </Item>
          <Item name="MessageThread">
            <Panel className="max-w-xl">
              <MessageThread
                them="Fjord Grocery ApS"
                threadKey="gallery"
                load={async () => GALLERY_THREAD}
                markRead={async () => GALLERY_THREAD}
                send={async (text) => ({ id: Date.now(), sender: 'candidate', text, sent_at: new Date().toISOString(), read_at: null })}
              />
            </Panel>
          </Item>
        </Group>

        <Group id="review" title="Review" source="src/v2/components/review.tsx, timeline.tsx">
          <Item name="StatusPill">
            <div className="flex flex-wrap gap-2">
              {(['strong', 'some', 'self', 'thin', 'added', 'checked', 'done'] as Status[]).map((s) => (
                <StatusPill key={s} status={s} />
              ))}
              <StatusPill status="todo" count={3} />
            </div>
            <p className="mt-2 text-sm text-muted-foreground">
              Support counts quotes from the material, never a level. Hover or focus a pill to see what it means.
            </p>
          </Item>
          <Item name="KindPicker">
            <GalleryKindPickers />
          </Item>
          <Item name="ToggleTiles, ChipInput">
            <GalleryChoices />
          </Item>
          <Item name="DateField">
            <GalleryDates />
          </Item>
          <Item name="KindTile, CategoryDot">
            <div className="flex items-center gap-2">
              {Object.values(EXPERIENCE_KINDS).map((k) => (
                <KindTile key={k.label} icon={k.icon} tone={k.tone} />
              ))}
              <KindTile tone="chart-4" />
              <KindTile icon={Briefcase} tone="chart-2" small />
              <CategoryDot category="technology" />
              <CategoryDot category="method" />
              <CategoryDot category={null} />
            </div>
          </Item>
          <Item name="SectionHead, FoldRow, RemovedRow, AddButton">
            <GalleryFoldList />
          </Item>
          <Item name="AddButton inline, ending a row of chips">
            <div className="flex flex-wrap items-center gap-1.5">
              {['python', 'dbt', 'snowflake'].map((s) => (
                <span key={s} className="inline-flex items-center gap-1.5 rounded-full border bg-card py-0.5 pr-0.5 pl-2.5 text-[13px]">
                  <CategoryDot category="technology" />
                  {s}
                  <LevelMeter size="mini" self={3} label={s} onChange={() => undefined} />
                </span>
              ))}
              <AddButton inline onClick={() => undefined}>
                Add skill
              </AddButton>
            </div>
          </Item>
          <Item name="QuoteList">
            <QuoteList
              quotes={[
                { source: 'cv', quote: 'Built a LightGBM demand forecasting model for 4,000 products' },
                { source: 'notes', quote: 'Mentors two junior data scientists' },
              ]}
            />
          </Item>
          <Item name="GlanceTile">
            <div className="grid max-w-xl grid-cols-[repeat(auto-fit,minmax(118px,1fr))] gap-2">
              <GlanceTile icon={Briefcase} value="6 yrs" label="work experience" />
              <GlanceTile icon={Bell} value={30} label="skills" hint="4 to rate" />
            </div>
          </Item>
          <Item name="CategoryBar">
            <div className="max-w-xl">
              <CategoryBar counts={{ technology: 14, method: 8, domain: 4, soft_skill: 2, language: 3 }} />
            </div>
          </Item>
          <Item name="Timeline">
            <div className="max-w-2xl">
              <Timeline
                now={2026.9}
                bars={[
                  { key: 'a', kind: 'work', label: 'Senior Data Scientist', description: 'Senior Data Scientist · 2022 – now', from: 2022, to: 2026.9 },
                  { key: 'b', kind: 'work', label: 'Data Scientist', description: 'Data Scientist · 2019 – 2022', from: 2019, to: 2022 },
                  { key: 'c', kind: 'student_job', label: 'Data Analyst', description: 'Data Analyst (student job) · 2018 – 2019', from: 2018, to: 2019.6 },
                  { key: 'h', kind: 'volunteering', label: 'Volunteer mentor', description: 'Volunteer data mentor · 2021 – now', from: 2021.7, to: 2026.9 },
                  { key: 'd', kind: 'education', label: 'MSc', description: 'MSc · 2017 – 2019', from: 2017, to: 2019.5 },
                  { key: 'e', kind: 'education', label: 'BSc', description: 'BSc · 2014 – 2017', from: 2014, to: 2017.5 },
                ]}
                markers={[
                  { key: 'f', kind: 'award', year: 2019, description: 'Best Thesis Award · 2019' },
                  { key: 'i', kind: 'certification', year: 2023, description: 'SnowPro Core · 2023' },
                ]}
                undated={[{ key: 'g', kind: 'project', label: 'Bike-share app' }]}
              />
            </div>
          </Item>
        </Group>

        <Group id="setup" title="Setup" source="src/v2/components/setup.tsx, candidate/steps.tsx">
          <Item name="StepFooter: fixed across the window on every step">
            {/* The transform keeps the fixed bar inside this frame. */}
            <div className="relative h-24 overflow-hidden rounded-lg border bg-background [transform:translateZ(0)]">
              <StepFooter back="#setup" status="41 skills to rate · 8 experiences unchecked">
                <ActionButton busy={false} busyLabel="Saving">
                  Approve profile <ArrowRight aria-hidden />
                </ActionButton>
              </StepFooter>
            </div>
          </Item>
          <Item name="Stepper">
            <Stepper steps={['Account', 'Material', 'Review profile', 'Preferences', 'Connect']} current={2} />
          </Item>
          <Item name="DropZone">
            <DropZone onAdd={() => undefined} />
          </Item>
          <Item name="SourceTile">
            <div className="grid max-w-xl gap-3 sm:grid-cols-2">
              <SourceTile icon={Bell} name="Not connected" description="Click to connect" connected={false} onToggle={() => undefined} />
              <SourceTile icon={Bell} name="Connected" description="Click to disconnect" connected onToggle={() => undefined} />
            </div>
          </Item>
        </Group>
      </main>
    </div>
  )
}

/** A job on the board, as setup and Home show it, connected with one click. */
function GalleryListing() {
  const [on, setOn] = useState(false)
  return (
    <ul className="max-w-2xl">
      <ListingCard
        listing={{
          name: 'gallery-job',
          company: 'Smørblomst Mejeri',
          title: 'Junior Data Scientist',
          ad: '# Junior Data Scientist\n\n**Smørblomst Mejeri** · Copenhagen\n\nSmørblomst is a dairy cooperative owned by 200 farms. We forecast how much milk our customers will order.',
          vacancies: 2,
          locations: ['Copenhagen'],
          work_modes: ['hybrid'],
          work_permits: ['EU'],
          seniority: 'junior',
          skills: ['python', 'sql', 'demand forecasting', 'danish'],
          skill_categories: {},
          posted_at: '2026-12-01T09:00:00',
          closes_on: null,
          filled_at: null,
          demo: true,
          counts: null,
        }}
        fit={{ job: 'gallery-job', band: 'strong', missed: [], connected: on, place: null }}
        skills={new Set(['python', 'sql', 'demand forecasting'])}
        connected={on}
        onToggle={() => setOn(!on)}
        isNew
        closesIn={on ? null : 3}
        onDismiss={() => undefined}
      />
    </ul>
  )
}

/** The kind pickers of the review's add forms. */
function GalleryKindPickers() {
  const [experience, setExperience] = useState<keyof typeof EXPERIENCE_KINDS>('work')
  const [achievement, setAchievement] = useState<keyof typeof ACHIEVEMENT_KINDS>('award')
  return (
    <div className="space-y-3">
      <KindPicker
        options={Object.entries(EXPERIENCE_KINDS).map(([value, k]) => ({ value: value as keyof typeof EXPERIENCE_KINDS, ...k }))}
        value={experience}
        onChange={setExperience}
      />
      <KindPicker
        options={Object.entries(ACHIEVEMENT_KINDS).map(([value, k]) => ({ value: value as keyof typeof ACHIEVEMENT_KINDS, ...k }))}
        value={achievement}
        onChange={setAchievement}
      />
    </div>
  )
}

/** Choosing several: tiles for a few fixed options, chips for the candidate's own words. */
function GalleryChoices() {
  const [modes, setModes] = useState<('onsite' | 'hybrid' | 'remote')[]>(['hybrid'])
  const [places, setPlaces] = useState(['Copenhagen', 'Aarhus'])
  return (
    <div className="max-w-xl space-y-3">
      <ToggleTiles
        label="Work modes"
        value={modes}
        onChange={setModes}
        options={[
          { value: 'onsite', label: 'On site', icon: Building2, tone: 'chart-1' },
          { value: 'hybrid', label: 'Hybrid', icon: ArrowLeftRight, tone: 'chart-2' },
          { value: 'remote', label: 'Remote', icon: House, tone: 'chart-4' },
        ]}
      />
      <ChipInput label="Locations" value={places} onChange={setPlaces} placeholder="Copenhagen, Aarhus" />
    </div>
  )
}

/** Date fields: as precise as the candidate knows. */
function GalleryDates() {
  const [a, setA] = useState('2021')
  const [b, setB] = useState('2021-03')
  const [c, setC] = useState('2021-03-14')
  return (
    <div className="grid max-w-xl gap-2 sm:grid-cols-3">
      <DateField label="Year only" value={a} onChange={setA} />
      <DateField label="Month" value={b} onChange={setB} />
      <DateField label="Full date" value={c} onChange={setC} />
    </div>
  )
}

/** A small working list of fold rows, as the review uses them. */
function GalleryFoldList() {
  const [open, setOpen] = useState(false)
  const [removed, setRemoved] = useState(false)
  const work = EXPERIENCE_KINDS.work
  return (
    <div className="max-w-2xl">
      <SectionHead icon={Briefcase} title="Experience" count={2} allOpen={open} onToggleAll={() => setOpen(!open)} />
      <ul className="border-b">
        <FoldRow
          tile={<KindTile icon={work.icon} tone={work.tone} />}
          title="Senior Data Scientist"
          subtitle="Nordlys Retail A/S · 2022 – now · 4 yr 11 mo"
          meta="12 skills"
          status={<StatusPill status="thin" />}
          open={open}
          onToggle={() => setOpen(!open)}
        >
          <p className="text-sm">What opens: a summary, the skills, the quotes and the actions.</p>
        </FoldRow>
        {removed ? (
          <RemovedRow tile={<KindTile icon={work.icon} tone={work.tone} small />} title="Data Analyst" onRestore={() => setRemoved(false)} />
        ) : (
          <FoldRow
            tile={<KindTile icon={work.icon} tone={work.tone} />}
            title="Data Analyst"
            subtitle="Click to remove it"
            open={false}
            onToggle={() => setRemoved(true)}
          />
        )}
      </ul>
      <div className="mt-2">
        <AddButton onClick={() => undefined}>Add an experience, degree or project</AddButton>
      </div>
    </div>
  )
}

function Group({ id, title, source, children }: { id: string; title: string; source: string; children: ReactNode }) {
  return (
    <section id={id} className="scroll-mt-20 space-y-6">
      <div className="border-b pb-2">
        <h2 className="text-2xl font-semibold tracking-tight">{title}</h2>
        <div className="font-mono text-xs text-muted-foreground">{source}</div>
      </div>
      {children}
    </section>
  )
}

function Item({ name, children }: { name: string; children: ReactNode }) {
  return (
    <div className="grid gap-3 md:grid-cols-[12rem_1fr]">
      <div className="text-sm font-medium text-muted-foreground">{name}</div>
      <div className="min-w-0 space-y-3">{children}</div>
    </div>
  )
}

function EditableLevels({ size }: { size: LevelSize }) {
  const [level, setLevel] = useState<Level>(3)
  return <LevelMeter size={size} self={level} estimated={4} onChange={setLevel} label={`dbt (${size})`} />
}

/** Several mini meters side by side: candidates against a job's skills. */
function MiniTable() {
  const skills = ['SQL', 'Python', 'dbt', 'Spark']
  const rows = [
    { who: 'Candidate A', levels: [5, 4, 3, 2], evidence: [5, 4, 3, 2] },
    { who: 'Candidate B', levels: [4, 4, 2, 3], evidence: [4, 3, 2, 3] },
    { who: 'Candidate C', levels: [3, 5, 4, 1], evidence: [3, 5, 3, 1] },
  ]
  return (
    <table className="text-sm">
      <thead>
        <tr className="text-xs text-muted-foreground">
          <th className="pr-4 text-left font-normal" />
          {skills.map((s) => <th key={s} className="px-1.5 pb-1 font-normal">{s}</th>)}
        </tr>
      </thead>
      <tbody>
        {rows.map((r) => (
          <tr key={r.who}>
            <td className="pr-4 font-medium">{r.who}</td>
            {r.levels.map((l, i) => (
              <td key={skills[i]} className="px-1.5 py-0.5 text-center">
                <LevelMeter size="mini" self={l} estimated={r.evidence[i] !== l ? r.evidence[i] : undefined} label={`${r.who} ${skills[i]}`} />
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  )
}