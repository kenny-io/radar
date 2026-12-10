# Independent QA: style confirmation

Recommendation: accept the bounded fix for release. All 10 browser/API/job groups and 30 independently rerun developer tests passed. No observed product regression. Passing observed cases does not establish all behavior correct.

Tested workspace: `/Users/ekene/.codex/worktrees/radar-social-style-confirmation/radar-push`, branch `kenny/social-style-confirmation`, base HEAD `0d4a7b06cecc129bd732a946323d606d49c0ea26` plus integrated feature changes. Exact six-file SHA256 fingerprints are in `source-fingerprints.json`; engineer confirmed product source frozen. Application `http://localhost:3870`, Node22.18.0, dedicated local PostgreSQL55492 database `radar_social_style_confirmation_qa`. Synthetic verified Owner/Viewer/Outsider sessions and two synthetic businesses; connected stub X/LinkedIn accounts. No production data or real provider requests.

| Coverage | Result |
|---|---|
| STYLE-1 desktop1440/mobile390, five native-select style changes; accessible name/focus; tab switching; preview and raw persisted posts unchanged; no /act call/job; refresh shows saved style | 2 passed |
| STYLE-2 explicit Regenerate: one queued Photography request, one actual outgoing model request intercepted locally, both X/LinkedIn replacements committed; captions kept; reload persistence | 1 passed |
| STYLE-3 injected model503 failure preserves old posts/style; staged choice and retry retained; retry success | 1 passed |
| STYLE-3 Text does not send/apply/clear staged style; explicit Generate afterward sends Photography and applies it | 1 passed |
| STYLE-4 invalid style400, style-on-text400, duplicate intent same job, different style409 | 1 passed |
| STYLE-4 Viewer controls disabled/server403, no change | 1 passed |
| STYLE-4 videos/carousels/pending media skipped and kept identical | 1 passed |
| STYLE-4 nonmember hidden404 and other-tenant pack404, no jobs | 1 passed |
| Browser exceptions/publication side effects | 0 exceptions, 0 publications; passed |

Failed product checks: 0. Blocked/unverified: key-driven selection inside macOS headless Chromium's native popup did not change its value with ArrowDown/Enter; full native-menu keyboard selection remains unverified. Accessible label/focus and actual browser native-select value changes were checked. Live production confirmation awaits PM deployment signal. Not applicable: publishing/real AI quality, renderer redesign and broader matrix (unchanged and outside this regression's scope).

The initially expected outsider403 was corrected to the existing documented `requireRole` hidden404 contract (`src/server/access.ts`). This was a fixture expectation, not a feature failure. Initial synthetic keyboard-menu assertions were inconclusive and superseded by the explicitly limited focus coverage; no product fix or acceptance assertion was weakened to hide a defect.

Commands (from workspace):

```sh
/Users/ekene/.nvm/versions/node/v22.18.0/bin/node .factory/social-style-confirmation/qa/setup.mjs
/Users/ekene/.nvm/versions/node/v22.18.0/bin/node .factory/social-style-confirmation/qa/server.mjs
/Users/ekene/.nvm/versions/node/v22.18.0/bin/node .factory/social-style-confirmation/qa/browser.mjs
QA_ONLY='STYLE-1' /Users/ekene/.nvm/versions/node/v22.18.0/bin/node .factory/social-style-confirmation/qa/browser.mjs
/Users/ekene/.nvm/versions/node/v22.18.0/bin/node node_modules/vitest/vitest.mjs run src/server/actions/social.styleConfirmation.test.ts src/server/services/social/regenerate.test.ts
```

Browser invokes `run-job.mjs` for the selected synthetic persisted job, claims it as the real queue does, then executes actual job/service/provider request construction. The fake OpenAI response is an existing synthetic PNG; fail mode returns503. Unexpected external fetches are blocked. Provider calls never reach a real service. The scripts preserve the actual intent, state and atomicity assertions, including pre-completion old content and post-success changes.

Evidence: `results.json`, `provider-capture.json` (synthetic prompt only), `staged-1440.png`, `staged-390.png`, `source-fingerprints.json`. Fixture sessions, DB files and raw server/test logs are ignored under `.local/`/`.gitignore` and must not be committed. Mobile evidence was visually inspected: saved original art remains visible while the selector says Photography; the hint and actions fit without horizontal overflow. The full renderer/artwork suite was intentionally not repeated.
