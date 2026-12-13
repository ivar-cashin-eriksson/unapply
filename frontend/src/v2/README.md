# The new UI (`/v2`)

The reworked app, both sides of it, built next to the current one. Every page works
on the real API and database. The two sides share one design and component library;
the employer side has its own accent (indigo instead of lime: `[data-side='employer']`
in `src/theme.css`) and a stripe across the top of its header, so either side is
recognisable at a glance.

Accounts are make-believe for now (`docs/decisions.md`): a username and email to
register, the email alone to sign in. Every registered candidate is a John Doe demo:
John's material, and recorded answers instead of paid model calls. Use *Fill in John's
review* in the review step, so his recorded interview questions and answers fit.
Demo-only shortcuts (*Fill in John's answers*, *Play the employers*, *Put the demo
jobs on the board*, *Play the candidates*) sit in a striped `DemoBanner`, so nobody
takes them for the product.

An employer registers a company, their name and a work email, and signs in by the
email. Their first job starts from the demo ad (posting your own ad comes later), and
its rubric is drafted from recorded answers. A demo job comes with 12 made-up
candidates already connected; they don't answer by themselves, so *Play the
candidates* on the job page has those asked to apply send an application, and those
written to write back. Ranking uses the free baseline scorer only. To see both sides
meet, connect a John Doe candidate to the employer's job on the candidate side.

| URL | What |
| --- | --- |
| `/v2` | Start page: pick a side, create an account or sign in |
| `/v2/sign-in` | Sign in by email |
| `/v2/candidate/setup/account` … `/jobs` | First-time setup: account, material, review and approve, preferences, connect to a job |
| `/v2/candidate` | Home: what waits, what's new, your jobs, a skill to rate, new jobs that fit, questions |
| `/v2/candidate/jobs` | Your jobs by where they stand, finding new ones (`?tab=find`), and the job agent: letting employers find you (`?tab=agent`) |
| `/v2/candidate/jobs/<job>` | One job: the ad, where you stand, applying when asked, fit, messages, interview prep |
| `/v2/candidate/grow` | What jobs ask for, against the crowd, skills that build on yours, your numbers |
| `/v2/candidate/profile` | The profile as in setup, edited in place: the glance card, then experience, skills, awards and certifications, about you as tabs; and tabs for preferences (`?tab=preferences`), how employers see you (`employers`) and the material, with building a new profile (`material`) |
| `/v2/candidate/settings` | Contact details and the account; opened from the candidate's name in the header |
| `/v2/employer/sign-in` | An employer signs in by work email, or tries a demo company |
| `/v2/employer/setup/account` … `/live` | First-time setup: company account, the job (what shows on the board), the rubric, posted |
| `/v2/employer` | Home: what waits (applications, messages, candidates to rank, drafts), jobs on the board, latest messages |
| `/v2/employer/jobs` | The company's jobs: on the board, drafts, filled; post another |
| `/v2/employer/jobs/<job>` | One job: candidates best first with a side-by-side chart (`?tab=candidates`), finding more (`find`), insights, the ad and rubric (`ad`) |
| `/v2/employer/jobs/<job>/candidates/<id>` | One candidate: why they rank there, their skills and roles; once revealed their name, quotes, application, questions and messages |
| `/v2/employer/messages` | Every conversation with a revealed or found candidate |
| `/v2/employer/company` | The account, and what comes later: a team, billing, a company page |
| `/v2/components` | The component library, every component on one page |

## Product rules the pages keep

- **Connecting is the application.** One click; the candidate writes only when an
  employer asks them to apply.
- **A rank is never a number.** A good place shows as a cheer (`rankCheer` in
  `listing.ts`): top candidate, top 3, top 5 or 10 %, top 10. Anything else isn't shown.
- **No skill estimates, no rubrics** in the candidate app (`docs/decisions.md`).
  Grow compares the candidate's own levels with other candidates' own levels only.
- **Anonymous until revealed.** Profile shows what an employer sees before a reveal,
  and what stays hidden until then.
- **Nothing disappears.** Closed jobs stay listed, with how they ended.

On the employer side:

- **Anonymous until revealed.** A candidate is an alias and a picture until the
  employer reveals them, which a dialog confirms first: it uses one of the job's
  reveals (10 each). Before a reveal the page says how many quotes back each score,
  not what they say.
- **Every score is explained.** A candidate's page gives each criterion's score with
  the scorer's reason, must-haves first.
- **The shortlist is read once.** Every read of a shortlist goes in the audit log, so
  pages read it once and change it in place; Home and Jobs use the job overview, which
  isn't logged.
- **"Not a fit" is quiet.** Setting a candidate aside isn't told to them, and can be
  undone.
- **Charts use the series colours.** Candidates compared on a chart take
  `--series-1` to `--series-3` (`components/series.ts`), checked as a set for
  colour-blind readers in both modes, and keep their colour while compared. A chart
  always has a legend and a table with the same values.

## Kept in the browser for now

The API has nowhere to keep these yet, so they live in `localStorage` per candidate
(`remember` and `recall` in `listing.ts`): the last visit (for "New" on jobs), jobs
passed on with "Not for me", and milestones already celebrated.

## Changing the look

- **Colours, fonts, radius:** `src/theme.css`, and nothing else. It uses shadcn's
  variable names, so a theme exported from tweakcn can be pasted over it. A new font
  also needs its `@fontsource-variable/...` import in `src/index.css`.
- **A component:** change it once in `components/`; every page follows. Check the
  result on `/v2/components`, in light and dark.

## Rules that keep it consistent

- Pages build from `components/` (and the shadcn primitives in `src/components/ui`,
  plus `AdText` for job ads). A page never invents its own card, badge or colour: if
  something is missing, add it to `components/` and to the gallery.
- No colour values in components: only theme classes (`bg-primary`,
  `text-muted-foreground`, `bg-chart-2`, `fill-series-1`...).
- A feature that is planned but not built is shown with `LaterPanel` or
  `LaterBadge`, so the layout is complete without pretending it works.

## Where things are

| Path | What |
| --- | --- |
| `listing.ts` | Job helpers: rank cheers, closing soon, stages, what the browser remembers |
| `hiring.ts` | Employer helpers: job status, hiring steps, strengths, rubric forms, where to land after signing in |
| `components/` | The library: `brand`, `layout`, `later`, `listing` (jobs), `activity` (news, messages), `level`, `review`, `timeline`, `choices`, `date`, `setup`, `steps`, `hiring` (the employer's), `spider` (the chart) and `series` (its colours) |
| `candidate/` | The candidate pages, their frame (`Shell.tsx`) and the setup steps |
| `employer/` | The employer pages, their frame (`Shell.tsx`), the setup steps (`Setup.tsx`) and the rubric editor |
| `Start.tsx`, `SignIn.tsx`, `Gallery.tsx`, `routes.tsx` | Start page, signing in (both sides), component gallery, routes |
