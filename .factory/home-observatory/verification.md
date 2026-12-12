# Verification

Tested the integrated homepage on macOS with Node 22.18.0 and Chromium 156. Base 1e278322. SHA-256 of the sorted checksum manifest for changed, present files under src and public was `fcf0f47a77602fc97c6f4785defb83ea2cf45fbf7ef9f0aa4b6628a5ba584a5a`. The removed files were HomeStory.tsx and home-redesign.css. The optimized build ID was `nzyD_LCuyIh105ETWSIG_`.

- `npm run typecheck -- --incremental false` and `npm run build` passed. The final build included type checking.
- `npm test -- src/features/marketing src/lib/seo.test.ts src/lib/visibilityCadenceCopy.test.ts src/lib/marketing-posts.test.ts src/features/billing/copy.test.ts` passed all 52 tests.
- Run `npm run start -- --port 3980` and then `node .factory/home-observatory/smoke.mjs`. Desktop, mobile, motion and JavaScript-disabled scenarios passed. The script stores screenshots in the ignored .data/home-observatory directory.
- Independent QA tested keyboard navigation in both directions, touch, pause, reduced motion, deep links, 15 FAQs, all three tour steps, six feature cards, 12 internal destinations and both forms. The footer was updated to clarify the card credit and retested at six widths. After increasing the smallest radar text, the integration run repeated the checks on the optimized build. All 12 terms fit at 320, 390, 841 and 1440 pixels with a stable second line.
- Axe 4.12.1 reported zero violations across seven states each at 320 and 1440 pixels. Gradient contrast needed manual review. A separate rendered contrast check covered 536 text samples across four widths with no failures. The footer button measured 12.47:1 on hover and press and at least 13.96:1 normally and on keyboard focus.
- The browser test initially assumed hover retained the resting gradient and inspected one long word during its entrance. It now measures the actual hover colors and waits for animations to finish. The real-time cycle and the controlled-clock regression test both passed.

The tests intercepted /start after checking the cleaned domain. They did not create accounts, trigger provider requests, run billing, or exercise an authenticated session. The redirect for signed-in users is unchanged. Accessibility checks covered the public homepage only.
