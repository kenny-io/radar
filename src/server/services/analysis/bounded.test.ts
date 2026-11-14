// What a site can cost a crawl through its robots.txt and through links that lead nowhere, and that an ordinary site
// is crawled as it was. The site is a function of the address behind a mocked fetch that lets the event loop turn as a
// real one does; the reader is the real one. What the crawl asks of a robots.txt is recorded on the way through, and
// the stalling cases but one give those reads a shorter limit than the reader's five seconds, so the file stays quick;
// each says which. Rules and addresses are the ones measured in .factory/bounded-crawl/probe/case.mjs.
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
const H = vi.hoisted(() => ({ lookup: vi.fn(), spawn: vi.fn(), start: (..._args: any[]): any => null, children: [] as any[],
  /** every read of a robots.txt the crawl asked for */ robots: [] as { url: string; agent: string; addresses: string[] }[], /** the path of every page it asked to have read */ pages: [] as string[],
  /** the limit of a robots read, in place of the reader's own */ limit: undefined as number | undefined, /** after this many robots reads the reader "cannot run" */ brokenAfter: null as number | null }));
vi.mock('node:child_process', async original => {
  const real = await original<typeof import('node:child_process')>();
  H.start = (command: string, args: string[], options: any) => { const child = real.spawn(command, args, options); H.children.push(child); return child; };
  H.spawn.mockImplementation(H.start);
  return { ...real, default: { ...real, spawn: H.spawn }, spawn: H.spawn };
});
vi.mock('node:dns/promises', () => ({ default: { lookup: H.lookup } }));
vi.mock('@/server/env', () => ({ env: { devStubs: false, crawlerUserAgent: 'RadarBot/1.0 (+https://radar.test/bot)' } }));
vi.mock('./pageReader', async original => {
  const real = await original<typeof import('./pageReader')>();
  return { ...real,
    readRobots: (text: string, url: string, agent: string, addresses: string[], o?: import('./pageReader').ReadOptions) => {
      H.robots.push({ url, agent, addresses });
      if (H.brokenAfter !== null && H.robots.length > H.brokenAfter) return Promise.reject(new Error('The page reader could not run: spawn EAGAIN'));
      return real.readRobots(text, url, agent, addresses, H.limit === undefined ? o : { ...o, timeoutMs: H.limit });
    },
    readPage: (html: string, url: string, origin: string, o?: import('./pageReader').ReadOptions) => { H.pages.push(new URL(url).pathname); return real.readPage(html, url, origin, o); } };
});
import fs from 'node:fs';
import path from 'node:path';
import robotsParser from 'robots-parser';
import { MAX_REQUESTS, MAX_ROBOTS_CHECKS, crawlSite, CrawlError } from './crawl';
import { PAGE_READ_MS, PageUnreadable, READER_CODE, readSitemap } from './pageReader';

const DOMAIN = 'site.example', O = 'https://site.example', ROBOTS = O + '/robots.txt';
/** How late this process's 10 ms timer may be before a test here fails: a tripwire with room for a crowded machine (see
 *  pageReader.test.ts). The 100 ms of the acceptance criteria is held by the probes under .factory/bounded-crawl. */
const LATE_MS = 500;
/** Every fetch a crawl can make before its loop: three tries for the home page, robots.txt, twelve sitemaps. */
const BEFORE_THE_LOOP = 16;
type Served = { type?: string; body: string; status?: number };
const b36 = (i: number) => i.toString(36);
const under2mb = (s: string) => { if (Buffer.byteLength(s) > 2 * 1024 * 1024) throw new Error(`over the 2 MB a fetch keeps: ${Buffer.byteLength(s)} bytes`); return s; };
const page = (links: string[], title = 'x'): Served => ({ type: 'text/html; charset=utf-8', body: under2mb(`<!doctype html><html><head><title>${title}</title></head><body><h1>${title}</h1>${links.map(l => `<a href="${l}">x</a>`).join('')}</body></html>`) });
const sitemap = (locs: string[]): Served => ({ type: 'application/xml', body: under2mb(`<urlset>${locs.map(l => `<url><loc>${l}</loc></url>`).join('')}</urlset>`) });
const text = (body: string): Served => ({ type: 'text/plain', body: under2mb(body) });
const count = <T>(n: number, f: (i: number) => T) => Array.from({ length: n }, (_, i) => f(i));
/** Rules under "User-agent: *". None of the plain or the dense ones forbids an address used here: dense ones end in a character no address has. */
const RULES = { plain: (i: number) => `Disallow: /private-area-number-${i}/section/`, dense: (i: number) => `Disallow: /${'*a'.repeat(1000)}${b36(i)}!` };
const robotsTxt = (shape: keyof typeof RULES, n: number, extra = '') => text(`User-agent: *\n${extra}${count(n, i => RULES[shape](i) + '\n').join('')}`);
/** Addresses as long as a link may be, made of the letter the dense rules look for: one check of one against 2 MB of dense rules takes 8.7 s. */
const long = (i: number) => `/${'a'.repeat(2000)}${b36(i)}`;
// A page cheerio throws on: too deep for its text to be collected.
const THROWS: Served = { type: 'text/html', body: `<!doctype html><html><head><title>x</title></head><body><main>${'<span>'.repeat(12_000)}text</main></body></html>` };

