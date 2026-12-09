# Autonomous runs

Tasks are the open GitHub issues of `ivar-cashin-eriksson/unapply`. While Ivar is away,
`pwsh scripts/autorun.ps1` works through them with one fresh Claude Code session per
step, following GitHub Flow: one branch and one pull request per issue, reviewed and
merged on GitHub.

Sessions don't work in the folder Ivar works in. The script gives them their own git
worktree, `<repository>-autorun` beside the repository (`-Worktree` changes it), created
on the first run and reused, with its own `.venv` and `frontend/node_modules`. Before each
session it moves the worktree to the latest `origin/dev`, unless it holds uncommitted
changes from a session that was cut off. A session starts on a detached HEAD and creates
or checks out its issue's branch there; a branch that is checked out in the main folder
can't be checked out in the worktree too. The end-to-end tests of the sessions use
ports 8866 and 5274 and their own temporary folder (`UNAPPLY_E2E_API_PORT`,
`UNAPPLY_E2E_WEB_PORT`, `UNAPPLY_E2E_DIR`), so they can't clash with Ivar's. Remove the
worktree with `git worktree remove <path>` when the runs are over.

The script, not the session, decides which issue is next and which model works on it.
A session gets one issue number and does one step for it:

- **Plan** (Opus, for an issue without a plan or a model label): read the issue and the
  code, and post a plan on the issue. Don't change code.
