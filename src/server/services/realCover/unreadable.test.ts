// What real covers do with a document the page reader cannot read, through the two ways in (pictureFromAddress, the
// owner's; findSubjectPicture, the automatic search): the page itself, the home page read for its share images, a
// sitemap; one that stalls, one that runs the reader out of memory, one cheerio throws on. Then the stalling pages one
// by one (how long a call takes, and that this process stays responsive meanwhile), and what the reader gives at most.
// The site is a table of addresses behind the guarded request and the reader is the real one. Its limit is one second
// here instead of five, so a stalling document costs one; which reads were asked for is recorded on the way through.
// The out-of-memory page keeps the real five seconds: it ends a reader by itself in about one, then a second one, and
// must not be cut short and mistaken for a stall. Two calls at the end run at the real limit.
// cheerio is replaced by something that throws: nothing in this process may call it.
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
const H = vi.hoisted(() => ({ fetch: vi.fn(), rows: [] as any[], limit: 1000 as number | undefined, patient: (_text: string): boolean => false, broken: null as string | null, idleMs: undefined as number | undefined, reads: [] as string[], parsed: 0 }));
vi.mock('./fetch', async original => ({ ...(await original<typeof import('./fetch')>()), fetchOwn: H.fetch }));
vi.mock('../../db', () => ({
  db: { select: () => ({ from: () => ({ where: async () => H.rows }) }) },
  schema: { crawlPages: { businessId: 'businessId', url: 'url', title: 'title', h1: 'h1' } },
}));
vi.mock('../storage', () => ({ putObject: vi.fn(), objectKey: (bid: string, kind: string, ext: string) => `${bid}/${kind}/test.${ext}` }));
vi.mock('@/server/env', () => ({ env: { devStubs: false, crawlerUserAgent: 'RadarBot/1.0 (+https://radar.test/bot)' } }));
vi.mock('cheerio', () => ({ load: () => { H.parsed++; throw new Error('cheerio was called in this process'); } }));
vi.mock('../analysis/pageReader', async original => {
  const real = await original<typeof import('../analysis/pageReader')>();
  // `broken`: this kind of read finds the reader unable to run, whatever the document.
  const through = <T>(kind: string, text: string, read: (o: import('../analysis/pageReader').ReadOptions) => Promise<T>) => {
    H.reads.push(kind);
    if (H.broken === kind) return Promise.reject(new Error('The page reader could not run: spawn EAGAIN'));
    return read({ timeoutMs: H.patient(text) ? real.PAGE_READ_MS : H.limit, idleMs: H.idleMs });
  };
  return { ...real,
    readCoverPage: (html: string) => through('page', html, o => real.readCoverPage(html, o)),
    readShareAddresses: (html: string) => through('share', html, o => real.readShareAddresses(html, o)),
    readCoverSitemap: (xml: string) => through('sitemap', xml, o => real.readCoverSitemap(xml, o)) };
});

import fs from 'node:fs';
import path from 'node:path';
import { createCanvas } from '@napi-rs/canvas';
import { MAX_OWN_ADDRESS_CHARS } from '@/lib/ownSite';
import { PAGE_MAX_BYTES, SitePictureError } from './fetch';
import { findSubjectPicture, pictureFromAddress } from './index';
import { pageFacts, readPage, shareImages } from './page';
import { HOME, HOME_URL, SITE, WASL, WASL_PICTURE, WASL_URL, subjectPage } from './page.fixtures';
import { MAX_COVER_ENTITIES, MAX_COVER_IMGS, MAX_COVER_LOC_CHARS, MAX_ENTITY_IMAGES, MAX_SHARE_ADDRESSES, PAGE_READ_MS, PageUnreadable, readShareAddresses, type CoverPageRead } from '../analysis/pageReader';
import { ordinary, stalling } from '../analysis/stalling.fixtures';
import { LATE_MS, watched, type Watched } from '../analysis/watched.fixtures';
import { FULL_LOC_CHARS, addressOf, entitiesPage, fullIndex, fullSitemap, sharePage } from '../sameAsBefore.fixtures';

const O = 'https://lived.ae', ROBOTS = O + '/robots.txt', SITEMAP = O + '/sitemap.xml', PAGE = O + '/places/wasl-611';
// Three ways to be unreadable. Each is far past what it takes: the first needs 24 s to parse, the second builds 90 million elements.
const STALLS = stalling.nestedDivs(), OUT_OF_MEMORY = stalling.openFonts(30_000);
const THROWS = `<!doctype html><html><head><title>x</title></head><body><h1>${'<span>'.repeat(12_000)}Wasl 611</h1></body></html>`; // a heading too deep for its text to be collected
const UNREADABLE = [['stalls', STALLS, 'timed_out'], ['runs the reader out of memory', OUT_OF_MEMORY, 'crashed'], ['makes cheerio throw', THROWS, 'failed']] as const;
/** Documents read with the limit every document gets, whatever this file's limit is. */
const patient = new Set<string>([OUT_OF_MEMORY]);
H.patient = text => patient.has(text);

