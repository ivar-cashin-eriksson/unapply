import { BellRing, Eye, SearchX } from 'lucide-react'
import { useState } from 'react'
import { useSearchParams } from 'react-router'

import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { JobCard } from '@/v2/components/journey'
import { EmptyState, PageHeader, Section, StatTile } from '@/v2/components/layout'
import { LaterBadge, LaterPanel } from '@/v2/components/later'
import { JOBS, NEW_JOB_IDS } from '@/v2/dummy'
import { JOURNEY, STAGE_LABEL } from '@/v2/journey'

/** Jobs: the ones you're in, grouped by stage, and finding new ones. */
export function Jobs() {
  const [params, setParams] = useSearchParams()
  const tab = params.get('tab') ?? 'mine'
  const [optedIn, setOptedIn] = useState<Set<string>>(new Set())
  const [query, setQuery] = useState('')

  const mine = JOBS.filter((j) => j.stage !== 'seen' || optedIn.has(j.id))
  const open = JOBS.filter((j) => j.stage === 'seen')
    .filter((j) => `${j.title} ${j.company} ${j.location}`.toLowerCase().includes(query.toLowerCase()))
    .sort((a, b) => b.fit - a.fit)
  const count = (stages: string[]) => mine.filter((j) => stages.includes(j.stage)).length

  return (
    <div>
      <PageHeader title="Jobs" description="Opt in to the jobs you want. You only write anything once an employer reveals you." />
      <Tabs value={tab} onValueChange={(v) => setParams({ tab: v })}>
        <TabsList>
          <TabsTrigger value="mine">My jobs</TabsTrigger>
          <TabsTrigger value="find">Find jobs</TabsTrigger>
          <TabsTrigger value="agent">Job agent</TabsTrigger>
        </TabsList>

        <TabsContent value="mine" className="mt-6 space-y-8">
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            <StatTile label="Opted in" value={mine.length} />
            <StatTile label="Revealed" value={count(['revealed', 'material', 'interview'])} />
            <StatTile label="Interviews" value={count(['interview'])} />
            <StatTile label="Offers" value={mine.filter((j) => j.outcome === 'offer').length} />
          </div>
          {[...JOURNEY].reverse().map((stage) => {
            const jobs = mine.filter((j) => j.stage === stage || (stage === 'opted_in' && j.stage === 'seen'))
            if (jobs.length === 0) return null
            return (
              <Section key={stage} title={`${STAGE_LABEL[stage]} (${jobs.length})`}>
                <div className="space-y-2">
                  {jobs.map((j) => (
                    <JobCard key={j.id} job={optedIn.has(j.id) ? { ...j, stage: 'opted_in' } : j} />
                  ))}
                </div>
              </Section>
            )
          })}
        </TabsContent>

        <TabsContent value="find" className="mt-6 space-y-4">
          <div className="flex flex-wrap items-center gap-3">
            <Input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search by title, company or place"
              aria-label="Search jobs"
              className="max-w-sm"
            />
            <span className="text-sm text-muted-foreground">Sorted by how good a fit we think they are</span>
            <span className="ml-auto flex items-center gap-2 text-sm text-muted-foreground">
              Filters <LaterBadge />
            </span>
          </div>
          {open.length === 0 && <EmptyState icon={SearchX} title="No jobs match your search" />}
          <div className="space-y-2">
            {open.map((j) => {
              const isIn = optedIn.has(j.id)
              return (
                <div key={j.id} className="relative">
                  {!NEW_JOB_IDS.has(j.id) && (
                    <span className="absolute -top-2 left-4 z-10 flex items-center gap-1 rounded-full bg-background px-1.5 text-xs text-muted-foreground">
                      <Eye className="size-3" aria-hidden /> Seen
                    </span>
                  )}
                  <JobCard
                    job={j}
                    showStage={false}
                    action={
                      <Button
                        variant={isIn ? 'secondary' : 'default'}
                        onClick={() => {
                          const next = new Set(optedIn)
                          if (isIn) next.delete(j.id)
                          else next.add(j.id)
                          setOptedIn(next)
                        }}
                      >
                        {isIn ? 'Opted in ✓' : 'Opt in'}
                      </Button>
                    }
                  />
                </div>
              )
            })}
          </div>
        </TabsContent>

        <TabsContent value="agent" className="mt-6 grid gap-4 md:grid-cols-2">
          <LaterPanel title="Saved searches">
            Save a search and we'll tell you when a matching job appears. You'll be able to opt in straight from the alert.
          </LaterPanel>
          <LaterPanel title="Recruiter contact">
            Let recruiters you trust suggest jobs to you, inside unapply, without sharing your contact details.
          </LaterPanel>
          <div className="md:col-span-2">
            <EmptyState icon={BellRing} title="No alerts yet">
              Job alerts will show up here once saved searches exist.
            </EmptyState>
          </div>
        </TabsContent>
      </Tabs>
    </div>
  )
}