- **Implement** (Sonnet, or the model in the issue's model label): do the issue, test
  it, open its pull request, and merge it or leave it for review.

An issue with a model label gets one session with that model, which plans for itself.

Product decisions that hold for every task are in [decisions.md](decisions.md).

## Labels

- `in-progress`: a session has started it.
- `priority: high`, `priority: low`: the order Ivar wants; no label is normal. Only
  Ivar sets these.
- `agent`: an issue an agent opened (see "Agents' own issues").
- `review`: Ivar wants to review the pull request before it is merged. Ivar puts it on
  his own issues; `agent` issues are always reviewed, with or without it.
- `blocked`: can't go on without Ivar, or without another issue. `question`: it asks
  Ivar something.
- `idea`: Ivar's ideas for later. Never work on an `idea` issue, and never remove the
  label.
- `fable`, `opus`, `sonnet`, `haiku`: the model that does the whole issue in one
  session, planning included.

## Marking your comments

The agents use Ivar's GitHub account, so GitHub shows Ivar as the author of every
comment. To tell them apart, the script reads a hidden marker. Start **every** comment,
pull request description and issue body you write with the marker for its kind:

| Marker | For |
|---|---|
| `<!-- autorun:plan -->` | a plan (a comment, or the body of an issue you open) |
| `<!-- autorun:review -->` | the pull request comment that hands it to Ivar for review |
| `<!-- autorun -->` | everything else |

A comment without a marker is Ivar's. The script uses that to see when Ivar has
answered a question or asked for changes, so never leave a marker out.

## Planning an issue

When the script asks for a plan:

1. Read the issue (`gh issue view <n> --comments`) and the code it touches. If it's
   blocked and Ivar has answered, remove `blocked` (and `question`).
2. Post the plan as a comment starting with `<!-- autorun:plan -->`: the approach, the
   tests to add or run, anything to check with Ivar, and **where to work**: each file
   to read or change, with the functions or components and their line numbers. The
   implementer starts from these pointers instead of exploring again. Keep it short: a
   capable engineer who hasn't seen the code should be able to follow it.
3. If it needs a decision only Ivar can make, ask it in the plan, add `blocked` and
   `question`, and stop.

Don't create branches, change code or add `in-progress`.

## Implementing an issue

1. Add `in-progress`. Read the issue, its plan and its comments, and the pull
   request's comments if there is one: Ivar may have asked for changes there.
2. **Resuming:** if the issue was `in-progress`, an earlier session stopped part-way,
   possibly mid-command. Run `git status` and check the branch named in the comments;
   keep work that is sound, and go on from the issue's last comment.
3. Branch from `dev` as `feat/<n>-<short-name>` (or `fix/`, `chore/`, `docs/`,
   `test/`), or check out the existing branch. Commit as you go.
4. Run the checks (below). Then push and open a pull request into `dev`, if there
   isn't one: title `<type>: <Summary> (#<n>)`, description starting with
   `<!-- autorun -->`, with `Closes #<n>`, what changed, how it was tested, and
   whether any schema changed.
5. Finish as the table says:

| Issue | When done |
|---|---|
| Ivar's issue | Merge the pull request: `gh pr merge <pr> --merge --delete-branch`. Merging closes the issue. |
| Labelled `review`, or `agent` | Don't merge. Comment on the pull request, starting with `<!-- autorun:review -->`, what Ivar should check. Leave it for Ivar. |

6. Comment on the issue (with `<!-- autorun -->`): date, branch, pull request, what
   was done, what was tested, decisions to check, and which `agent` issues you opened.
   Remove `in-progress`.

**Ivar's review:** Ivar approves by merging the pull request himself. If he wants
changes, he comments on the pull request or the issue, and the script hands the issue
back to an agent, which pushes the changes to the same branch and hands it back for
review.

If a pull request builds on another one that isn't merged yet, branch from that
branch, base the pull request on it, and say so in both.

If you stop before it is done (a failing check you can't fix, the turn limit), comment
what is done and what is left, so the next session can go on. If a task needs a
decision only Ivar can make, or can't be done without breaking a rule: comment the
question, add `blocked` and `question`, and remove `in-progress`. If it waits for
another issue, write `Blocked by #<m>` in the comment: the script picks it up again
once #<m> is closed. Don't guess at product decisions; take the conservative option
and note it if a choice is small.

## Agents' own issues

Ivar wants your ideas, not only bug reports. While you work, open an `agent` issue for
each thing worth doing that you notice: a bug or a gap, but also a feature, a better
flow for candidates or employers, a clearer screen, a sharper matching or evaluation
method, better demos, tests or docs. Don't do them within the current task.

For every `agent` issue:

- Check first that no issue, open or closed and `idea` issues included, already
  covers it (`gh issue list --state all --search "<words>"`).
- The body starts with `<!-- autorun:plan -->`, then: the problem or chance, what you
  propose, why it's worth it, roughly how big it is, and the plan (as in "Planning an
  issue").
- Add `agent` and one model label for the model that should do it: `haiku` for a
  small, mechanical change; `sonnet` for most work; `opus` for hard design or
  debugging. Never `fable`: it needs paid usage credits, so only Ivar sets it.
- Keep to `docs/decisions.md` and the ground rules. If an idea would change a product
  decision or needs Ivar's choice, add `blocked` and `question` as well.

`agent` issues come after all of Ivar's.

## Ground rules

These apply to every task. If a rule and an issue disagree, the rule wins.

### Reading code

Everything you read stays in the session and is sent again on every turn, so read only
what you need:

- Start from the plan's pointers. Find anything else with `grep -n` (or Grep) first,
  then read only the lines you need (Read with `offset` and `limit`, or
  `sed -n '120,180p'`). Read a whole file only when it's short or you need all of it.
- Never `cat` several files at once, and don't read a file again that you've already
  read, unless it has changed since.
- Keep command output short: `-q` flags, `| tail -30` for test runs, `--jq` for `gh`.

### No paid API calls

- Never pass `--allow-api`, set `UNAPPLY_ALLOW_API_CALLS=1`, turn on the app's API
  toggle, run tests with `UNAPPLY_LIVE=1`, or call any other paid API.
- Where a feature needs a model answer (tests, demos), write a **hand-written
  stand-in** in the recording format, with
  `"model": "hand-written placeholder, not a model answer: re-record with --record"`.
  Make it as realistic as possible: quotes copied verbatim from the material, plausible
  levels and reasons. List every stand-in in `docs/to-record.md` with the command that
  records it.

### Git

- One branch and one pull request per issue, into `dev`. Merge only through the pull
  request, only once CI passes on it, and only as the table above says.
- Never commit to, merge into or push `main`. Never force-push. Never rewrite history.
- Commit messages: `<type>: <Summary>`, mentioning the issue (`(#17)`), ending with
  the co-author line. Commits use the repo's local git email (the GitHub noreply
  address); don't change git config.

### Checks

Locally, run only the tests your change affects; CI runs everything on the pull request.

1. `uv run ruff check .` and `uv run ruff format --check .`
2. `uv run pytest -q -p no:logging --testmon -n auto`: testmon runs only the tests
   whose code your change touched (the first run in a folder runs them all). It sees
   Python code only: if you changed a file the tests read (prompts, recordings,
   fixtures, taxonomy data), also run the test files that use it.
3. If `frontend/` changed, in `frontend/`: `npm run lint`, `npm run build` and
   `npx vitest run --changed origin/dev`.
4. If the frontend, `frontend/e2e/` or the API (`src/unapply/api/`) changed:
   `npm run e2e` in `frontend/`. The Playwright browser is installed: never reinstall it
   or set `PLAYWRIGHT_BROWSERS_PATH`.

Before merging, push and wait for CI on the pull request (`gh pr checks <pr> --watch`):
merge only when every check passes. If CI fails, fix it on the branch as part of the
task. Never weaken, skip or delete a test to make it pass. If a check can't pass, the
task is blocked.

### Data and system

- Never read, change or delete `data/ivar/` or anything else under `data/` that a test
  or demo didn't create. Use only synthetic fixtures under `tests/fixtures/`.
- Install Python packages with `uv add`, JavaScript packages with `npm install` inside
  `frontend/`. Install nothing system-wide.
- Don't leave servers running: start them from a script that stops them itself (as
  the screenshot script does), and stop any you start.

### Writing on GitHub

- Issues and pull requests are public: never put secrets, personal data or anything
  from `data/` in them.
- Write bodies to a file and pass `--body-file`, so quoting can't break them.
- Keep the code standards in `CONTRIBUTING.md` (NumPy docstrings, type hints, tests),
  and update README, `docs/poc-plan.md`, `docs/decisions.md` and `AGENTS.md` as
  things change.