type Answer = { type: string; body: Buffer } | Error;
let site: Map<string, Answer>;
const html = (page: string): Answer => ({ type: 'text/html; charset=utf-8', body: Buffer.from(page) });
const xml = (body: string): Answer => ({ type: 'application/xml', body: Buffer.from(body) });
const text = (s: string): Answer => ({ type: 'text/plain', body: Buffer.from(s) });
const urlset = (...addresses: string[]) => xml(`<?xml version="1.0" encoding="UTF-8"?><urlset>${addresses.map(a => `<url><loc>${a}</loc></url>`).join('')}</urlset>`);
let png: Buffer | undefined;
const picture = (): Answer => {
  if (!png) { const canvas = createCanvas(1600, 900); const ctx = canvas.getContext('2d'); ctx.fillStyle = '#1f4d3a'; ctx.fillRect(0, 0, 1600, 900); ctx.fillStyle = '#f2b544'; ctx.fillRect(400, 225, 800, 450); png = canvas.toBuffer('image/png'); }
  return { type: 'image/png', body: png };
};
const requested = () => H.fetch.mock.calls.map(c => (c[0] as URL).href);
const DOWN = () => new SitePictureError('unreachable');

let warn: ReturnType<typeof vi.spyOn>, error: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  H.fetch.mockReset(); H.rows = []; H.limit = 1000; H.broken = null; H.idleMs = undefined; H.reads.length = 0; site = new Map();
  // The scripted site honours the same request count and deadline as the real guard; an address it does not have answers 404.
  H.fetch.mockImplementation(async (address: URL, o: any) => {
    if (o.requests.left-- <= 0 || o.signal.aborted) throw new SitePictureError('unreachable');
    const hit = site.get(address.href);
    if (!hit) throw new SitePictureError('unreachable', undefined, 404);
    if (hit instanceof Error) throw hit;
    return { url: address.href, type: hit.type, body: hit.body };
  });
  warn = vi.spyOn(console, 'warn').mockImplementation(() => {}); error = vi.spyOn(console, 'error').mockImplementation(() => {});
  return () => { warn.mockRestore(); error.mockRestore(); };
});
// The reader is stopped, as thirty idle seconds would stop it.
afterAll(async () => { H.broken = null; H.idleMs = 1; await shareImages('', HOME_URL, SITE); });

const owner = (address: string, subject: string | null = 'Wasl 611') => pictureFromAddress({ domain: SITE, address, subject });
const find = (name = 'Wasl 611') => findSubjectPicture({ bid: 'biz', domain: SITE, subject: { name, kind: 'building' } });
const warnings = () => warn.mock.calls.map(call => call.join(' '));
const unread = () => warnings().filter(w => w.includes('could not be read'));
const code = (o: Watched<unknown>) => (o.error instanceof SitePictureError ? o.error.code : o.error ? 'another error: ' + o.error.message : 'a picture');
/** A page that gives one photograph of the subject, and that photograph. */
const good = (at = PAGE) => { site.set(at, html(subjectPage({ share: '', main: '<img src="/m/front.jpg" alt="Wasl 611 · photo 1" width="1600" height="900">' }))); site.set(O + '/m/front.jpg', picture()); };
/** A page whose one picture, tied to the subject by structured data, is also its share image; and that picture. */
const shared = (at = PAGE) => { site.set(at, html(subjectPage({ share: O + '/m/both.jpg', ld: { '@type': 'Place', name: 'Wasl 611', image: O + '/m/both.jpg' } }))); site.set(O + '/m/both.jpg', picture()); };

describe('the page a person gave cannot be read: no picture was found on it', () => {
  it.each(UNREADABLE)('a page that %s: SitePictureError(no_picture), nothing else is asked of the site, and the next page is read', async (_name, body, reason) => {
    site.set(PAGE, html(body)); site.set(HOME_URL, html(HOME)); site.set(O + '/m/front.jpg', picture());
    const o = await watched(() => owner(PAGE));
    expect(o.error).toBeInstanceOf(SitePictureError); expect(code(o)).toBe('no_picture');
    expect(requested()).toEqual([PAGE]); expect(H.reads).toEqual(['page']);
    expect(unread()).toEqual([`[real cover] ${PAGE} could not be read (${reason})`]);
    expect(o.ms).toBeLessThan(reason === 'crashed' ? 2 * PAGE_READ_MS : H.limit! + 1000); expect(o.late).toBeLessThan(LATE_MS);
    // This process is still here, and so is a reader: the same address with an ordinary page behind it gives its picture.
    good();
    expect(await owner(PAGE)).toMatchObject({ page: PAGE, src: O + '/m/front.jpg', alt: 'Wasl 611 · photo 1' });
  }, 30_000);
});

