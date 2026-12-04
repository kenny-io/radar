# State

Repository: worktree `.claude/worktrees/post-image-download-size-5ca656`, branch `kenny-dev/admiring-nobel-5f891b`, base `main`, merged with `main` at `431a2c14`, which brought in kenny-io/radar#76. Engineers do not commit; the PM commits at integration points. No file has two writers.

| Task | Owner | Depends on | Files | Status | Criteria |
| --- | --- | --- | --- | --- | --- |
| PM-1 orientation, design, shared contract | PM | none | `src/lib/types.ts`, `src/lib/constants.ts`, this folder | verified (`816401be`) | all |
| ENG-1 backend | factory-engineer | PM-1 | `src/server/**`, `src/lib/publishingFailure.ts`, `drizzle/**`, `DIVERGENCES.md` | verified by PM rerun (`2a16ea03`) | PR-1 to PR-6, PR-8 to PR-11 |
| ENG-2 UI | factory-engineer | PM-1 | `src/features/**` | verified by PM rerun (`2a16ea03`) | PR-3, PR-4, PR-7 |
| QA-1 independent verification, including a real browser | factory-qa | integrated `2a16ea03` | `.factory/github-pr-merge-state/qa/` only | active | all |
| PM-2 PR | PM | QA-1 | | planned | |

## Decisions made during build (accepted by the PM)

- Notification actions link to the article (`/article/<id>`), not to the PR: the activity bell drops external links. The PR link is on the article page and in the Autopilot email (`sourceLabel: 'View pull request'`).
- "Publish again" from `pr_closed` and a redraft from `pr_closed` clear `publishReview` and `publishedUrl` when the new attempt starts. A check that was already running for the old PR then fails its compare-and-set (writes compare status plus repo and PR number).
- Merged is accepted from `pr_open` or `pr_closed`. A reopen seen on GitHub moves `pr_closed` to `pr_open` quietly.
- Error backoff floors: rate limit 15 min, network/5xx 10 min, 401/403/404/no connection 1 h. 401/403 also flag the connection.
- The cron leases rows by moving `nextCheckAt` 10 min ahead. The backfill seeds 20 entries per tick, marked `backfilled`; backfilled entries never fire notifications or `article.published`.
- `article.dest` now also refuses `publishing`/`published` and returns 404 for a missing entry.
- `OVERDUE` (shared by the calendar and `calendar.rollForward`) includes `pr_closed`, not `pr_open`.

## Integrated checks (PM, `2a16ea03`)

- `npm run typecheck`: clean.
- `npx vitest run src/server/services/publishing src/lib src/features`: 73 files, 1749 passed, 72 skipped.
- With DATABASE_URL (throwaway Postgres 16): `review.db`, `calendarRollForward.db`, `deletion/crons.db`, `deletion/stops.db` and `autopilot.db` gave 70/70.
- ENG-1 reports 4 failures in the full `*.db.test.ts` sweep. Three reproduce on clean `431a2c14` (restore RES-2, purge PUR-2 and "decision A"); proactive is shared-DB flakiness and passes alone.

## Open

- Publish again against real GitHub (new PR on a branch whose PR was closed) is unverified; only mocks and the stub were used.
- Each check job bumps the business rev and writes an automatic `job.publish.checkReview` event. That is acceptable at current volume (two GitHub businesses); worth trimming if GitHub publishing grows.

Next action: QA-1.
