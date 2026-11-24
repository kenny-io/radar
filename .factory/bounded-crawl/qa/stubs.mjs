// Dev-stub mode (RADAR_DEV_STUBS=1: the synthesized site, no network): the stub domains through crawlSite, everything
// they give, as one digest per domain. Run in this worktree and in the base checkout and compare the lines.
//   node --import tsx .factory/bounded-crawl/qa/stubs.mjs
import { createHash } from 'node:crypto';
const lib = await import('./lib.mjs'); // removes RADAR_DEV_STUBS
process.env.RADAR_DEV_STUBS = '1';
const { crawlSite, CrawlError } = await lib.load();
const sha = v => createHash('sha256').update(JSON.stringify(v)).digest('hex').slice(0, 16);
for (const domain of ['fieldnote.app', 'northbeam.test', 'acme-coffee.test', 'harbour-nologo.test', 'www.northbeam.test', 'quite-unreachable.test', 'bakery.example', 'x.io']) {
  lib.reads.length = 0; lib.raw.length = 0;
  const progress = []; let result; const warnings = []; const warn = console.warn; console.warn = (...a) => warnings.push(a.join(' '));
  try { result = await crawlSite(domain, n => progress.push(n)); } catch (e) { if (!(e instanceof CrawlError)) throw e; result = { crawlError: e.reason }; }
  console.warn = warn;
  lib.log({ domain, pages: result.pages?.length ?? result.crawlError, paths: result.pages?.map(p => p.path).slice(0, 40), result: sha(result), progress: sha(progress), warnings, networkFetches: lib.raw.length, robotsReads: lib.reads.filter(r => r.kind === 'robots').length });
}
process.exit(0);