describe('the home page cannot be read for its share images: that picture is not used', () => {
  // Reading a page's share images collects no text, so no page makes cheerio throw there: two ways to be unreadable.
  const UNREADABLE_HOME = [UNREADABLE[0], UNREADABLE[1]] as const;
  it.each(UNREADABLE_HOME)('owner, a home page that %s: the share image is passed over, and with nothing else on the page there is no picture', async (_name, body, reason) => {
    site.set(PAGE, html(subjectPage({ share: '/m/own-card.jpg' }))); site.set(O + '/m/own-card.jpg', picture()); site.set(HOME_URL, html(body));
    const o = await watched(() => owner(PAGE, null));
    expect(code(o)).toBe('no_picture');
    expect(requested()).toEqual([PAGE, HOME_URL]); expect(H.reads).toEqual(['page', 'share']); // the share image itself is never fetched
    expect(unread()).toEqual([`[real cover] ${HOME_URL} could not be read (${reason})`]);
    expect(o.ms).toBeLessThan(reason === 'crashed' ? 2 * PAGE_READ_MS : H.limit! + 1000); expect(o.late).toBeLessThan(LATE_MS);
  }, 30_000);
  it('owner: the page’s other pictures are still tried, and the home page is read once', async () => {
    site.set(PAGE, html(subjectPage({ share: '/m/own-card.jpg', headMore: '<meta name="twitter:image" content="/m/own-card-2.jpg">', main: '<img src="/m/photo.jpg" alt="A photo" width="1600" height="900">' })));
    site.set(O + '/m/own-card.jpg', picture()); site.set(O + '/m/own-card-2.jpg', picture()); site.set(O + '/m/photo.jpg', picture()); site.set(HOME_URL, html(STALLS));
    expect(await owner(PAGE, null)).toMatchObject({ page: PAGE, src: O + '/m/photo.jpg', alt: 'A photo' });
    expect(requested()).toEqual([PAGE, HOME_URL, O + '/m/photo.jpg']); expect(H.reads).toEqual(['page', 'share']);
  }, 30_000);
  it.each(UNREADABLE_HOME)('automatic, a home page that %s: the tied picture that is also the share image is not taken, and the search is not counted as finished', async (_name, body, reason) => {
    site.set(SITEMAP, urlset(PAGE)); shared(); site.set(HOME_URL, html(body));
    const o = await watched(() => find());
    expect(o.value).toEqual({ picture: null, searched: false });
    expect(requested()).toEqual([ROBOTS, SITEMAP, PAGE, HOME_URL]); expect(H.reads).toEqual(['sitemap', 'page', 'share']);
    expect(unread()).toEqual([`[real cover] ${HOME_URL} could not be read (${reason})`]);
    expect(o.ms).toBeLessThan(reason === 'crashed' ? 2 * PAGE_READ_MS : H.limit! + 1000); expect(o.late).toBeLessThan(LATE_MS);
    // With a home page that can be read and does not carry it, the same picture is taken.
    site.set(HOME_URL, html(HOME)); H.fetch.mockClear();
    expect(await find()).toMatchObject({ picture: { page: PAGE, src: O + '/m/both.jpg' }, searched: true });
  }, 30_000);
});

describe('a candidate page of the automatic search cannot be read: it is passed over, as a page that is not HTML is', () => {
  it.each(UNREADABLE)('a candidate that %s: the next candidate is read and gives the picture', async (_name, body, reason) => {
    site.set(SITEMAP, urlset(PAGE, WASL_URL)); site.set(PAGE, html(body)); site.set(WASL_URL, html(WASL)); site.set(WASL_PICTURE, picture());
    const o = await watched(() => find());
    expect(o.value).toMatchObject({ picture: { page: WASL_URL, src: WASL_PICTURE }, searched: true });
    expect(requested()).toEqual([ROBOTS, SITEMAP, PAGE, WASL_URL, WASL_PICTURE]); expect(H.reads).toEqual(['sitemap', 'page', 'page']);
    expect(unread()).toEqual([`[real cover] ${PAGE} could not be read (${reason})`]);
    expect(o.ms).toBeLessThan(reason === 'crashed' ? 2 * PAGE_READ_MS : H.limit! + 1000); expect(o.late).toBeLessThan(LATE_MS);
  }, 30_000);
  it('the only candidate cannot be read: nothing is found, and the search counts as finished, so the page is not read again on every draft', async () => {
    site.set(SITEMAP, urlset(PAGE)); site.set(PAGE, html(STALLS));
    expect(await find()).toEqual({ picture: null, searched: true });
    // The same page when it does not answer: Radar did not finish looking.
    site.set(PAGE, DOWN());
    expect(await find()).toEqual({ picture: null, searched: false });
  }, 30_000);
});

