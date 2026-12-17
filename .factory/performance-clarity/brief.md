# Performance: obvious report switcher and a readable AI Visibility report

Requested December 16, 2026. Base: `main` at `66f54b74`. Branch `kenny/performance-tabs-ai-visibility`. Delivery: pull request to `main` (merging deploys to production, so the merge waits for the owner).

## Problem

1. Performance has two reports, Search and AI Visibility, behind two plain text tabs. A first-time visitor does not see that these are two separate views, and nothing invites a click.
2. AI Visibility is a grid of `0` and `No data` cells. A visitor cannot tell what Radar did, what a cell means, or whether AI assistants find their business. The key sits below the table, the summary uses internal terms ("Not collected"), and nothing says the cells open the full answer.

## Scope

Client only: `src/features/performance/` (screen, a new pure helper module with tests, `insights.css`) and the one cadence-copy test that quotes the add toast. No server, schema, action or payload change: everything derives from the existing `visibility.list` result and the workspace.

Out of scope: the Search report's contents, shared `Tabs`/`Seg` primitives (Backlinks, Article and Social keep theirs), marketing pages, emails, new data collection, competitor extraction.

## Resolved design

Extend the workspace design system already on this page: `insight-panel` surfaces, `--workspace-serif` headings, `--signal` for selection, `--ok` for a mention, the `Icon`, `BrandIcon`, `Btn`, `Status`, `Sheet`, `Skel` primitives. No new tokens, no new dependencies. Light and dark themes both come from the existing variables.

### 1. Report switcher (replaces the text tabs on this page only)

One joined control under the page heading: a `--fill` track with two halves, the large form of the existing segmented control.

- Search half: Search Console mark, title "Search", line "Clicks, rankings and the pages to improve on Google."
- AI Visibility half: the five assistant marks in a row, title "AI Visibility", line "Whether ChatGPT, Perplexity, Gemini, Claude and Grok recommend you." (build the names from `AI_ENGINES`).
- Selected half: raised surface (`--raise`, border, shadow), ink title, and a status line "Showing now" with a signal dot.
- Other half: flat on the track, and a visible call to action "View Search" / "View AI Visibility" with an arrow that moves on hover. The whole half is the button.
- Phones: both halves stay side by side; the description line hides, the marks, title and status/call to action stay.
- Semantics: `role="tablist"` with an accessible name, two `role="tab"` buttons with `aria-selected` and `aria-controls`, roving `tabIndex`, Left/Right/Home/End move and select, the content is a `role="tabpanel"` labelled by the selected tab.
- Page sub-heading becomes one line for both views: "See how people find {domain} on Google and in AI answers."
- The selected view is written to the URL (`/performance` for Search, `/performance?tab=ai` for AI Visibility) with `history.replaceState`, no reload and no scroll. Opening `/performance?tab=ai` still lands on AI Visibility. Default stays Search.
- At the end of each report, one quiet "next report" row points to the other: on Search, "Next: see whether AI assistants recommend {business}." with "View AI Visibility"; on AI Visibility, "Next: see how people find {domain} on Google." with "View Search". Selecting it switches the view and returns to the top of the page.

### 2. AI Visibility report

Words on screen say "question", not "prompt".

**Verdict panel** (one `insight-panel`, two columns on wide screens, stacked on narrow):

- Headline in the serif face, chosen from the data:
  - nothing collected yet: "Radar is collecting answers about {business}."
  - collected, no mention: "AI assistants aren’t mentioning {business} yet."
  - at least one mention: "AI assistants mention {business} in {m} of {n} answers."
- One sentence on what Radar does: "Every week Radar asks {5} AI assistants the {N} questions below, then reads each answer for {business} and for links to {domain}."
- Three plain facts: "Answers that mention you" `{m} of {n}`, "Answers that link to your site" `{l} of {n}` (answers with at least one link to the business domain or a subdomain, not a count of links), and, only when above zero, "Answers not collected yet" `{k}`. With nothing collected the first two show an em dash.
- "Last checked {date}" or "Awaiting first answers".
- When at least one collected answer lacks a mention: "Assistants tend to cite pages that answer the question directly." with a secondary button "Open content calendar".
- Right column "By assistant": one row per assistant with its mark, name, a thin meter (share of its collected answers that mention the business, `--ok` fill) and "{m} of {n}" or "No answers yet". This replaces the decorative row of marks.

**Questions** (replaces the table):

