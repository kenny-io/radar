# Verification

Base `main` `66f54b74`. Branch `kenny/performance-tabs-ai-visibility`. Client-only change: no server, data or contract change.

## Release status

Implemented and tested locally. Not merged, not deployed. Merging to `main` deploys to production, so the merge is the owner's decision.

## Fingerprints (SHA-256)

Independent QA ran against the first pair. The PM then made two small fixes (below), which changed `Performance.tsx` and `insights.css`; the second pair is what the pull request holds.

| File | QA tested | In the pull request |
| --- | --- | --- |
| `src/features/performance/Performance.tsx` | `4f9a0ed2…a563758` | `9fac7e1d…fadeda23` |
| `src/features/performance/insights.css` | `1cbb9665…77a70593` | `cb501da9…f1ef151f` |
| `src/features/performance/visibilityView.ts` | `e2259f5d…42d5dbf19` | unchanged |
| `src/features/performance/visibilityView.test.ts` | `a266296b…6ba77147` | unchanged |
| `src/lib/visibilityCadenceCopy.test.ts` | `85716fbe…c8e5d466` | unchanged |

## Automated checks (final files)

| Check | Result |
| --- | --- |
| `npx tsc --noEmit` | pass, exit 0 |
| `npx vitest run src/features/performance/visibilityView.test.ts src/lib/visibilityCadenceCopy.test.ts` | 2 files, 34 tests passed |
| `git diff --check` | clean |
| Cadence wording (`tonight`, `overnight`, `nightly`, `every night`, `daily`) in `Performance.tsx` | none |

The full test suite was not run; only the two test files this change touches.

## Independent QA (factory-qa)

Real `next dev` on the branch, compared with base `66f54b74` running beside it. Throwaway local Postgres 16 (`radar_pc_qa` on 127.0.0.1), seven synthetic businesses, three synthetic accounts (Owner, Viewer, non-member). No provider keys, no worker. Playwright 1.64.1, headless Chromium. Scripts and screenshots are in `qa/`.

| Criterion | Result |
| --- | --- |
| PC-AC1 switcher | pass |
| PC-AC2 keyboard tab list | pass |
| PC-AC3 address stays in step, `?tab=ai` opens AI Visibility on first paint | pass |
| PC-AC4 next-report row | pass |
| PC-AC5 verdict, facts, by assistant | pass |
| PC-AC6 worded results with the key above | pass |
| PC-AC7 sources | pass |
| PC-AC8 answer sheet | pass |
| PC-AC9 add a question | pass |
| PC-AC10 responsive, contrast, reduced motion | pass, with defect D1 (fixed below) |
| PC-AC11 no regression | pass for Search (37 comparisons identical to base apart from the sub-heading, switcher and next row) and the Backlinks tabs. Article and Social tabs not opened in the browser. |
| PC-AC12 typecheck, tests, weekly-only cadence | pass |

`browser.mjs` 37/37, `compare.mjs` 4/4, `cadence.mjs` clean. Lowest measured contrast 5.26:1. Phone result rows 44px tall. A Viewer sees the report and gets "You don't have permission to do that." on add and collect, as on base. Non-member and signed-out requests are refused. The email entry path (`/api/b/current?id=…&next=/performance?tab=ai`) lands on AI Visibility. No console, hydration or accessibility warnings.

QA wrote no `report.md`; this section is the record of its report.

## Fixes after QA (PM)

| ID | Problem | Fix | Recheck |
| --- | --- | --- | --- |
| D1 (Low, in this change) | The "Add a question your customers ask" placeholder was cut off at 390–430px. `qa/shots/ai-mixed-390-*.png` show the defect. | Input basis raised to 270px so the button drops to its own line on a narrow phone (`insights.css`). | pass |
| P2 (pre-existing) | The answer sheet opened without taking focus, had no accessible name, and lost focus after Escape. | The sheet now passes `focus` and `label` to the shared `Sheet` (`Performance.tsx`). | pass |

Recheck method: the real `Performance` component bundled with a stubbed app context and the real CSS, in headless Chromium. This is not the real app and not a second independent QA pass.

- Placeholder: needs 257px (225px at 768px and wider); the input gives at least 256px of text room at 320, 360, 375, 390, 414, 430, 480, 640, 768, 1024 and 1440px, with a short and a very long business name. No horizontal overflow at any width. Evidence: `qa/shots/recheck-questions-390-dark.png`, `qa/shots/recheck-questions-1440-dark.png`.
- Answer sheet, opened by mouse and by keyboard at 1440px and by keyboard at 390px: focus moves inside, the dialog is named "{assistant} answer", `aria-modal` is set, Tab and Shift+Tab stay inside, and Escape and the Close button both return focus to the result that opened it.

## Known issues left as they are (same on base)

- P1 (Medium, server): the first AI Visibility view can create keyword questions twice when `visibility.list` is requested twice at once (`ensurePrompts` has no lock). Reproduced in dev strict mode on base (4 of 6) and on this branch (5 of 6). Not tested on a production build, where the page asks once.
- P3 (Low): if `visibility.list` fails, the loading skeleton stays.

## Not covered

- Article and Social tabs in a browser (they share the untouched `Tabs` primitive).
- A real worker finishing a collection job; a production build.
- Safari, Firefox, physical devices, screen readers.
- Real customer data: every check used synthetic data.
