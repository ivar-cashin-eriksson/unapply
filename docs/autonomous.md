# Autonomous runs

Tasks are the open GitHub issues of `ivar-cashin-eriksson/unapply`, not files in this
repo. While Ivar is away, work through them one by one until none is left or the usage
limit is reached. Run it with `pwsh scripts/autorun.ps1`: one fresh Claude Code
session per task, so no context carries over. Each session reads this file, finishes
an unfinished task or takes the next one, logs it on the issue, and exits.

Product decisions that hold for every task are in [decisions.md](decisions.md).

## Labels

- `in-progress`: a session has started it.
- `priority: high`, `priority: low`: the order Ivar wants; no label is normal. Only
  Ivar sets these.
- `claude`: an issue Claude opened itself (see "Claude's own issues").
- `review`: don't merge into `dev` until Ivar approves it. Ivar reviews the branch,
  then either merges it and closes the issue himself, or adds `approved`. Ivar puts
  `review` on his own issues; Claude puts it on its own issues when they are done.
- `approved`: Ivar has reviewed the branch and it looks good: merge it into `dev` (see
  "Merging an approved issue"). Only Ivar sets it; never add it yourself.
- `blocked`: can't go on without Ivar (or without another issue). `question`: it asks
  Ivar something.
- `idea`: Ivar's ideas for later. Never take an `idea` issue, and never remove the
  label.

## Finding the task

Use the `gh` CLI. Read only what you need: the list, then the one issue you take.

```
gh issue list --state open --limit 200 --json number,title,labels,createdAt
```

1. **Skip** every issue labelled `idea`, and every issue that is **waiting for
   review**: labelled `review`, not `approved`, with your `Ready for review` comment
   as its latest comment. (If Ivar commented after it, he wants changes: it can be
   taken again, on the same branch.)
2. **Blocked issues:** skip issues labelled `blocked`, unless you can see the block is
   gone: Ivar has answered the question in a comment after it, or the issue it waited
   for is closed. Then remove `blocked` (and `question` if it was answered), comment
   why, and treat it as any other issue. Don't unblock by guessing at what Ivar wants.
3. Take the first issue left, by these levels:
   1. labelled `in-progress` (an unfinished task: read its comments,
      `gh issue view <n> --comments`, to see where the last session stopped);
   2. `approved` (merge it as "Merging an approved issue" says; that is the whole
      task);
   3. `priority: high`;
   4. no priority label;
   5. `priority: low`;
   6. `claude` (whatever its priority label).

   Within a level, the **oldest** issue first (earliest `createdAt`).
