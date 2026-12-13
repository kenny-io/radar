# Verification

## Initial homepage pass

Tested the integrated homepage on macOS with Node 22.18.0 and Chromium 156. Base 1e278322. SHA-256 of the sorted checksum manifest for changed, present files under src and public was `fcf0f47a77602fc97c6f4785defb83ea2cf45fbf7ef9f0aa4b6628a5ba584a5a`. The removed files were HomeStory.tsx and home-redesign.css. The optimized build ID was `nzyD_LCuyIh105ETWSIG_`.

- `npm run typecheck -- --incremental false` and `npm run build` passed. The final build included type checking.
- `npm test -- src/features/marketing src/lib/seo.test.ts src/lib/visibilityCadenceCopy.test.ts src/lib/marketing-posts.test.ts src/features/billing/copy.test.ts` passed all 52 tests.
- Run `npm run start -- --port 3980` and then `node .factory/home-observatory/smoke.mjs`. Desktop, mobile, motion and JavaScript-disabled scenarios passed. The script stores screenshots in the ignored .data/home-observatory directory.
- Independent QA tested keyboard navigation in both directions, touch, pause, reduced motion, deep links, 15 FAQs, all three tour steps, six feature cards, 12 internal destinations and both forms. The footer was updated to clarify the card credit and retested at six widths. After increasing the smallest radar text, the integration run repeated the checks on the optimized build. All 12 terms fit at 320, 390, 841 and 1440 pixels with a stable second line.
- Axe 4.12.1 reported zero violations across seven states each at 320 and 1440 pixels. Gradient contrast needed manual review. A separate rendered contrast check covered 536 text samples across four widths with no failures. The footer button measured 12.47:1 on hover and press and at least 13.96:1 normally and on keyboard focus.
- The browser test initially assumed hover retained the resting gradient and inspected one long word during its entrance. It now measures the actual hover colors and waits for animations to finish. The real-time cycle and the controlled-clock regression test both passed.

The tests intercepted /start after checking the cleaned domain. They did not create accounts, trigger provider requests, run billing, or exercise an authenticated session. The redirect for signed-in users is unchanged. Accessibility checks covered the public homepage only.

## Public site extension

The integrated release candidate used build `YXqG2UeQLSGBvx-TaXBhs`. The SHA-256 of the sorted manifest of the 87 added or modified files under src, public and scripts was `e58f7c912148d3f8ca506b203c6d27477bd3b1df6c1ee2730925079c0e705f06`.

- `npm run seo:cards` regenerated all 18 share images. The metadata, discovery and email branding checks cover Fairspleet and the existing contact addresses.
- `npm run build` and `npm run typecheck -- --incremental false` passed. All 120 tests across 13 files passed with `npm test -- src/features/marketing src/features/billing src/lib/seo.test.ts src/lib/marketing-posts.test.ts src/lib/visibilityCadenceCopy.test.ts src/server/services/lifecycle/templates.test.ts src/server/services/lifecycle/educationContent.test.ts`.
- After building, run `npm run start -- --port 3980`. In another terminal run `node .factory/home-observatory/smoke.mjs` and `node .factory/home-observatory/site-smoke.mjs`. The scripts exercise the restored chart, all 12 words, the assistant selection hold and resume interaction, reduced motion, responsive feature forms, Undo, contents links and guest navigation.
- Independent browser QA on the optimized site covered 18 page routes, seven discovery responses, 57 interaction cases, 23 content, hero and account checks, 50 article link cases, 48 policy anchor cases, 12 keyboard traversals and 36 rendered contrast checks. It found a clipped Undo action and inaccurate article section tracking. Both were corrected and retested. Timed-out development server checks were repeated against the production build.
- Follow-up accessibility review put the Radar home link inside the account entry header and gave four named demos explicit group roles. The standalone hero pause button is gone. Selecting an assistant holds the motion and selecting it again resumes it.
- The final build passed both smoke scripts and the independent browser suite. Axe reported zero violations over 42 scans of 21 routes at 320 and 1440 pixels. Color contrast still required manual review. A separate pixel check compared the rendered backgrounds with the text colors of 511 samples, with no failures. These automated results do not establish full accessibility conformance.

These checks cover guest pages and locally rendered demos. They exclude live provider traffic, account creation, signed-in sessions, outgoing email and payments.

## Hero refinement

Build `URC4wertjL6af1erhn5X-` passed all 120 focused tests and both browser smoke scripts. Assistant details now open on selection and clear on reselection. The rest state has no schedule card. The five logos and selected detail panel stayed clear of each other at 12 viewport widths from 320 to 1440 pixels. Axe found no violations in the resting or selected hero at 320, 390, 1163 and 1440 pixels. The rendered contrast check passed for 24 samples across four widths, including the new text link on hover.

## Distinct feature layouts

Reviewed the dashboard and six workflows using the repository's Fieldnote fixture with a disposable local Postgres database and stubbed integrations. Populated product captures complement the initial account states. All public demos run locally. The temporary development server and database were stopped after review.

On top of ba0b0ca0 the SHA-256 of the sorted manifest of the 21 added or changed source files is `499adf6fc77d4cf17c16452abb87d41c4d318c3f302bb3da17d18b2ad6ad54b6`. FeatureHero.tsx and new-feature-demos.tsx were removed. Optimized build `jN_ka3x03VMFXcvlqpTO0` prerendered all six features.

- Type checking, production build and all 120 focused tests passed with the commands above.
- Both browser smoke scripts passed against the optimized build. The expanded site smoke test checks each demo, local form validation and trial links. An ambiguous test selector originally matched both analysis forms. The test now scopes the button to the form under test.
- The independent browser suite found a decorative layer intercepting clicks, two missing trial links, hidden mobile thread statuses, clipped chart tooltips and inactive controls with scripting off. These were fixed and retested.
- All 128 production browser checks passed across layouts, interactions, fallback rendering, accessibility and chart navigation. Coverage included 12 axe scans and 12 keyboard traversals. The suite intercepted 24 analysis handoffs locally. The focused keyboard and automated checks do not establish full accessibility conformance.

## Signed-in workspace

- The integrated source at da35313e passed the optimized build. The final nested menu Escape adjustment at f5dad6fd passed type checking and browser retests. The feature, component and client suites passed 372 tests with `npm test -- src/features src/client src/components`.
- On a seeded, isolated local development server at port 3980 with web stubs, run `node .factory/home-observatory/workspace-smoke.mjs`. The script verifies both menu levels, sidebar collapse, keyboard search, the empty result and all eight destinations across three widths.
- Independent Chromium checks at 320, 390, 901 and 1440px passed in the Fieldnote workspace. Enter previously reopened search after routing. Escape previously closed the mobile drawer before the nested popover. Both issues were reproduced and retested, including focus return. No horizontal page overflow was observed.
- Additional browser checks used simulated data for populated review, first-week roles and a draft editor opened through search. The editor fit at 320, 390, 901 and 1360px. No live publishing, production data, Google account linking or payments were exercised by these workspace tests.
