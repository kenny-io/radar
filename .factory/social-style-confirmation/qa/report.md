# Independent QA: explicit style and platform generation

Recommendation: accept the combined STYLE+SCOPE change for release, subject to the PM's build/deployment gates. The final frozen integration passed 14/14 scoped browser/API/job groups, 10/10 original style-regression groups, and 42/42 independently rerun focused developer tests. No confirmed product failures remain. Passing observed checks does not prove all behavior correct.

Workspace `/Users/ekene/.codex/worktrees/radar-social-style-confirmation/radar-push`, branch `kenny/social-style-confirmation`; base HEAD `0d4a7b06cecc129bd732a946323d606d49c0ea26` plus the integrated feature changes. Exact seven-file SHA256s are recorded in `source-fingerprints.json`; the before/after browser-run fingerprints match. The PRD is `../brief.md`, including its per-platform acceptance extension. QA inspected the changed UI/action/planner/service and developer tests independently.

Environment: `http://localhost:3870`, Node22.18.0, real Playwright Chromium at desktop1440 and mobile390, dedicated PostgreSQL55492 database `radar_social_style_confirmation_qa`. Synthetic verified Owner/Viewer/Outsider sessions, two synthetic businesses, stub connected X/LinkedIn accounts and synthetic saved artwork. No production data, publishing, real provider traffic or real credentials.

| Acceptance / behavior | Final result |
|---|---|
| STYLE-1: five native-select changes at desktop/mobile cause zero /act calls, zero jobs, no persisted post or preview changes; choice survives tabs; refresh uses saved style; accessible name/focus | 2 passed |
| STYLE-2/3: explicit all Regenerate and Generate request Photography once; actual model prompt captured, one shared image; both variants commit; failure preserves old posts and retry choice; Text does not apply/clear image style | 3 passed |
| STYLE-4: invalid image/text settings, intent conflict/dedup, Viewer403, protected-media preservation, tenant/nonmember404, runtime/publication side effects | 5 passed |
| SCOPE-1: X-only and LinkedIn-only Text/Image actions; correct persisted scope/result; sibling post deep equality covers text, media, style, version and options; target survives reload | 4 passed |
| SCOPE-4: current-platform Generate default includes selected caption and excludes sibling caption in both UI and actual outgoing model prompt | 2 passed |
| SCOPE-4: LinkedIn unsaved direction survives X image completion; Text preserves both direction drafts | 1 passed |
| SCOPE failure: selected-image provider503 preserves all old posts and staged choice; explicit retry changes only X | 1 passed |
| SCOPE-3: empty/unknown scope400, duplicate/reordered scope canonicalization and same-job dedup, differing/all scope409 | 1 passed |
| SCOPE-3: real late caption edit invalidates a selected-image commit; edit and old media/sibling retained | 1 passed |
| Scoped Viewer403, posted/imminent disabled, protected-media409 | 2 passed |
| SCOPE-2 all-platform image behavior still updates both with one shared Photography model request; mobile fit | 1 passed |
| Scoped runtime errors/publication side effects | 1 passed; zero errors/publications |

Loading feedback was asserted through actual DOM: selected-scope action has `.spin`, all-scope action remains disabled without a spinner, progress identifies the actual target. Conversely an all-platform request spins the all action and leaves current-only action disabled without a spinner. Mobile screenshots show current/all buttons wrapping into readable rows without horizontal overflow. Full renderer/artwork matrix was intentionally not repeated because it is unchanged.

Failed final checks: 0. Blocked/unverified: native macOS headless Chromium popup keyboard ArrowDown/Enter selection did not change its value; full key-driven native-menu selection remains unverified. Accessible label/focus and actual native-select browser changes passed. Live production check awaits PM's new SHA/webSUCCESS signal and visible new hint before any picker interaction. Not applicable: actual publication, real-model aesthetic quality and unchanged renderer redesign.

Historical evidence retained: `style-baseline-results.json` and `style-baseline-source-fingerprints.json` preserve the initial style-only run. `scope-first-run-results.json` contains one observed loss of staged Photography during a run overlapping PackView HMR/source changes; this was not attributable on a frozen revision. The exact same failure/choice assertion passed unchanged after freezing, including the final full run. `scope-loading-interim-results.json` preserves the interrupted loading-fix run. PM identified two narrow UI issues during review (scope loading and unsaved sibling direction cleanup); QA verified both final corrections through the browser. The outsider403 fixture expectation was corrected to the repository's documented hidden404 contract; no product acceptance was relaxed.

Reproduction commands (workspace root):

```sh
/Users/ekene/.nvm/versions/node/v22.18.0/bin/node .factory/social-style-confirmation/qa/setup.mjs
/Users/ekene/.nvm/versions/node/v22.18.0/bin/node .factory/social-style-confirmation/qa/server.mjs
/Users/ekene/.nvm/versions/node/v22.18.0/bin/node .factory/social-style-confirmation/qa/scoped-browser.mjs
/Users/ekene/.nvm/versions/node/v22.18.0/bin/node .factory/social-style-confirmation/qa/browser.mjs
/Users/ekene/.nvm/versions/node/v22.18.0/bin/node node_modules/vitest/vitest.mjs run src/server/actions/social.styleConfirmation.test.ts src/server/services/social/regenerate.test.ts
```

The browser invokes `run-job.mjs` only for its selected synthetic persisted job, claims it as the real queue does, then executes the actual job/service/provider request builder. Synthetic model responses return an existing fixture PNG or503; unexpected external requests are blocked. Tests assert old content before completion, actual provider request construction, job result and stored content after completion. They do not invoke real providers.

Evidence: `scope-results.json`, `results.json`, `provider-capture.json` (synthetic prompt), `scope-*.png`, `staged-1440.png`, `staged-390.png`, `source-fingerprints.json`. Fixture sessions, DB files and server/test logs are ignored under `.local/`/`.gitignore` and must not be committed. No private customer content is stored in evidence.

Owned QA web3870 and PostgreSQL55492 were stopped after final verification; no other services were stopped.
