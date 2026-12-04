# calendar-current-month: verification (CM-QA-1)

Result: **pass with notes.** All 11 criteria passed. Nothing blocks release. There are 3 low-severity notes for the PM below.

## What was tested
- Worktree `radar-update-branch-cd9f3e`, branch `kenny-dev/content-calendar-month-display-a8053e`, base `ddc4ccbf`. The changes are uncommitted and include the PM-1 label change.
  Fingerprint: sha256 of `git diff` plus the 5 untracked source/test files = `a9bb5ad7531a7ddb`. This is a different scheme from the engineer's fingerprint, and PM-1 landed after theirs.
- `git status --short`: M ContentCalendar.tsx, calendarUrl.test.ts, calendarUrl.ts, server/actions/calendar.ts. Untracked: .factory/calendar-current-month/, month.ts, month.test.ts, calendarRollForward.db.test.ts, rollForward.ts, rollForward.test.ts.
- `git diff --stat`: 4 files, 143 insertions, 48 deletions.
- Environment:
  - Throwaway Postgres 16 on 127.0.0.1:55433 (DBs `radar_qa` and `radar_qa_test`), migrated.
  - `next dev -p 3317` with my own DATABASE_URL, `RADAR_DEV_STUBS=1`, `RADAR_BILLING=off`, and provider keys blanked in the environment. No worker was running.
  - The built-in browser was used at 1280x900 and 375x812 (mobile preset), in light and dark.
- "Today": the business timezone was set to Asia/Dubai, so `bizToday` = 2026-12-05. The machine clock read Dec 5 00:xx +04; in America/New_York it would still have been Dec 4.
- tsconfig.json was not rewritten by `next dev`, so no checkout was needed.

## Commands
- `npm run typecheck`: exit 0.
- `npx vitest run src/features/calendar src/server/services/calendar`: 3 files, 28 tests passed.
- `DATABASE_URL=…/radar_qa_test npx vitest run src/server/actions/calendarRollForward.db.test.ts`: 6/6 passed.

