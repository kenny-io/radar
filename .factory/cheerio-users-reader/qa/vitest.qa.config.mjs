// QA's route-level run for cheerio-users-reader (AC5). From the worktree root, with a migrated throwaway database:
//   DATABASE_URL=postgres://… STORAGE_DIR=<a path relative to the worktree, e.g. ../../../…/scratch/storage> npx vitest run --config .factory/cheerio-users-reader/qa/vitest.qa.config.mjs
// (STORAGE_DIR is joined to the working directory: an absolute path lands inside the checkout.)
// The page reader is the real one with its real five seconds. Only the network is replaced.
import { defineConfig } from 'vitest/config';
import path from 'node:path';
export default defineConfig({ test: { include: ['.factory/cheerio-users-reader/qa/*.qa.test.mjs'], testTimeout: 180_000, hookTimeout: 120_000, fileParallelism: false }, resolve: { alias: { '@': path.resolve(process.cwd(), 'src') } } });
