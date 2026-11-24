// Website crawler (02-system.md §3 "site"): robots.txt + sitemap, then up to ~100 same-domain HTML pages.
// Respects robots.txt for Radar's user agent. In dev-stub mode the fetcher is the synthesized dev site (no network).
// The site controls every page, sitemap and robots.txt fetched here, and none of them is parsed in this process: each
// is read in the child process of ./pageReader.ts, which has a time limit per document, a memory cap and a bound on
// what it answers. A document it cannot read is passed over as a failed fetch is, with two exceptions: the home page
// (no home page, no site) and the robots.txt when it is first read (rules that cannot be read are taken as forbidding
// the crawl). A crawl stops reading and returns what it has after MAX_UNREADABLE such documents, or when its documents
// have had CRAWL_READ_MS of the reader between them: so one crawl costs the reader at most that plus one document's
// limit, and the second try of a document that ended its first reader, which is not counted (a document that ends two
// is counted as one limit; three of those end the crawl, so at most 15 s more). That time is by the reader's own
// clock, which starts when a document has arrived there: by the clock on the wall a crawl's reads take longer by what
// it takes to send them (4.4 s more over 242 reads of the largest robots.txt text a crawl sends, 64.5 s in all).
// Every analysis in this process uses the same reader, one document at a time, so one may wait for another's share.
// Of a robots.txt the crawl uses the first MAX_ROBOTS_BYTES, in whole lines, and ignores the rest.
// The robots.txt is asked about addresses in the reader too, and only about those the crawl is about to fetch: found
// addresses wait unchecked in the order found, and ROBOTS_BATCH of them are checked when the crawl has fewer checked
// ones than its next batch of requests needs. A check is a read like any other: one that fails counts as an
// unreadable document and its addresses are not fetched. Two more bounds end a crawl with the pages it has: at most
// MAX_ROBOTS_CHECKS addresses are checked, and at most MAX_REQUESTS addresses are asked for after the home page,
// whatever became of them (only pages that are read count towards the hundred, so without it a site of dead links
// would be asked for every one). With the addresses before those (three tries for the home page, robots.txt, twelve
// sitemaps) a crawl asks for at most 416, each following at most five redirects: 2,496 requests at the very most.
import dns from 'node:dns/promises';
import net from 'node:net';
import { env } from '../../env';
import { devFetch } from './devsite';
import { assertPublicUrl, publicDispatcher } from '../../http/publicNetwork';
import { MAX_ROBOTS_DELAY_S, PageUnreadable, normUrl, readPage, readRobots, readSitemap, sameSite, type PageRead, type RobotsRead } from './pageReader';

export { ARTICLE_PATH, LISTING_PATH } from './pageReader';

export interface FetchResult { status: number; type: string; body: Buffer; url: string }
export interface CrawledPage { url: string; path: string; title: string; h1: string; description: string; text: string; links: string[]; kind: 'article' | 'page'; kindSure: boolean; html?: string }
export interface CrawlResult { origin: string; host: string; pages: CrawledPage[]; homeHtml: string; robotsBlocked: boolean }

export class CrawlError extends Error { constructor(public reason: 'unreachable' | 'blocked') { super(reason); } }
/** What the owner reads when the scan stops at the site. A site that answered and refused (401, 403, robots.txt) is told
 *  apart from one that did not answer: trying again does not help the first, and its owner can let Radar in. */
export const crawlFailCopy = (domain: string, reason: CrawlError['reason']) => reason === 'blocked'
  ? `${domain} is blocking Radar, so Radar can’t read it. If it’s your site, allow ${uaToken()} in your firewall and robots.txt, then try again.`
  : `Radar couldn’t reach ${domain}. The site may be down, or the address may be wrong.`;

const MAX_PAGES = 100;
const MAX_BYTES = 2 * 1024 * 1024;
/** How many documents (pages and sitemaps together) a crawl may find unreadable before it stops reading. */
const MAX_UNREADABLE = 3;
/** How much of the page reader's time one crawl's documents may take in all, by the reader's own clock. The heaviest
 *  ordinary site measured (a hundred 1.5 MB pages at 0.25 s each) takes 25 s. */
export const CRAWL_READ_MS = 60_000;
/** How many addresses a crawl asks the site for after the home page, robots.txt and the sitemaps, whatever became of
 *  them: four for each page of the hundred, so a site three quarters of whose addresses fail still gets them all. */
