# State

Repository: worktree `.claude/worktrees/post-image-download-size-5ca656`, branch `kenny-dev/admiring-nobel-5f891b`, base `main` `7193bcfa`. Engineers do not commit; the PM commits at integration points. No file has two writers.

| Task | Owner | Depends on | Files | Status | Criteria |
| --- | --- | --- | --- | --- | --- |
| PM-1 orientation, design, shared contract | PM | none | `src/lib/types.ts`, `src/lib/constants.ts`, this folder | verified | all |
| ENG-1 backend: column, connector, publisher, watcher job, actions, locks, Autopilot, lifecycle, backfill, docs, tests | factory-engineer | PM-1 | `src/server/**`, `src/lib/publishingFailure.ts`, `drizzle/**`, `DIVERGENCES.md` | planned | PR-1 to PR-6, PR-8 to PR-11 |
| ENG-2 UI: calendar, entry sheet, article page, dashboard | factory-engineer | PM-1 | `src/features/**`, `src/components/**`, `src/app/**/*.css` | planned | PR-3, PR-4, PR-7 |
| QA-1 independent verification incl. real browser | factory-qa | ENG-1, ENG-2 integrated | none (records only under `.factory/github-pr-merge-state/qa/`) | planned | all |
| PM-2 PR | PM | QA-1 | | planned | |

Blockers: none.

Next action: dispatch ENG-1 and ENG-2 in parallel against the contract commit.
