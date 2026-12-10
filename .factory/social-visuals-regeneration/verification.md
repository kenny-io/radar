# Verification

Completed December 10, 2026 (Dubai). Confirmed causes: branded renderer used fixed sizing and silently limited lines; browser used an unresolved literal Geist family; server could resolve a host-installed Geist family instead of bundled metrics; library cropped media to 1.6 aspect. Fresh dependencies contain both TTF and WOFF2 files, so missing server files were not the cause. Legacy Text/Image RPCs target one platform; new controls use the new queued pack-wide contract.

SOC-AC1–7 verified locally. No production deployment, customer-content rewrite, real AI/provider charge or publishing operation was performed.

Graphics milestone:
- Clean dependency install under Node 22.18.0. Baseline focused graphics/safe image checks: 64/64 passed. Integrated graphics checks: 82/82 passed (`visual.test.ts`, `Visual.test.ts`, `images.fonts.test.ts`, `PackThumb.test.ts`, `images.safeDecode.test.ts`); TypeScript and diff whitespace checks passed.
- Server fresh locked dependencies contain both TTF and WOFF2. Verified host-system `Geist` collision; unique `Radar Graphics Geist` alias ensures bundled export metrics. Browser resolves Next's registered family and awaits font loading for downloads.
- PM inspected actual renderer contact sheets for all four compositions and landscape/square/portrait outputs across normal/long/unbroken headlines and multiple palettes. Approved without another design round. Actual compact preview: `.data/social-visuals-regeneration/graphics/thally-user-preview.png`.
- Independent QA graphics checks: 144/144 bounds/contrast/export-identity assertions passed. Actual desktop/mobile browser checks confirmed complete artwork after the explicit image-box correction; style-only checks had not established correct geometry.

All development findings closed: canonical JSONB plan hashing; sentence segmentation preserving numeric/version facts; exact claim ownership and recovered-claim cleanup; business/account/publication lock checks; and bounded editable visible defaults. Actual queued-flow and database concurrency retests passed.

## Final integrated checks

- Engineer integrated run: 14 files, 206 passed, 11 database-harness-gated skips, no failures. After the final bounded-default change, affected summary/regeneration/provider tests: 45/45 passed. One unchanged canvas test exceeded its old five-second harness timeout under host load; the same assertions passed with the disclosed 30-second test timeout. No expected behavior was weakened.
- Node 22.18.0 TypeScript passed; safe isolated production build passed after final runtime changes (all 41 static pages, routes/types/traces complete). QA/build generated tsconfig includes restored to the untouched base; PM reran TypeScript successfully afterward. Dependencies/configuration/schema unchanged.
- Independent QA: 13 actual HTTP/persisted-job groups; 3 native database barrier/claim/deletion groups; 5 actual image-request context groups; 3 real Chromium library groups; 9 real Chromium PackView groups — all passed. Desktop 1440px and mobile 390px tested, with no observed runtime errors. Independent focused tests: 80 distinct passing tests across six files.
- Rich visible default measured 895 characters. Appending “Use blue lighting.” produced 914 characters, remained usable, and reached actual HTTP/model request context alongside signed-PDF/archive facts and `v1.2`/`12.5`. Untouched defaults are recomputed by the server; full backend context remains untruncated. Native custom entry caps at 1,000 and a forged 1,001-character request returns 400.
- PM manual detector on changed UI/native visual files returned `[]`; diff whitespace check passed. Final independent source manifest verified against 18 current tested files with zero mismatches.

Evidence: `qa/report.md`, `qa/source-fingerprints.json`, machine-result JSON files, synthetic browser screenshots, native exports and `qa/graphics/review-preview.png`. Real model requests were intercepted and returned a synthetic image; assertions inspect the actual request. No claim of real provider-generated artwork quality, Safari, assistive technology or physical-device verification. Owned local services stopped. No unresolved blocker; ready for review and not deployed.