- Heading "Questions Radar asks", count "{N} questions · {5} assistants", and the add form: input "Add a question your customers ask" with a labelled button "Track question" (disabled under six characters, as the first-question form already does).
- The key sits directly under the heading, above the results: check "Mentioned you", cross "Didn’t mention you", dashed ring "No answer yet", then "Select a result to read the full answer."
- Each question is a block: the question, a verdict ("Mentioned by {m} of {n} assistants", in the mention colour when m is above zero; "Waiting for answers" when none are collected), and a row of five result buttons in a fixed five-column grid so assistants line up down the page.
- Each result button names its assistant (mark and name) and states the result in words with a glyph: "Mentioned 2nd" (ordinal of the position; "Mentioned" when there is no position), "Not mentioned", "No answer yet", "Checking…" (pulsing dot while collecting). A mention gets a soft `--ok` tint. Hover and focus show it is a button. The accessible name is a full sentence, e.g. "ChatGPT: mentioned, 2nd among the products named".
- Phones: the five results become a single-column list, assistant on the left and result on the right, each at least 44px tall.

**Sources** (new, hidden when no collected answer has a link): heading "Where the answers come from", line "Sites the assistants linked to in these answers." The business domain is always the first row ("Your site", with "{l} answers" or "Not linked yet"), then the five most-linked other sites, each with the number of answers that link to it and a thin meter. Counts are answers, not links; `www.` is ignored; subdomains of the business domain count as the business.

**Answer sheet** (same sheet, clearer words): eyebrow "{assistant} · checked {date}", the question as title, a one-line result ("{assistant} mentioned {business}, {ordinal} among the products it named." / "{assistant} didn’t mention {business} in this answer."), "What {assistant} answered" with the business highlighted as today, "Sources {assistant} linked to" with the business's own links marked "Your site", and the existing calendar link for a miss. Not collected: "Radar hasn’t collected {assistant}’s answer to this question yet, so there is nothing to check. That is different from not being mentioned." with the existing "Collect now".

**First-question state** (no questions yet): keep the existing panel; the button reads "Track question".

**Loading**: skeletons shaped like the verdict panel and two question blocks.

## Acceptance criteria

- PC-AC1 The two reports are presented as one two-part switcher with a mark, title and description each; the selected part reads "Showing now" and the other shows a "View …" call to action. Selecting a part or its call to action switches the report.
- PC-AC2 The switcher is a keyboard tablist: Tab reaches the selected tab only, Left/Right/Home/End move and select, focus is visible, `aria-selected` and the labelled tabpanel are correct.
- PC-AC3 `/performance?tab=ai` opens AI Visibility; switching updates the URL without a reload or scroll jump; a reload keeps the selected report; `/performance` opens Search.
- PC-AC4 Each report ends with a "next report" row that switches to the other report and returns to the top.
- PC-AC5 The verdict headline, the three facts and "By assistant" rows match the data in each of: nothing collected, collected with no mention, some mentions. "Answers that link to your site" counts answers. Uncollected answers are never counted as misses.
- PC-AC6 Every result states its assistant and its result in words; no bare `0` or `#n`. The key is above the results. Each result opens the answer sheet for that assistant and question.
- PC-AC7 Sources lists the business domain first and the five most-linked other sites with answer counts, and is absent when there are no links.
- PC-AC8 The answer sheet states the result in a sentence, marks the business's own links, keeps "Collect now" for an uncollected answer and the calendar link for a miss. Collecting still shows "Checking…" and the existing toasts.
- PC-AC9 Adding a question still works (six-character minimum, loading state, list updates, toast says answers are being collected now). The first-question state still works.
- PC-AC10 At 1440, 900, 390 and 320px wide nothing overflows the page or clips; phones get the single-column result list; light and dark themes are legible (text contrast at least 4.5:1); reduced motion is respected.
- PC-AC11 The Search report, and the shared tabs on Backlinks, Article and Social, look and behave as before.
- PC-AC12 `npm run typecheck` and the focused tests pass; no on-screen cadence claim other than weekly.

## Constraints

- `src/lib/visibilityCadenceCopy.test.ts` quotes the add toast from `Performance.tsx`. The toast becomes "Question added. Radar is collecting its first answers now." and the test's expected string changes with it. Its intent (no "tonight"/"nightly") stays.
- `visibility.list` creates keyword questions and queues a paid collection on first view. Do not call it from the Search view or the switcher.
- The digest and lesson emails link to `/performance?tab=ai`; that link must keep working.
