// One measurement, in a process of its own (run.mjs starts it and stops it at its time limit).
//   node --import tsx .factory/bounded-crawl/probe/case.mjs '<json>'
// The site is a function behind a stubbed fetch (the QA library of the page reader's work); nothing reaches the network.
import { createRequire } from 'node:module';
import { load, serve, html, xml, monitor, timed, log, sleep, DOMAIN, O, asked, describeError } from '../../bounded-page-parse/qa/lib.mjs';
const c = JSON.parse(process.argv[2]);
const b36 = i => i.toString(36);
const kb = s => Math.round(Buffer.byteLength(s) / 1024);
const under2mb = s => { if (Buffer.byteLength(s) > 2 * 1024 * 1024) throw new Error(`over the 2 MB a fetch keeps: ${kb(s)} KB`); return s; };

/** robots.txt bodies. `rules` of one shape under "User-agent: *". None of them forbids anything the site links to. */
const RULES = {
  plain: i => `Disallow: /private-area-number-${i}/section/`,             // what the page reader's QA measured
  short: i => `Disallow: /z${b36(i)}`,                                      // as many rules as fit
  star: i => `Disallow: /*${b36(i)}-not-there`,                              // one wildcard: every rule walks the whole address
  dense: i => `Disallow: /${'*a'.repeat(1000)}${b36(i)}!`,                    // a rule of 2 KB that is all wildcards
  stars: i => `Disallow: /*a*a*a*a*a*a*a*a*a*a*a*a*a*a*a*a*${b36(i)}!`,      // many wildcards
};
const robotsTxt = (shape, n, extra = '') => under2mb(`User-agent: *\n${extra}${Array.from({ length: n }, (_, i) => RULES[shape](i) + '\n').join('')}`);
/** Addresses: short ones, or ones as long as a link may be (2,048 characters), made of the letter the wildcard rules look for. */
const PATHS = { short: i => `/${b36(i)}`, product: i => `/collections/summer-sale/products/item-${i}`, long: i => `/${'a'.repeat(2000)}${b36(i)}` };
const page = (paths) => `<!doctype html><html><head><title>x</title></head><body>${paths.map(p => `<a href="${p}">x</a>`).join('')}</body></html>`;
const sitemap = (paths) => `<urlset>${paths.map(p => `<url><loc>${p}</loc></url>`).join('')}</urlset>`;
const make = (shape, n) => Array.from({ length: n }, (_, i) => PATHS[shape](i));

if (c.kind === 'direct') {
  // The library alone, in this process: how long the parse takes and what one check costs.
  const robotsParser = createRequire(import.meta.url)('robots-parser');
  const text = c.raw === 'lines' ? under2mb('a:b\n'.repeat(c.rules)) : robotsTxt(c.shape, c.rules);
  let t = performance.now(); const robots = robotsParser(O + '/robots.txt', text); const parseMs = performance.now() - t;
  const urls = make(c.paths, c.checks).map(p => O + p);
  t = performance.now(); let allowed = 0; for (const u of urls) if (robots.isAllowed(u, 'RadarBot') !== false) allowed++;
  const ms = performance.now() - t;
  log({ ...c, robotsKb: kb(text), parseMs: Math.round(parseMs), checks: urls.length, allowed, checkMsEach: Math.round(ms / urls.length * 1000) / 1000, checksMs: Math.round(ms) });
} else {
  const { crawlSite } = await load();
  const site = { '/': html(under2mb(page(c.links ? make(c.linkPaths ?? 'short', c.links) : []))) };
  if (c.rules != null) site['/robots.txt'] = { type: 'text/plain', body: robotsTxt(c.shape, c.rules, c.delay ? `Crawl-delay: ${c.delay}\n` : '') };
  if (c.addresses) site['/sitemap.xml'] = xml(under2mb(sitemap(make(c.addressPaths ?? 'short', c.addresses))));
  // Live pages: each /live-N is a page that links to `deadPerPage` addresses that are not there.
  if (c.live) { site['/'] = html(page(Array.from({ length: c.live }, (_, i) => `/live-${i}`))); for (let i = 0; i < c.live; i++) site[`/live-${i}`] = html(under2mb(page(Array.from({ length: c.deadPerPage }, (_, j) => `/d${b36(i)}-${b36(j)}`)))); }
  serve(site);
  await sleep(50); const watch = monitor();
  // If the crawl is still going when run.mjs is about to stop this process, say how far it got.
  const early = setTimeout(() => { log({ ...c, unfinishedAfterMs: c.reportAt, ...watch.stop(), requests: asked.length }); process.exit(0); }, c.reportAt ?? 1e9);
  const r = await timed(() => crawlSite(DOMAIN)); clearTimeout(early); await sleep(20);
  log({ ...c, robotsKb: site['/robots.txt'] ? kb(site['/robots.txt'].body) : 0, crawlMs: r.ms, ...watch.stop(), requests: asked.length, pages: r.value?.pages.length ?? describeError(r.error) });
}
process.exit(0);
