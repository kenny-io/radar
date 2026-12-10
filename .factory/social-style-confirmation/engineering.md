# STYLE-CONFIRM engineering handoff

Base: `0d4a7b06cecc129bd732a946323d606d49c0ea26` on `kenny/social-style-confirmation`.

The image style selector now stages one pack-local choice, shared across platform tabs. Selecting a style performs no action call and does not alter the displayed asset. Explicit Image Regenerate/Generate captures that choice and submits it as optional `style`. Text regeneration neither submits nor clears it. Matching successful image completion clears it; failure leaves it available for retry. Switching packs resets it. Existing asset labels continue to describe stored styles.

The queued action validates the four supported image styles and rejects image settings for text. The worker applies the override only to cloned eligible image replacements, before grouping/rendering. Existing final atomic snapshot/claim/publication checks commit styles together with media. No override preserves each existing platform style. Different styles are distinct active regeneration intents; legacy selected-platform `social.style` remains compatible.

Validation under Node 22.18.0:

- Baseline: regeneration + summary, 26 passing tests; TypeScript passed before changes.
- `npx vitest run src/server/services/social/regenerate.test.ts src/server/actions/social.styleConfirmation.test.ts src/lib/socialImagePrompt.test.ts`: 38 passed (22 + 8 + 8).
- `npx vitest run src/server/services/social/packImage.test.ts`: 19 passed.
- `npm run typecheck`: passed.
- Isolated `next build`, `NEXT_DIST_DIR=.next-social-style-confirmation-build`: passed, 41 static pages. Safe local QA DB on 55492, provider credentials omitted; no cron/full worker.
- `git diff --check`: passed.

Dependencies reused via ignored `node_modules` symlink after verifying the lockfile exactly matches the previously installed feature worktree. No dependency, schema, renderer, or image provider implementation changes.

Independent QA owns browser and actual DB/API assertions separately. No commit, push, deployment, customer content regeneration, or live publishing performed by engineering. Production integration needs both web and worker from the same revision; optional fields preserve older queued requests and clients.


## Scoped regeneration extension

Current-tab text/image Regenerate and image Generate controls now submit `platforms: [current]`, alongside the retained all-platform actions. Controls wrap on narrow layouts. Loading follows the requested scope; all actions remain disabled during a single-platform request. The schema validates a nonempty supported platform set of at most eight entries and canonicalizes duplicates/order. Scope is part of active-job intent matching and both initial/final target plans. Scoped image requests use only selected captions with shared source grounding, preserving siblings, their styles, schedules and media. Existing whole-pack content snapshots remain conservative: a concurrent sibling edit can cancel a scoped job safely.

The textarea displays current-tab context; untouched defaults are still derived fresh by the backend for the requested scope. Explicit custom direction remains independent of scope and selected style. No change to the renderer or provider infrastructure.

Scoped-extension final checks: `npx vitest run src/server/services/social/regenerate.test.ts src/server/actions/social.styleConfirmation.test.ts src/lib/socialImagePrompt.test.ts src/server/services/social/packImage.test.ts` passed 69 tests (28 + 14 + 8 + 19). Image completion clears only updated targets' local direction/error entries; Text completion preserves image direction drafts. Final Node22 TypeScript and isolated production build (41 static pages) both passed after that narrow UI isolation fix. Independent QA owns browser checks and exact final fingerprints separately.

Final independent QA reported 24/24 browser/API/persisted-job groups (14 scoped + 10 style) and 42 focused tests independently rerun on the frozen product source. Their exact seven-file hashes are in `qa/source-fingerprints.json`; browser/native-menu limitations remain recorded separately in `qa/report.md`. After QA stopped its services, engineering restored only generated tsconfig includes to exact HEAD and rechecked `git diff --check` successfully. Ready for PM integration/release.
