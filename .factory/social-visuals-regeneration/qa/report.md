# Independent QA — social graphics and regeneration

Verified December 10, 2026 (Dubai), in `/Users/ekene/.codex/worktrees/radar-social-visuals-regeneration/radar-push`, branch `kenny/social-visuals-regeneration`, base `85f3535c88af8ef35a543bd605cd53ed97073132`. This is verification of the integrated working tree, not a production release. `source-fingerprints.json` records exact SHA-256 hashes of the final runtime sources, changed/tested sources, and evidence.

## Result

**Accept for local delivery. All required observed checks passed; no unresolved product defect was found.**

| Independent evidence | Passed |
| --- | ---: |
| Actual HTTP reservation and persisted-job behavior | 13/13 groups |
| Native PostgreSQL publication barrier, worker handoff and deletion | 3/3 groups |
| Actual image-provider request context and prompt semantics | 5/5 groups |
| Real Chromium library geometry/fonts | 3/3 groups |
| Real Chromium PackView interaction | 9/9 groups |
| Production-renderer output matrix | 144/144 cases |
| Focused Vitest checks, six files | 80 distinct tests; updated summary suite 8/8 |

The browser counts include their no-runtime-exception checks. Scenario groups contain multiple assertions and are not a claim of exhaustive coverage.

## Environment and safeguards

Node 22.18.0, real Playwright Chromium in headless mode, desktop 1440px and mobile 390px viewports. Actual local Next app at `http://localhost:3868`, isolated build output `.next-social-visuals-qa`, dedicated PostgreSQL cluster on 127.0.0.1:55491 and database `radar_social_visuals_regen_qa`. Synthetic verified Owner, Editor, Viewer and outsider accounts, two synthetic businesses, and connected X, LinkedIn profile and LinkedIn page fixtures.

Web and selected jobs used a minimal stub-only environment, local file storage and disabled external failure mail. Success and failure cases used real authenticated HTTP actions and persisted jobs; the selected-job harness reproduced a worker claim before calling `runJobNow`. No full scheduler, cron or send worker was run. Explicit image-model tests intercepted the actual outgoing image-generation request and returned a synthetic PNG in process. No real provider request, AI charge, publishing or production mutation occurred. Local sessions, database files and logs are ignored under `qa/.local/` or the adjacent `.gitignore`.

## Acceptance coverage

- **SOC-AC1:** rendered real PNGs through the production `renderTemplatePng` export using its registered `Radar Graphics Geist` font. The 144 cases cover four brand palettes, three aspect ratios, four branded compositions, and normal/long/pathological headlines. Instrumented native canvas calls confirm every text bounding box stays inside the output and every text sample meets 4.5:1 contrast. Instrumented output is byte-identical to the production export. Fifteen independent PNG examples plus a contact sheet are retained. Actual regeneration also saved publishable X 1200×675 and LinkedIn 1200×628 PNGs with matching metadata. Browser canvas draws use the loaded Next GeistSans family, rather than an unloaded literal fallback.
- **SOC-AC2:** actual landscape, square and portrait source images are displayed fully in library frames on desktop/mobile. Image element geometry is constrained to the frame, `contain` applies to that bounded box, and format labels do not overlay the art. Final screenshots were visually inspected for the complete headline and footer. Library tiles remain miniature previews; the full-size PNGs provide export-legibility evidence.
- **SOC-AC3:** one queued Text or Image operation updates X and LinkedIn together. Captions stay within platform limits, images have exact platform dimensions, and source grounding reaches the writing request. A missing connected LinkedIn version becomes an unscheduled draft; simultaneous profile/page connections create one LinkedIn content variant. Browser progress survives platform-tab switching, completion names updated variants, and legacy per-platform regeneration calls are not sent by the new controls.
- **SOC-AC4:** posted, sending and imminent-scheduled versions are explicitly skipped. A schedule more than five minutes away retains its original due time. Image regeneration leaves existing video, carousel and pending-explainer content unchanged; Text can update their captions while retaining media. Custom user-written packs are refused before a job or rewrite. Viewer buttons and writes are disabled/denied; outsiders and wrong-business pack IDs cannot access regeneration. No new publication rows appear merely from regeneration.
- **SOC-AC5:** a second-caption provider failure and second-image storage failure retain all previous variants. A real HTTP caption edit during generation wins and prevents replacement of other variants. Editing a caption during Image work invalidates the summarized inputs and retains all prior images. Newly posted state prevents a late overwrite. Five concurrent identical requests reserve one job; conflicting operation kinds are refused. Browser failure shows recovery copy and a new retry succeeds. Switching businesses during queued work cannot replace the selected workspace or show a stale completion notice.
- **SOC-AC5, database boundaries:** while the actual final service transaction holds its business lock, a separate publication INSERT waits on a native PostgreSQL FK `Lock/transactionid`; it completes only after the service releases its transaction. An actual recovered-worker claim rejects old output and preserves the new worker's reservation. A valid business deletion during provider work leaves all stored pack content and reservation unchanged.
- **SOC-AC7:** identical headlines with different bodies produce different actual outgoing image context. A meaningful detail after a 1,980-character opening reaches the request. `v1.2` and `12.5 percent` survive unchanged. Custom creative direction is retained alongside freshly edited caption context, without freezing a saved default summary. A rich visible default is bounded to 895 characters, leaving room to append “Use blue lighting.” (914 characters total); both the untouched default and edited direction remain usable. The actual HTTP/model request retains the appended instruction, signed-PDF/archive facts and numeric details. Untouched defaults send `useDefaultPrompt: true` so the server recomputes the full context; the backend's richer 1,196-character prompt remains untruncated. Native text entry caps custom directions at 1,000 characters, and a forged 1,001-character custom request returns 400. Text edits refresh the visible default and real image requests contain the new signed-PDF/archive detail.

