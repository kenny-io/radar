# Independent QA: compact regeneration menus

Recommend release of the bounded UI refinement. Final frozen source passed 16/16 real-browser/API/persisted-job groups and 8/8 independently rerun menu tests. No observed product failures remain. Passing observed cases does not prove all behavior correct.

Tested workspace `/Users/ekene/.codex/worktrees/radar-social-regeneration-dropdown/radar-push`, branch `kenny/social-regeneration-dropdown`, base HEAD `df8f9f227ab0b917431d74847159f7693616c3fe` plus the integrated UI changes. Exact four-file fingerprints in `source-fingerprints.json` match before and after final browser verification. Read `../brief.md` MENU-1..5; independently inspected PackView, RegenerationMenu, existing Popover and developer tests.

Environment: `http://localhost:3872`, Node22.18.0, real Playwright Chromium desktop1440/mobile390, dedicated local PostgreSQL55493 database `radar_social_regeneration_dropdown_qa`. Synthetic verified Owner/Viewer sessions, two synthetic businesses, connected stub X/LinkedIn accounts and synthetic saved images. Existing production/customer data was never used. Unexpected external requests are blocked; the actual provider request builder receives a local fake PNG response or503.

| Acceptance | Final evidence |
|---|---|
| MENU-1/3 compact rest state; All/LinkedIn/X menus; open/dismiss/style choices make zero /act calls/jobs or saved-post/preview changes | 1 passed |
| MENU-4 Enter/ArrowDown/ArrowUp opening, roving arrows/Home/End, Escape restores trigger focus, Tab moves to next control, outside click, external textarea focus preserved, tab/context change closes menu | 1 passed |
| MENU-2 X/LinkedIn × Text/Image selected while opposite tab active; one scoped request; untouched sibling deep equality; Photography only applied for explicit image action; queued controls disabled | 4 passed |
| MENU-5 untouched X suggestion selected for LinkedIn sends useDefaultPrompt, omits custom prompt; actual model request uses LinkedIn caption and excludes X caption | 1 passed |
| MENU-5 edited creative direction sent as custom, received by model; untargeted X local direction survives LinkedIn image completion | 1 passed |
| MENU-2 All Text/Image omit scope and update both; image uses one shared Photography provider call | 2 passed |
| MENU-3/4 provider503 retains old media/style and staged choice; explicit retry succeeds; sibling remains identical | 1 passed |
| MENU-2/4 media-ineligible targets excluded; connected missing LinkedIn offered and created without changing X | 1 passed |
| MENU-2/4 posted X excluded while editable LinkedIn remains available | 1 passed |
| MENU-4 Viewer controls disabled; user-written pack has no AI actions | 1 passed |
| MENU-4 all three mobile menus flip above bottom-of-viewport anchors and fit viewport; no horizontal overflow | 1 passed |
| Runtime/publication side effects | 1 passed; zero browser exceptions/publications |

Failed:0. Blocked:0 for the local acceptance matrix. Production verification is pending deployment authorization/success. Not applicable: renderer/art direction, backend contract changes, real provider aesthetics and actual publishing (unchanged/outside this refinement). No full screen-reader session was run; labels, ARIA menu roles, active focus and keyboard behavior were exercised through the real browser.

Initial results are preserved in `initial-results.json`. A narrow final blur lifecycle fix landed during the initial run; final results in `results.json` supersede that run. Final source passed the full16 groups, followed by the bounded explicit staged-style/busy confirmation using unchanged source. No observed failure needed an implementation fix from QA. PM requested the blur lifecycle correction and QA verified focus leaves the portal without stealing external focus.

Commands from workspace root:

```sh
/Users/ekene/.nvm/versions/node/v22.18.0/bin/node .factory/social-regeneration-dropdown/qa/setup.mjs
/Users/ekene/.nvm/versions/node/v22.18.0/bin/node .factory/social-regeneration-dropdown/qa/server.mjs
/Users/ekene/.nvm/versions/node/v22.18.0/bin/node .factory/social-regeneration-dropdown/qa/browser.mjs
QA_ONLY='at-rest|while the opposite tab' /Users/ekene/.nvm/versions/node/v22.18.0/bin/node .factory/social-regeneration-dropdown/qa/browser.mjs
/Users/ekene/.nvm/versions/node/v22.18.0/bin/node node_modules/vitest/vitest.mjs run src/features/social/RegenerationMenu.test.ts
```

The browser invokes `run-job.mjs` only for its selected synthetic persisted job, claims it as the queue does, and executes the existing actual job/service/request construction. Captures remain synthetic. The PostgreSQL55492 wording copied into an initial evidence header was corrected to actual dedicated port55493 in both harness and evidence; environment fixtures always targeted55493.

Evidence: `results.json`, `source-fingerprints.json`, `desktop-rest.png`, `desktop-menu.png`, `mobile-rest.png`, `mobile-menu-{text,image,generate}.png`. Desktop/mobile screenshots were visually inspected and show the compact actions and uncropped menu choices. Sessions, DB files and raw logs are ignored under `.local/`/`.gitignore`; no secrets or customer content are in shareable evidence.

Owned web3872 and PostgreSQL55493 were stopped after verification. No other services were stopped; engineer notified to restore only generated tsconfig includes.