describe('a sitemap cannot be read: it is ignored, as one that could not be fetched is, except that the site did answer', () => {
  // A sitemap is XML: the page of open font elements is read as one (it lists nothing). The three here are a stall as
  // XML, a document too deep for the text of its loc to be collected, and one whose answer is too large to send.
  const DEEP = `<urlset><url><loc>${'<a>'.repeat(12_000)}${WASL_URL}</loc></url></urlset>`;
  const HUGE = `<urlset>${`<url><loc>${O}/${'\u0001'.repeat(1900)}</loc></url>`.repeat(800)}</urlset>`; // 1.5 MB of control characters: over 8 MB as JSON
  it.each([['stalls', stalling.nestedSpans(), 'timed_out'], ['makes cheerio throw', DEEP, 'failed'], ['has an answer too large to send', HUGE, 'failed']] as const)('a sitemap that %s: the next sitemap is read, and gives the page', async (_name, body, reason) => {
    site.set(ROBOTS, text(`Sitemap: ${O}/first.xml\nSitemap: ${O}/second.xml\n`)); site.set(O + '/first.xml', xml(body)); site.set(O + '/second.xml', urlset(WASL_URL)); site.set(WASL_URL, html(WASL)); site.set(WASL_PICTURE, picture());
    const o = await watched(() => find());
    expect(o.value).toMatchObject({ picture: { page: WASL_URL, src: WASL_PICTURE }, searched: true });
    expect(requested()).toEqual([ROBOTS, O + '/first.xml', O + '/second.xml', WASL_URL, WASL_PICTURE]); expect(H.reads).toEqual(['sitemap', 'sitemap', 'page']);
    expect(unread()).toEqual([`[real cover] ${O}/first.xml could not be read (${reason})`]);
    expect(o.ms).toBeLessThan(H.limit! + 1000); expect(o.late).toBeLessThan(LATE_MS);
  }, 30_000);
  it('the only sitemap cannot be read: nothing is found and the search counts as finished; one that does not answer leaves it unfinished', async () => {
    site.set(SITEMAP, xml(stalling.nestedSpans()));
    expect(await find()).toEqual({ picture: null, searched: true });
    expect(unread()).toEqual([`[real cover] ${SITEMAP} could not be read (timed_out)`]);
    site.set(SITEMAP, DOWN());
    expect(await find()).toEqual({ picture: null, searched: false });
  }, 30_000);
  it('the page of open font elements as a sitemap is read, and lists nothing', async () => {
    site.set(SITEMAP, xml(OUT_OF_MEMORY));
    const o = await watched(() => find());
    expect(o.value).toEqual({ picture: null, searched: true }); expect(unread()).toEqual([]);
    expect(o.ms).toBeLessThan(PAGE_READ_MS + 1000); expect(o.late).toBeLessThan(LATE_MS);
  }, 30_000);
});

describe('the reader cannot run: that is Radar’s fault, not the document’s, and it goes where any unexpected error goes', () => {
  const COULD_NOT_RUN = 'The page reader could not run: spawn EAGAIN';
  it('owner, reading the page: the plain Error is thrown on, not a SitePictureError, and nothing more is asked of the site', async () => {
    good(); H.broken = 'page';
    const o = await watched(() => owner(PAGE));
    expect(o.error).not.toBeInstanceOf(SitePictureError); expect(o.error).not.toBeInstanceOf(PageUnreadable); expect(o.error?.message).toBe(COULD_NOT_RUN);
    expect(requested()).toEqual([PAGE]); expect(unread()).toEqual([]);
  });
  it('owner, reading the home page: the plain Error is thrown on, and the share image is not taken as if the home page had been read', async () => {
    site.set(PAGE, html(subjectPage({ share: '/m/own-card.jpg' }))); site.set(O + '/m/own-card.jpg', picture()); site.set(HOME_URL, html(HOME)); H.broken = 'share';
    const o = await watched(() => owner(PAGE, null));
    expect(o.error).not.toBeInstanceOf(SitePictureError); expect(o.error?.message).toBe(COULD_NOT_RUN);
    expect(requested()).toEqual([PAGE, HOME_URL]); expect(unread()).toEqual([]);
  });
  it.each([['a sitemap', 'sitemap', [ROBOTS, SITEMAP]], ['a candidate page', 'page', [ROBOTS, SITEMAP, PAGE]], ['the home page', 'share', [ROBOTS, SITEMAP, PAGE, HOME_URL]]] as const)('automatic, reading %s: the search’s own catch, so nothing is found and nothing is remembered', async (_name, kind, asks) => {
    site.set(SITEMAP, urlset(PAGE)); shared(); site.set(HOME_URL, html(HOME)); H.broken = kind;
    expect(await find()).toEqual({ picture: null, searched: false });
    expect(error.mock.calls).toEqual([['[real cover] search failed', COULD_NOT_RUN]]);
    expect(requested()).toEqual(asks); expect(unread()).toEqual([]);
  });
});