export const MAX_REQUESTS = 400;
/** How many addresses a crawl has checked against the site's robots.txt (50,000 is the most one sitemap file may list). */
export const MAX_ROBOTS_CHECKS = 50_000;
/** How many addresses are checked against robots.txt in one read: 3 ms of the reader for a robots.txt of 300 rules. */
const ROBOTS_BATCH = 200;
/** How much of a robots.txt a crawl uses: its first 500 KiB, which is the least a crawler must read by RFC 9309 and
 *  what Google reads. Rules after that are ignored, there as here; an ordinary robots.txt is a few kilobytes. The text
 *  is written out to the reader again with every batch of checks, and the whole 2 MB a fetch keeps cost this thread
 *  too much each time: 2 MB of control characters is 12 MB as JSON, up to 88 ms of this thread per batch. */
export const MAX_ROBOTS_BYTES = 500 * 1024;
export const uaToken = () => (env.crawlerUserAgent.split('/')[0] || 'RadarBot').trim();

function isPrivateIp(ip: string) {
  if (net.isIPv4(ip)) {
    const [a, b] = ip.split('.').map(Number);
    return a === 10 || a === 127 || a === 0 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127) || a >= 224;
  }
  const v = ip.toLowerCase();
  if (v.startsWith('::ffff:')) {
    const mapped = v.slice(7);
    if (net.isIPv4(mapped)) return isPrivateIp(mapped);
    const parts = mapped.split(':');
    if (parts.length === 2 && parts.every(x => /^[a-f0-9]{1,4}$/.test(x))) {
      const value = parseInt(parts[0], 16) * 65536 + parseInt(parts[1], 16);
      return isPrivateIp([value >>> 24, (value >>> 16) & 255, (value >>> 8) & 255, value & 255].join('.'));
    }
  }
  return v === '::1' || v === '::' || /^(fc|fd|fe[89ab]|ff)/.test(v);
}
async function hostAllowed(host: string) {
  const name = host.replace(/^\[|\]$/g, '');
  try {
    const addrs = net.isIP(name) ? [{ address: name }] : await dns.lookup(name, { all: true });
    return addrs.length > 0 && !addrs.some(a => isPrivateIp(a.address));
  } catch { return false; }
}

/** Fetch with Radar's UA, timeouts, size cap and SSRF guard. Dev stubs: synthesized site. */
export async function fetchUrl(url: string, accept = 'text/html,application/xhtml+xml'): Promise<FetchResult> {
  if (env.devStubs) return devFetch(url);
  let at = new URL(url);
  const signal = AbortSignal.timeout(12000);
  let r: Response;
  for (let hop = 0; ; hop++) {
    // Validate before every request. Native redirect-follow would contact a private target before we could reject it.
    assertPublicUrl(at);
    if (!(await hostAllowed(at.hostname))) throw new Error('blocked host');
    r = await fetch(at.href, { headers: { 'user-agent': env.crawlerUserAgent, accept, 'accept-language': 'en;q=0.9,*;q=0.5' }, redirect: 'manual', signal, dispatcher: publicDispatcher() } as RequestInit);
    if (![301, 302, 303, 307, 308].includes(r.status)) break;
    const location = r.headers.get('location');
    await r.body?.cancel();
    if (!location || hop >= 5) throw new Error('invalid redirect');
    at = new URL(location, at);
  }
  const reader = r.body?.getReader(); const chunks: Uint8Array[] = []; let size = 0;
  if (reader) { while (true) { const { done, value } = await reader.read(); if (done) break; size += value.length; if (size > MAX_BYTES) { try { await reader.cancel(); } catch { /* */ } break; } chunks.push(value); } }
  return { status: r.status, type: r.headers.get('content-type') || '', body: Buffer.concat(chunks), url: at.toString() };
}

/** The text of a fetched robots.txt that a crawl uses, and the only one it ever sends to the reader. A file within
 *  MAX_ROBOTS_BYTES is used as it is. Of a longer one, the lines that are whole within its first MAX_ROBOTS_BYTES: the
 *  line the cut falls in is dropped, so half a rule is never taken for a shorter rule, and with no line break in that
 *  much there is no text. A line ends at a line feed or a carriage return, as it does for the parser, and neither byte
 *  is part of any other character, so no character is cut in two. */
function robotsText(body: Buffer): string {
  if (body.length <= MAX_ROBOTS_BYTES) return body.toString('utf8');
  const lineBreak = (byte: number) => byte === 0x0a || byte === 0x0d;
  let end = MAX_ROBOTS_BYTES;
  if (!lineBreak(body[end])) while (end > 0 && !lineBreak(body[end - 1])) end--; // unless the cut is where a line ends
  return body.subarray(0, end).toString('utf8');
}