## Seed
- Base: `scripts/dev-seed.ts` (owner dev@radar.local).
- Round A (the user's situation): 30 daily entries from Oct 20 to Nov 18, 2026.
  - 11 overdue: 3 proposed, 2 approved, 2 draft, 2 review, 2 failed.
  - Also present: 1 drafting, 1 publishing, 2 scheduled, 15 published. Nothing in December.
  - blog.mode = autopilot, plus a webhook connection.
  - A Viewer member on the same business.
  - A second business with 2 overdue rows.
- Round B: weekdays cadence and 25 overdue rows.
  - Occupied: Dec 8 (scheduled), Dec 10 (proposed), Dec 12 (Saturday, approved), Dec 22 (approved), Jan 4 (approved).
  - Proposed topics today (Dec 5) and on Dec 20.
  - Past drafting, scheduled, publishing and published rows.
- Seed SQL is in the session scratchpad (seedA.sql, seedB.sql). It is not in the repo.

## Criteria
| ID | Result | Evidence |
|---|---|---|
| CM-1 | Pass | `/calendar` opens on December 2026. The grid has 35 cells, Mon Nov 30 to Sun Jan 3. Out-of-month cells have class `cal-out`, a faint label and a paper background, and show no entries. Dec 5 shows "5 · Today" in signal colour at weight 600. This holds with zero December entries. Feb 2027 renders exactly 28 cells (Feb 1 is a Monday). |
| CM-2 | Pass | The header has "Previous month" and "Next month" buttons (accessible names) and an h2 with the month. "Today" shows only off the current month and returns to December. Opening entries works. DnD within November moved a draft from Nov 12 to Nov 19 and swapped failed Nov 16 with review Nov 14, confirmed in the DB. A drop onto an out-of-month cell is refused (dragover not cancelled, DB unchanged). |
| CM-3 | Pass | Previous goes to `?month=2026-11`, Next twice goes to `/calendar` (param dropped), then `?month=2027-01`. Reload of `?month=2026-11` stays on November. The sheet URL is `?month=2026-11&open=…`. Open article goes to `/article/…?back=%2Fcalendar%3Fmonth%3D2026-11`. Browser Back twice and the in-app Calendar breadcrumb both land on November. `?month=2026-13` falls back to December. |
| CM-4 | Pass | Subtitles read "December 2026 · 0 articles · 1 article daily", "November 2026 · 18 articles · 1 article daily" and "December 2026 · 6 articles · Weekdays". The List view reads "30 articles · 1 article daily" with no range. |
| CM-5 | Pass | "Nothing planned for December yet." sits above the grid, and the Editor sees "Plan articles from Dec 6". The setup modal's start input has value and min 2026-12-06 while the saved start is 2026-10-20. Past empty month: "Nothing was planned for September." with no action. Future empty months show the line and the action. |
| CM-6 | Pass | "11 unpublished articles from earlier dates" / "Move to December" (Round A) and 25 (Round B) appear on December only. Not shown on November, January or September. |
| CM-7 | Pass (see N1) | The dialog reads: "Move 11 articles to December? They take the next open days from Sun, Dec 6, following your schedule (1 article daily). Days that already have an article are skipped, and each article keeps its status." With autopilot it adds "Autopilot is on. Proposed and approved topics will be drafted and published on their new dates. Drafts waiting for review stay unpublished until you approve them." With blog.mode = review that sentence is absent. Toasts: "Moved 11 articles to Dec 6 – Dec 16." and "Moved 25 articles to Dec 7 – Jan 14. 9 of them go into January." A stale confirm, after the rows had already been moved in SQL, gives "Nothing left to move. Those articles already have new dates." and the line disappears. |
| CM-8 | Pass | Round A: exactly the 11 OVERDUE rows moved, oldest first, onto Dec 6–16 with statuses unchanged; 21 other rows unchanged. Round B: 25 rows went onto weekday slots Dec 7, 9, 11, 14–18, 21, 23–25, 28–31 and Jan 1, 5–8, 11–14. That skips the occupied Dec 8, 10 and 22 and Jan 4, plus weekends. No two rows share a date from Dec 6 on. Drafting, scheduled, publishing and published rows were unchanged, and so was the other business. Viewer HTTP `calendar.rollForward` returned 403 `forbidden`. A Viewer call against the other business returned 404. The DB test covers the no-op. |
| CM-9 | Pass | Regenerate (UI) saved settings.start 2026-12-06, and the job payload start was 2026-12-06 (queued). A direct HTTP `calendar.generate` with start 2026-11-01 was clamped to 2026-12-06 in both settings and payload. "Plan articles from Dec 6" generated with keep=true and start 2026-12-06. The no-entries empty state reads "starts Dec 6" with the saved start Oct 20. |
| CM-10 | Pass | Round A had all proposed topics in the past, so there was no Approve all button. Round B showed "Approve all 3", and the toast read "3 topics scheduled…". In the DB, Dec 5, Dec 10 and Dec 20 went to approved and the 5 past proposed rows stayed proposed. |
| CM-11 | Pass | At 375 px, scrollWidth is 375. The month header is 343 px wide and does not overflow. Both lines (343x92) wrap their button below the text. The empty grid is hidden (`cal-blank`) and the empty-month line stays visible. The November grid shows a one-column day list. The confirmation dialog fits (13–362 px) and its buttons are not covered by the support button. Dark mode (375 px): the header and the PublishLine render. The dark screenshot caught both lines in their entrance fade, so their final contrast in dark mode was not confirmed. |

## Requested checks
1. Pass (CM-1/CM-4).
2. Pass (CM-2/CM-3). DnD used JS-dispatched DragEvents into the real handlers, because the pane's synthetic mouse drag does not start native HTML5 DnD.
3. Pass (CM-5).
4. Pass (CM-6/7/8), including the January spill and its toast.
5. Pass. As Viewer, December (Round B) shows "25 unpublished articles from earlier dates" with no button. On Feb 2027 the Viewer sees "Nothing planned for February yet." with no Plan action; December was not empty in that round. HTTP `calendar.rollForward` and `calendar.generate` return 403.
6. Pass (CM-9).
7. Pass (CM-10).
8. Pass (CM-11 and a brief dark-mode check).
9. Pass. PublishLine reads "Auto-publish on" (and "Review-first" in review mode).
10. Pass. The List view lists all 30 entries. The Proposed filter works (`?view=list&filter=proposed`, 3 rows). The sheet opens with `&open=` and closes with Back or Escape, keeping the filter and month.

## Notes (none blocking)
- **N1 (Low, copy, PM call):** the confirmation still says "Autopilot is on." PM-1 renamed the status label to "Auto-publish on" because "Autopilot" was being confused with the marketing Autopilot program. The dialog follows the brief's CM-7 wording, but the two words now disagree on the same screen. Suggested wording: "Auto-publish is on."
  - Repro: blog.mode = autopilot, overdue rows exist, then click Move to December.
- **N2 (Low, a11y, pre-existing pattern):** the Move confirmation does not move keyboard focus into the dialog.
  - Repro: focus "Move to December", press Enter, then Tab. Focus goes to "Today proposed" behind the `aria-modal` overlay.
  - Expected: focus moves into the dialog and stays there.
  - The Regenerate modal behaves the same way. `Modal` supports a `focus` prop for this.
- **N3 (Cosmetic):** with weekdays cadence and today a Saturday, the copy says "from Sun, Dec 6" while the first article lands on Mon, Dec 7. The copy is accurate, and the toast shows the real range.

## Baseline (pre-existing, not a regression)
- Viewers still see the "Regenerate" button. It has no role gate and the diff doesn't touch it. A Viewer can open the modal, and the server refuses the generate call with 403.

## Engineer-flagged risks (still open, PM decision)
- **"Plan articles from Dec 6" can delete overdue proposed topics.** It runs `calendar.generate` with keep=true, and that job first deletes every proposed row, including overdue proposed topics. In the user's situation those are the 3 past proposed topics. If the user clicks Plan before Move, those topics would be lost. I confirmed the job is enqueued with keep=true. The worker was not run, so the deletion itself was not exercised.
- **Autopilot may not pick up a proposed topic moved onto tomorrow.** Autopilot auto-approves at most one proposed topic for tomorrow, once per day. A topic moved onto tomorrow after that day's run may miss its date. Not exercised.

## Not run or not covered
- Native pointer drag-and-drop (see check 2).
- The rollForward server-error UI path.
- Concurrent rollForward requests: the row locks were checked by reading the code only.
- The worker executing the generate job, and Autopilot drafting or publishing moved rows. The engineer's risk about proposed topics moved onto tomorrow remains unverified.
- Social chips.

## Cleanup
Dev server and Postgres were stopped. The browser viewport was reset to desktop and light.

## CM-QA-2 (recheck after PM changes to ContentCalendar.tsx)

Result: **3 of 4 checks pass; the guard partly fails (Q-1, Medium).** Tested on the same worktree, base ddc4ccbf.
- Fingerprint (same scheme as above): `516b3482b9a837d4`. The CM-QA-1 results above apply to the earlier revision `a9bb5ad7531a7ddb`.
- `git diff --stat`: 4 files, 145 insertions, 48 deletions. ContentCalendar.tsx went from 105 to 107 lines changed.
- Environment and data: my own Postgres and `next dev -p 3317`, set up as before. Round A seed, plus Round C: `seedC.sql` turns the past proposed topics into review, so the overdue rows are only draft, review, approved and failed.
- tsconfig.json was not rewritten. The dev server and Postgres are stopped, and the viewport is reset.

1. **N1 copy: pass.** With blog.mode = autopilot, the dialog text reads "Auto-publish is on. Proposed and approved topics will be drafted and published on their new dates. Drafts waiting for review stay unpublished until you approve them."
2. **N2 focus: pass.** I focused "Move to December" and pressed Enter.
   - Focus moves into the dialog. Tab cycles Cancel → "Move 11 articles" → Cancel → "Move 11 articles", and Shift+Tab goes back to Cancel. Focus never leaves the dialog.
   - Escape closes it, and focus returns to "Move to December".
   - The keyboard-only confirm (Enter, Tab, Tab, Enter) also works.
3. **Plan guard: pass in December, fails in later months.**
   - Round A, December: the line reads "Nothing planned for December yet. Move your unpublished articles first." There is no Plan button.
   - After confirming Move, the toast reads "Moved 11 articles to Dec 6 – Dec 16." The overdue and empty-month lines are gone, and the subtitle reads "December 2026 · 11 articles".
   - In the DB, the 11 rows sit on Dec 6–16 with statuses unchanged, and the drafting, publishing and scheduled rows are unchanged.
   - Round C, December: "11 unpublished articles from earlier dates · Move to December" and "Nothing planned for December yet. · Plan articles from Dec 6". The Plan button shows, as expected.
   - **Q-1 (Medium; the guard can be bypassed):** with overdue proposed topics still present, `?month=2027-01` shows "Nothing planned for January yet. · Plan articles from Dec 6".
     - Cause: `overdue` is computed only when `month === curMonth` (line 100), so the guard at line 141 never fires on future months.
     - Plan runs `calendar.generate` with keep=true. That job deletes every proposed row, so the Plan-before-Move loss the guard exists to prevent is still reachable one click away.
     - Repro: Round A seed, open /calendar, click Next month. The Plan button shows.
     - Expected: the same "Move your unpublished articles first." on every empty current or future month while overdue proposed topics exist.
     - The deletion was not exercised: no worker was running.
4. **Regressions: pass.**
   - The overdue line, Move, the toast and the DB results are as in check 3.
   - Previous goes to `?month=2026-11` with 18 entries. Next goes back to `/calendar`, December.
   - At 375 px, scrollWidth is 375. Both lines are 343 px wide: the overdue line at 92 px tall, the guard line at 79 px, both wrapping.

## CM-QA-3 (recheck of the Q-1 fix)

Result: **pass, all 5 checks.** Q-1 is closed.
- Working tree: fingerprint `7620225a3d6e07e5` (same scheme as above), base ddc4ccbf. `git diff --stat`: 4 files, 146 insertions, 48 deletions. `git status` is the same set of files as before.
- `proposedWaiting` is defined at ContentCalendar.tsx:102 and used at :142.
- Same environment as before, with the Round A and Round C seeds. tsconfig.json was not rewritten. The server and Postgres are stopped, and the viewport is reset.

1. **Pass.** December (Round A) shows "11 unpublished articles from earlier dates · Move to December" and "Nothing planned for December yet. · Move your unpublished articles first." No Plan button is present (DOM check).
2. **Pass.** Next goes to `?month=2027-01`: "Nothing planned for January yet. · Move your unpublished articles to December first." Next again goes to `?month=2027-02` with the same wording for February. Neither month has a Plan button, and neither shows the overdue line (December only, as before).
3. **Pass.** Today goes back to December. Move → confirm gives the toast "Moved 11 articles to Dec 6 – Dec 16." Both lines are gone, and the subtitle reads "December 2026 · 11 articles".
   - DB: 11 rows on Dec 6–16, 0 overdue left.
   - Next to January now shows "Nothing planned for January yet. · Plan articles from Dec 6".
4. **Pass.** In Round C (overdue rows are only draft, review, approved and failed), December and January both show "Plan articles from Dec 6".
5. **Pass.** The overdue line and the Move toast work as in check 3. At 375 px, scrollWidth is 375 on December and on January. December's overdue line is 343x92 px and its guard line 343x79 px; January's guard line is 343x79 px. Both wrap.
