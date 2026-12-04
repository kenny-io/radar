# QA-1: GitHub publish counts as published only once its PR is merged

## Tested revision and environment

- Revision `8f368a3a` (HEAD); feature code is commit `2a16ea03`. Confirmed with `git log`. Worktree `post-image-download-size-5ca656`, branch `kenny-dev/admiring-nobel-5f891b`. Working tree was clean before the run.
- App: `npm run dev` (web and worker) on http://localhost:3471, with `RADAR_DEV_STUBS=1`, `APP_URL=http://localhost:3471`, a locally generated `RADAR_SECRET_KEY` and `DATABASE_URL=postgres://postgres@127.0.0.1:55471/radar_dev`. No real provider keys were used.
- Browser: the built-in browser pane, run at 1280x860, 900x800 and 375x812 (mobile preset).
- Accounts: dev-stub Google sign-in, no passwords (`qa/test-accounts.md`).
  - Owner of business A (`qa-github-blog.example.com`).
  - Viewer of business A, who is also the owner of business B (`qa-tenant-b.example.com`) for the tenant check.
- Connections:
  - GitHub (stub) on the long repo `qa-organization-with-a-rather-long-name/marketing-website-repository-for-the-blog`.
  - Webhook (stub).

### Harness workaround

The built-in pane cannot host OAuth popups: `window.open` destroyed the opener tab, so the first attempt closed the pane. In the test tab only, I replaced `window.open` with a hidden same-origin iframe. The real `/api/oauth/github/start` and callback routes, and the app's BroadcastChannel/storage return path, still ran unchanged. No product code was touched.

## Developer checks (run independently)

| Command | Result |
| --- | --- |
| `npm run typecheck` | Pass (exit 0) |
| `npx vitest run src/server/services/publishing src/lib src/features` | Pass: 73 files; 1749 passed, 72 skipped |
| DB tests with `DATABASE_URL=…/radar_test`: `review.db`, `calendarRollForward.db`, `deletion/crons.db`, `deletion/stops.db`, `autopilot.db` | Pass: 5 files, 70/70 |

- Known failures on main (`openrouter.qa.test.ts` snapshot, `realCover.db.test.ts` without DATABASE_URL) are outside these globs and were not run.
- I did not run the full `*.db.test.ts` sweep.

## Acceptance criteria

