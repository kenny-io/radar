// T1 (engineer): the most a robots.txt can still cost through the batches of checks. The text goes to the reader
// again with every batch, so the dearest crawl is one that has the most batches of the dearest text to write out:
// a 2 MB robots.txt, most of it control characters (six bytes of JSON each), that forbids every address of a 2 MB
// sitemap, so the crawl checks addresses until the cap on checks or its reader time stops it.
//   node --import tsx .factory/bounded-crawl/probe/t1-most-checks.mjs > .factory/bounded-crawl/probe/evidence/t1-most-checks.jsonl
import { load, serve, html, xml, monitor, timed, log, sleep, DOMAIN, asked, describeError } from '../../bounded-page-parse/qa/lib.mjs';
const b36 = i => i.toString(36);
const fill = (lead, filler) => { const head = `User-agent: *\nDisallow: /x\n${lead}`; return head + filler.repeat(Math.floor((2 * 1024 * 1024 - Buffer.byteLength(head)) / Buffer.byteLength(filler))); };
const CASES = {
  // one line of control characters after the rules: nothing to parse, everything to write out
  'control characters': fill('# ', '\u0001'),
  // as many empty-valued lines as fit: the most the parser has to do (147 ms in robots-direct.jsonl)
  'half a million lines': fill('', 'a:b\n'),
  // ordinary text of the same size
  'plain rules': fill('', 'Disallow: /private-area-number-0/section/\n'),
};
const { crawlSite } = await load();
const warned = []; console.warn = (...a) => { warned.push(a.join(' ').slice(0, 160)); };
for (const [name, robots] of Object.entries(CASES)) {
  serve({ '/': html('<!doctype html><html><head><title>x</title></head><body></body></html>'), '/robots.txt': { type: 'text/plain', body: robots }, '/sitemap.xml': xml(`<urlset>${Array.from({ length: 75000 }, (_, i) => `<url><loc>/x${b36(i)}</loc></url>`).join('')}</urlset>`) });
  warned.length = 0;
  await sleep(50); const watch = monitor();
  const r = await timed(() => crawlSite(DOMAIN)); await sleep(20);
  log({ robots: name, robotsKb: Math.round(Buffer.byteLength(robots) / 1024), crawlMs: r.ms, ...watch.stop(), requests: asked.length, pages: r.value?.pages.length ?? describeError(r.error), warned: [...warned] });
}
process.exit(0);
