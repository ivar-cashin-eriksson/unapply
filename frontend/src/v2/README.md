# The new UI (`/v2`)

The reworked candidate app, built next to the current one. Every page works on the
real API and database.

Accounts are make-believe for now (`docs/decisions.md`): a username and email to
register, the email alone to sign in. Every registered candidate is a John Doe demo:
John's material, and recorded answers instead of paid model calls. Use *Fill in John's
review* in the review step, so his recorded interview questions and answers fit.
Demo-only shortcuts (*Fill in John's answers*, *Play the employers*, *Put the demo
jobs on the board*) sit in a striped `DemoBanner`, so nobody takes them for the
product.

| URL | What |
| --- | --- |
| `/v2` | Start page: pick a side, create an account or sign in |
| `/v2/sign-in` | Sign in by email |
| `/v2/candidate/setup/account` … `/jobs` | First-time setup: account, material, review and approve, preferences, connect to a job |
| `/v2/candidate` | Home: what waits, what's new, your jobs, a skill to rate, new jobs that fit, questions |
| `/v2/candidate/jobs` | Your jobs by where they stand, and finding new ones (`?tab=find`) |
| `/v2/candidate/jobs/<job>` | One job: the ad, where you stand, applying when asked, fit, messages, interview prep |
| `/v2/candidate/grow` | What jobs ask for, against the crowd, skills that build on yours, your numbers |
| `/v2/candidate/profile` | Every skill to rate, career, how employers see you, being found, contact details |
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
  `text-muted-foreground`, `bg-chart-2`...).
- A feature that is planned but not built is shown with `LaterPanel` or
  `LaterBadge`, so the layout is complete without pretending it works.

## Where things are

| Path | What |
| --- | --- |
| `listing.ts` | Job helpers: rank cheers, closing soon, stages, what the browser remembers |
| `components/` | The library: `brand`, `layout`, `later`, `listing` (jobs), `activity` (news, messages), `level`, `review`, `timeline`, `choices`, `date`, `setup` |
| `candidate/` | The candidate pages, their frame (`Shell.tsx`) and the setup steps |
| `Start.tsx`, `SignIn.tsx`, `Gallery.tsx`, `routes.tsx` | Start page, signing in, component gallery, routes |
