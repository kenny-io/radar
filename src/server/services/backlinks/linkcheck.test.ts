// Looking for a link on a partner's page (checkLink), when the page reader cannot read the page: one that stalls, one
// that runs the reader out of memory, one cheerio throws on. A check that failed is not a link that is gone, which is
// shown through verifyLink as well. Then the stalling pages one by one (how long the call takes, and that this process
// stays responsive meanwhile), and the reader's copy of displayUrl against the one the rest of backlinks uses.
// The page is whatever the global fetch is made to answer and the reader is the real one. A page that has to run
// out of time (`hurried`) gets one second here instead of five, so a stalling page costs one, and one call at the end
// runs at the real limit. A page that has to fail by itself is not hurried (ROOMY_MS): the out-of-memory page ends a
// reader by itself in about a second, then a second one, and on a crowded machine in more than a document's five, and
// must not be cut short and mistaken for a stall. A page that has to be read with the limit every page gets is `patient`.
// cheerio is replaced by something that throws: nothing in this process may call it.
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
const H = vi.hoisted(() => ({ report: vi.fn(), notice: vi.fn(), patches: [] as any[], limit: 1000 as number | undefined, hurried: (_text: string): boolean => false, patient: (_text: string): boolean => false, broken: false, idleMs: undefined as number | undefined, reads: 0, parsed: 0 }));
vi.mock('../../db', () => ({
  db: { update: () => ({ set: (patch: any) => ({ where: async () => { H.patches.push(patch); } }) }) },
  schema: { liveLinks: { fromUrl: 'fromUrl', toUrl: 'toUrl' } },
}));
vi.mock('@/server/env', () => ({ env: { devStubs: false, crawlerUserAgent: 'RadarBot/1.0 (+https://radar.test/bot)' } }));
vi.mock('@/server/observability/failures', () => ({ reportFailure: H.report }));
vi.mock('@/server/events', () => ({ trackSoon: vi.fn() }));
vi.mock('./decisions', () => ({ sendLostNotice: H.notice, sendRemovalRequest: vi.fn() }));
vi.mock('cheerio', () => ({ load: () => { H.parsed++; throw new Error('cheerio was called in this process'); } }));
vi.mock('../analysis/pageReader', async original => {
  const real = await original<typeof import('../analysis/pageReader')>();
  const { ROOMY_MS } = await import('../analysis/watched.fixtures');
  return { ...real, readLink: (html: string, base: string, target: string, expectRel: string) => {
    H.reads++;
    // `broken`: the reader cannot run, whatever the page.
    if (H.broken) return Promise.reject(new Error('The page reader could not run: spawn EAGAIN'));
    return real.readLink(html, base, target, expectRel, { timeoutMs: H.hurried(html) ? H.limit : H.patient(html) ? real.PAGE_READ_MS : ROOMY_MS, idleMs: H.idleMs });
  } };
});

import { checkLink, type LinkCheck } from './linkcheck';
import { displayUrl } from './network';
import { verifyLink } from './verify';
import { PAGE_READ_MS, PageUnreadable, readLink } from '../analysis/pageReader';
import { ordinary, stalling } from '../analysis/stalling.fixtures';
import { LATE_MS, ROOMY_MS, SETTLE_MS, WELL_INSIDE_MS, watched } from '../analysis/watched.fixtures';

const FROM = 'https://host.example/blog/post', TO = 'https://partner.example/notes/x';
const linking = (...links: string[]) => `<!doctype html><html><head><title>A post</title></head><body><article><p>Before ${links.join(' and ')} after.</p></article></body></html>`;
const LINKS = linking(`<a href="${TO}" rel="nofollow">Paper &amp; Pixel</a>`);
// Three ways to be unreadable. Each is far past what it takes: the first needs 24 s to parse, the second builds 90 million elements.
const STALLS = stalling.nestedDivs(), OUT_OF_MEMORY = stalling.openFonts(30_000);
const THROWS = linking(`<a href="${TO}">${'<span>'.repeat(12_000)}text</a>`); // the link is there, too deep for its text to be collected
/** Pages that have to run out of time: these get this file's limit. */
const hurried = new Set<string>([STALLS]);
/** Pages that have to be read with the limit every page gets. */
const patient = new Set<string>();
H.hurried = text => hurried.has(text); H.patient = text => patient.has(text);