describe('each stalling page settles within the limit plus a second, and this process stays responsive (AC2, AC3)', () => {
  // What each page cost in this process before, per read, is in .factory/cheerio-users-reader/brief.md. `unreadable`:
  // far past the limit there. `either`: one to five seconds there, so with this file's one second it is not read, and
  // with the real five it may be. `read`: a fraction of a second, and read here with the real limit.
  type Expect = 'unreadable' | 'either' | 'read';
  const PAGES: [string, () => string, Expect, Expect, Expect][] = [ // name, document, as a page, as the home page, as a sitemap
    ['header SVG nested 64,000 deep', stalling.deepHeaderSvg, 'unreadable', 'unreadable', 'either'],
    ['64,000 nested divs', stalling.nestedDivs, 'unreadable', 'unreadable', 'either'],
    ['100,000 nested spans', stalling.nestedSpans, 'unreadable', 'unreadable', 'unreadable'],
    ['16,000 nested divs, then 16,000 images', stalling.nestedDivsThenImages, 'either', 'either', 'either'],
    ['60,000 images in a header', stalling.headerImages, 'read', 'read', 'either'],
    ['100,000 style elements', stalling.styleElements, 'read', 'read', 'read'],
    ['85,000 links', ordinary.links, 'read', 'read', 'read'],
    ['a sitemap: one address under 200,000 nested elements', stalling.deepSitemap, 'read', 'read', 'unreadable'],
    ['a sitemap: a loc inside 64,000 nested url elements', stalling.nestedSitemap, 'unreadable', 'unreadable', 'either'],
  ];
  /** One call that reads `body` once. The read is the only thing in it that can take time. */
  const settles = async (body: string, expected: Expect, call: () => Promise<unknown>) => {
    if (expected === 'read') patient.add(body);
    const o = await watched(call); patient.delete(body);
    const limit = expected === 'read' ? PAGE_READ_MS : H.limit!;
    expect(o.ms).toBeLessThan(limit + 1000); expect(o.late).toBeLessThan(LATE_MS);
    if (expected !== 'either') expect(unread().length).toBe(expected === 'unreadable' ? 1 : 0);
    if (unread().length) { expect(unread()[0]).toMatch(/could not be read \((timed_out|failed)\)$/); if (unread()[0].endsWith('(timed_out)')) expect(o.ms).toBeGreaterThanOrEqual(limit - 20); }
    return o;
  };
  it.each(PAGES)('%s, as the page a person gave', async (_name, make, expected) => {
    const body = make(); site.set(PAGE, html(body)); site.set(HOME_URL, html(HOME));
    const o = await settles(body, expected, () => owner(PAGE));
    expect(code(o)).toBe('no_picture'); expect(H.reads).toEqual(['page']); // none of these pages has a picture; the ones that are read say so themselves
  }, 20_000);
  it.each(PAGES)('%s, as the home page', async (_name, make, _page, expected) => {
    const body = make(); site.set(PAGE, html(subjectPage({ share: '/m/own-card.jpg' }))); site.set(O + '/m/own-card.jpg', picture()); site.set(HOME_URL, html(body));
    const o = await settles(body, expected, () => owner(PAGE, null));
    // A home page that is read carries no share image, so the page's own is taken; one that is not read leaves no picture.
    if (unread().length) expect(code(o)).toBe('no_picture'); else expect(o.value).toMatchObject({ src: O + '/m/own-card.jpg' });
    expect(H.reads).toEqual(['page', 'share']);
  }, 20_000);
  it.each(PAGES)('%s, as a candidate page of the automatic search', async (_name, make, expected) => {
    const body = make(); H.rows = [{ url: PAGE, title: 'Wasl 611', h1: 'Wasl 611' }]; site.set(PAGE, html(body));
    const o = await settles(body, expected, () => find());
    expect(o.value).toEqual({ picture: null, searched: true }); expect(H.reads).toEqual(['page']);
  }, 20_000);
  it.each(PAGES)('%s, as a sitemap', async (_name, make, _page, _home, expected) => {
    const body = make(); site.set(SITEMAP, xml(body));
    const o = await settles(body, expected, () => find());
    expect(o.value).toEqual({ picture: null, searched: true }); expect(H.reads).toEqual(['sitemap']);
  }, 20_000);
  it('with the limit every document gets (five seconds): 64,000 nested divs as the page a person gave, 100,000 nested spans as a sitemap', async () => {
    expect(PAGE_READ_MS).toBe(5000); H.limit = undefined;
    site.set(PAGE, html(STALLS)); site.set(SITEMAP, xml(stalling.nestedSpans()));
    const page = await watched(() => owner(PAGE));
    expect(code(page)).toBe('no_picture');
    const map = await watched(() => find('Somewhere Else'));
    expect(map.value).toEqual({ picture: null, searched: true });
    expect(unread()).toEqual([`[real cover] ${PAGE} could not be read (timed_out)`, `[real cover] ${SITEMAP} could not be read (timed_out)`]);
    for (const o of [page, map]) { expect(o.ms).toBeGreaterThanOrEqual(PAGE_READ_MS - 20); expect(o.ms).toBeLessThan(PAGE_READ_MS + 1000); expect(o.late).toBeLessThan(LATE_MS); }
  }, 30_000);
});

