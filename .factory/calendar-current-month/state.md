# calendar-current-month: state

## CM-ENG-1 (implementation): done, awaiting QA
Base ddc4ccbf, uncommitted in worktree `radar-update-branch-cd9f3e` (branch `kenny-dev/content-calendar-month-display-a8053e`).

Changed files:
- src/features/calendar/ContentCalendar.tsx: month grid from the URL month, month header (Previous/Next/Today), subtitle, empty-month line, overdue line + confirmation modal, Approve all scoped to today or later, CalSetup start clamped to tomorrow and reachable from the main view.
- src/features/calendar/calendarUrl.ts, calendarUrl.test.ts: optional `month` (YYYY-MM); `calendarParams(s, current?)` / `calendarUrl(s, current?)` omit it when it equals the current month.
- src/features/calendar/month.ts, month.test.ts (new): grid days, month math, OVERDUE statuses, overdueOf, toast copy (moveSummary).
- src/server/services/calendar/rollForward.ts, rollForward.test.ts (new): pure slot assignment.
- src/server/actions/calendar.ts: `calendar.rollForward` (Editor), generate start clamp, approveAll `date >= today`.
- src/server/actions/calendarRollForward.db.test.ts (new).

Decision: days from adjacent months are muted and show no entries or social chips (they count as empty, so mobile hides them). They refuse drops (a drop swaps with entries on that day, which would be hidden).

Checks: typecheck clean; with throwaway Postgres 16: 13 files / 164 tests pass (new unit + DB tests, plus actGate, lighterSaves, workspace.jobs, activity.db, firstRun, autopilotIntegration, engagement, autopilot.db, article/review).
Pre-existing failures on base ddc4ccbf, unrelated: realCover.db.test.ts (file fails to load without DATABASE_URL), openrouter.qa.test.ts parity snapshot.
Not verified in a browser or at 375 px (left for QA).

Risks / notes for PM:
- The setup modal is now reachable from the main view (CM-5 "Plan articles from <tomorrow>"). It runs calendar.generate (keep=true), and that job deletes every proposed row first, including overdue proposed topics and proposed topics in other months. Same as Regenerate today; job behaviour unchanged.
- Past empty months read "Nothing was planned for <Month>." with no action (CM-5 copy is for current and future months).
- Autopilot: drafting.due approves at most one proposed topic for tomorrow once per day (`once(autopilot:<bid>:<today>)`). A proposed topic moved onto tomorrow after that day's run is not auto-approved that day, so it can miss its date. Approved topics are fine (drafted on every tick when date <= tomorrow).
- Working-tree fingerprint (sha256 of sha256s of the changed files): 4ca9ca3f326d0c44

## PM-1 (label): done
`PublishLine` now reads "Auto-publish on" for article mode "Daily autopilot". The old "Autopilot on" label was mistaken for the
marketing Autopilot program (Settings → Autopilot), which is what adds calendar topics.

## CM-QA-1 (independent QA): verified
All of CM-1 to CM-11 pass; see verification.md. Low notes N1 (copy) and N2 (dialog focus) were fixed by the PM in PM-2.

## PM-2 (QA follow-ups): verified
- The Move confirmation now reads "Auto-publish is on." and passes `focus` to Modal, so focus is trapped in the dialog.
- In an empty current month, "Plan articles" is replaced by "Move your unpublished articles first." while overdue proposed
  topics exist, because generate (keep=true) deletes every proposed row.
- typecheck is clean and 28/28 calendar unit tests pass. CM-QA-2 confirmed N1 and N2, and found Q-1 (the guard applied to
  the current month only). That is fixed: `proposedWaiting` is now read from every overdue entry. CM-QA-3 passed on fingerprint 7620225a3d6e07e5.

Status: release-ready on the working tree; PR to main next. Not merged or deployed.

Leftovers, accepted:
- The header Regenerate also deletes overdue proposed topics (existing behaviour).
- drafting.due approves one proposed topic for tomorrow once a day.
- Viewers still see Regenerate (existing; the server refuses with 403).
