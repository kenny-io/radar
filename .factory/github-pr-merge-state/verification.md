# Verification

Verified code revision: `9c2609aa`, on branch `kenny-dev/admiring-nobel-5f891b`, after merging `main` at `431a2c14`. Commits after it change only `.factory/` records.

## Environment

- Local throwaway Postgres 16 at 127.0.0.1:55471. Database `radar_test` for test files and `radar_dev` for the browser, both migrated through `0021_publish_review`.
- `npm run dev` with `RADAR_DEV_STUBS=1` on port 3471, using the dev-stub GitHub connector. No real GitHub, Daytona or provider calls.
- The Claude desktop built-in browser at 1280, 900 and 375 px.

## Checks

| Check | Revision | Result |
| --- | --- | --- |
| `npm run typecheck` | `2a16ea03`, `9c2609aa` | pass (PM and QA) |
| `npx vitest run src/server/services/publishing src/lib src/features` | `2a16ea03` | 73 files, 1749 passed, 72 skipped (PM and QA) |
| `npx vitest run src/features src/lib` and `review.db.test.ts` | `9c2609aa` | 43 files, 560 passed (PM) |
| `npx vitest run src/features/publishing src/lib` | `9c2609aa` | 291 passed (QA-2) |
| DB: `review.db`, `calendarRollForward.db`, `deletion/crons.db`, `deletion/stops.db`, `autopilot.db` | `2a16ea03` | 70/70 (PM and QA) |
| DB: `review.db.test.ts` | `9c2609aa` | 11/11 (PM and QA-2) |
| Full `src/server/**/*.db.test.ts` sweep | working tree before `2a16ea03` (ENG-1) | 466 passed, 4 failed. Three failures reproduce on clean `431a2c14` (restore RES-2, purge PUR-2, purge "decision A"). The proactive failure is shared-DB flakiness and passes alone. |

Known failures on main, not run as part of this feature: the `openrouter.qa.test.ts` parity snapshot, and `realCover.db.test.ts` without DATABASE_URL.

## Browser (QA-1 on `8f368a3a`, QA-2 on `9c2609aa`)

Details and 29 screenshots are in `qa/qa-1.md`. Summary:
- **PR-1:** publishing opens a PR. The entry shows `pr_open` with no `article.published` and no "Published" notification.
- **PR-2:** a merge gives `published` with exactly one notification and one event, including under 5 parallel checks.
- **PR-3:** a close without merging gives `pr_closed`, the banner and one notification. The article is editable again.
- **PR-4:** Reopen works. Publish again opens a new PR. The 422 refusal shows a plain message.
- **PR-5:** 401 and no-connection errors leave the status unchanged, record `checkError`, back off and flag the connection. Check now says it failed (D1 fix).
- **PR-6:** the webhook connector is unchanged: `published`, View post, its event and its notification.
- **PR-7:** checked on the article bar, info line, calendar dot, list, filter, drag lock and entry sheet, plus the dashboard and activity bell. One toast per transition (D2 fix).
- **PR-9:** the backfill reclassified legacy entries silently from the stub's answer.
- **Overdue:** only past-dated `pr_closed` entries are offered "Move to <Month>".
- **Other checks:**
  - **Locks:** the server refuses every edit on `pr_open`.
  - **Viewer:** no action buttons, and the server returns 403 for all three actions.
  - **Tenant boundary:** another business's calls return 404.
  - **Console:** no JavaScript errors.

## Not verified

- Real GitHub: merge polling, reopen, Publish again on a branch whose PR was closed, real 403/404/429 and network errors.
- The Daytona engine end to end. Code reading confirms it ends in the same `nextjs.publish`.
- The Autopilot email (PR-8) and deletion stops (PR-10) were not browser-checked; DB tests cover them.