/** What a crawl's reading has come to so far: documents found unreadable, and reader time used of what it may use. */
interface Reading { unreadable: number; ms: number; mayUse: number }
const gaveUp = (reading: Reading) => reading.unreadable >= MAX_UNREADABLE || reading.ms >= reading.mayUse;
/** The reader says how long each document took (an unreadable one counts as its whole limit). */
const timed = (reading: Reading) => ({ spent: (ms: number) => { reading.ms += ms; } });
/** A read whose document turned out unreadable counts against the crawl and gives null. Any other failure is not the
 *  site's doing (the reader could not run) and is thrown on. */
async function readable<T>(read: Promise<T>, reading: Reading, what: string): Promise<T | null> {
  try { return await read; }
  catch (e) {
    if (!(e instanceof PageUnreadable)) throw e;
    reading.unreadable++;
    console.warn(`[crawl] ${what.replace(/[\u0000-\u001f\u007f]+/g, ' ').slice(0, 300)} could not be read (${e.reason})`); // the address is the site's own text
    return null;
  }
}

/** Title, text, same-site links and article-or-page for one page, read in the page reader. */
const extract = (html: string, url: string, origin: string, reading: Reading): Promise<PageRead> => readPage(html, url, origin, timed(reading));

async function parseSitemaps(urls: string[], host: string, reading: Reading, budget = 400): Promise<string[]> {
  const out: string[] = []; const seen = new Set<string>(); const queue = [...urls];
  while (queue.length && out.length < budget && seen.size < 12 && !gaveUp(reading)) {
    const sm = queue.shift()!; if (seen.has(sm)) continue; seen.add(sm);
    let xml: string;
    try { const r = await fetchUrl(sm, 'application/xml,text/xml'); if (r.status >= 400) continue; xml = r.body.toString('utf8'); } catch { continue; }
    const map = await readable(readSitemap(xml, sm, host, timed(reading)), reading, sm); if (!map) continue;
    for (const loc of map.sitemaps) queue.push(loc);
    for (const u of map.urls) out.push(u); // already the addresses to follow on this site
  }
  return out;
}