let page: { status?: number; body: string } = { body: '' };
const fetchMock = vi.fn(async (_href: string) => new Response(page.body, { status: page.status ?? 200, headers: { 'content-type': 'text/html; charset=utf-8' } }));
let warn: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  vi.stubGlobal('fetch', fetchMock); fetchMock.mockClear(); H.report.mockReset(); H.report.mockResolvedValue(undefined); H.notice.mockReset(); H.notice.mockResolvedValue(undefined); H.patches.length = 0;
  H.limit = 1000; H.broken = false; H.idleMs = undefined; H.reads = 0; page = { body: '' };
  warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
  return () => { warn.mockRestore(); vi.unstubAllGlobals(); };
});
// The reader is stopped, as thirty idle seconds would stop it.
afterAll(async () => { H.broken = false; H.idleMs = 1; await readLink('', FROM, 'x', ''); });

const check = (to = TO, expectRel = 'rel="nofollow"') => checkLink(FROM, to, expectRel, 'present');
const FAILED: LinkCheck = { reachable: false, found: false, relOk: false, rel: null, anchorText: null, http: 200 };
const ABSENT: LinkCheck = { reachable: true, found: false, relOk: false, rel: null, anchorText: null, http: 200 };
/** What was reported as a failed check: the error and how it was marked. */
const reported = () => H.report.mock.calls.map(([e, o]) => ({ error: e, ...o }));

describe('a page that can be read is looked through as before', () => {
  it('the link, its rel and its text; or that the page does not carry it', async () => {
    page = { body: LINKS };
    expect(await check()).toEqual({ reachable: true, found: true, relOk: true, rel: 'nofollow', anchorText: 'Paper & Pixel', http: 200 });
    expect(await check(TO, 'rel="sponsored"')).toEqual({ reachable: true, found: true, relOk: false, rel: 'nofollow', anchorText: 'Paper & Pixel', http: 200 });
    expect(await check('https://partner.example/notes/y')).toEqual(ABSENT);
    expect(fetchMock.mock.calls.map(c => c[0])).toEqual([FROM, FROM, FROM]); expect(H.reads).toBe(3); expect(H.report).not.toHaveBeenCalled();
  });
  it('a page that is gone no longer carries the link, and nothing is read', async () => {
    page = { status: 404, body: LINKS };
    expect(await check()).toEqual({ ...ABSENT, http: 404 }); expect(H.reads).toBe(0);
  });
});

describe('the page cannot be read: the check failed, and the link is not said to be gone', () => {
  it.each([['stalls', STALLS, 'timed_out'], ['runs the reader out of memory', OUT_OF_MEMORY, 'crashed'], ['makes cheerio throw', THROWS, 'failed']] as const)('a page that %s: not reachable, reported as a degraded failure, and the next page is read', async (_name, body, reason) => {
    page = { body };
    const o = await watched(() => check());
    expect(o.value).toEqual(FAILED); // reachable: false, where a page read and found without the link is reachable: true
    expect(H.reads).toBe(1);
    expect(reported()).toEqual([{ error: expect.any(PageUnreadable), source: 'system', operation: 'backlinks.linkcheck', degraded: true }]); expect(reported()[0].error.reason).toBe(reason);
    expect(warn.mock.calls.map(call => call.join(' '))).toEqual([`[backlinks] link check failed ${FROM} ${reported()[0].error.message}`]); expect(reported()[0].error.message).toContain(`could not be read: ${reason}`);
    expect(o.ms).toBeLessThan(reason === 'timed_out' ? H.limit! + SETTLE_MS : 2 * ROOMY_MS); expect(o.late).toBeLessThan(LATE_MS);
    // This process is still here, and so is a reader.
    page = { body: LINKS };
    expect(await check()).toMatchObject({ reachable: true, found: true, rel: 'nofollow' });
  }, 90_000);
  it('a live link whose page cannot be read stays live and is checked again later; one whose page is read without it is lost', async () => {
    const live = { businessId: 'biz', fromUrl: FROM, toUrl: TO, anchor: 'Paper & Pixel', rel: 'rel="nofollow"', status: 'live' } as any;
    page = { body: STALLS };
    expect(await verifyLink(live, { notify: false })).toBe('live');
    expect(H.patches).toEqual([{ lastCheckedAt: expect.any(Date) }]); expect(H.notice).not.toHaveBeenCalled();
    page = { body: linking('<a href="https://partner.example/notes/y">another page</a>') }; H.patches.length = 0;
    expect(await verifyLink(live, { notify: false })).toBe('lost');
    expect(H.patches).toEqual([{ status: 'lost', lastCheckedAt: expect.any(Date) }]); expect(H.notice).toHaveBeenCalledTimes(1);
  }, 30_000);
  it('the reader cannot run: the check failed too, and the plain Error is what is reported', async () => {
    page = { body: LINKS }; H.broken = true;
    expect(await check()).toEqual(FAILED);
    expect(reported()).toHaveLength(1); expect(reported()[0].error).not.toBeInstanceOf(PageUnreadable); expect(reported()[0].error.message).toBe('The page reader could not run: spawn EAGAIN');
  });
});