/** The site: what is at a path (on DOMAIN unless a test looks at the host), 'fail' for a request that fails, nothing for a 404. */
let site: (pathname: string, url: URL) => Served | 'fail' | undefined = () => undefined;
const table = (files: Record<string, Served>) => (pathname: string) => files[pathname];
/** Every request in order: the path on https://site.example, the whole address anywhere else. */
let asked: string[] = [];
let inFlight = 0, mostInFlight = 0;
const fetchMock = vi.fn(async (href: string) => {
  const url = new URL(href); asked.push(url.origin === O ? url.pathname : href); mostInFlight = Math.max(mostInFlight, ++inFlight);
  try {
    await new Promise(resolve => setImmediate(resolve)); // a real fetch lets the event loop turn
    const file = url.hostname.endsWith(DOMAIN) ? site(url.pathname, url) : 'fail';
    if (file === 'fail') throw new TypeError('fetch failed');
    return file ? new Response(file.body, { status: file.status ?? 200, headers: { 'content-type': file.type ?? 'text/html' } }) : new Response('<html><body>Not found</body></html>', { status: 404, headers: { 'content-type': 'text/html' } });
  } finally { inFlight--; }
});
/** The requests of the crawl's loop: all but the home page, robots.txt and the sitemaps (no page address ends in .xml). */
const loop = () => asked.filter(p => p !== '/' && p !== '/robots.txt' && !p.endsWith('.xml'));
/** How many addresses the crawl had checked against robots.txt, the home page's own check aside. */
const checked = () => H.robots.slice(1).reduce((n, read) => n + read.addresses.length, 0);
let warn: ReturnType<typeof vi.spyOn>;
const warnings = () => warn.mock.calls.map(call => call.join(' '));
beforeEach(() => {
  vi.stubGlobal('fetch', fetchMock); fetchMock.mockClear(); H.lookup.mockReset(); H.lookup.mockResolvedValue([{ address: '93.184.216.34' }]);
  H.spawn.mockReset(); H.spawn.mockImplementation(H.start);
  asked = []; inFlight = 0; mostInFlight = 0; site = () => undefined; H.robots.length = 0; H.pages.length = 0; H.limit = undefined; H.brokenAfter = null;
  warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
  return () => { warn.mockRestore(); vi.unstubAllGlobals(); };
});
const running = (pid: number) => { try { process.kill(pid, 0); return true; } catch { return false; } };
/** Stops the reader, as thirty idle seconds would, so the next read has to start one. */
async function stopReader() {
  await readSitemap('<urlset/>', O + '/sitemap.xml', DOMAIN, { idleMs: 1 });
  const pid = H.children[H.children.length - 1].pid as number;
  for (const end = Date.now() + 3000; Date.now() < end && running(pid);) await new Promise(r => setTimeout(r, 20));
  expect(running(pid)).toBe(false);
}
afterAll(stopReader);

/** Runs a crawl. `ms`: how long it took to settle. `late`: the longest a 10 ms timer in this process was kept waiting meanwhile. */
async function watched(o: { readMs?: number } = {}, domain = DOMAIN) {
  let late = 0, last = performance.now();
  const tick = setInterval(() => { const now = performance.now(); late = Math.max(late, now - last - 10); last = now; }, 10);
  await new Promise(r => setTimeout(r, 30));
  const progress: number[] = []; const began = performance.now(); let value: Awaited<ReturnType<typeof crawlSite>> | undefined, error: any;
  try { value = await crawlSite(domain, n => progress.push(n), o); } catch (e) { error = e; }
  const ms = performance.now() - began;
  await new Promise(r => setTimeout(r, 15)); clearInterval(tick);
  return { value, error, ms, late, progress, paths: value?.pages.map(p => p.path) ?? [] };
}
const UNREADABLE = (n: number) => `[crawl] ${ROBOTS}, asked about ${n} address(es), could not be read (timed_out)`;
const ASKED_ENOUGH = (pages: number, origin = O) => `[crawl] ${origin} has been asked for ${MAX_REQUESTS} addresses: stopped with ${pages} page(s) read`;

