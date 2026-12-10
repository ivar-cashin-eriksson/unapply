/**
 * The job journey: the stages a job goes through for one candidate.
 *
 * Seen is only for the candidate (jobs they have looked at); employers never see it.
 * The candidate opts in rather than applying, and only writes anything once revealed.
 */
export const STAGES = ['seen', 'opted_in', 'ranked', 'revealed', 'material', 'interview', 'outcome'] as const

export type Stage = (typeof STAGES)[number]

export const STAGE_LABEL: Record<Stage, string> = {
  seen: 'Seen',
  opted_in: 'Opted in',
  ranked: 'Ranked',
  revealed: 'Revealed',
  material: 'Asked for material',
  interview: 'Interview',
  outcome: 'Outcome',
}

/** What happens next at each stage, from the candidate's side. */
export const STAGE_NEXT: Record<Stage, string> = {
  seen: 'Opt in if it interests you. The employer sees nothing until you do.',
  opted_in: 'We rank you against the job once it closes for opt-ins.',
  ranked: 'The employer reveals the best few candidates. You will hear if you are one of them.',
  revealed: 'The employer wants to talk. Reply to say whether you are still interested.',
  material: 'Write the material the employer asked for. Only now do you write anything.',
  interview: 'Prepare for the interview.',
  outcome: 'The job is decided.',
}

/** The stages where the candidate has to act: what the Home page calls "Your turn". */
export const YOUR_TURN: ReadonlySet<Stage> = new Set(['revealed', 'material', 'interview'])

/** The stages shown in the journey (Seen is the candidate's own bookkeeping, not a step). */
export const JOURNEY: readonly Stage[] = STAGES.filter((s) => s !== 'seen')