describe('what the reader gives at most: all of it at the bound, as before (sameAsBefore), and no more past it', () => {
  const page = (o: Parameters<typeof subjectPage>[0]) => readPage(subjectPage(o), PAGE, SITE);
  it('an address of 2,000 characters is a picture’s; one character more is not, wherever the page gives it', async () => {
    expect(MAX_OWN_ADDRESS_CHARS).toBe(2000);
    const at = (n: number, kind: string) => addressOf(n, `-${kind}.jpg`);
    const read = (n: number) => page({ share: at(n, 'card'), ld: { '@type': 'Place', name: 'Wasl 611', image: at(n, 'ld') }, main: `<img src="${at(n, 'img')}" alt="Wasl 611">` });
    expect((await read(2000)).pictures.map(p => [p.from, p.url])).toEqual([['ld', at(2000, 'ld')], ['img', at(2000, 'img')], ['share', at(2000, 'card')]]);
    expect(await read(2001)).toMatchObject({ pictures: [], shareKeys: [], offSite: [] });
    expect(await shareImages(subjectPage({ share: at(2000, 'card') }), PAGE, SITE)).toEqual([at(2000, 'card')]);
    expect(await shareImages(subjectPage({ share: at(2001, 'card') }), PAGE, SITE)).toEqual([]);
    // Measured as ownSiteUrl measures it, without the white space around it.
    expect((await page({ share: '', ld: { '@type': 'Place', name: 'Wasl 611', image: `  ${at(2000, 'ld')}\n ` } })).pictures.map(p => p.url)).toEqual([at(2000, 'ld')]);
  });
  it('an over-long address still takes its place: it is one of the two images used of an entity, and the pick among an <img>’s candidates is not made again without it', async () => {
    expect(MAX_ENTITY_IMAGES).toBe(2);
    const read = await page({ share: '', ld: { '@type': 'Place', name: 'Wasl 611', image: [addressOf(2001), '/m/second.jpg', '/m/third.jpg'] },
      main: `<img alt="Wasl 611" srcset="${addressOf(2001)} 1600w, /m/small.jpg 800w" src="/m/src.jpg">` });
    expect(read.pictures.map(p => [p.from, p.url])).toEqual([['ld', O + '/m/second.jpg']]); // not the third image, and no <img> at all
  });
  it(`a page gives ${MAX_COVER_ENTITIES} entities: one more is not seen`, async () => {
    expect(MAX_COVER_ENTITIES).toBe(5000);
    // The last entity is the one that makes the page an article (entitiesPage).
    const at = await readPage(entitiesPage(5000), PAGE, SITE), over = await readPage(entitiesPage(5001), PAGE, SITE);
    expect(at.entityNames).toHaveLength(5000); expect(at.pictures).toHaveLength(5000); expect(at.article).toBe(true);
    expect(over.entityNames).toEqual(at.entityNames); expect(over.pictures).toEqual(at.pictures); expect(over.article).toBe(false); // the 5,001st is not seen: no picture of it, and not an article by it
  });
  it(`a page gives ${MAX_SHARE_ADDRESSES} share images: one more is left out`, async () => {
    expect(MAX_SHARE_ADDRESSES).toBe(200);
    const cards = (n: number) => Array.from({ length: n }, (_, i) => `${O}/cards/${i}.jpg`);
    expect(await shareImages(sharePage(200), PAGE, SITE)).toEqual(cards(200));
    expect(await shareImages(sharePage(201), PAGE, SITE)).toEqual(cards(200));
    expect((await readPage(sharePage(201), PAGE, SITE)).shareKeys).toEqual(cards(200).map(c => c.replace('https://', '')));
    // Distinct ones count: the 201st address is given when an earlier one is there twice.
    expect(await shareImages(sharePage(201).replace('/cards/7.jpg', '/cards/6.jpg'), PAGE, SITE)).toEqual(cards(201).filter(c => !c.endsWith('/7.jpg')));
  });
  it(`a page’s first ${MAX_COVER_IMGS} <img> are looked at`, () => { expect(MAX_COVER_IMGS).toBe(40); }); // "reads no more than the first 40 <img> elements" in page.test.ts
  it(`a sitemap gives ${MAX_COVER_LOC_CHARS} characters of page addresses: an address past them is not a candidate`, async () => {
    // As many characters as real covers fetch bytes of a sitemap: the reader's number and the fetch's are written apart
    // (pageReader.ts does not know real covers), and neither may change without the other. The documents here are as
    // full as that, which only a test can serve: what is fetched has its markup inside the same 3 MB.
    expect(PAGE_MAX_BYTES).toBe(3 * 1024 * 1024); expect(MAX_COVER_LOC_CHARS).toBe(PAGE_MAX_BYTES); expect(FULL_LOC_CHARS).toBe(MAX_COVER_LOC_CHARS);
    site.set(WASL_URL, html(WASL)); site.set(WASL_PICTURE, picture());
    site.set(SITEMAP, xml(fullSitemap(0).xml));
    expect(await find()).toMatchObject({ picture: { page: WASL_URL }, searched: true });
    site.set(SITEMAP, xml(fullSitemap(1).xml)); H.fetch.mockClear();
    expect(await find()).toEqual({ picture: null, searched: true });
    expect(requested()).toEqual([ROBOTS, SITEMAP]); expect(unread()).toEqual([]);
  }, 30_000);
  it(`a sitemap index gives ${MAX_COVER_LOC_CHARS} characters of sitemap addresses: a sitemap named past them is not read`, async () => {
    site.set(WASL_URL, html(WASL)); site.set(WASL_PICTURE, picture()); site.set(O + '/pages.xml', urlset(WASL_URL));
    site.set(SITEMAP, xml(fullIndex(0).xml));
    expect(await find()).toMatchObject({ picture: { page: WASL_URL }, searched: true });
    site.set(SITEMAP, xml(fullIndex(1).xml)); H.fetch.mockClear();
    expect(await find()).toEqual({ picture: null, searched: true });
    expect(requested()).toEqual([ROBOTS, SITEMAP]);
    // The two kinds are counted apart: an index full of sitemap addresses still gives its page addresses.
    site.set(SITEMAP, xml(fullIndex(1).xml.replace('</sitemapindex>', `<url><loc>${WASL_URL}</loc></url></sitemapindex>`)));
    expect(await find()).toMatchObject({ picture: { page: WASL_URL }, searched: true });
  }, 30_000);
  it.each([120, 160])('a sitemap that fills the 3 MB that is fetched with addresses of %i characters loses none: the last one is a candidate', async length => {
    // 18,395 and 14,908 addresses: under the 20,000 that are kept, and over 2,000,000 characters of them, which is
    // where the list ended when the bound was the crawler's.
    const entry = (address: string) => `<url><loc>${address}</loc><lastmod>2026-11-01</lastmod></url>`;
    const head = '<?xml version="1.0" encoding="UTF-8"?><urlset>', tail = '</urlset>', last = `${O}/property/wasl-611-${'z'.repeat(length - `${O}/property/wasl-611-`.length)}`;
    const count = Math.floor((PAGE_MAX_BYTES - head.length - tail.length) / entry(last).length);
    const body = head + Array.from({ length: count - 1 }, (_, i) => entry(`${O}/property/${String(i).padStart(6, '0')}-${'a'.repeat(length - `${O}/property/000000-`.length)}`)).join('') + entry(last) + tail;
    expect(Buffer.byteLength(body)).toBeLessThanOrEqual(PAGE_MAX_BYTES); expect(Buffer.byteLength(body)).toBeGreaterThan(PAGE_MAX_BYTES - entry(last).length);
    expect(count).toBe(length === 120 ? 18_395 : 14_908); expect(count * length).toBeGreaterThan(2_000_000);
    site.set(SITEMAP, xml(body)); site.set(last, html(WASL)); site.set(WASL_PICTURE, picture());
    const o = await watched(() => find());
    expect(o.value).toMatchObject({ picture: { page: last, src: WASL_PICTURE }, searched: true });
    expect(requested()).toEqual([ROBOTS, SITEMAP, last, WASL_PICTURE]); expect(o.late).toBeLessThan(LATE_MS);
  }, 30_000);
  it('a sitemap’s address over 2,000 characters is not one, and an empty one neither', async () => {
    const long = addressOf(2001, '/wasl-611-long');
    site.set(SITEMAP, urlset(long, '', '   ', WASL_URL)); site.set(long, html(WASL)); site.set(WASL_URL, html(WASL)); site.set(WASL_PICTURE, picture());
    expect(await find()).toMatchObject({ picture: { page: WASL_URL } });
    expect(requested()).toEqual([ROBOTS, SITEMAP, WASL_URL, WASL_PICTURE]);
  });
});