describe('a robots.txt made to be expensive cannot hold this process or the crawl (AC2)', () => {
  it('2 MB of a thousand wildcard rules, a home page of 240 long links and a sitemap of 950 long addresses, with the reader’s own five seconds: three checks fail at 5 s each, nothing is fetched, the crawl settles within 25 s with the home page, and the 10 ms timer is never 500 ms late', async () => {
    const files: Record<string, Served> = { '/': page(count(240, long), 'Home'), '/robots.txt': robotsTxt('dense', 1000), '/sitemap.xml': sitemap(count(950, i => long(1000 + i))) };
    expect(Buffer.byteLength(files['/robots.txt'].body)).toBeGreaterThan(1.9 * 1024 * 1024);
    site = table(files);
    const crawl = await watched();
    expect(crawl.error).toBeUndefined(); expect(crawl.paths).toEqual(['/']); expect(crawl.value!.pages[0].title).toBe('Home');
    // The home page's own check is answered (its path is one character); then 200 at a time, of 1,190 found, until the third failure.
    expect(H.robots.map(r => r.addresses.length)).toEqual([1, 200, 200, 200]);
    expect(asked).toEqual(['/', '/robots.txt', '/sitemap.xml']);
    expect(warnings()).toEqual([UNREADABLE(200), UNREADABLE(200), UNREADABLE(200)]);
    expect(crawl.ms).toBeGreaterThanOrEqual(3 * PAGE_READ_MS - 100); expect(crawl.ms).toBeLessThan(25_000);
    expect(crawl.late).toBeLessThan(LATE_MS);
  }, 40_000);
  it('14 KB of seven such rules and a home page of 240 long links, with half a second for a robots read: both checks fail (200 addresses need 12 s, 40 need 2.5 s), within three such limits and a second, and the timer is never 500 ms late', async () => {
    const files: Record<string, Served> = { '/': page(count(240, long), 'Home'), '/robots.txt': robotsTxt('dense', 7) };
    expect(Buffer.byteLength(files['/robots.txt'].body)).toBeLessThan(15 * 1024);
    site = table(files); H.limit = 500;
    const crawl = await watched();
    expect(crawl.paths).toEqual(['/']);
    expect(H.robots.map(r => r.addresses.length)).toEqual([1, 200, 40]);
    expect(asked).toEqual(['/', '/robots.txt', '/sitemap.xml']); // the sitemap is not there
    expect(warnings()).toEqual([UNREADABLE(200), UNREADABLE(40)]);
    expect(crawl.ms).toBeGreaterThanOrEqual(2 * H.limit - 50); expect(crawl.ms).toBeLessThan(3 * H.limit + 1000);
    expect(crawl.late).toBeLessThan(LATE_MS);
  }, 20_000);
  it.each([
    ['438 KB of 10,000 plain rules and a sitemap of 75,000 addresses', () => ({ '/': page([], 'Home'), '/robots.txt': robotsTxt('plain', 10_000), '/sitemap.xml': sitemap(count(75_000, i => `/${b36(i)}`)) })],
    ['2 MB of 45,000 plain rules and a home page of 20,000 links', () => ({ '/': page(count(20_000, i => `/${b36(i)}`), 'Home'), '/robots.txt': robotsTxt('plain', 45_000) })],
  ] as [string, () => Record<string, Served>][])('%s, with the reader’s own five seconds: 400 addresses are checked in two reads, none fails, the crawl settles within 25 s, and the timer is never 500 ms late', async (_name, make) => {
    site = table(make());
    const crawl = await watched();
    expect(crawl.paths).toEqual(['/']);
    expect(H.robots.map(r => r.addresses.length)).toEqual([1, 200, 200]);
    expect(loop()).toHaveLength(MAX_REQUESTS); expect(loop().slice(0, 5)).toEqual(['/0', '/1', '/2', '/3', '/4']); // none of them is there
    expect(warnings()).toEqual([ASKED_ENOUGH(1)]); // no read failed
    expect(crawl.ms).toBeLessThan(25_000); expect(crawl.late).toBeLessThan(LATE_MS);
  }, 40_000);
});