4. If no issue is left, think of the next thing worth doing (see "Coming up with
   ideas"), open it as a `claude` issue and take it. Reply `ALL DONE` only if you
   can't come up with anything you'd stand behind.

When you start, add `in-progress` and comment the branch name.

Work on Ivar's issue itself: never open a new issue that restates it. If it is big,
split it into commits on the one branch; if part of it needs Ivar, do the rest,
comment the question, and leave the issue open with `blocked` and `question`.

## Where the work goes

| Issue | Branch from | When done |
|---|---|---|
| Ivar's issue | `dev` | Merge into `dev`, delete the branch, close the issue |
| Ivar's issue labelled `review` | `dev` | Push the branch, don't merge; leave the issue open for Ivar |
| `claude` issue | `dev`, as `feat/claude/<task>` (or `fix/claude/`, `docs/claude/`, ...) | Push the branch, don't merge; add `review`, leave the issue open for Ivar |
| Any issue labelled `approved` | (its existing branch) | Merge into `dev`, delete the branch, close the issue |

Each `claude` issue gets its own branch, so Ivar can approve one without the others.
If one builds on another `claude` issue that isn't in `dev` yet, branch from that
issue's branch instead and say so in both issues' comments.

## Merging an approved issue

1. Add `in-progress`. Find the issue's branch in its comments and check it out. If it
   builds on another issue's branch that isn't merged into `dev` yet, skip it until
   that one is merged.
2. Bring it up to date: `git merge --no-ff dev` on the branch. Resolve conflicts that
   are mechanical; if one needs a judgment call, comment it, add `blocked` and
   `question`, remove `in-progress`, and stop.
3. Run every check (below). If one fails, fix it on the branch only if the fix is small
   and clearly within what Ivar approved; otherwise block the issue as in step 2.
4. Merge the branch into `dev` with `--no-ff`, push, delete the branch locally and on
   GitHub, comment what was merged, remove `in-progress` and close the issue
   (`gh issue close <n> --reason completed`).

**Older `claude` work on `user/claude`** (done before 2026-11-29, #65 and #66): those
issues share the one branch, so merge `user/claude` into `dev` only once every open
`review` issue whose work is on it has `approved`; then close them all and delete
`user/claude`. Until then, skip them. Put no new work on `user/claude`.

## Claude's own issues

Ivar wants your ideas, not only bug reports. While you work on any task, keep an eye
out and open a `claude` issue for each thing worth doing that you notice: a bug or a
gap, but also a feature, a better flow for candidates or employers, a clearer screen,
a sharper matching or evaluation method, better demos, tests or docs. Say in your
comment on the task which issues you opened. Don't do them within the current task.

### Coming up with ideas

When no issue is left to take, spend some time thinking before you stop: read
README.md, `docs/poc-plan.md` and `docs/decisions.md`, look at the app and the code,
and ask what would most move unapply forward for the people who use it (candidates
and companies) or for Ivar's next milestone. Pick the one idea you think matters
most, open it as a `claude` issue, and take it in the same session.

For every `claude` issue:

- Check first that no issue, open or closed and `idea` issues included, already
  covers it (`gh issue list --state all --search "<words>"`).
- Write it so Ivar can judge it quickly: the problem or chance, what you propose, why
  it's worth it, and roughly how big it is.
- Keep to the decisions in `docs/decisions.md` and the ground rules below. If an idea
  would change a product decision or needs Ivar's choice, open it with `claude`,
  `blocked` and `question` instead of doing it.

`claude` issues come last, after all of Ivar's. They go into `dev` only after Ivar's
review: he merges the branch himself, or adds `approved` and you merge it.

## Ground rules

These apply to every task. If a rule and an issue disagree, the rule wins.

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

- One `feat/<task>` (or `fix/`, `chore/`, `docs/`, `test/`) branch per issue, from the
  branch the table above says; for a `claude` issue, `feat/claude/<task>` (or
  `fix/claude/<task>`, and so on). Merge with `--no-ff`, only once every check passes
  (below), push, then delete the task branch locally and on GitHub. A branch left for
  Ivar's review is pushed and kept.
- Never merge `user/claude`, or any branch with work for a `claude` or `review`
  issue, into `dev` unless Ivar has added `approved` to every issue whose work it
  holds (see "Merging an approved issue"). Merging `dev` into such a branch to keep it
  current is fine.
- Never commit to, merge into or push `main`. Never force-push. Never rewrite history.
- Commit messages: `<type>: <Summary>`, mentioning the issue (`(#17)`), ending with
  the co-author line. Commits use the repo's local git email (the GitHub noreply
  address); don't change git config.

### Checks before every merge (and before asking for review)

1. `uv run ruff check .` and `uv run ruff format --check .`
2. `uv run pytest -q -p no:logging`
3. In `frontend/`: `npm run lint`, `npm run build`, `npm test` and `npm run e2e`.

Never weaken, skip or delete a test to make it pass. If a check can't pass, the task is
blocked.

### Data and system

- Never read, change or delete `data/ivar/` or anything else under `data/` that a test
  or demo didn't create. Use only synthetic fixtures under `tests/fixtures/`.
- Node.js is installed per user at
  `C:\Users\ice\AppData\Local\Programs\node\node-v26.13.1-win-x64`. Shells started
  by this session may not have it on PATH: prefix commands with
  `export PATH="/c/Users/ice/AppData/Local/Programs/node/node-v26.13.1-win-x64:$PATH"`
  (bash) or `$env:Path = "...;" + $env:Path` (PowerShell).
- Install Python packages with `uv add`, JavaScript packages with `npm install` inside
  `frontend/`. Install nothing system-wide.
- Don't leave servers running: start them from a script that stops them itself (as
  the screenshot script does), and stop any you start.

### Logging on the issue

- Issues are public: never put secrets, personal data or anything from `data/` in
  them.
- Write comment bodies to a file and pass `--body-file`, so quoting can't break them.
- When the task is done, comment on its issue: date, branch, what was done, what was
  tested, decisions to check that you took, and anything Ivar should know. Then remove
  `in-progress` and:
  - merged into `dev`: close it, `gh issue close <n> --reason completed`;
  - left for review (a `review` or `claude` issue): start the comment with
    `Ready for review`, add `review`, and leave the issue open.
- If you stop before it is done (usage limit, a failing check you couldn't fix),
  comment what is done and what is left, so the next session can go on.
- If a task needs a decision only Ivar can make, or can't be done without breaking a
  rule: comment the question, add `blocked` and `question`, remove `in-progress`, and
  go on with the next issue. Don't guess at product decisions; take the conservative
  option and note it if a choice is small.
- Keep the code standards in `CONTRIBUTING.md` (NumPy docstrings, type hints, tests),
  and update README, `docs/poc-plan.md`, `docs/decisions.md` and `AGENTS.md` as
  things change.
