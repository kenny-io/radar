# Verification

Environment: macOS arm64, Node 22.18.0, cheerio 1.2.0. Database checks use a throwaway Homebrew Postgres 16, a fresh database per run. Nothing here ran on Linux.

## Before (PM, `c14e3459`; the four callers are the same on `main` `ead40f9b`)
`node .factory/cheerio-users-reader/probe/run-callers.mjs probe/evidence/before.json 30`: each caller on each page in its own process. Stalls of 3 s to more than 30 s in every caller; the 173 KB font page ends the process in every HTML caller. Ordinary 1.5 MB pages 0.04 to 0.19 s. `probe/evidence/before.json`.

## Baseline
`main` `ead40f9b` is pull request 59's head (`c14e3459`) plus pull request 58 (`images.ts` only). Full suite with a database on `7d1e5f38` (59's last source revision): 3,971 passed, 75 skipped, 13 failed: `openrouter.qa.test.ts` (parity snapshot, known) and 12 in shared-database files that pass alone. The session that merged 58 and 59 ran both together: 4,040 passed, 75 skipped, 2 failed (the snapshot, and `autopilotIntro`, which passes alone).

## Engineer (T1), on `19d343a1`
| Check | Result |
| --- | --- |
| `npm run typecheck` | passes |
| Focused run (`analysis`, `realCover`, `social`, `backlinks`, `drafting`, `actions`) | 32 files pass, 6 skipped, 1 failed: `realCover.db.test.ts` in `afterAll` without a database, as on the base; 1,028 tests pass |
| `sameAsBefore.test.ts` against the record made on `c14e3459` | 461 of 461 |
| `realCover.db.test.ts` with a database | 57 of 57 |
| `npm run build` | passes |
| `npx vitest run --config .factory/cheerio-users-reader/probe/vitest.probe.config.mjs` | 78 calls; table pages settle in at most 5.18 s, timer at most 10 ms late; `probe/evidence/after.txt` |
| Web process | `probe/evidence/web-process.txt`: link re-checks under `next start` (stalling page failed after 5.04 s, slowest of 178 health requests 7 ms), the owner's action over HTTP under `next dev` |
| Mutations of the new code | 19 of 19 caught |

## Integrated (PM), on `d421af8e`, in a separate checkout
| Check | Result |
| --- | --- |
| `npm run typecheck` | passes |
| `DATABASE_URL=… npx vitest run` | 4,623 passed, 75 skipped, 2 failed: `openrouter.qa.test.ts` (known) and one test of `idle.cadence.db.test.ts` (shared-database flakiness) |
| `idle.cadence.db.test.ts` alone on a fresh database | 24 passed |
| `npm run build` | passes |

## Not run
Linux or the production container. A real network.

## Independent QA (T2)
See `qa.md`.