describe('a site of links that lead nowhere is asked for 400 addresses and no more (AC3)', () => {
  const DEAD: Record<string, Served> = { '/': page(count(20_000, i => `/h-${b36(i)}`), 'Home'), '/sitemap.xml': sitemap(count(75_000, i => `/${b36(i)}`)) };
  it('a home page of 20,000 dead links and a sitemap of 75,000 dead addresses, no robots.txt: 400 requests in the loop, 403 in all, and the home page is what the crawl has', async () => {
    site = table(DEAD);
    const crawl = await watched();
    expect(crawl.paths).toEqual(['/']);
    expect(loop()).toEqual(count(MAX_REQUESTS, i => `/h-${b36(i)}`)); // the first 400 found, in order
    expect(asked).toHaveLength(3 + MAX_REQUESTS); expect(asked.length).toBeLessThanOrEqual(BEFORE_THE_LOOP + MAX_REQUESTS);
    expect(mostInFlight).toBe(4); expect(crawl.progress).toHaveLength(1 + MAX_REQUESTS / 4);
    expect(H.robots).toEqual([]); expect(warnings()).toEqual([ASKED_ENOUGH(1)]);
    expect(crawl.late).toBeLessThan(LATE_MS);
  }, 30_000);
  it('the same site with a crawl delay (a thousandth of a second, so the test does not wait): 400 requests, one at a time', async () => {
    site = table({ ...DEAD, '/robots.txt': text('User-agent: *\nCrawl-delay: 0.001\n') });
    const waits: number[] = []; const setTimeoutSpy = vi.spyOn(globalThis, 'setTimeout');
    let crawl: Awaited<ReturnType<typeof watched>>;
    try { crawl = await watched(); for (const call of setTimeoutSpy.mock.calls) if (call[1] === 1) waits.push(call[1]); } finally { setTimeoutSpy.mockRestore(); }
    expect(crawl.paths).toEqual(['/']);
    expect(loop()).toEqual(count(MAX_REQUESTS, i => `/h-${b36(i)}`));
    expect(asked).toHaveLength(3 + MAX_REQUESTS);
    expect(mostInFlight).toBe(1); expect(crawl.progress).toHaveLength(1 + MAX_REQUESTS);
    expect(waits.length).toBeGreaterThanOrEqual(MAX_REQUESTS); // a wait of 0.001 s after each of them
    expect(H.robots.map(r => r.addresses.length)).toEqual([1, 200, 200]); expect(warnings()).toEqual([ASKED_ENOUGH(1)]);
  }, 30_000);
  it('98 pages that are there, each linking to 20,000 addresses that are not: the 98 are read, then 302 dead addresses are asked for, 403 requests in all', async () => {
    const live = count(98, i => `/live-${i}`);
    site = pathname => (pathname === '/' ? page(live, 'Home') : /^\/live-\d+$/.test(pathname) ? page(count(20_000, j => `/d${pathname.slice(6)}-${b36(j)}`), pathname) : undefined);
    const crawl = await watched();
    expect(crawl.paths).toEqual(['/', ...live]);
    expect(loop()).toEqual([...live, ...count(MAX_REQUESTS - 98, j => `/d0-${b36(j)}`)]);
    expect(asked).toHaveLength(3 + MAX_REQUESTS);
    expect(warnings()).toEqual([ASKED_ENOUGH(99)]);
    expect(crawl.late).toBeLessThan(LATE_MS);
  }, 120_000);
  it('the most a crawl asks for is 416: three tries for the home page, robots.txt, twelve sitemaps, 400 addresses', async () => {
    // Only http://site.example answers. Its robots.txt names fourteen sitemaps of 30 dead addresses each.
    const H_O = 'http://site.example';
    site = (pathname, url) => {
      if (url.origin !== H_O) return 'fail';
      if (pathname === '/') return page(count(100, i => `/h-${i}`), 'Home');
      if (pathname === '/robots.txt') return text(count(14, k => `Sitemap: ${H_O}/m${k}.xml\n`).join(''));
      const map = /^\/m(\d+)\.xml$/.exec(pathname);
      return map ? sitemap(count(30, i => `/m${map[1]}-${i}`)) : undefined;
    };
    const crawl = await watched();
    expect(crawl.value!.origin).toBe(H_O); expect(crawl.paths).toEqual(['/']);
    expect(asked.slice(0, BEFORE_THE_LOOP)).toEqual(['/', 'https://www.site.example/', `${H_O}/`, `${H_O}/robots.txt`, ...count(12, k => `${H_O}/m${k}.xml`)]);
    expect(asked).toHaveLength(416); expect(BEFORE_THE_LOOP + MAX_REQUESTS).toBe(416);
    expect(asked[415]).toBe(`${H_O}/m9-29`); // 100 from the home page, then 300 of the sitemaps' 360
    expect(warnings()).toEqual([ASKED_ENOUGH(1, H_O)]);
  }, 30_000);
  it('a site three quarters of whose addresses fail still gets its hundred pages, and is not told it was cut short', async () => {
    const links = count(396, i => `/q-${i}`);
    site = pathname => (pathname === '/' ? page(links, 'Home') : /^\/q-\d+$/.test(pathname) && Number(pathname.slice(3)) % 4 === 3 ? page([], pathname) : undefined);
    const crawl = await watched();
    expect(crawl.paths).toEqual(['/', ...links.filter((_, i) => i % 4 === 3)]); expect(crawl.paths).toHaveLength(100);
    expect(loop()).toEqual(links); expect(MAX_REQUESTS).toBe(400);
    expect(warn).not.toHaveBeenCalled();
  }, 30_000);
  it('a crawl that asks for exactly 400 addresses and has no more to ask for is not told it was cut short either', async () => {
    const links = count(MAX_REQUESTS, i => `/q-${i}`);
    site = table({ '/': page(links, 'Home') });
    const crawl = await watched();
    expect(crawl.paths).toEqual(['/']); expect(loop()).toEqual(links); expect(warn).not.toHaveBeenCalled();
  }, 30_000);
});

