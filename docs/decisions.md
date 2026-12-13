# Product decisions

Decisions Ivar made that hold for every task. Each task's own "decisions to check"
are on its GitHub issue. Add a line here when a decision becomes a lasting rule.

- **Companies pay first.** Employers are the first paying side.
- **No paid calls by default.** Model calls are off unless explicitly allowed
  (`--allow-api`, the app's toggle); demos replay recordings.
- **Skill estimates are hidden from candidates** (2026-11-26, changed 2026-12-10).
  Skill estimates never appear in the candidate app, nor anything that hints at them,
  such as an evidence level beside the candidate's own. Candidates are told their
  evidence is assessed, and the estimates stay in what a candidate can export (a GDPR
  access request). Claim support may be shown to candidates since 2026-12-10: how much
  their material backs each claim. To employers it is shown as counts, not one score,
  until Ivar decides how to combine findings.
- **Rubrics are hidden from candidates**, minimum levels included: candidates never
  see criteria, weights or minimum levels, and the job board has no filter by skill
  level (2026-11-27).
- **Anonymous until revealed.** Before a reveal, employers see no name, contact
  details, quotes or role summaries; connecting to a job is the candidate's consent to
  be ranked and revealed, as is turning on being found for the jobs that fit what
  they chose (below).
- **Employers can find candidates who opt in** (2026-12-05, issue #82): "Let
  employers find me" is off by default. A candidate turns it on in their profile and
  says for which jobs (seniority, places, work modes, skills, words in the title,
  lowest salary). That is their consent to be shown to a matching job's employer
  anonymised, ranked against its rubric and revealed. They can turn it off at any
  time: searches stop finding them, while reveals and threads already made stay.
  When it was turned on and off is stored. Search results are the shortlist's
  anonymised view. A search never finds someone who withdrew from that job.
  Revealing a found candidate is paid like any reveal (charge
  intent, the job's reveal quota, audit log). Only then can the employer write, and
  the first message is the invitation to connect. The candidate can reply without
  connecting, decline (the thread stays), or connect, which keeps the reveal at no
  new charge. Without a connection the employer can't request an application or ask
  a model about them. The MCP server stays connected-only.
- **Asking about a revealed candidate (LLM)** (2026-11-27): only after a reveal, and
  the model sees only that candidate's own material, never the rubric's hidden parts
  beyond what the employer already sees, nor other candidates. The candidate app
  doesn't mention it; the privacy notice says revealed candidates' material is used for
  employers' conversations with an assistant. Conversations aren't saved and aren't
  part of a candidate's export.
- **Aliases are per job** (2026-11-27, task 21): a candidate's alias and avatar come
  from their profile id and the job's id together, so they differ on every job and
  two employers can't link them; within one job they're the same in every view.
- **Messages only after a reveal** (2026-11-28, task 25): an employer and a
  candidate they revealed can message each other, one thread per candidate and job;
  there is no thread before the reveal (an invitation to a found candidate also
  comes after their reveal), and no email or push notifications. A
  revealed candidate can't withdraw from the job (task 14), so the thread stays.
  Messages are the candidate's personal data and part of their export.
- **Awards and certifications** (2026-11-29, issue #41): candidates list them in
  their own Review tab. Employers see each one's name, issuer and date before a
  reveal (changed 2026-12-13; until then only after it); what it was for shows only
  once they reveal the candidate, like role summaries. Certifications count
  in matching (issue #66): the baseline counts one whose name maps to a criterion's
  skill (or a skill whose evidence counts for it) as that skill at level 3, working,
  with its quotes as evidence, and the LLM scorer sees them. Neither scorer names the
  certification or its issuer in a reason, which employers see before a reveal.
  Awards don't count. Extraction finds them in the material, each backed by a quote like
  experiences (issue #65), and the candidate adds the rest. A certification can
  still also be a skill (category `certification`) with a level. The taxonomy lists
  a small set of common ones (issue #74): levels of one certificate are synonyms,
  and a specific one counts for an umbrella ("AWS certification") as a related
  skill.
- **One look for skill levels** (2026-11-29, issue #45): a level is always shown as
  the same pill of five dots with its number and name ("4 Advanced"), and changed by
  opening that pill into the list of levels with their meanings. The candidate's own
  levels can be changed wherever their skills are listed (Review, Profile,
  Dashboard); outside Review, changes stay pending until the candidate confirms them
  all at once in one dialog, then they are saved through the review, so approval
  stays. Estimated levels, other candidates' levels and group medians are shown,
  never edited; medians stay numbers since they can fall between levels.
  One exception (issue #83): the shortlist's compare table, where several
  candidates sit side by side, shows each level as just its number in a blue
  circle, its name and meaning on hover and the scale in the caption.
- **Unsaved changes are never dropped silently** (2026-12-04, issue #68): leaving a
  page with changed levels (Profile, Dashboard) or a changed review or rubric asks
  first. Tabs within a page don't, as they keep the changes.
- **Waiting questions are marked on the Profile** (2026-11-29, issue #46): a skill
  with a waiting question gets a small warning sign that opens that question. Only
  skills already asked about are marked, in the question's own neutral words, so it
  shows nothing the questions don't already; before questions are prepared nothing
  is marked, since that would show the assessment.
- **Skills are coloured by category** (2026-11-29, issue #64): wherever a skill is
  shown as a pill, chip or badge, it carries its category's dot (`CategoryDot`), with
  the category named next to it or on hover. The job board takes categories from the
  taxonomy, the candidate's own pages from their profile; a skill with none is
  "Other". The same dot goes with skill names in the employer's Overview meters,
  Shortlist spider chart (its labels and table) and Rubric editor (all from the
  taxonomy) and in the candidate's dialog confirming level changes (issue #72). The
  employer's rubric criteria that name a skill have its category's left edge, like
  the candidate's skill cards, with the category written under the skill; the
  shortlist's reasons and track record carry the badges and dots too. Experience
  criteria, and criteria naming no skill, stay uncoloured (issue #91).
- **Skills form a hierarchy, as a graph** (2026-11-29, issue #60): the taxonomy's
  `implies` and `broader` relations make a graph without cycles, not a tree. A
  subskill is shown under every parent the candidate has (pytorch under python and
  under deep learning). A parent the candidate lacks isn't shown; the questions ask
  about it instead, and an answer adds it. A parent's estimate draws on its
  subskills' evidence too; its own level is never made up from theirs.
- **A skill's category isn't the candidate's to change** (2026-11-29, issue #75):
  candidates choose which skills they have, which they keep and their own levels,
  not what kind of skill it is. The Review shows no category control; a kept skill
  keeps its category, and an added one takes the taxonomy's. Only a skill the
  taxonomy doesn't know takes a category from a review sheet (the CLI and the
  internal app); from the web app it has none ("Other").
- **Added skills are picked from known names** (2026-12-04, issue #71): in the
  Review, a candidate picks an added skill from the taxonomy's names (found by their
  synonyms too, and saved under the known name), or keeps what they typed when none
  fits. A near miss ("Py-torch", "pytroch") is suggested as "Did you mean", and
  nothing is replaced unless they pick it (issue #112).
- **Employers can decline a candidate** (2026-11-29, issue #81): at any step, from
  the shortlist, and take it back. A declined candidate is only taken off the
  employer's list: they stay connected and ranked, and keep their progress and
  messages. Each decline and undo goes in the audit log.
- **Declines stay private; filling a job tells everyone else** (issue #88): a
  decline is the employer's private sorting. Once the employer hires and closes the
  position for good, everyone else on the job is told it has been filled, all in the
  same neutral words, in the app only. Only revealed candidates can be marked hired,
  at least one, whatever the number of vacancies, and it can't be undone. A filled
  job takes no connections, reveals, requests, applications or declines; messages
  stay open. It isn't matched again and its ad and rubric can't change (issue #152).
- **Personality is for people, never for ranking** (2026-11-29, issue #77): a
  candidate can say what they are like as a person (personality, interests,
  family, anything else) in their own words, in the Review's "About you" tab.
  These notes are never used to match, rank, score or estimate anything, and are
  never sent to a model (scorers, estimation, questions, Ask) nor to the MCP agent.
  Employers see them only once they reveal the candidate, like awards: things such
  as family can identify someone and invite bias. Extraction suggests trait and
  interest notes (never family), each with a verified quote, which the candidate
  keeps or unticks in the Review (issue #87). The quotes stay on the note, shown only
  to the candidate, and are never added to the profile's evidence, so nothing reaches
  a model or an employer before a reveal.
- **Inferred skill estimates** (issue #95): for a rubric skill a candidate doesn't
  have, employers see an estimate inferred from the skills it directly builds on
  (all of them estimated; the weakest minus one level, at half the confidence). It is
  shown as inferred in the shortlist's compare chart and table, never stored, never
  used to rank, and never shown to candidates.
- **Draft CVs** (2026-12-04, issue #29): once asked to apply, a candidate can draft a
  CV, both from a plain template and written by a model to suit the job ad, in
  Markdown for now, with skills by name only (no levels) by default. The model gets
  the candidate's material and the public ad, never contact details, the rubric,
  the assessment, preferences or "About you" notes, and its lines must cite the
  candidate's quotes. The candidate edits it before sending; unsent drafts aren't
  stored.
- **Experience is not a skill level** (issue #127): what an employer asks to have
  *done* (managed people, worked in banking, been on call) is an experience
  criterion, scored on presence and years, not on a level. Before a reveal,
  employers see it, and certification criteria, beside the spider chart as yes/no,
  years and number of roles, without organisations, names or quotes. Industries are
  track record items (`config/track_record.yaml`); domain skills stay skills.
- **Make-believe accounts for the demo app** (2026-12-10): in the v2 UI a candidate
  registers with a username and email and signs in with the email alone: no passwords
  or sessions yet. Every registered candidate is a John Doe demo under their own name
  (John's material, recorded answers), so the demo never makes paid calls.
