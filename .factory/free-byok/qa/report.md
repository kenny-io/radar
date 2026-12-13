# Independent QA, 14 December 2026

**Recommendation** Proceed to the PM's staged rollout and live checks. AC1–5 passed on the integrated checkout. No open defects in the checks below. AC6 production verification is separate.

## Scope and identity

- Branch `kenny/free-byok`, base `425cdae791c6dd5def5d561467ee1999738cccc0` plus integration changes. SHA-256 of non-test files under src and drizzle was `5985e0c7b34fd19ae15dc56b89d86edf1e714a7a9e96ba5992ed8413cd902d29`.
- The browser test hashes sorted tracked and nonignored src and drizzle paths, each followed by a NUL byte and file contents. All-file SHA-256 changed from `f77e4e07c1265870a0f80cd27b95bd6483b488dbbe24785e232d07d90083e5be` to `60c9b09dfe58b770296be5be6d4cd76beab362fdedb0cf1c636fc09f19c61a12` during the run. Reconstructing the original with only `overviewCopy.test.ts` and `seo.test.ts` from the base reproduced the first hash. No runtime changes during this run.
- Node 22.18.0, Chromium 156.0.8078.4 through Playwright, Next.js preview at http://localhost:3176 and separate worker, isolated local PostgreSQL 15 database `byok_qa`. Billing and BYOK enabled, local dev stubs active. Two local applications of migrations through 0022 succeeded.
- All users, keys, verification messages and transactions were synthetic. External network requests from the browser were blocked. The separate provider script intercepted HTTP in memory with dev stubs off. No live provider charges, messages, payments or public posts were part of these checks.

## Results

- AC1 passed. Pricing displayed both plans, direct charges and no-card terms at 320, 390, 800, 1024 and 1440 px. Verified keyboard activation, sign-up intent, email verification and local Google callback. Both connecting before analysis and activating after a saved guest profile opened the dashboard. A canceled subscriber could choose Free from the restart screen and retain history.
- AC2 passed. Inline alerts for blank or invalid credentials, focus, masked fields, no prefill, management before a business exists, replace both keys, remove voice alone, refresh, cancel and confirm removal. Disconnect described scheduled posts and in-progress requests. Both owner and viewer lost access and recovered after reconnect. Explicit paid trial restored access and rejected forced BYOK.
- AC3 passed. A real worker completed calendar, Brief and visibility jobs on both onboarding paths. Autopilot started off, ran on owner opt-in, persisted on refresh, and was disabled again. The viewer could read the workspace without a subscription and could not enable Autopilot. Focused tests covered the publishing planner, proxy, job access and paid plan regressions.
- AC4 passed after fixes. Concurrent requests for two owners and a managed account used the correct credentials. Checked image, all five visibility engines, narration credential and absent-key failure. Authentication rejection did not fall through, reveal echoed credentials, add Radar spend or disable managed calls. The focused tests also exercised research, retries, exhaustion and streamed errors.
- AC5 passed. Unauthenticated calls, malformed input, extra owner field, cross-origin requests, wrong content type and an oversized body were rejected. Responses were non-cacheable. Verified ciphertext at rest, copied ciphertext rejected for every tested provider, key removal and enrollment pause. No tested key appeared in browser diagnostics, URLs, unrelated bodies, workspace, job data, event records, AI usage rows or local service logs. No hydration warnings or page exceptions were observed.

## Defects and rechecks

High priority, AC4. Disconnecting while text admission or the narration guard was awaiting approval initially allowed one additional provider request per path. The worker now rechecks credentials before sending. The same probes produced zero new requests in each case and the text attempt failed closed. The mobile disconnect copy now also warns that previously scheduled posts may still publish. A transient Playwright measurement before navigation completed was corrected by waiting for the target URL and key input.

## Reproduction and counts

Run from the repository with the isolated dev web app and worker, then stop the worker before Vitest. The scripts under this directory contain the assertions. The browser runs passed 17 groups and 4 additional groups. Provider checks passed and all 386 focused tests across 31 files passed.

```sh
npm run db:migrate
node --import tsx .factory/free-byok/qa/browser.mjs
node --import tsx .factory/free-byok/qa/browser.mjs --returning
node --import tsx .factory/free-byok/qa/provider.mjs
unset APP_URL RADAR_BILLING RADAR_BYOK RADAR_DEV_STUBS PORT NEXT_DIST_DIR
npm test -- --maxWorkers=2 src/features/billing src/lib/seo.test.ts src/server/billing src/server/ai/byok.test.ts src/server/ai/byok.db.test.ts src/server/services/backlinks/matching.byok.test.ts src/server/jobs/billingSkip.test.ts src/server/services/publishing/connectors/nextjs-sandbox.test.ts src/server/services/publishing/sandbox/modelProxy.test.ts src/server/db/workerReady.test.ts
```
