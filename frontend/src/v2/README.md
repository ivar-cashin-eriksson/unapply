# The new UI (`/v2`)

The reworked app, built next to the current one. Registering, signing in and the
first-time setup work on the real API and database; the everyday pages (Home, Jobs,
Grow, Profile) still use made-up data from `dummy.ts`.

Accounts are make-believe for now (`docs/decisions.md`): a username and email to
register, the email alone to sign in. Every registered candidate is a John Doe demo:
John's material, and recorded answers instead of paid model calls. Use *Fill in John's
review* in the review step, so his recorded interview questions and answers fit.

| URL | What |
| --- | --- |
| `/v2` | Start page: pick a side, create an account or sign in |
| `/v2/sign-in` | Sign in by email |
| `/v2/candidate/setup/account` … `/questions` | First-time setup: account, material, review and approve, questions |
| `/v2/candidate` | Everyday use: Home · Jobs · Grow · Profile |
| `/v2/components` | The component library, every component on one page |

## Changing the look

- **Colours, fonts, radius:** `src/theme.css`, and nothing else. It uses shadcn's
  variable names, so a theme exported from tweakcn can be pasted over it. A new font
  also needs its `@fontsource-variable/...` import in `src/index.css`.
- **A component:** change it once in `components/`; every page follows. Check the
  result on `/v2/components`, in light and dark.

## Rules that keep it consistent

- Pages build from `components/` (and the shadcn primitives in `src/components/ui`).
  A page never invents its own card, badge or colour: if something is missing, add
  it to `components/` and to the gallery.
- No colour values in components: only theme classes (`bg-primary`,
  `text-muted-foreground`, `bg-chart-2`...).
- A feature that is planned but not built is shown with `LaterPanel` or
  `LaterBadge`, so the layout is complete without pretending it works.

## Where things are

| Path | What |
| --- | --- |
| `journey.ts` | The job journey's stages, labels and which are "your turn" |
| `dummy.ts` | All made-up data; replace these exports to wire up the API |
| `components/` | The library: `brand`, `layout`, `later`, `journey`, `profile`, `activity`, `setup` |
| `candidate/` | The candidate pages and their frame (`Shell.tsx`) |
| `Start.tsx`, `Gallery.tsx`, `routes.tsx` | Start page, component gallery, routes |