describe('each stalling page settles at the limit, and this process stays responsive (AC2, AC3)', () => {
  // What each page cost in this process before is in .factory/cheerio-users-reader/brief.md. `unreadable`: far past the
  // limit there (25 s). `either`: one to four seconds there, so with this file's one second it is not read, and with
  // the real five it is. `read`: a fraction of a second, and read here with the real limit.
  const PAGES: [string, () => string, 'unreadable' | 'either' | 'read'][] = [
    ['64,000 nested divs', stalling.nestedDivs, 'unreadable'],
    ['100,000 nested spans', stalling.nestedSpans, 'either'],
    ['header SVG nested 64,000 deep', stalling.deepHeaderSvg, 'either'],
    ['16,000 nested divs, then 16,000 images', stalling.nestedDivsThenImages, 'either'],
    ['100,000 style elements', stalling.styleElements, 'read'],
    ['60,000 images in a header', stalling.headerImages, 'read'],
    ['85,000 links', ordinary.links, 'read'],
  ];
  it.each(PAGES)('%s', async (_name, make, expected) => {
    const body = make(); page = { body }; const given = expected === 'read' ? patient : hurried, added = !given.has(body); given.add(body);
    const o = await watched(() => check()); if (added) given.delete(body);
    const limit = expected === 'read' ? PAGE_READ_MS : H.limit!;
    expect(o.ms).toBeLessThan(limit + SETTLE_MS); expect(o.late).toBeLessThan(LATE_MS); expect(H.reads).toBe(1);
    if (expected !== 'either') expect(reported().length).toBe(expected === 'unreadable' ? 1 : 0);
    if (reported().length) { expect(o.value).toEqual(FAILED); expect(['timed_out', 'failed']).toContain(reported()[0].error.reason); if (reported()[0].error.reason === 'timed_out') expect(o.ms).toBeGreaterThanOrEqual(limit - 20); }
    else expect(o.value).toEqual(ABSENT); // none of these pages links to the target
  }, 20_000);
  it('with the limit every page gets (five seconds): 64,000 nested divs', async () => {
    expect(PAGE_READ_MS).toBe(5000); H.limit = undefined; page = { body: STALLS };
    const o = await watched(() => check());
    expect(o.value).toEqual(FAILED); expect(reported()[0].error.reason).toBe('timed_out');
    expect(o.ms).toBeGreaterThanOrEqual(PAGE_READ_MS - 20); expect(o.ms).toBeLessThan(PAGE_READ_MS + SETTLE_MS); expect(o.late).toBeLessThan(LATE_MS);
  }, 30_000);
  it('the 85,000 links of a large ordinary page are looked through well inside the limit, and the last of them is found', async () => {
    page = { body: ordinary.links() }; patient.add(page.body);
    const o = await watched(() => checkLink('https://site.example/', 'site.example/p84999', '', 'present')); patient.delete(page.body);
    expect(o.value).toEqual({ reachable: true, found: true, relOk: true, rel: 'Editorial', anchorText: 'x', http: 200 });
    expect(o.ms).toBeLessThan(WELL_INSIDE_MS); expect(o.late).toBeLessThan(LATE_MS);
  }, 20_000);
});