// The crawl as it was before: every address checked against robots.txt when it is found, by robots-parser in this
// process, and the queue taken a batch at a time. Written here from the site's own description, so it knows nothing of
// how the crawl checks addresses now.
interface Described { robots: string; home: string[]; sitemap: string[]; batch: number; /** the links of the page at a path, or why there is no page */ at: (pathname: string) => string[] | 'gone' | 'not html' | 'fails' }
function asBefore(d: Described) {
  const rules = robotsParser(ROBOTS, d.robots), allowed = (u: string) => rules.isAllowed(u, 'RadarBot') !== false;
  const seen = new Set<string>([O + '/']), queue: string[] = [];
  const push = (pathname: string) => { const u = O + pathname; if (!seen.has(u) && allowed(u)) { seen.add(u); queue.push(u); } };
  d.home.forEach(push); d.sitemap.forEach(push);
  const requests: string[] = [], pages = ['/'];
  while (queue.length && pages.length < 100) {
    const batch = queue.splice(0, d.batch).map(u => u.slice(O.length)); requests.push(...batch);
    for (const pathname of batch) { const links = d.at(pathname); if (Array.isArray(links) && pages.length < 100) { pages.push(pathname); links.forEach(push); } }
  }
  return { requests, pages, everAllowed: seen.size - 1 };
}
const serving = (d: Described) => (pathname: string): Served | 'fail' | undefined => {
  if (pathname === '/') return page(d.home, 'Home');
  if (pathname === '/robots.txt') return text(d.robots);
  if (pathname === '/sitemap.xml') return sitemap(d.sitemap);
  const links = d.at(pathname);
  return links === 'fails' ? 'fail' : links === 'gone' ? undefined : links === 'not html' ? { type: 'application/pdf', body: '%PDF' } : page(links, pathname);
};

describe('an ordinary site is asked for the same addresses in the same order as when every address was checked as it was found (AC4)', () => {
  it('a shop: 300 rules, four of which forbid addresses it links to, a home page of 4,000 links, a sitemap of 25,000 addresses, and half of what it links to is there', async () => {
    const item = (i: number) => `/collections/c${i % 40}/products/item-${i}`;
    const shop: Described = {
      robots: `User-agent: *\n${count(296, i => RULES.plain(i) + '\n').join('')}Disallow: /cart\nDisallow: /*/reviews$\nDisallow: /account\nAllow: /account/help\n\nSitemap: ${O}/sitemap.xml\n`,
      home: count(4_000, i => (i % 9 === 4 ? `/cart/add/${i}` : i % 11 === 5 ? `${item(i)}/reviews` : i % 13 === 6 ? `/account/orders/${i}` : i % 17 === 7 ? `/account/help/${i}` : item(i))),
      sitemap: count(25_000, i => `/collections/summer-sale/products/item-${i}`),
      batch: 4,
      // Every second product is there and links on; of the rest some are gone, some are not pages, some fail.
      at: pathname => { const n = Number(/item-(\d+)$/.exec(pathname)?.[1] ?? NaN); return Number.isNaN(n) ? 'gone' : n % 2 === 0 ? [item(n + 10_000), `${item(n)}/reviews`, `/cart/add/${n}`, item(n + 1), '/'] : n % 10 === 3 ? 'not html' : n % 10 === 7 ? 'fails' : 'gone'; },
    };
    expect(shop.robots.match(/^(Dis)?allow:/gim)).toHaveLength(300);
    const before = asBefore(shop);
    // The site is what the test means it to be: a hundred pages, well short of 400 requests, and forbidden addresses among the first it links to.
    expect(before.pages).toHaveLength(100); expect(before.requests.length).toBeGreaterThan(200); expect(before.requests.length).toBeLessThan(300);
    expect(before.requests).not.toContain('/cart/add/4'); expect(before.requests).not.toContain(`${item(5)}/reviews`); expect(before.requests).not.toContain('/account/orders/6'); expect(before.requests).toContain('/account/help/7');
    site = serving(shop);
    const crawl = await watched();
    expect(loop()).toEqual(before.requests);
    expect(crawl.paths).toEqual(before.pages);
    expect(asked.slice(0, 3)).toEqual(['/', '/robots.txt', '/sitemap.xml']); expect(asked).toHaveLength(3 + before.requests.length);
    expect(warn).not.toHaveBeenCalled(); expect(crawl.late).toBeLessThan(LATE_MS);
    // And it was cheap: of some 28,000 addresses found, only the first few hundred were checked.
    expect(before.everAllowed).toBeGreaterThan(25_000); expect(checked()).toBeLessThanOrEqual(400);
  }, 60_000);
  it('a small site with a crawl delay, whose pages link on to pages found nowhere else: one at a time, through the home page’s links, the sitemap’s and the pages’ own', async () => {
    const small: Described = {
      robots: 'User-agent: *\nCrawl-delay: 0.001\nDisallow: /cart\nDisallow: /*/reviews$\nDisallow: /p/3$\n',
      home: ['/p/1', '/cart', '/p/2', '/p/3', '/p/2/reviews', '/p/4', '/missing', '/p/5'],
      sitemap: ['/p/40', '/p/2', '/cart/view', '/p/41', '/p/3/more', '/file'],
      batch: 1,
      at: pathname => { const n = Number(/^\/p\/(\d+)$/.exec(pathname)?.[1] ?? NaN); return pathname === '/p/3/more' ? ['/p/90'] : Number.isNaN(n) || n > 120 ? 'gone' : n % 7 === 0 ? 'not html' : [`/p/${2 * n + 1}`, `/p/${n}/reviews`, `/cart/${n}`, `/p/${2 * n + 2}`, '/p/1']; },
    };
    const before = asBefore(small);
    expect(before.pages.length).toBeGreaterThan(40); expect(before.pages.length).toBeLessThan(100); expect(before.requests.length).toBeLessThan(MAX_REQUESTS); // the whole site is crawled
    expect(before.requests.slice(0, 9)).toEqual(['/p/1', '/p/2', '/p/4', '/missing', '/p/5', '/p/40', '/p/41', '/p/3/more', '/file']);
    site = serving(small);
    const crawl = await watched();
    expect(loop()).toEqual(before.requests); expect(crawl.paths).toEqual(before.pages);
    expect(mostInFlight).toBe(1); expect(warn).not.toHaveBeenCalled();
  }, 60_000);
  it('an address on the site’s other host is not robots.txt’s to forbid, as before; the same path on its own host is', async () => {
    site = (pathname, url) => (pathname === '/robots.txt' ? (url.origin === O ? text('User-agent: *\nDisallow: /x\n') : undefined)
      : pathname === '/' ? page(['https://www.site.example/x', '/x', '/y'], 'Home') : pathname === '/x' || pathname === '/y' ? page([], url.host + pathname) : undefined);
    const crawl = await watched();
    expect(asked).toEqual(['/', '/robots.txt', '/sitemap.xml', 'https://www.site.example/x', '/y']);
    expect(crawl.value!.pages.map(p => p.url)).toEqual([`${O}/`, 'https://www.site.example/x', `${O}/y`]);
  });
});

