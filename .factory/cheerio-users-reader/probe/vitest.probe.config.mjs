// Runs callers-after.probe.mjs alone, with the repository's alias. From the repository root:
//   npx vitest run --config .factory/cheerio-users-reader/probe/vitest.probe.config.mjs
import { defineConfig } from 'vitest/config';
import path from 'node:path';
export default defineConfig({ test: { include: ['.factory/cheerio-users-reader/probe/callers-after.probe.mjs'], testTimeout: 60_000, hookTimeout: 60_000 }, resolve: { alias: { '@': path.resolve(process.cwd(), 'src') } } });
