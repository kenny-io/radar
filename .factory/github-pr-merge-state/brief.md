# Brief: a GitHub publish is "published" only once its pull request is merged

## Problem

For GitHub-backed sites (connector type `nextjs`: Thally → `thallylabs/thally-website`, lived.ae → `kenny-io/LivedHQ`), Radar opens a draft pull request on the site repository and immediately sets the calendar entry to `published`, with `publishedUrl` = the PR. The PR may never be merged, or may be closed, so Radar shows posts as live that are not (DIVERGENCES #10 recorded this as a known gap). Both engines (the planner and the Daytona sandbox engine, `RADAR_PUBLISH_SANDBOX`) end in the same `nextjs.publish()` that opens the PR, so one change in the publisher covers both.

## Scope

- Two new entry statuses (shared contract, already in `src/lib/types.ts` / `src/lib/constants.ts`):
  - `pr_open`: "PR open · waiting for merge" (tone warn). A PR is open; nothing is live.
  - `pr_closed`: "PR closed · not published" (tone bad). Closed without merging; recoverable.
  - Only a confirmed merge moves a GitHub entry to `published`.
- New nullable jsonb column `calendar_entries.publish_review` (migration), server shape `{ connId, repo, number, url, openedAt, checkedAt, nextCheckAt, mergedAt, closedAt, checkError, backfilled? }`; client sees `PublishReview` (no connId / nextCheckAt).
- Merge detection by polling the PR with the existing GitHub connection's OAuth token.
- Recovery from `pr_closed`: Reopen pull request (GitHub PATCH state=open) or Publish again (new attempt, new PR).
- Every place "published" shows reflects the real state: calendar dots/labels/filters/locks, article page, activity notifications, Autopilot owner handoff email, dashboard "Needs attention", impact events/metrics.

## Exclusions

- No GitHub webhooks (needs repo admin and a public signed endpoint per repo; polling cost is trivial).
- No live-URL resolution after merge: `publishedUrl` stays the PR URL (the article route is the agent's expectation, and a merged loose file has 404'd before). Button reads "View pull request".
- Non-GitHub connectors are unchanged.
- No changes to the sandbox engine itself or to the calendar PR kenny-io/radar#76.

## Decisions

- D1 Polling only. A cheap cron hook (`publishing.reviewWatch`, every minute tick) selects due rows (`publish_review->>'nextCheckAt' <= now`, business `active`, status `pr_open`, `pr_closed`, or backfill candidates) capped per tick, and enqueues `publish.checkReview {entryId}` with singleton key `review:<entryId>`. The GitHub call happens in the job: `GET /repos/{repo}/pulls/{number}` (1 request per check; OAuth user limit 5000/h).
- D2 Cadence by PR age: <1 h every 2 min; <1 day every 10 min; <7 days every 30 min; <30 days every 2 h; older every 12 h. `pr_closed`: every hour for 7 days after closing, then every 12 h (so a reopen on GitHub is noticed). Rate-limited (403 rate limit / 429): push nextCheckAt by 15 min. 401/403 auth: mark the connection `error` like the publisher's `fail()` does, set `checkError`, leave the entry's status alone. 404/network: `checkError`, back off, status unchanged, degraded failure report.
- D3 Connector contract: `publish()` may return `{ url, review?: { repo, number } }`; optional `checkReview(c, ref)` → `{ state: 'open' | 'merged' | 'closed', url, mergedAt?, closedAt? }` and `reopenReview(c, ref)`. Only `nextjs` implements them. Repo is stored at PR open, never re-derived from the editable connection fields; the token comes from the stored `connId`, else any `nextjs` connection of the business whose repo matches.
- D4 Publisher: a result with `review` sets `status 'pr_open'`, `publishedUrl` = PR URL, `publishReview`, nulls `publishRemote` (as today, so a later retry goes through `createRepositoryDraft`, which handles an existing branch). No `article.published` event, no "Published to …" notification; instead notify "Pull request opened on owner/repo. Merge it to publish." (tone signal, action View pull request) and track `article.pr_opened`. `PublishOutcome` and `publicPublishingJob` learn `pr_open`.
- D5 Every transition is compare-and-set (`UPDATE … WHERE id AND status = <expected> RETURNING`). Notification and event fire only when a row came back, so concurrent checks or a check racing Reopen/Publish again produce exactly one of each.
  - merged → `published` + notify "Published to {domain}" (ok) + `article.published` (skip the event if `backfilled`).
  - closed unmerged → `pr_closed` + notify "Pull request closed without merging: “{title}”. Nothing was published." (bad, action to the article).
  - reopened on GitHub (seen on a `pr_closed` row) → `pr_open`, quiet.
- D6 Recovery actions (editors and admins, same gate as `publish.retry`): `publish.retry` accepts `pr_closed` (startPublish allows it); `publish.reopen` PATCHes the PR open then moves to `pr_open` (422 → plain message: the branch may have been deleted, use Publish again); `publish.checkReview` runs a check now and returns the new status.
- D7 Locks: `pr_open` is locked like `published` (no edits, no moves, no destination change). `pr_closed` is editable like `failed`.
- D8 Backfill (verify first, never guess): existing `published` entries with a GitHub pull URL (`https://github.com/<owner>/<repo>/pull/<n>`) and no `publish_review` are checked once through the same job. Open → `pr_open`; closed unmerged → `pr_closed`; merged → stays `published` (review recorded with mergedAt). All backfill transitions are silent (no notification, no event) and set `backfilled: true`; errors leave the entry `published` and retry later. Nothing changes status without GitHub confirming it. This is a production state change on deploy, called out in the PR.
- D9 Autopilot "Publishing follow-up": for entries of this activation, `pr_open` adds a once-per-entry item "Merge the pull request to publish “{title}”" (href the PR via `sourceUrl`, article link), `pr_closed` adds "“{title}” was not published" with recovery text. Both go in the existing daily handoff email (no new emails).

## Acceptance criteria

- PR-1 A GitHub publish that opens a PR leaves the entry `pr_open` with `publishedUrl` = PR URL and `publishReview` recorded; no `article.published` event and no "Published" notification is written.
- PR-2 A check that finds the PR merged moves `pr_open` → `published`, writes exactly one "Published to {domain}" notification and one `article.published` event, even with concurrent checks.
- PR-3 A check that finds the PR closed unmerged moves `pr_open` → `pr_closed` with one bad-tone notification; the article page says nothing was published and offers Reopen pull request and Publish again.
- PR-4 Reopen moves `pr_closed` → `pr_open` after GitHub confirms; Publish again starts a new attempt from `pr_closed`; a 422 on reopen gives a plain message.
- PR-5 Check errors (401/403/404/429/network) never change the entry's status; they set `checkError` and back off; 401/403 flag the connection.
- PR-6 Non-GitHub connectors behave exactly as before (`published`, event, "Published to …").
- PR-7 Calendar (grid dot, list label, filter, drag lock), entry sheet, article page (status line, View pull request, Check now, closed banner), dashboard Needs attention, and the activity bell show the real state.
- PR-8 Autopilot's handoff names open and closed PRs for its own entries, inside the existing daily email.
- PR-9 Backfill: legacy `published` GitHub entries are classified only from GitHub's answer, silently.
- PR-10 Deleted businesses are not checked (the cron/job stop rules in `deletion/*.db.test.ts` hold).
- PR-11 Unit tests and a `*.db.test.ts` cover the transitions; typecheck passes; known main failures documented.

## Constraints

- Local DB tests: throwaway Homebrew Postgres 16 (`initdb --locale=C`), `npm run db:migrate`.
- `next dev` may rewrite `tsconfig.json`; restore before committing.
- Known failures on main: `openrouter.qa.test.ts` parity snapshot; `realCover.db.test.ts` without DATABASE_URL.
- No production DB reads without the owner's go-ahead.

## Delivery

PR to `main` on `kenny-io/radar` from this worktree's branch. Merge and deploy wait for the owner.