## Defects found and closed

1. **SOC-QA-001 / P1 — every persisted regeneration rejected before provider work.** PostgreSQL JSONB reordered `payload.plan` keys to `skipped,targets`, while a fresh plan used `targets,skipped`; order-sensitive JSON hashing treated identical plans as changed. Engineer changed hashing to canonical recursive object ordering. Real HTTP/persisted-job success, atomic-failure and concurrency cases passed after the fix.
2. **SOC-QA-002 / P1 — portrait and square library art still clipped despite `object-fit: contain`.** A percentage-height image kept its intrinsic height inside an aspect-ratio frame: observed portrait image box 234.5×416.875 versus frame 234.5×146.5625. Engineer constrained the saved image box explicitly. Desktop/mobile confirmation now measures equal image/frame boxes and visibly retains the complete graphic. The regression checks geometry as well as the style string.
3. **PM-requested bounded follow-up — rich defaults left no room for a short creative edit.** The visible derived default now uses a ≤900-character budget while backend context keeps its full content. The actual browser append regression and adjacent fresh-caption/custom-direction case passed after the fix. Only affected summary/UI cases were rerun; other passing evidence was preserved.

One final custom-direction assertion initially read the success notice before its subsequent workspace refresh finished. Waiting for the final expected field value confirmed that custom direction persisted; no product change or weakened expectation was needed. The deletion fixture was updated to include the retention timestamps required by the existing database CHECK. After the bounded-default fix restored native `maxLength=1000`, the custom-limit assertion checked actual native truncation plus server rejection instead of expecting a disabled button after an impossible 1,001-character native entry. These were harness corrections, distinct from the product defects above.

## Evidence and reproduction

- Machine results: `backend-results.json`, `barrier-results.json`, `prompt-results.json`, `browser-library-results.json`, `browser-pack-results.json`, and `graphics-results.json`.
- Actual model request payloads with synthetic source content: `summary-provider-requests.json`; no credentials or request headers are included.
- Full rendered examples: `graphics/*.png` and `graphics/contact-sheet.png`; actual queued-regeneration files: `regenerated-x.png`, `regenerated-linkedin.png`.
- Real browser screenshots: `library-1440.png`, `library-390.png`, `pack-text-desktop.png`, `pack-image-desktop.png`, and `pack-mobile.png`. All content is synthetic.

Run with Node 22 from this worktree:

```sh
node .factory/social-visuals-regeneration/qa/setup.mjs
node .factory/social-visuals-regeneration/qa/server.mjs
node .factory/social-visuals-regeneration/qa/graphics.mjs
node .factory/social-visuals-regeneration/qa/backend.mjs
node --import tsx .factory/social-visuals-regeneration/qa/prompts.mjs
node .factory/social-visuals-regeneration/qa/browser-library.mjs
node .factory/social-visuals-regeneration/qa/browser-pack.mjs
node .factory/social-visuals-regeneration/qa/barriers.mjs
```

Run database-mutating suites sequentially. The barrier harness uses the real service transactions with controlled observation at native query/AI boundaries; it is not a timing-only mock of the locking algorithm. The setup script starts only its own named local cluster. The web process and owned PostgreSQL cluster were stopped after verification so PM/engineer can remove generated TypeScript includes.

Independent unit commands:

```sh
npx vitest run src/lib/visual.test.ts src/lib/socialImagePrompt.test.ts src/server/services/social/regenerate.test.ts src/server/services/social/packImage.test.ts src/server/services/social/instructions.test.ts
npx vitest run src/components/Visual.test.ts
npx vitest run src/lib/socialImagePrompt.test.ts
```

The initial focused run covered 78 tests. The affected summary suite was rerun at 8/8 after adding two bounded-default checks, for 80 distinct independently passed tests across the six files. The final working-tree manifest identifies the resulting sources.

## Limits

No live AI provider, real social publishing, production account, production regeneration, physical phone, Safari or assistive-technology run was used. Browser mobile evidence uses viewport emulation. The native raster/export and real Chromium checks establish the observed outputs and flows, not every possible headline, brand or race. Full build/typecheck and broader regression evidence belong to the PM/engineer handoff. Nothing was committed, merged or deployed by QA.
