/**
 * Made-up data for the new UI while it is a skeleton. Every person and company here
 * is fictional. Pages read from this module only, so wiring them to the API later
 * means replacing these exports, not the pages.
 */
import type { Stage } from '@/v2/journey'

export type Outcome = 'offer' | 'not_this_time' | 'withdrawn'

export interface Job {
  id: string
  title: string
  company: string
  location: string
  remote: 'On site' | 'Hybrid' | 'Remote'
  salary: string
  /** How good a fit we think the job is, 0-100. */
  fit: number
  stage: Stage
  /** The candidate's rank among the opted-in candidates, once ranked. */
  rank?: { position: number; of: number }
  outcome?: Outcome
  /** When something is due at this stage, e.g. an interview. */
  due?: string
  posted: string
  summary: string
  /** Why we think it fits: the candidate's skills and experiences that match. */
  fits: string[]
  /** What the job asked for that the candidate lacked: shown once the job is filled. */
  gaps?: string[]
}

export const CANDIDATE = {
  name: 'Alex Lindqvist',
  initials: 'AL',
  email: 'alex@example.com',
  headline: 'Data engineer, 5 years',
  approved: true,
  completeness: 72,
}

export const JOBS: Job[] = [
  {
    id: 'northwind-analytics-engineer',
    title: 'Analytics Engineer',
    company: 'Northwind Analytics',
    location: 'Stockholm',
    remote: 'Hybrid',
    salary: '52–60k SEK',
    fit: 88,
    stage: 'revealed',
    rank: { position: 2, of: 23 },
    posted: '12 days ago',
    summary:
      'Own the models between raw event data and the dashboards our customers pay for. dbt, Snowflake and a lot of talking to analysts.',
    fits: ['5 years of SQL and data modelling', 'Built an event pipeline at Fjällstrand', 'Python, level 4'],
  },
  {
    id: 'fjord-data-engineer',
    title: 'Data Engineer',
    company: 'Fjord Energy',
    location: 'Gothenburg',
    remote: 'Remote',
    salary: '55–65k SEK',
    fit: 81,
    stage: 'material',
    rank: { position: 3, of: 17 },
    due: 'Friday',
    posted: '3 weeks ago',
    summary: 'Build the pipelines that forecast wind production for 40 parks across the Nordics.',
    fits: ['Airflow in production', 'Time-series work at Fjällstrand', 'Python, level 4'],
  },
  {
    id: 'lumen-ml-engineer',
    title: 'ML Engineer',
    company: 'Lumen Health',
    location: 'Malmö',
    remote: 'Hybrid',
    salary: '58–68k SEK',
    fit: 74,
    stage: 'interview',
    rank: { position: 1, of: 31 },
    due: 'Thursday 14:00',
    posted: '1 month ago',
    summary: 'Take models from notebooks to production for a clinical triage product.',
    fits: ['Shipped two models to production', 'MLOps course, 2025', 'Python, level 4'],
  },
  {
    id: 'kvarn-platform-engineer',
    title: 'Data Platform Engineer',
    company: 'Kvarn Logistics',
    location: 'Uppsala',
    remote: 'On site',
    salary: '50–58k SEK',
    fit: 69,
    stage: 'ranked',
    rank: { position: 7, of: 19 },
    posted: '2 weeks ago',
    summary: 'Run the Kafka and Spark platform behind route planning for 300 trucks.',
    fits: ['Spark, level 3', 'On-call experience'],
  },
  {
    id: 'birka-bi-developer',
    title: 'BI Developer',
    company: 'Birka Retail',
    location: 'Stockholm',
    remote: 'Hybrid',
    salary: '45–52k SEK',
    fit: 77,
    stage: 'opted_in',
    posted: '4 days ago',
    summary: 'Turn store and web sales into reports the regional managers actually read.',
    fits: ['SQL, level 5', 'Power BI dashboards at Fjällstrand'],
  },
  {
    id: 'oresund-data-engineer',
    title: 'Senior Data Engineer',
    company: 'Öresund Bank',
    location: 'Malmö',
    remote: 'Hybrid',
    salary: '65–75k SEK',
    fit: 71,
    stage: 'outcome',
    outcome: 'not_this_time',
    rank: { position: 5, of: 28 },
    posted: '2 months ago',
    summary: 'Modernise the risk data warehouse.',
    fits: ['SQL, level 5', 'Data modelling'],
    gaps: ['Regulatory reporting (asked for, not in your profile)', 'Scala (nice to have)', '7+ years (you have 5)'],
  },
  {
    id: 'sjoberg-analyst',
    title: 'Product Analyst',
    company: 'Sjöberg Games',
    location: 'Stockholm',
    remote: 'Remote',
    salary: '48–55k SEK',
    fit: 64,
    stage: 'outcome',
    outcome: 'not_this_time',
    rank: { position: 9, of: 40 },
    posted: '3 months ago',
    summary: 'Measure what makes players come back.',
    fits: ['SQL, level 5', 'A/B testing'],
    gaps: ['Experiment design at scale', 'Looker (nice to have)'],
  },
  {
    id: 'tallbo-data-engineer',
    title: 'Data Engineer',
    company: 'Tallbo Forestry',
    location: 'Umeå',
    remote: 'Remote',
    salary: '50–58k SEK',
    fit: 84,
    stage: 'seen',
    posted: '2 days ago',
    summary: 'Satellite and sensor data for sustainable forestry.',
    fits: ['Python, level 4', 'Geospatial side project on GitHub'],
  },
  {
    id: 'vega-analytics-lead',
    title: 'Analytics Lead',
    company: 'Vega Mobility',
    location: 'Stockholm',
    remote: 'Hybrid',
    salary: '60–70k SEK',
    fit: 79,
    stage: 'seen',
    posted: 'today',
    summary: 'Lead a team of four analysts in a scooter-sharing scale-up.',
    fits: ['Mentored two juniors', 'dbt, level 3'],
  },
  {
    id: 'ekhaga-ml-platform',
    title: 'ML Platform Engineer',
    company: 'Ekhaga Labs',
    location: 'Lund',
    remote: 'On site',
    salary: '55–62k SEK',
    fit: 66,
    stage: 'seen',
    posted: 'yesterday',
    summary: 'Build the training platform for a computer-vision team.',
    fits: ['Kubernetes basics', 'Python, level 4'],
  },
]

