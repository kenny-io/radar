// Attempts to make a crawl ask for more than 400 addresses in its loop, or more than 416 in all. Counts, per case:
// fetchUrl calls (a raw fetch that is not a redirect hop: every redirect in these sites goes to an address carrying
// "hop=" in its query, which no link or sitemap entry has), raw fetches including hops, and requests to other hosts.
//   node --import tsx .factory/bounded-crawl/qa/flood.mjs [filter] > evidence/flood.jsonl
import { load, serve, raw, html, xml, txt, count, b36, under2mb, timed, log, describeError, readSummary, reads, children, DOMAIN, O, lookups } from './lib.mjs';
const { crawlSite } = await load();
const pageOf = (paths, title = 'x') => html(under2mb(`<!doctype html><html><head><title>${title}</title></head><body>${paths.map(p => `<a href="${p}">x</a>`).join('')}</body></html>`));
const mapOf = paths => xml(under2mb(`<urlset>${paths.map(p => `<url><loc>${p}</loc></url>`).join('')}</urlset>`));
const dead20k = pageOf(count(20_000, i => `/h-${b36(i)}`)), map75k = mapOf(count(75_000, i => `/${b36(i)}`));
const THROWS = html(`<!doctype html><html><head><title>x</title></head><body><main>${'<span>'.repeat(12_000)}text</main></body></html>`);
/** Follows `hops` redirects on the same path, then gives `then`. */
const chain = (url, hops, then) => { const at = Number(url.searchParams.get('hop') || 0); return at < hops ? { redirect: `${url.pathname}?hop=${at + 1}`, status: [301, 302, 303, 307, 308][at % 5] } : then; };
const on = f => url => (url.host === DOMAIN || url.host === 'www.' + DOMAIN ? f(url, url.pathname) : url.host === 'other.example' ? html('<html><body>other<a href="/more">x</a></body></html>') : { fail: true });