describe('what becomes of a crawl whose robots.txt cannot be asked (AC5)', () => {
  it('robots.txt cannot be read when the crawl begins (2 MB of half a million lines, given 20 ms): CrawlError(blocked), and the home page is never read', async () => {
    site = table({ '/': page(['/a'], 'Home'), '/robots.txt': text('a:b\n'.repeat(520_000)), '/a': page([], 'A') }); H.limit = 20;
    const crawl = await watched();
    expect(crawl.error).toBeInstanceOf(CrawlError); expect(crawl.error.reason).toBe('blocked');
    expect(H.robots).toEqual([{ url: ROBOTS, agent: 'RadarBot', addresses: [`${O}/`] }]); expect(H.pages).toEqual([]);
    expect(asked).toEqual(['/', '/robots.txt']);
    expect(warnings()).toEqual([`[crawl] ${ROBOTS} could not be read (timed_out): taken as forbidding the crawl`]);
    // With the reader's own limit the same file is read, and the site is crawled.
    H.limit = undefined; asked = [];
    expect((await watched()).paths).toEqual(['/', '/a']);
  }, 20_000);
  it.each([['for everyone', 'User-agent: *\nDisallow: /\n', true], ['for Radar’s crawler by name', 'User-agent: *\nAllow: /\n\nUser-agent: RadarBot\nDisallow: /\n', true], ['for another crawler', 'User-agent: OtherBot\nDisallow: /\n', false]] as const)('a robots.txt that closes the site %s', async (_name, body, closed) => {
    site = table({ '/': page(['/a'], 'Home'), '/robots.txt': text(body), '/a': page([], 'A') });
    const crawl = await watched();
    if (closed) { expect(crawl.error).toBeInstanceOf(CrawlError); expect(crawl.error.reason).toBe('blocked'); expect(H.pages).toEqual([]); expect(asked).toEqual(['/', '/robots.txt']); }
    else expect(crawl.paths).toEqual(['/', '/a']);
    expect(warn).not.toHaveBeenCalled();
  });

  // Seven wildcard rules that take 12 s over 200 long addresses and no time over short ones, and one plain rule.
  // The home page links to 200 short addresses, six of them allowed pages; the sitemap goes on with 200 long ones, then
  // 200 short ones, and so on: so every second check of 200 fails at its limit (half a second here) and the others are answered.
  const group = (g: number) => [...count(6, i => `/ok-${g * 6 + i}`), ...count(194, i => `/no-${g}-${i}`)];
  const striped = (pages: Record<string, Served> = {}) => {
    const files: Record<string, Served> = { '/': page(group(0), 'Home'), '/robots.txt': text(`User-agent: *\nDisallow: /no-\n${count(7, i => RULES.dense(i) + '\n').join('')}`),
      '/sitemap.xml': sitemap([...count(200, long), ...group(1), ...count(200, i => long(1000 + i)), ...group(2), ...count(200, i => long(2000 + i)), ...group(3)]) };
    return (pathname: string) => files[pathname] ?? pages[pathname] ?? (/^\/ok-\d+$/.test(pathname) ? page([], pathname) : undefined);
  };
  it('a batch whose check fails is not fetched and counts as one unreadable document; the batches around it are checked and fetched; the third failure ends the crawl with the pages it has', async () => {
    site = striped(); H.limit = 500;
    const crawl = await watched();
    expect(crawl.error).toBeUndefined();
    expect(crawl.paths).toEqual(['/', ...count(16, i => `/ok-${i}`)]);
    expect(H.robots.map(r => r.addresses.length)).toEqual([1, 200, 200, 200, 200, 200, 200]);
    // No long address and nothing a rule forbids. And nothing after the third failure: /ok-16 and /ok-17 had been
    // checked and were allowed, and are not fetched by a crawl that has stopped reading.
    expect(asked).toEqual(['/', '/robots.txt', '/sitemap.xml', ...count(16, i => `/ok-${i}`)]);
    expect(warnings()).toEqual([UNREADABLE(200), UNREADABLE(200), UNREADABLE(200)]);
    expect(crawl.progress).toEqual([1, 5, 9, 13, 17]);
    expect(crawl.ms).toBeGreaterThanOrEqual(3 * H.limit - 50); expect(crawl.ms).toBeLessThan(3 * H.limit + 2000); expect(crawl.late).toBeLessThan(LATE_MS);
  }, 30_000);
  it('it is counted with the crawl’s other unreadable documents: two such batches and one page cheerio throws on end the crawl', async () => {
    site = striped({ '/ok-8': THROWS }); H.limit = 500;
    const crawl = await watched();
    // One failed batch, then /ok-8, then the next failed batch: the third, in whatever order they come.
    expect(crawl.paths).toEqual(['/', ...count(12, i => `/ok-${i}`).filter(p => p !== '/ok-8')]);
    expect(H.robots.map(r => r.addresses.length)).toEqual([1, 200, 200, 200, 200]);
    expect(asked).toEqual(['/', '/robots.txt', '/sitemap.xml', ...count(12, i => `/ok-${i}`)]);
    expect(H.pages).toEqual(['/', ...count(12, i => `/ok-${i}`)]);
    expect(warnings()).toEqual([UNREADABLE(200), `[crawl] ${O}/ok-8 could not be read (failed)`, UNREADABLE(200)]);
  }, 30_000);
  it('its time counts towards the crawl’s reader time, as a whole limit: with 0.8 s allowed, the second failed batch of half a second ends the crawl', async () => {
    site = striped(); H.limit = 500;
    const crawl = await watched({ readMs: 800 });
    expect(crawl.paths).toEqual(['/', ...count(12, i => `/ok-${i}`)]);
    expect(H.robots.map(r => r.addresses.length)).toEqual([1, 200, 200, 200, 200]);
    expect(warnings()).toEqual([UNREADABLE(200), UNREADABLE(200), `[crawl] ${O} has had its 1 s of the page reader: stopped with 13 page(s) read`]);
  }, 30_000);

  const SITE = { '/': page(['/a', '/b'], 'Home'), '/robots.txt': text('User-agent: *\nDisallow: /b\n'), '/a': page([], 'A'), '/b': page([], 'B') };
  const ours = (error: any) => { expect(error).toBeInstanceOf(Error); expect(error).not.toBeInstanceOf(CrawlError); expect(error).not.toBeInstanceOf(PageUnreadable); expect(String(error.message)).toMatch(/^The page reader could not run: /); };
  it('the reader cannot be started: the plain Error comes out of the crawl at robots.txt, not "blocked", and the crawl works once it can', async () => {
    await stopReader(); site = table(SITE);
    H.spawn.mockImplementation(() => { throw new Error('spawn EAGAIN'); });
    const crawl = await watched();
    ours(crawl.error); expect(crawl.error.message).toBe('The page reader could not run: spawn EAGAIN');
    expect(H.robots).toHaveLength(1); expect(H.pages).toEqual([]); expect(asked).toEqual(['/', '/robots.txt']); expect(warn).not.toHaveBeenCalled();
    H.spawn.mockImplementation(H.start); asked = [];
    expect((await watched()).paths).toEqual(['/', '/a']); expect(asked).toEqual(['/', '/robots.txt', '/sitemap.xml', '/a']);
  });
  it('the reader stops running before a batch is checked: the plain Error comes out of the crawl, and no address of the batch is fetched as if it were allowed', async () => {
    site = table(SITE); H.brokenAfter = 1;
    const crawl = await watched();
    ours(crawl.error);
    expect(H.robots.map(r => r.addresses)).toEqual([[`${O}/`], [`${O}/a`, `${O}/b`]]); expect(asked).toEqual(['/', '/robots.txt', '/sitemap.xml']); expect(warn).not.toHaveBeenCalled();
  });
  it.each([['is not there (404)', { status: 404, body: 'no' } as Served], ['is an error (500)', { status: 500, body: 'User-agent: *\nDisallow: /\n' } as Served], ['cannot be fetched', 'fail' as const]])('a site whose robots.txt %s: the reader is not asked about robots, and every address found is fetched in the order found', async (_name, robots) => {
    const links = count(250, i => `/p-${i}`);
    site = pathname => (pathname === '/robots.txt' ? robots : pathname === '/' ? page(links, 'Home') : pathname === '/sitemap.xml' ? sitemap(['/from-the-sitemap']) : /^\/p-\d+$/.test(pathname) && Number(pathname.slice(3)) % 5 === 0 ? page([], pathname) : undefined);
    const crawl = await watched();
    expect(H.robots).toEqual([]);
    expect(loop()).toEqual([...links, '/from-the-sitemap']); expect(crawl.paths).toEqual(['/', ...links.filter((_, i) => i % 5 === 0)]);
    expect(warn).not.toHaveBeenCalled();
  });
  it('a site with a robots.txt: the reader is asked about the home page first, for Radar’s crawler, and then about the addresses found, in the order found', async () => {
    site = table({ ...SITE, '/sitemap.xml': sitemap(['/c', '/a']) });
    const crawl = await watched();
    expect(H.robots).toEqual([{ url: ROBOTS, agent: 'RadarBot', addresses: [`${O}/`] }, { url: ROBOTS, agent: 'RadarBot', addresses: [`${O}/a`, `${O}/b`, `${O}/c`] }]);
    expect(crawl.paths).toEqual(['/', '/a']); expect(asked).toEqual(['/', '/robots.txt', '/sitemap.xml', '/a', '/c']);
  });
});