describe('the reader’s copy of displayUrl is the one in network.ts', () => {
  // Hrefs as a page writes them. Each is resolved against the page's address, as the check does, before it is compared.
  const TABLE = [
    'https://partner.example/notes/x', 'http://partner.example/notes/x', 'HTTPS://PARTNER.EXAMPLE/Notes/X', 'https://www.partner.example/notes/x', 'https://WWW.partner.example/notes/x', 'https://www.www.partner.example/notes/x',
    'https://wwwx.partner.example/notes/x', 'https://sub.www.partner.example/notes/x', 'https://partner.example/notes/x/', 'https://partner.example/notes/x//', 'https://partner.example/notes/x?a=1', 'https://partner.example/notes/x/?a=1',
    'https://partner.example/notes/x#top', 'https://partner.example/notes/x/#top', 'https://partner.example/notes/x?a=1#b?c', 'https://partner.example/notes/x#b?c/', 'https://partner.example/notes/x?a=/', 'https://partner.example', 'https://partner.example/',
    'https://partner.example/?a=1', 'https://partner.example:8443/notes/x', 'https://partner.example:443/notes/x', 'https://user:pw@partner.example/notes/x', 'https://partner.example/www.notes/x', 'https://partner.example/go/https://www.other.example/y',
    'https://partner.example/notes/%78', 'https://partner.example/notes/a%20b', 'https://partner.example/notes/a b', 'https://partner.example/üñí/x', 'https://bücher.example/notes/x', 'https://xn--bcher-kva.example/notes/x', 'https://partner.example./notes/x',
    '//partner.example/notes/x', '/notes/x', 'notes/x', './x', '../x', '?a=1', '#top', '', ' https://partner.example/notes/x ', 'https://partner.example/notes/./x', 'https://partner.example/notes/y/../x',
    'mailto:hello@partner.example', 'tel:+15550100', 'ftp://www.partner.example/notes/x', 'javascript:void(0)', 'https://[2001:db8::1]/notes/x', 'http://192.0.2.7/notes/x/', 'https://partner.example/a?b#c', 'https://www.example/', 'http://www./x',
  ];
  const here = (address: string) => displayUrl(address).toLowerCase();
  const absolute = TABLE.map(href => new URL(href, FROM).toString());
  // Every address is on one page as a link whose text is its place in the table.
  const all = linking(...TABLE.map((href, i) => `<a href="${href.replace(/&/g, '&amp;').replace(/"/g, '&quot;')}">${i}</a>`));
  it(`on ${TABLE.length} addresses: each is found by what displayUrl makes of it here, and by nothing else`, async () => {
    for (const [i, address] of absolute.entries()) {
      const target = here(address);
      // The first link of the page that this process says is that address is the one the reader gives.
      const first = absolute.findIndex(other => here(other) === target);
      expect([address, (await readLink(all, FROM, target, ''))?.anchorText], TABLE[i]).toEqual([address, String(first)]);
      // An address that differs from it in a character displayUrl keeps is not found.
      expect(await readLink(linking(`<a href="${TABLE[i].replace(/"/g, '&quot;')}">only</a>`), FROM, target + '~', ''), TABLE[i]).toBeNull();
    }
  }, 30_000);
  it('the table has addresses displayUrl changes in each of its ways, and some it makes equal', () => {
    const shown = absolute.map(displayUrl);
    expect(shown.some((s, i) => /^https?:\/\//i.test(absolute[i]) && !/^https?:/i.test(s))).toBe(true); // the scheme
    expect(absolute.some((address, i) => /^https?:\/\/www\./i.test(address) && !shown[i].startsWith('www.'))).toBe(true); // one leading www.
    expect(shown.some(s => s.startsWith('www.'))).toBe(true); // and only one
    expect(absolute.some((address, i) => /[?#]/.test(address) && !/[?#]/.test(shown[i]))).toBe(true); // the query and the fragment
    expect(absolute.some((address, i) => address.endsWith('/') && !shown[i].endsWith('/'))).toBe(true); // one trailing slash
    expect(shown.some(s => s.endsWith('/'))).toBe(true); // and only one
    expect(shown.some(s => s !== s.toLowerCase())).toBe(true); // case is not displayUrl's to change: the check lowers it
    expect(new Set(absolute.map(here)).size).toBeLessThan(new Set(absolute).size);
  });
});

describe('nothing is parsed in this process (AC1)', () => {
  it('cheerio was not called in this process by anything above', () => { expect(H.parsed).toBe(0); });
});