describe('the fullest answer the reader gives of a page does not hold this process', () => {
  // What is decided here is decided for every image the reader gives: up to 5,000 entities with two each.
  const entities = (images: (i: number) => string[]) => `<!doctype html><html><head><script type="application/ld+json">${JSON.stringify({ '@graph': Array.from({ length: 5_000 }, (_, i) => ({ '@type': 'Place', name: `Place ${i}`, image: images(i) })) })}</script></head><body><h1>Wasl 611</h1></body></html>`;
  it('10,000 images on as many other hosts: every host is noted once, in order, and the timer is not kept waiting', async () => {
    const body = entities(i => [`https://a${i}.other.example/x.jpg`, `https://b${i}.other.example/x.jpg`]);
    const facts = await watched(() => readPage(body, PAGE, SITE));
    expect(facts.value!.offSite).toHaveLength(10_000); expect(facts.value!.offSite.slice(0, 3)).toEqual(['a0.other.example', 'b0.other.example', 'a1.other.example']); expect(facts.value!.pictures).toEqual([]);
    site.set(PAGE, html(body));
    const o = await watched(() => owner(PAGE));
    expect(o.error).toBeInstanceOf(SitePictureError); expect([o.error.code, o.error.host]).toEqual(['off_site_picture', 'a0.other.example']);
    for (const call of [facts, o]) expect(call.late).toBeLessThan(LATE_MS); // 0.9 s when each host was searched for in the list
  }, 30_000);
  it('5,000 images each given twice, the second time with nothing new: each is listed once', async () => {
    const facts = await watched(() => readPage(entities(i => [`/m/${i}.jpg`, `/m/${i}.jpg`]), PAGE, SITE));
    expect(facts.value!.pictures).toHaveLength(5_000); expect(facts.value!.pictures[4_999]).toEqual({ url: O + '/m/4999.jpg', alt: '', from: 'ld', of: 'Place 4999' });
    expect(facts.late).toBeLessThan(LATE_MS);
  }, 30_000);
});