describe('addresses are checked only as the crawl comes to them (AC6)', () => {
  const RULES_300 = robotsTxt('plain', 300), MAP = sitemap(count(75_000, i => `/${b36(i)}`));
  it('a sitemap of 75,000 addresses, all allowed and none there: 400 are checked, in two reads', async () => {
    site = table({ '/': page([], 'Home'), '/robots.txt': RULES_300, '/sitemap.xml': MAP });
    const crawl = await watched();
    expect(crawl.paths).toEqual(['/']); expect(loop()).toHaveLength(MAX_REQUESTS);
    expect(H.robots.map(r => r.addresses.length)).toEqual([1, 200, 200]); expect(checked()).toBeLessThanOrEqual(600);
    expect(H.robots[1].addresses.slice(0, 2)).toEqual([`${O}/0`, `${O}/1`]); expect(H.robots[2].addresses[0]).toBe(`${O}/${b36(200)}`);
    expect(crawl.late).toBeLessThan(LATE_MS);
  }, 30_000);
  it('the same sitemap with every address there: a hundred pages are read from 99 requests, and 200 addresses are checked, in one read', async () => {
    site = pathname => (pathname === '/' ? page([], 'Home') : pathname === '/robots.txt' ? RULES_300 : pathname === '/sitemap.xml' ? MAP : page([], pathname));
    const crawl = await watched();
    expect(crawl.paths).toEqual(['/', ...count(99, i => `/${b36(i)}`)]); expect(loop()).toHaveLength(100); // four at a time: the hundredth request is made and its page not read
    expect(H.robots.map(r => r.addresses.length)).toEqual([1, 200]); expect(checked()).toBeLessThanOrEqual(600);
    expect(warn).not.toHaveBeenCalled();
  }, 30_000);
  it('at most 50,000 addresses are checked: a sitemap of 60,000 that robots.txt forbids, with a hundred pages after them that are never reached', async () => {
    const files: Record<string, Served> = { '/': page([], 'Home'), '/robots.txt': text('User-agent: *\nDisallow: /x\n'), '/sitemap.xml': sitemap([...count(60_000, i => `/x${b36(i)}`), ...count(100, i => `/y${i}`)]) };
    site = pathname => files[pathname] ?? (pathname.startsWith('/y') ? page([], pathname) : undefined);
    const crawl = await watched();
    expect(crawl.paths).toEqual(['/']); expect(loop()).toEqual([]);
    expect(checked()).toBe(MAX_ROBOTS_CHECKS); expect(MAX_ROBOTS_CHECKS).toBe(50_000); expect(H.robots).toHaveLength(1 + 250);
    expect(warnings()).toEqual([`[crawl] ${O} has had 50000 addresses checked against its robots.txt: stopped with 1 page(s) read`]);
    expect(crawl.late).toBeLessThan(LATE_MS);
  }, 60_000);
  it('fewer than that, all forbidden: every one is checked and the crawl ends without a word', async () => {
    site = table({ '/': page(count(450, i => `/x-${i}`), 'Home'), '/robots.txt': text('User-agent: *\nDisallow: /x-\n') });
    const crawl = await watched();
    expect(crawl.paths).toEqual(['/']); expect(loop()).toEqual([]); expect(H.robots.map(r => r.addresses.length)).toEqual([1, 200, 200, 50]); expect(warn).not.toHaveBeenCalled();
  });
});

describe('where robots-parser runs (AC1)', () => {
  it('the crawler does not load it and has none of its calls; only the code the reader runs does', () => {
    const crawl = fs.readFileSync(path.join(__dirname, 'crawl.ts'), 'utf8'), reader = fs.readFileSync(path.join(__dirname, 'pageReader.ts'), 'utf8');
    expect(crawl).not.toMatch(/robots-parser|robotsParser|isAllowed|isDisallowed|getSitemaps|getCrawlDelay/);
    expect(reader).not.toMatch(/from\s+['"]robots-parser['"]|import\(\s*['"]robots-parser['"]/);
    expect(READER_CODE).toContain("require('robots-parser')");
    for (const call of ['isAllowed(', 'getSitemaps(', 'getCrawlDelay(']) expect(READER_CODE).toContain(call);
  });
});