/** Crawl a domain. Throws CrawlError('unreachable'|'blocked'). `readMs` is for tests: reader time in place of CRAWL_READ_MS. */
export async function crawlSite(domain: string, onPage?: (n: number) => void, o: { readMs?: number } = {}): Promise<CrawlResult> {
  // Resolve the canonical origin (https first, then www., then http).
  let home: FetchResult | null = null; let origin = '';
  for (const cand of [`https://${domain}/`, `https://www.${domain}/`, `http://${domain}/`]) {
    try { const r = await fetchUrl(cand); if (r.status < 400 && /html/i.test(r.type)) { home = r; origin = new URL(r.url).origin; break; } if (r.status === 401 || r.status === 403) { home = r; origin = new URL(r.url).origin; } } catch { /* try next */ }
  }
  if (!home) throw new CrawlError('unreachable');
  const host = new URL(origin).hostname;
  const reading: Reading = { unreadable: 0, ms: 0, mayUse: o.readMs ?? CRAWL_READ_MS };
  // robots.txt: its text (the first MAX_ROBOTS_BYTES of it) is kept and never parsed here. The reader is asked about
  // the home page now, which also gives the sitemaps it names and its crawl delay, and about other addresses as the
  // crawl comes to them. With no robots.txt nothing is checked and the reader is not asked.
  const robotsUrl = origin + '/robots.txt', agent = uaToken();
  let robotsTxt: string | null = null; let sitemapUrls: string[] = []; let delay = 0;
  try {
    const r = await fetchUrl(robotsUrl, 'text/plain');
    if (r.status < 400) robotsTxt = robotsText(r.body);
  } catch { /* no robots */ }
  if (robotsTxt !== null) {
    let rules: RobotsRead;
    try { rules = await readRobots(robotsTxt, robotsUrl, agent, [origin + '/'], timed(reading)); }
    // Rules that cannot be read cannot be kept to, so the site is taken as closed to the crawl.
    catch (e) { if (!(e instanceof PageUnreadable)) throw e; console.warn(`[crawl] ${robotsUrl} could not be read (${e.reason}): taken as forbidding the crawl`); throw new CrawlError('blocked'); }
    if (rules.disallowed.length) throw new CrawlError('blocked');
    sitemapUrls = rules.sitemaps; delay = rules.delay;
  }
  if (home.status === 401 || home.status === 403) throw new CrawlError('blocked');
  if (!sitemapUrls.length) sitemapUrls = [origin + '/sitemap.xml'];
  // The home page is read before any other page or sitemap is: a home page that cannot be read is a site that cannot be analysed.
  const homeHtml = home.body.toString('utf8');
  let first: PageRead;
  try { first = await extract(homeHtml, home.url, origin, reading); }
  catch (e) { if (!(e instanceof PageUnreadable)) throw e; console.warn(`[crawl] ${home.url} (the home page) could not be read (${e.reason})`); throw new CrawlError('unreachable'); }
  const fromSitemap = await parseSitemaps(sitemapUrls, host, reading);

  const pages: CrawledPage[] = []; const seen = new Set<string>();
  const homeUrl = normUrl(home.url, origin) || origin + '/';
  seen.add(homeUrl);
  // The addresses to fetch, in the order found: `found` from `unchecked` on has not been put to robots.txt yet, and
  // `ready` is what has been and is allowed. `ready` followed by the rest of `found`, less what robots.txt forbids,
  // is at every moment the queue this crawl had when it checked each address as it found it.
  const found: string[] = []; let unchecked = 0, checked = 0; const ready: string[] = [];
  const push = (u: string) => { if (!seen.has(u)) { seen.add(u); found.push(u); } };
  /** The next `n` addresses to fetch, fewer when there are no more. Checks waiting addresses, ROBOTS_BATCH at a time,
   *  until it has that many; none once the crawl has stopped reading, which a check may itself bring about. */
  const next = async (n: number): Promise<string[]> => {
    while (ready.length < n && unchecked < found.length && !gaveUp(reading) && (robotsTxt === null || checked < MAX_ROBOTS_CHECKS)) {
      const some = found.slice(unchecked, unchecked + Math.min(ROBOTS_BATCH, MAX_ROBOTS_CHECKS - checked)); unchecked += some.length;
      if (robotsTxt === null) { for (const u of some) ready.push(u); continue; }
      checked += some.length;
      const rules = await readable(readRobots(robotsTxt, robotsUrl, agent, some, timed(reading)), reading, `${robotsUrl}, asked about ${some.length} address(es),`);
      if (!rules) continue; // which of them are allowed is not known: none is fetched
      const no = new Set(rules.disallowed);
      some.forEach((u, i) => { if (!no.has(i)) ready.push(u); });
    }
    return gaveUp(reading) ? [] : ready.splice(0, n);
  };
  pages.push({ url: homeUrl, path: new URL(homeUrl).pathname || '/', ...first, html: homeHtml });
  // Nav links from the homepage first (most important pages), then the sitemap, then discovered links.
  first.links.forEach(push); fromSitemap.forEach(push);
  onPage?.(pages.length);
  let asked = 0;
  while (pages.length < MAX_PAGES && !gaveUp(reading) && asked < MAX_REQUESTS) {
    const batch = await next(Math.min(delay ? 1 : 4, MAX_REQUESTS - asked)); if (!batch.length) break;
    asked += batch.length;
    const res = await Promise.all(batch.map(async u => { try { return { u, r: await fetchUrl(u) }; } catch { return { u, r: null }; } }));
    for (const { u, r } of res) {
      if (!r || r.status >= 400 || !/html/i.test(r.type) || pages.length >= MAX_PAGES || gaveUp(reading)) continue;
      const finalUrl = normUrl(r.url, origin) || u;
      try { if (!sameSite(new URL(finalUrl).hostname, host)) continue; } catch { continue; }
      if (pages.some(p => p.url === finalUrl)) continue;
      const html = r.body.toString('utf8');
      const e = await readable(extract(html, r.url, origin, reading), reading, r.url); if (!e) continue;
      pages.push({ url: finalUrl, path: new URL(finalUrl).pathname || '/', ...e });
      e.links.forEach(push);
    }
    onPage?.(pages.length);
    if (delay && !gaveUp(reading)) await new Promise(r => setTimeout(r, Math.min(delay, MAX_ROBOTS_DELAY_S) * 1000));
  }
  if (reading.ms >= reading.mayUse) console.warn(`[crawl] ${origin} has had its ${Math.round(reading.mayUse / 1000)} s of the page reader: stopped with ${pages.length} page(s) read`);
  // Either cap is what stopped the crawl when it could have read more pages and had more addresses to go to.
  else if (pages.length < MAX_PAGES && !gaveUp(reading) && (ready.length || unchecked < found.length)) {
    if (asked >= MAX_REQUESTS) console.warn(`[crawl] ${origin} has been asked for ${MAX_REQUESTS} addresses: stopped with ${pages.length} page(s) read`);
    else console.warn(`[crawl] ${origin} has had ${MAX_ROBOTS_CHECKS} addresses checked against its robots.txt: stopped with ${pages.length} page(s) read`);
  }
  return { origin, host, pages, homeHtml, robotsBlocked: false };
}