const CASES = {
  'dead links: home 20,000 + sitemap 75,000, no robots.txt': on((u, p) => (u.origin !== O ? { fail: true } : p === '/' ? dead20k : p === '/sitemap.xml' ? map75k : undefined)),
  'dead links with robots.txt (allow all) and Crawl-delay 0.001': on((u, p) => (u.origin !== O ? { fail: true } : p === '/' ? dead20k : p === '/sitemap.xml' ? map75k : p === '/robots.txt' ? txt('User-agent: *\nCrawl-delay: 0.001\nDisallow: /nothing\n') : undefined)),
  'every address answers 200 but is not HTML': on((u, p) => (u.origin !== O ? { fail: true } : p === '/' ? dead20k : p === '/sitemap.xml' ? map75k : p === '/robots.txt' ? undefined : { type: 'application/pdf', body: '%PDF' })),
  'every address fails (network error)': on((u, p) => (u.origin !== O ? { fail: true } : p === '/' ? dead20k : p === '/sitemap.xml' ? map75k : p === '/robots.txt' ? undefined : { fail: true })),
  'every address redirects five times, then 404': on((u, p) => (u.origin !== O ? { fail: true } : p === '/' ? dead20k : p === '/sitemap.xml' ? map75k : p === '/robots.txt' ? undefined : chain(u, 5, undefined))),
  'every address redirects for ever (six redirects seen, then given up)': on((u, p) => (u.origin !== O ? { fail: true } : p === '/' ? dead20k : p === '/sitemap.xml' ? map75k : p === '/robots.txt' ? undefined : chain(u, 99, undefined))),
  'every address redirects off the site (other.example answers a page)': on((u, p) => (u.origin !== O ? { fail: true } : p === '/' ? dead20k : p === '/sitemap.xml' ? map75k : p === '/robots.txt' ? undefined : { redirect: `https://other.example${p}?hop=1` })),
  'every address redirects four times on the site and then off it': on((u, p) => (u.origin !== O ? { fail: true } : p === '/' ? dead20k : p === '/sitemap.xml' ? map75k : p === '/robots.txt' ? undefined : chain(u, 4, { redirect: `https://other.example${p}?hop=5` }))),
  'every address redirects to the home page (a page already read)': on((u, p) => (u.origin !== O ? { fail: true } : p === '/' ? dead20k : p === '/sitemap.xml' ? map75k : p === '/robots.txt' ? undefined : { redirect: '/?hop=1' })),
  'every address redirects to one same page (read once, then a duplicate)': on((u, p) => (u.origin !== O ? { fail: true } : p === '/' ? dead20k : p === '/sitemap.xml' ? map75k : p === '/robots.txt' ? undefined : p === '/same' ? pageOf(count(5000, i => `/s-${b36(i)}`)) : { redirect: '/same?hop=1' })),
  'every address is a page that cannot be read (cheerio throws)': on((u, p) => (u.origin !== O ? { fail: true } : p === '/' ? dead20k : p === '/sitemap.xml' ? map75k : p === '/robots.txt' ? undefined : THROWS)),
  '99 live pages of 20,000 dead links each': on((u, p) => (u.origin !== O ? { fail: true } : p === '/' ? pageOf(count(99, i => `/live-${i}`)) : /^\/live-\d+$/.test(p) ? pageOf(count(20_000, j => `/d${p.slice(6)}-${b36(j)}`), p) : undefined)),
  '98 live pages of 20,000 dead links each, with Crawl-delay 0.001': on((u, p) => (u.origin !== O ? { fail: true } : p === '/' ? pageOf(count(98, i => `/live-${i}`)) : p === '/robots.txt' ? txt('User-agent: *\nCrawl-delay: 0.001\n') : /^\/live-\d+$/.test(p) ? pageOf(count(20_000, j => `/d${p.slice(6)}-${b36(j)}`), p) : undefined)),
  'a mix: of each 8 addresses 1 page, 1 pdf, 1 failure, 1 off-site redirect, 1 redirect loop, 1 duplicate, 1 unreadable (first three only), 1 dead': on((u, p) => {
    if (u.origin !== O) return { fail: true }; if (p === '/') return dead20k; if (p === '/sitemap.xml') return map75k; if (p === '/robots.txt') return txt('User-agent: *\nDisallow: /h-3$\n');
    const n = parseInt(p.replace(/^\/(h-|n-)?/, ''), 36) || 0;
    return [pageOf(count(300, i => `/n-${b36(n * 300 + i)}`), p), { type: 'application/pdf', body: '%PDF' }, { fail: true }, { redirect: `https://other.example${p}?hop=1` }, chain(u, 99, undefined), { redirect: '/?hop=1' }, n < 16 ? THROWS : undefined, undefined][n % 8];
  }),
  'robots.txt forbids nearly everything: 1 allowed dead address per 100 found, home 15,000 + sitemap 60,000': (() => { const home = pageOf(count(15_000, i => (i % 100 === 7 ? `/ok-${b36(i)}` : `/no-${b36(i)}`))), sm = mapOf(count(60_000, i => (i % 100 === 7 ? `/ok2-${b36(i)}` : `/no2-${b36(i)}`))); return on((u, p) => (u.origin !== O ? { fail: true } : p === '/' ? home : p === '/sitemap.xml' ? sm : p === '/robots.txt' ? txt('User-agent: *\nDisallow: /no\n') : undefined)); })(),
  'robots.txt forbids nearly everything: 1 allowed dead address per 200 found (the cap on checks comes first)': (() => { const home = pageOf(count(15_000, i => (i % 200 === 7 ? `/ok-${b36(i)}` : `/no-${b36(i)}`))), sm = mapOf(count(60_000, i => (i % 200 === 7 ? `/ok2-${b36(i)}` : `/no2-${b36(i)}`))); return on((u, p) => (u.origin !== O ? { fail: true } : p === '/' ? home : p === '/sitemap.xml' ? sm : p === '/robots.txt' ? txt('User-agent: *\nDisallow: /no\n') : undefined)); })(),
  '98 live pages of 20,000 dead links each, no robots.txt': on((u, p) => (u.origin !== O ? { fail: true } : p === '/' ? pageOf(count(98, i => `/live-${i}`)) : /^\/live-\d+$/.test(p) ? pageOf(count(20_000, j => `/d${p.slice(6)}-${b36(j)}`), p) : undefined)),
  // A batch of requests shorter than four before the cap: the home page links to one live page and two dead ones (a batch
  // of three), and that page to 500 dead ones. The last batch must be cut to one, or the loop asks for 403.
  'a first batch of three, then dead links: the last batch is cut so the loop stops at exactly 400': on((u, p) => (u.origin !== O ? { fail: true } : p === '/' ? pageOf(['/a', '/b', '/c']) : p === '/a' ? pageOf(count(500, i => `/d-${i}`)) : undefined)),
  // The most: only http://site.example answers, and everything it serves comes after five redirects; the first two home
  // candidates redirect until given up; robots.txt names 14 sitemaps of 30 dead addresses each (a crawl stops fetching sitemaps once they have given 400 addresses).
  'the most: three home tries, robots.txt, twelve sitemaps, 400 addresses, every one through five redirects': url => {
    if (url.hostname !== DOMAIN && url.hostname !== 'www.' + DOMAIN) return { fail: true };
    if (url.origin !== 'http://site.example') return chain(url, 99, undefined);
    const p = url.pathname;
    if (p === '/') return chain(url, 5, pageOf(count(100, i => `/h-${i}`)));
    if (p === '/robots.txt') return chain(url, 5, txt(count(14, k => `Sitemap: http://site.example/m${k}.xml\n`).join('')));
    const m = /^\/m(\d+)\.xml$/.exec(p);
    return chain(url, 5, m ? mapOf(count(30, i => `/m${m[1]}-${i}`)) : undefined);
  },
};
const filter = process.argv[2];
for (const [name, site] of Object.entries(CASES)) {
  if (filter && !name.includes(filter)) continue;
  serve(site); reads.length = 0;
  const warnings = []; const warn = console.warn; console.warn = (...a) => { warnings.push(a.join(' ').slice(0, 140)); };
  const r = await timed(() => crawlSite(DOMAIN)); console.warn = warn;
  const calls = raw.filter(q => !new URL(q.url).searchParams.has('hop'));
  const before = calls.filter(q => { const p = new URL(q.url).pathname; return p === '/' || p === '/robots.txt' || p.endsWith('.xml'); }).length;
  const offSite = raw.filter(q => !new URL(q.url).hostname.endsWith(DOMAIN)).length;
  const row = { case: name, pages: r.value?.pages.length ?? describeError(r.error), fetchUrlCalls: calls.length, beforeTheLoop: before, inTheLoop: calls.length - before, rawFetches: raw.length, mostRawForOnePathInTheLoop: Math.max(0, ...Object.values(raw.filter(q => new URL(q.url).pathname !== '/').reduce((m, q) => { const k = new URL(q.url).pathname; m[k] = (m[k] || 0) + 1; return m; }, {}))), toOtherHosts: offSite, dnsLookups: lookups, robotsReads: readSummary().robotsReads, crawlMs: r.ms, warnings: warnings.length > 3 ? [`${warnings.length} warnings`, warnings[warnings.length - 1]] : warnings };
  row.ok = row.inTheLoop <= 400 && row.fetchUrlCalls <= 416 && row.rawFetches <= 416 * 6;
  log(row);
}
process.exit(0);