| AC | Result | Evidence |
| --- | --- | --- |
| PR-1 a GitHub publish leaves `pr_open` | **Pass** | SQL: status `pr_open`; `published_url` = PR URL; `publish_review` has repo, number, connId, openedAt and nextCheckAt (+2 min). Events: `article.pr_opened` only, no `article.published`. Notification: "Pull request opened on … Merge it to publish." (signal). Screenshots 01, 02. |
| PR-2 merge → `published`, exactly one notification and one event, even with concurrent checks | **Pass** | (a) UI Check now on the first article: `published`, mergedAt set, nextCheckAt null, one "Published to qa-github-blog.example.com", one `article.published` (`via: merge`). Screenshot 07. (b) Five parallel `publish.checkReview` calls on a second merged PR: 2 returned `published`, 3 returned 400 "isn't waiting for a pull request"; SQL shows exactly 1 notification and 1 event for that entry. |
| PR-3 closed unmerged → `pr_closed`, one bad notification, banner | **Pass** | `pr_closed`, closedAt set, next check +1 h. One bad-tone notification per close: 3 closes gave 3 rows. Banner: "Pull request closed", "Nothing was published. Your article is saved.", View pull request, Reopen pull request, Publish again. Body is contenteditable again and an Angle edit saved. Screenshot 08. |
| PR-4 Reopen, Publish again, 422 message | **Pass** | Reopen moved `pr_closed` → `pr_open` (toast "Pull request reopened…", screenshot 12). Close then Publish again opened a new PR (#…882 → #…886) and ended `pr_open`, with a second `article.pr_opened`. 422: stub merged, then Reopen showed "GitHub couldn't reopen this pull request. Its branch may have been deleted. Use Publish again to open a new one." and the status stayed `pr_closed` (screenshot 13). |
| PR-5 check errors never change status; checkError, backoff; 401/403 flag the connection | **Pass for 401** (minor defect D1) | With "fail" in a connection field, Check now left status `pr_open`, set checkError and moved nextCheckAt +1 h. The connection went `status=error`, `last_error=401 Unauthorized`. "Last check failed" and "Open Publishing settings" were shown, and the link opened Settings showing "Needs reconnecting" (screenshots 14, 15). The no-connection path was also seen live (backfill on an unconnected repo): checkError set, status unchanged. 403, 404, 429 and network were covered only by `review.db.test`. |
| PR-6 non-GitHub connectors unchanged | **Pass** | Webhook destination chosen from the article page select, then Publish now. Result: `published` directly, `publish_review` null, `article.published` (platform webhook), "Published to …", button "View post" (screenshot 18). |
| PR-7 every surface shows the real state | **Pass** (minor D1–D3) | Article status line, info line ("Not checked yet" / "Last checked …"), View pull request, Check now. Calendar: amber grid dot; list label "PR open · waiting for merge" and red "PR closed · not published"; Approved filter includes pr_open. Grid `draggable=false` for pr_open, `true` for pr_closed. Entry sheet: status line, date and type inputs disabled. Dashboard: "Waiting for merge" (count) and "Pull request closed". The activity bell never said "Published" for a PR open. Screenshots 01–06, 10, 11. |
| PR-8 Autopilot handoff names open/closed PRs | **Pass (DB test only)** | `autopilot.db.test` "names its own open and closed GitHub pull requests once each…" passed. No browser or email run. |
| PR-9 backfill classified only from GitHub, silently | **Pass** (see D4) | Seeded 4 legacy `published` GitHub entries. Stub open → `pr_open`; closed → `pr_closed`; merged → stays `published` with mergedAt; unconnected repo → stays `published` with checkError. All `backfilled: true`. Notifications 19 → 19 and `article.published` events 3 → 3 across the classification. The cron did this on its own within a minute. |
| PR-10 deleted businesses not checked | **Pass (DB test only)** | `review.db.test` (watcher leases active businesses only), `deletion/crons.db` and `deletion/stops.db` pass. No live deletion was run. |
| PR-11 unit/db tests, typecheck, known failures documented | **Pass** | See developer checks. |

### Other checks

- **Locks (D7), server side.** On a pr_open entry these were all refused with 400:
  - `article.save`: "This article is locked while it's queued or published."
  - `calendar.update` date and title: same message.
  - `calendar.move`: "Queued and published articles can't be moved."
  - `article.dest`: refused.
  - `article.draft`: "This article's pull request is waiting for a merge."

  On pr_closed, `article.dest` and the Angle save succeeded. A UI Angle edit on pr_open was refused with the lock toast. The brief sidebar looks interactive on pr_open, but it looks the same on `published`, so this is existing behavior.
- **Viewer (same business).** The article page shows the states. There is no Check now; the closed banner has only "View pull request" and "An owner or editor can reopen it or publish again." The server returned 403 for `publish.checkReview`, `publish.reopen` and `publish.retry` (screenshots 16, 17).
- **Tenant boundary.** As owner of business B, I called `publish.checkReview`, `publish.reopen` and `publish.retry` against three of business A's entry IDs. All six calls returned 404 `not_found`. A SQL snapshot of those entries (status and full `publish_review`) was identical before and after.
- **Cron cadence.** With no click, the worker checked the first PR at its nextCheckAt (+2 min) and rescheduled +2 min. A `publish.checkReview` job ran and finished.
- **Overdue.** Past-dated entries: one pr_open, one pr_closed, two published. The calendar showed "1 unpublished article from earlier dates · Move to December". Confirming it moved only the pr_closed entry (Nov 11 → Dec 12); the pr_open entry stayed on Nov 10 (screenshot 19).
- **Persistence.** Every state survived navigation and full reloads.
- **Keyboard.** Tab order goes Calendar, Check now, View pull request. Enter on Check now ran the check. The banners are `role=group` with aria-labels, and the full repo name is in the status `title`.
- **Layout.** No horizontal overflow (`scrollWidth == innerWidth`) at 900 and 375 for the article (pr_open and pr_closed), the calendar list and the dashboard.
  - At 900, the sticky bar truncates the repo in the status and keeps Check now and View pull request on one line.
  - At 375, the repo is hidden in the status, the buttons wrap to a second row, and the info line wraps the long repo.
  - Screenshots 20–25.
- **Console and server log.** No JS exceptions. The only console errors were HTTP 400/403/404/405 responses from my deliberately refused calls. Server `radar.failure` logs were the expected degraded reports (`publishing.reviewCheck` 401, `publishing.reviewReopen` 422, no_connection).

## Defects

None are blockers.

### D1. A failed "Check now" toasts "Still waiting…" (minor; PR-5, PR-7)

- **Steps:**
  1. Have a pr_open GitHub entry.
  2. Put "fail" in a field of the GitHub connection (stub 401).
  3. On the article page, click Check now.
- **Expected:** the feedback says the check failed. The `checkReviewNow` comment says a failure is toasted with the server's message.
- **Actual:** the toast says "Still waiting for the pull request on <repo> to be merged.", which reads as a successful check. The "Last check failed" line does appear in the notice.
- **Cause:** `publish.checkReview` returns only `{ status }` and drops `checkError` from `CheckResult`. The server never throws on a failed read, so `checkReviewNow` falls through to `checkOutcome`'s default.
- **Evidence:** screenshot 14. SQL for the entry showed `status=pr_open` and checkError "Radar can't read this pull request because the GitHub connection needs reconnecting…".

### D2. Two toasts for one transition (minor, cosmetic; PR-7)

- **Steps:** with the article page open, make a pr_open PR merged or closed, then click Check now.
- **Expected:** one message.
- **Actual:** the Check now outcome toast ("Merged. … is published." or "The pull request … was closed without merging…") is followed by the live notification toast ("Published to …" or "Pull request closed without merging…"), which says nearly the same thing.
- **Evidence:** screenshots 09 (close) and 26 (merge). In screenshot 07, taken 2 s after the merge, only one toast had arrived yet.

### D3. The dashboard names only the first pr_closed entry (minor, observation; PR-7)

- **Steps:** have two pr_closed entries, then open the dashboard.
- **Actual:** one "Pull request closed" item, naming one title with no count. "Waiting for merge" does count ("3 articles…").
- **Note:** this matches the existing "Publishing failed" item, which also uses `.find`. It is consistent with current behavior, not a regression. PM decision.
- **Evidence:** dashboard page text with two pr_closed rows in SQL (e_LWuvGUi2, e__3cPySOi).

### D4. A backfilled entry notifies on its later merge, contrary to state.md (minor; decision vs. code; PR-9)

- `state.md` says "backfilled entries never fire notifications or `article.published`".
- **Steps:**
  1. A legacy entry is backfilled to `pr_open` (`backfilled: true`).
  2. Set its stub PR to merged.
  3. Click Check now.
- **Actual:** `published`, no `article.published` (events 3 → 3), but one "Published to qa-github-blog.example.com" notification (19 → 20).
- **Code:** in `review.ts` `apply()`, notifications are skipped only when the status before the check was `published`. A backfilled `pr_open` entry that is later closed would also notify, by the same rule (read from code, not run).
- **Note:** brief D5 ("skip the event if backfilled") arguably allows the notification, so the PM decides which is intended.
- **Evidence:** screenshot 26 and the SQL counts above.

## Not run or blocked

- Real GitHub: merge polling against the API, PATCH reopen, Publish again on a real branch whose PR was closed (`state.md` Open), and real 403/404/429/network responses. Only the dev stub and the DB tests were used.
- The Daytona sandbox engine (`RADAR_PUBLISH_SANDBOX`).
- The Autopilot daily handoff email (PR-8): DB test only.
- A live business deletion while a review is due (PR-10): DB tests only.
- The real OAuth popup flow: the pane cannot host popups (see the harness workaround).
- Team invite acceptance: the Viewer membership was inserted with SQL because acceptance needs an emailed token.

## State left in radar_dev

- e_LWuvGUi2 is `pr_closed`, but its stub PR (#96419886) is marked merged from the 422 setup. The next hourly watcher check (around 22:42Z) will move it to `published` with a notification. That is expected, not a spurious transition.
- Backfilled entries e_7Usn8etn (now published), e__3cPySOi and e_bXCrpqhe were seeded by SQL without article bodies.

## Recommendation

No blocker was found. Every live-tested criterion passed; PR-8 and PR-10 pass on DB tests only. D1 is a small, fixable feedback bug on the error path. D2 and D3 are cosmetic or consistent with existing behavior. D4 needs a PM ruling between the recorded decision and the code. Whether to ship now or fix D1 (and possibly D4) first is the PM's call. Passing these checks does not prove behavior against real GitHub.

## QA-2 recheck (D1, D2)

- **Tested commit:** `9c2609aa`, "Say when Check now could not read the pull request…", confirmed with `git log -1`.
- **Fix diff:** `publish.checkReview` now returns `{ status, changed, checkError }`; `checkOutcome` and `checkReviewNow` changed in `PullRequest.tsx`.
- **Environment:** same as QA-1 (radar_dev, port 3471, dev stubs, built-in browser at 1280x860, owner account).
- **Toast counting:** a MutationObserver in the page recorded every `.toast` that appeared after the click, so the count doesn't depend on screenshot timing.
- **Accepted by the PM:** D3 as is. D4 is intended (a later merge or close of a backfilled PR notifies, but writes no event).

### Checks
| Check | Result |
| --- | --- |
| `npm run typecheck` | Pass (exit 0) |
| `npx vitest run src/features/publishing src/lib` | Pass: 22 files, 291 tests |
| `review.db.test.ts` with DATABASE_URL=radar_test | Pass: 11/11 |

### Browser results
| Item | Result | Evidence |
| --- | --- | --- |
| D1: failed Check now (stub 401 via "fail" in a connection field) on pr_open `e_X7AVfcka` | **Pass** | Toast: "Radar couldn't check the pull request. Radar can't read this pull request because the GitHub connection needs reconnecting. Reconnect GitHub in Settings → Publishing." Its dot computes to `--warn` (`oklch(0.6 0.14 70)`), not `--bad`. Status stayed `pr_open`, checkError set, next check +1 h, connection `error` / 401. The notice shows "Last check failed". Screenshot `qa2-01-d1-check-failed-warn-toast.jpg`. |
| D2: still open | **Pass** | One toast: "Still waiting for the pull request on … to be merged." After this successful check the "Last check failed" line cleared and the notice read "Last checked just now." |
| D2: merge found by Check now (`e_X7AVfcka`) | **Pass** | Exactly one toast, "Published to qa-github-blog.example.com · Open" (the live notification). Screenshot `qa2-02-d2-merge-single-toast.jpg`. |
| D2: close found by Check now (`e_LWuvGUi2`) | **Pass** | Exactly one toast, "Pull request closed without merging: … Nothing was published. · Open" (the live notification). Screenshot `qa2-03-d2-close-single-toast.jpg`. |
| PR-2 regression | **Pass** | Check now merge on `e_X7AVfcka`: notifications 21 → 22, `article.published` for the entry = 1. The watcher also merged `e_jXgrZsDL` on its own cadence about 5 s before my click: 1 toast, notifications 20 → 21, 1 event for that entry. |
| PR-3 regression | **Pass** | Closed notifications 3 → 4 for one close. |
| PR-4 regression: Publish again and Reopen | **Pass** | Publish again from `pr_closed` opened new PR #96421431 and ended `pr_open` (third `article.pr_opened`). After the close, Reopen moved it back to `pr_open` with the toast "Pull request reopened on … The post goes live when it's merged." |

### Test-data notes
- To stop the watcher racing the click, I pushed `publish_review.nextCheckAt` one day ahead by SQL on `e_X7AVfcka` and `e_LWuvGUi2` before setting the stub mark.
- `e_LWuvGUi2` is left `pr_open` (#96421431) with the next check one day out.

**QA-2 verdict: pass.** D1 and D2 are fixed, and there are no regressions in PR-2, PR-3 or PR-4.
