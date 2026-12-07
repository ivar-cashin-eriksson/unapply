# unapply: instructions for AI agents

## Project instructions

Read these before changing anything, and follow them:

- [README.md](README.md): what the project is, its design principles, and setup.
- [CONTRIBUTING.md](CONTRIBUTING.md): where code goes, personal data, LLM calls,
  naming, dependencies, code style, tests and the Git workflow.
- [docs/poc-plan.md](docs/poc-plan.md): the current plan and milestones.

This file only adds what applies to agents.

## Working on a change

- Make the smallest change that solves the task. Don't refactor, rename or reformat
  unrelated code.
- Don't change the schemas in `src/unapply/schemas/` without saying so. Everything
  else depends on them. The same goes for the database tables in
  `src/unapply/db/models.py`, which always change together with a new migration.
- Never read, copy or commit real personal data from `data/`. Use only synthetic data
  in `tests/`.
- Never hardcode, print or log secrets.

## Verifying a change

Before you say a change is done, run the checks in the pull request checklist in
CONTRIBUTING.md that your change affects, and make sure they pass: locally, run only
the affected tests (`--testmon`, `vitest --changed`); CI runs every test on the pull
request. The end-to-end tests start their own servers and stop them; don't leave
others running.

## Autonomous runs

When working through the GitHub issues as `docs/autonomous.md` describes, the user
has given permission to commit, push, change branches, open pull requests into
`dev`, merge the pull request of an issue Ivar opened that isn't labelled `review`,
and comment on, label and open issues, exactly as its ground rules describe. That
permission covers nothing else: never merge the pull request of an `agent` or
`review` issue (Ivar merges those himself), never `main`, never force-push, and still
no paid API calls.

Lasting product decisions are in [docs/decisions.md](docs/decisions.md); tasks and
their history are GitHub issues.

## Never, without explicit permission from the user

- Commit, push, or change branches.
- Merge into `dev` or `main`.
- Call paid APIs (LLM calls included) outside tests that fake them. Concretely: never
  pass `--allow-api`, set `UNAPPLY_ALLOW_API_CALLS=1`, turn on the app's API toggle,
  or run tests with `UNAPPLY_LIVE=1`. Use `--replay` with recorded answers instead.