/** New jobs the candidate hasn't looked at yet, for Find jobs. */
export const NEW_JOB_IDS = new Set(['vega-analytics-lead', 'ekhaga-ml-platform'])

export function jobById(id: string | undefined) {
  return JOBS.find((j) => j.id === id)
}

export type FeedKind = 'job' | 'message' | 'stage' | 'filled' | 'rank'

export const FEED: { kind: FeedKind; text: string; when: string; jobId?: string }[] = [
  { kind: 'stage', text: 'Northwind Analytics revealed you for Analytics Engineer', when: '2 h ago', jobId: 'northwind-analytics-engineer' },
  { kind: 'message', text: 'New message from Fjord Energy', when: '5 h ago', jobId: 'fjord-data-engineer' },
  { kind: 'job', text: '3 new jobs match your profile', when: 'today' },
  { kind: 'filled', text: 'Öresund Bank filled Senior Data Engineer', when: 'yesterday', jobId: 'oresund-data-engineer' },
  { kind: 'message', text: 'Lumen Health confirmed your interview', when: '2 days ago', jobId: 'lumen-ml-engineer' },
]

export const MESSAGES: Record<string, { from: 'me' | 'them'; text: string; when: string }[]> = {
  'northwind-analytics-engineer': [
    { from: 'them', text: 'Hi Alex! Your work on event pipelines stood out. Would you be up for a 30-minute call next week?', when: 'Mon 09:12' },
  ],
  'fjord-data-engineer': [
    { from: 'them', text: 'Thanks for opting in. Could you send a short CV and a few lines on your Airflow work?', when: 'Tue 10:40' },
    { from: 'me', text: 'Happy to! I will send it by Friday.', when: 'Tue 11:02' },
    { from: 'them', text: 'Perfect, no rush.', when: 'Tue 11:05' },
  ],
  'lumen-ml-engineer': [
    { from: 'them', text: 'Interview confirmed for Thursday 14:00 with Sara and Omid.', when: 'Wed 15:30' },
  ],
}

/** Prepared answers for "Ask about the company" until it is a real feature. */
export const COMPANY_QA = [
  { q: 'What is the team like?', a: 'A team of six engineers and two analysts, led by a former analyst. They pair often and write things down.' },
  { q: 'How do they work remotely?', a: 'Two office days a week, Tuesdays and Thursdays. The rest is up to you.' },
  { q: 'What do people say about them?', a: 'Reviews mention a calm pace, clear priorities and a slow hiring process.' },
]

