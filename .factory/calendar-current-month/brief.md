# Content Calendar: current month + move overdue articles

## Problem
On 2026-12-04 the Content Calendar showed Oct 20 – Nov 18 and nothing for December. `MonthGrid` (src/features/calendar/ContentCalendar.tsx)
builds its days from the first entry's date to the last entry's, and the subtitle range does the same, so a calendar generated for
Oct 20 never shows the current month. Unpublished articles left on past dates have no easy way forward. `calendar.settings.start`
also stays at Oct 20, so Regenerate and the setup modal propose topics into past dates.

## Scope
1. The calendar opens on the current month (workspace timezone, `B.today`), with previous and next month navigation.
2. A one-click move of overdue unpublished articles into the next open days from tomorrow.
3. Calendar generation never schedules into the past.
4. "Approve all" ignores proposed topics on past dates.

Out of scope: why Autopilot did not add December topics (needs production job data, which we can't read; reported to the user
as unverified). The List view keeps showing every entry. Social chips for months older than about 30 days may be missing
(brief days are loaded for 30 days only).

## Decisions
- Month in URL: `?month=YYYY-MM`, left out when it equals the current month. Changing month replaces history (like view/filter).
  Unknown or invalid values fall back to the current month.
- Overdue = `date < today` and status in proposed, approved, draft, review, failed. Never moved: drafting (job running),
  scheduled, publishing, published.
- Targets are worked out on the server: slot dates from tomorrow using the saved cadence (`slotDates`), skipping any date that
  already has an entry of any status, oldest overdue entry first. Overflow spills into next month. Status and article are unchanged.
- With Autopilot on (`blog.mode === 'autopilot'`), moved proposed and approved topics are drafted and published on their new
  dates, while drafts waiting for review still need approval (only `scheduled` publishes; see publishing/jobs.ts and drafting/jobs.ts).
  The move therefore asks for confirmation and says this plainly.

## Acceptance criteria
- CM-1: Opening /calendar shows the month that contains `B.today`: full Mon–Sun weeks covering the 1st through the last day.
  Days outside the month are visibly muted. Today is marked. This holds even when every entry is in other months.
- CM-2: A month header shows the month name and year, previous and next buttons (each with an accessible label), and a "Today"
  button only when another month is shown. Drag and drop and opening entries still work.
- CM-3: The month lives in the URL. Reload, Back from an article and links keep the month. A plain /calendar is the current month.
- CM-4: The subtitle describes the visible month, e.g. "December 2026 · 3 articles · 1 article daily". It no longer shows the
  first-to-last entry range.
- CM-5: A month with no articles shows a line *outside* the grid cells (visible on mobile too, where empty days are hidden):
  "Nothing planned for December yet." Editors also see an action that opens the setup modal, starting from tomorrow.
- CM-6: When overdue unpublished articles exist, the current month shows a line: "N unpublished articles from earlier dates" with
  "Move to <Month>" (Editor and above only; Viewers see the line without the action). The line is not shown in other months.
- CM-7: "Move" opens a confirmation stating how many articles, that they take the next open days from <tomorrow> following the
  cadence, and, when Autopilot is on, that proposed and approved topics will be drafted and published on their new dates while
  drafts awaiting review stay unpublished until approved. Confirming calls `calendar.rollForward`. A toast states the date range
  of the moved articles, and says so when they spill into next month.
- CM-8: `calendar.rollForward` (Editor role) selects overdue rows on the server, scoped to the business, inside one transaction
  with row locks. It never touches drafting, scheduled, publishing or published rows or another business's rows, never moves onto
  an occupied date, and returns the moves. A Viewer is refused. With nothing overdue it is a no-op.
- CM-9: `calendar.generate` clamps `settings.start` to no earlier than tomorrow (`bizToday` + 1) before saving settings and
  enqueueing. The setup modal's default start and the empty-state "starts …" line show the clamped date. The Autopilot path is unchanged.
- CM-10: "Approve all N" counts and approves only proposed entries dated today or later (client count, optimistic update, server action).
- CM-11: Works at 375 px width with no horizontal scroll. The month header and the lines in CM-5 and CM-6 wrap cleanly.

## Delivery
A branch in this worktree (`kenny-dev/content-calendar-month-display-a8053e`), then a PR to main.
