// Every caller over every page, each run in its own child process with a time limit (default 30 s).
//   node .factory/cheerio-users-reader/probe/run-callers.mjs <out.json> [limit seconds]      (from the repository root)
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
const [outFile, limitArg] = process.argv.slice(2); const limit = (+limitArg || 30) * 1000;
const callers = ['cover page', 'cover home share', 'cover sitemap', 'social page', 'link check'];
const cases = [['style elements', 100_000], ['images in a header', 60_000], ['header svg nested deep', 64_000], ['nested divs', 64_000], ['nested divs then images', 16_000], ['nested spans with text between', 100_000], ['links', 85_000],
  ['k open font elements, then n paragraphs (each paragraph rebuilds the k fonts)', 3_000], ['k open font elements, then n paragraphs (each paragraph rebuilds the k fonts)', 30_000],
  ['ordinary: blog index of n cards', 4_000], ['ordinary: shop home page of n products', 2_500]];
const rows = [];
for (const [name, n] of cases) for (const caller of callers) {
  const r = spawnSync(process.execPath, ['--import', 'tsx', '.factory/cheerio-users-reader/probe/caller-once.mjs', caller, name, String(n)], { encoding: 'utf8', timeout: limit, killSignal: 'SIGKILL', maxBuffer: 16 * 1024 * 1024 });
  const lines = r.stdout.trim().split('\n').filter(Boolean).map(l => { try { return JSON.parse(l); } catch { return {}; } });
  const head = lines.find(l => 'bytes' in l) || {}, done = lines.find(l => 'ms' in l);
  const ended = done ? (done.threw ? `threw after ${done.ms} ms: ${done.threw}` : `${done.ms} ms`) : r.error?.code === 'ETIMEDOUT' ? `stopped at the ${limit / 1000} s limit` : `process ended: ${r.signal || 'exit ' + r.status} ${String(r.stderr).split('\n').find(l => /FATAL|Error/.test(l)) || ''}`.trim();
  rows.push({ page: name, n, bytes: head.bytes, caller, ended, out: done?.out });
  console.log(`${name} n=${n} | ${caller} | ${ended}`);
}
fs.writeFileSync(outFile, JSON.stringify({ node: process.version, platform: process.platform + ' ' + process.arch, limitSeconds: limit / 1000, rows }, null, 1));