export type Support = 'strong' | 'some' | 'self'

export interface Claim {
  text: string
  /** How well the evidence backs it; left out where it isn't known yet. */
  support?: Support
  evidence: { source: string; quote: string }[]
}

export const EXPERIENCES: { title: string; org: string; period: string; claims: Claim[] }[] = [
  {
    title: 'Data Engineer',
    org: 'Fjällstrand AB',
    period: '2022 – now',
    claims: [
      {
        text: 'Built an event pipeline handling 40M events a day',
        support: 'strong',
        evidence: [
          { source: 'CV', quote: 'Designed and built the event pipeline (Kafka → Snowflake), ~40M events/day.' },
          { source: 'GitHub', quote: 'fjallstrand/event-schemas: 212 commits' },
        ],
      },
      {
        text: 'Mentored two junior engineers',
        support: 'some',
        evidence: [{ source: 'Interview answer', quote: 'I onboarded and mentored our two juniors during 2024.' }],
      },
    ],
  },
  {
    title: 'Analyst',
    org: 'Kronoberg Insurance',
    period: '2020 – 2022',
    claims: [
      {
        text: 'Owned the claims reporting in Power BI',
        support: 'self',
        evidence: [],
      },
    ],
  },
]

export const SKILLS: { name: string; self: number; estimated: number; area: string }[] = [
  { name: 'SQL', self: 5, estimated: 5, area: 'Data' },
  { name: 'Python', self: 4, estimated: 4, area: 'Programming' },
  { name: 'dbt', self: 3, estimated: 3, area: 'Data' },
  { name: 'Airflow', self: 4, estimated: 3, area: 'Data' },
  { name: 'Spark', self: 3, estimated: 2, area: 'Data' },
  { name: 'Kubernetes', self: 2, estimated: 1, area: 'Infrastructure' },
]

export const PREFERENCES = {
  wants: ['Hybrid or remote', 'Stockholm or Gothenburg', '50k SEK or more', 'Data and analytics roles'],
  dealbreakers: ['No consultancies', 'No more than 2 office days a week'],
}

export const SOURCES = [
  { name: 'CV_2026.pdf', kind: 'File', added: 'Nov 2' },
  { name: 'LinkedIn', kind: 'Connected', added: 'Nov 2' },
  { name: 'GitHub', kind: 'Connected', added: 'Nov 3' },
]

export const SUGGESTIONS = [
  { kind: 'question' as const, text: 'Answer: "Tell us about a pipeline that broke"', why: 'Fills the biggest gap in your profile' },
  { kind: 'rate' as const, text: 'Rate yourself in Kafka', why: 'Your CV mentions it but you have not rated it' },
  { kind: 'learn' as const, text: 'Learn Scala', why: 'Asked for by 4 of your jobs' },
]

/** Gaps against the crowd: aggregates over candidates, never one person. */
export const CROWD = [
  { text: 'Most revealed candidates for data engineering roles had Spark at level 3 or more', you: 'You: 2' },
  { text: '7 in 10 revealed candidates for your roles had a cloud certification', you: 'You: none' },
  { text: 'Revealed candidates had 6 years of experience on average', you: 'You: 5' },
]

export const LEARN = [
  { skill: 'Scala', jobs: 4, why: 'Asked for by Öresund Bank and 3 open jobs you opted in to' },
  { skill: 'Spark', jobs: 3, why: 'You are at 2; most revealed candidates are at 3' },
  { skill: 'Cloud certification (AWS or GCP)', jobs: 3, why: '7 in 10 revealed candidates have one' },
]

/** Opted in, revealed, interviews and offers per month, for "Your numbers". */
export const NUMBERS = [
  { month: 'Jul', opted: 3, revealed: 0, interviews: 0, offers: 0 },
  { month: 'Aug', opted: 5, revealed: 1, interviews: 0, offers: 0 },
  { month: 'Sep', opted: 4, revealed: 1, interviews: 1, offers: 0 },
  { month: 'Oct', opted: 6, revealed: 2, interviews: 1, offers: 0 },
  { month: 'Nov', opted: 4, revealed: 2, interviews: 1, offers: 0 },
  { month: 'Dec', opted: 2, revealed: 1, interviews: 1, offers: 0 },
]

export const QUESTIONS = [
  'Tell us about a data pipeline that broke. What happened and what did you change?',
  'Which tool do you reach for first when a query is slow, and why?',
  'Describe a time you had to explain a number nobody believed.',
]
