# Verification

The integrated application Git tree is `bd8e8e2d40c59119ea094c4318aa8aa158aa83f6` under src and `7599a2993330c62e62538aaf5ee154f55f56fd8e` under drizzle. Test environment used Node 22.18.0, PostgreSQL 15 and disposable databases. See [independent QA evidence](qa/report.md) for all 21 Chromium scenarios, provider interception and 386 independent regression checks.

- Applied `npm run db:migrate` twice from an empty database. Migration 0022 SHA-256 is `2bced4b691ac9af823aba27e2f459943989d711e8b7fb71427517b9e54767468`. No existing account requires backfill.
- `npm run typecheck`, `RADAR_BYOK=on npm run build`, a second typecheck and `git diff --cached --check` passed.
- All 436 tests passed across 38 files with the following command.

```sh
npm test -- src/server/billing src/server/auth src/server/db src/server/ai/byok src/server/services/publishing/connectors/nextjs-sandbox.test.ts src/server/services/publishing/sandbox/modelProxy.test.ts src/server/services/backlinks/matching.byok.test.ts src/features/billing src/lib/seo.test.ts src/lib/visibilityCadenceCopy.test.ts src/server/jobs/billingSkip.test.ts --maxWorkers=2
```

The first database suite began before the disconnect fix. Its text admission failure was verified against the finished implementation with the provider probe and fresh Vitest processes. All 27 AI and lifecycle dispatch tests passed serially, including three intermittent dispatch assertions from the parallel run.

Five separate failures were reproduced on the unchanged base `425cdae7` with a separate database and the same installed dependencies. They are the native image hash in openrouter.qa, an asymmetric test matcher passed as a prompt in customImages.db, the restored YouTube default in restore.db, and two purge.db fixture and cascade checks. No expected result was changed for these tests.