describe('a sitemap’s addresses are checked against the business’s domain in this process, a few thousand at a time', () => {
  it('the event loop gets a turn every 5,000 addresses, on the business’s own site or not, until 20,000 of its own are listed', async () => {
    const places = (n: number, host = 'lived.ae') => Array.from({ length: n }, (_, i) => `https://${host}/property/place-${i}`);
    const turns = async (...addresses: string[]) => {
      site.set(SITEMAP, urlset(...addresses));
      const turn = vi.spyOn(globalThis, 'setImmediate');
      try { expect(await find()).toEqual({ picture: null, searched: true }); return turn.mock.calls.length; } finally { turn.mockRestore(); }
    };
    expect(await turns(...places(4_999))).toBe(0);
    expect(await turns(...places(5_000))).toBe(1);
    expect(await turns(...places(7_000, 'other.example'), ...places(8_000))).toBe(3);
    expect(await turns(...places(30_000))).toBe(4); // the 20,000th is the last one listed, and nothing after it is looked at
  }, 30_000);
});

describe('what a page is for real covers is decided in this process, on the reader’s answer (pageFacts)', () => {
  const answer = (o: Partial<CoverPageRead>): CoverPageRead => ({ entities: [], h1: '', ogType: '', imgs: [], share: [], ...o });
  it('pictures in order: structured data of entities that are not generic, then <img>, then share images; own-site only, each once', () => {
    const facts = pageFacts(answer({
      h1: 'Wasl 611', ogType: 'website',
      entities: [{ types: ['Place'], name: 'Wasl 611', images: ['/m/ld.jpg', ''] }, { types: ['Organization'], name: 'Lived', images: ['/m/office.jpg'] }, { types: ['Product'], name: '', images: ['https://cdn.other.com/p.jpg', '/img/logo.png'] }],
      imgs: [{ address: '/m/a.jpg', alt: '' }, { address: '/m/a.jpg', alt: 'The first alt' }, { address: 'https://images.other.net/b.jpg', alt: 'x' }, { address: '/a.svg', alt: 'x' }],
      share: ['/m/card.jpg', 'https://www.lived.ae/m/ld.jpg?v=2', '/og.png', 'http://[bad'],
    }), PAGE, SITE);
    expect(facts).toEqual({
      h1: 'Wasl 611', entityNames: ['Wasl 611'], article: false, listing: false,
      pictures: [{ url: O + '/m/ld.jpg', alt: '', from: 'ld', of: 'Wasl 611' }, { url: O + '/m/a.jpg', alt: 'The first alt', from: 'img' }, { url: O + '/m/card.jpg', alt: '', from: 'share' }, { url: 'https://www.lived.ae/m/ld.jpg?v=2', alt: '', from: 'share' }],
      offSite: ['cdn.other.com', 'images.other.net'],
      shareKeys: ['lived.ae/m/card.jpg', 'lived.ae/m/ld.jpg', 'lived.ae/og.png'],
    });
  });
  it('an article by og:type, by an entity’s type or by the address; a listing by the address or by an entity’s type', () => {
    const kinds = (o: Partial<CoverPageRead>, url = PAGE) => { const f = pageFacts(answer(o), url, SITE); return [f.article, f.listing]; };
    expect(kinds({})).toEqual([false, false]);
    expect(kinds({ ogType: 'Article' })).toEqual([true, false]);
    expect(kinds({ entities: [{ types: ['NewsArticle'], name: '', images: [] }] })).toEqual([true, false]);
    expect(kinds({ entities: [{ types: ['WebPage', 'CollectionPage'], name: '', images: [] }] })).toEqual([false, true]);
    expect(kinds({}, O + '/blog/a-post')).toEqual([true, false]);
    expect(kinds({}, O + '/tag/wasl-611')).toEqual([false, true]);
  });
});

describe('nothing is parsed in this process (AC1)', () => {
  it.each(['realCover/page.ts', 'realCover/index.ts', 'social/source.ts', 'backlinks/linkcheck.ts'])('%s does not import cheerio', file => {
    const source = fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
    expect(source).not.toMatch(/from\s+['"]cheerio['"]|require\(\s*['"]cheerio['"]\s*\)|import\(\s*['"]cheerio['"]\s*\)/);
  });
  it('cheerio was not called in this process by anything above, and every read went to the reader', async () => {
    H.reads.length = 0;
    expect(await readShareAddresses('<meta property="og:image" content="/x.jpg">')).toEqual(['/x.jpg']);
    expect(H.reads).toEqual(['share']); // through this file's stand-in, which is how each read above got its limit
    expect(H.parsed).toBe(0);
  });
});
