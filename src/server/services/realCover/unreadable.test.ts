// What real covers do with a document the page reader cannot read, through the two ways in (pictureFromAddress, the
// owner's; findSubjectPicture, the automatic search): the page itself, the home page read for its share images, a
// sitemap; one that stalls, one that runs the reader out of memory, one cheerio throws on. Then the stalling pages one
// by one (how long a call takes, and that this process stays responsive meanwhile), what the reader gives at most, and
// what this process then does with the most it can be given: long texts, addresses that are dear to parse.
// The site is a table of addresses behind the guarded request and the reader is the real one. A document that has to
// run out of time (`hurried`) gets one second here instead of five, so a stalling document costs one; which reads were
// asked for is recorded on the way through. Two calls run at the real limit. Every other document has to be read, or
// to fail by itself, and is not hurried (ROOMY_MS): the out-of-memory page ends a reader by itself in about a second,
// then a second one, and on a crowded machine in more than a document's five, and must not be cut short and mistaken
// for a stall. A document that has to be read with the limit every document gets is `patient`.
// cheerio is replaced by something that throws: nothing in this process may call it.
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
const H = vi.hoisted(() => ({ fetch: vi.fn(), rows: [] as any[], limit: 1000 as number | undefined, hurried: (_text: string): boolean => false, patient: (_text: string): boolean => false, broken: null as string | null, idleMs: undefined as number | undefined, reads: [] as string[], parsed: 0 }));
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
  const { ROOMY_MS } = await import('../analysis/watched.fixtures');
  // `broken`: this kind of read finds the reader unable to run, whatever the document.
  const through = <T>(kind: string, text: string, read: (o: import('../analysis/pageReader').ReadOptions) => Promise<T>) => {
    H.reads.push(kind);
    if (H.broken === kind) return Promise.reject(new Error('The page reader could not run: spawn EAGAIN'));
    return read({ timeoutMs: H.hurried(text) ? H.limit : H.patient(text) ? real.PAGE_READ_MS : ROOMY_MS, idleMs: H.idleMs });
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
import { TURN_MS, altNamesSubject, nameTokens, namesSubject, pageFacts, readPage, shareImages, subjectPictures, type PageFacts } from './page';
import { HOME, HOME_URL, SITE, WASL, WASL_PICTURE, WASL_URL, subjectPage } from './page.fixtures';
import { MAX_COVER_ALT_CHARS, MAX_COVER_ENTITIES, MAX_COVER_IMGS, MAX_COVER_LOC_CHARS, MAX_COVER_NAMES_CHARS, MAX_COVER_NAME_CHARS, MAX_ENTITY_IMAGES, MAX_SHARE_ADDRESSES, PAGE_READ_MS, PageUnreadable, readShareAddresses, type CoverPageRead } from '../analysis/pageReader';
import { ordinary, stalling } from '../analysis/stalling.fixtures';
import { LATE_MS, ROOMY_MS, SETTLE_MS, watched, type Watched } from '../analysis/watched.fixtures';
import { FULL_LOC_CHARS, addressOf, entitiesPage, fullIndex, fullSitemap, sharePage } from '../sameAsBefore.fixtures';

const O = 'https://lived.ae', ROBOTS = O + '/robots.txt', SITEMAP = O + '/sitemap.xml', PAGE = O + '/places/wasl-611';
// Three ways to be unreadable. Each is far past what it takes: the first needs 24 s to parse, the second builds 90 million elements.
const STALLS = stalling.nestedDivs(), OUT_OF_MEMORY = stalling.openFonts(30_000);
const THROWS = `<!doctype html><html><head><title>x</title></head><body><h1>${'<span>'.repeat(12_000)}Wasl 611</h1></body></html>`; // a heading too deep for its text to be collected
const UNREADABLE = [['stalls', STALLS, 'timed_out'], ['runs the reader out of memory', OUT_OF_MEMORY, 'crashed'], ['makes cheerio throw', THROWS, 'failed']] as const;
/** Documents that have to run out of time: these get this file's limit. */
const hurried = new Set<string>([STALLS, stalling.nestedSpans()]);
/** Documents that have to be read with the limit every document gets. */
const patient = new Set<string>();
H.hurried = text => hurried.has(text); H.patient = text => patient.has(text);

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
    expect(o.ms).toBeLessThan(reason === 'timed_out' ? H.limit! + SETTLE_MS : 2 * ROOMY_MS); expect(o.late).toBeLessThan(LATE_MS);
    // This process is still here, and so is a reader: the same address with an ordinary page behind it gives its picture.
    good();
    expect(await owner(PAGE)).toMatchObject({ page: PAGE, src: O + '/m/front.jpg', alt: 'Wasl 611 · photo 1' });
  }, 90_000);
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
    expect(o.ms).toBeLessThan(reason === 'timed_out' ? H.limit! + SETTLE_MS : 2 * ROOMY_MS); expect(o.late).toBeLessThan(LATE_MS);
  }, 90_000);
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
    expect(o.ms).toBeLessThan(reason === 'timed_out' ? H.limit! + SETTLE_MS : 2 * ROOMY_MS); expect(o.late).toBeLessThan(LATE_MS);
    // With a home page that can be read and does not carry it, the same picture is taken.
    site.set(HOME_URL, html(HOME)); H.fetch.mockClear();
    expect(await find()).toMatchObject({ picture: { page: PAGE, src: O + '/m/both.jpg' }, searched: true });
  }, 90_000);
});

describe('a candidate page of the automatic search cannot be read: it is passed over, as a page that is not HTML is', () => {
  it.each(UNREADABLE)('a candidate that %s: the next candidate is read and gives the picture', async (_name, body, reason) => {
    site.set(SITEMAP, urlset(PAGE, WASL_URL)); site.set(PAGE, html(body)); site.set(WASL_URL, html(WASL)); site.set(WASL_PICTURE, picture());
    const o = await watched(() => find());
    expect(o.value).toMatchObject({ picture: { page: WASL_URL, src: WASL_PICTURE }, searched: true });
    expect(requested()).toEqual([ROBOTS, SITEMAP, PAGE, WASL_URL, WASL_PICTURE]); expect(H.reads).toEqual(['sitemap', 'page', 'page']);
    expect(unread()).toEqual([`[real cover] ${PAGE} could not be read (${reason})`]);
    expect(o.ms).toBeLessThan(reason === 'timed_out' ? H.limit! + SETTLE_MS : 2 * ROOMY_MS); expect(o.late).toBeLessThan(LATE_MS);
  }, 90_000);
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
    expect(o.ms).toBeLessThan(reason === 'timed_out' ? H.limit! + SETTLE_MS : ROOMY_MS); expect(o.late).toBeLessThan(LATE_MS);
  }, 60_000);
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
    expect(o.ms).toBeLessThan(ROOMY_MS); expect(o.late).toBeLessThan(LATE_MS);
  }, 60_000);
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

describe('each stalling page settles at the limit, and this process stays responsive (AC2, AC3)', () => {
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
    const given = expected === 'read' ? patient : hurried, added = !given.has(body); given.add(body);
    const o = await watched(call); if (added) given.delete(body);
    const limit = expected === 'read' ? PAGE_READ_MS : H.limit!;
    expect(o.ms).toBeLessThan(limit + SETTLE_MS); expect(o.late).toBeLessThan(LATE_MS);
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
    for (const o of [page, map]) { expect(o.ms).toBeGreaterThanOrEqual(PAGE_READ_MS - 20); expect(o.ms).toBeLessThan(PAGE_READ_MS + SETTLE_MS); expect(o.late).toBeLessThan(LATE_MS); }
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
  const cards = (n: number) => Array.from({ length: n }, (_, i) => `${O}/cards/${i}.jpg`);
  it(`a page gives ${MAX_SHARE_ADDRESSES} share images: one more is left out`, async () => {
    expect(MAX_SHARE_ADDRESSES).toBe(200);
    expect(await shareImages(sharePage(200), PAGE, SITE)).toEqual(cards(200));
    expect(await shareImages(sharePage(201), PAGE, SITE)).toEqual(cards(200));
    expect((await readPage(sharePage(201), PAGE, SITE)).shareKeys).toEqual(cards(200).map(c => c.replace('https://', '')));
    // Distinct ones count: the 201st address is given when an earlier one is there twice.
    expect(await shareImages(sharePage(201).replace('/cards/7.jpg', '/cards/6.jpg'), PAGE, SITE)).toEqual(cards(201).filter(c => !c.endsWith('/7.jpg')));
  });
  it('a share address that is too long to be one does not count towards them: the 200 after three such are all given', async () => {
    const body = sharePage(200).replace('<meta property="og:image"', [1, 2, 3].map(i => `<meta property="og:image" content="${addressOf(2001, `-${i}.jpg`)}">`).join('') + '<meta property="og:image"');
    expect(body.match(/og:image/g)).toHaveLength(203);
    expect(await shareImages(body, PAGE, SITE)).toEqual(cards(200));
    expect((await readPage(body, PAGE, SITE)).shareKeys).toEqual(cards(200).map(c => c.replace('https://', '')));
  });
  it(`an h1 and an entity’s name are given up to ${MAX_COVER_NAME_CHARS} characters and a longer one is cut there; an alt text up to ${MAX_COVER_ALT_CHARS}, and a longer one is cut to one character more, which says that it was longer`, async () => {
    expect([MAX_COVER_NAME_CHARS, MAX_COVER_ALT_CHARS]).toEqual([1000, 1000]);
    const read = (n: number) => page({ name: 'h'.repeat(n), title: 'A title', share: '', ld: { '@type': 'Place', name: 'n'.repeat(n), image: '/m/ld.jpg' }, main: `<img src="/m/img.jpg" alt="${'a'.repeat(n)}" width="1600" height="900">` });
    const at = await read(1000), over = await read(1001);
    expect([at.h1, at.entityNames[0], at.pictures[0].of, at.pictures[1].alt]).toEqual(['h'.repeat(1000), 'n'.repeat(1000), 'n'.repeat(1000), 'a'.repeat(1000)]);
    expect([over.h1, over.entityNames[0], over.pictures[0].of, over.pictures[1].alt]).toEqual(['h'.repeat(1000), 'n'.repeat(1000), 'n'.repeat(1000), 'a'.repeat(1001)]);
    expect((await read(100_000)).pictures[1].alt).toBe('a'.repeat(1001)); // however much longer
    expect(over.pictures.map(p => p.url)).toEqual(at.pictures.map(p => p.url)); // the pictures themselves are all still there
    // Measured as the caller is given them: white space run together and trimmed.
    expect((await page({ name: `  ${'h '.repeat(500)}  \n`, title: 'A title', share: '' })).h1).toBe('h '.repeat(500).trim());
  });
  it(`the names of a page’s entities end where together they would pass ${MAX_COVER_NAMES_CHARS} characters: the entities after that have no name, and still their pictures`, async () => {
    expect(MAX_COVER_NAMES_CHARS).toBe(100_000);
    const places = (n: number, length: number) => Array.from({ length: n }, (_, i) => ({ '@type': 'Place', name: String(i).padStart(length, 'n'), image: `/m/${i}.jpg` }));
    const read = async (ld: unknown) => { const facts = await page({ share: '', ld }); return { names: facts.entityNames.length, named: facts.pictures.filter(p => p.of).length, pictures: facts.pictures.length }; };
    expect(await read(places(100, 1000))).toEqual({ names: 100, named: 100, pictures: 100 });
    expect(await read(places(101, 1000))).toEqual({ names: 100, named: 100, pictures: 101 });
    // They end there: after a name that did not fit, one short enough to fit is not given either.
    expect(await read([...places(99, 1000), { '@type': 'Place', name: 'm'.repeat(995), image: '/m/a.jpg' }, { '@type': 'Place', name: 'Too long by five', image: '/m/b.jpg' }, { '@type': 'Place', name: 'Fits', image: '/m/c.jpg' }])).toEqual({ names: 100, named: 100, pictures: 102 });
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

// QA round 1, D1. The reader bounded how many things it answers and how long an address is, and the deciding that stays
// in this process was not linear in the rest: an alt text of 100,000 words held it 5.2 s, a name NFKD writes eighteen
// times as long 2.5 s, 500 sitemap addresses with such paths 1.4 s. Now the texts are bounded where they are read, and
// every loop over an answer gives the event loop a turn after TURN_MS of work.
describe('a long text or a dear address on a page of the site does not hold this process (QA D1)', () => {
  const FDFA = 'ﷺ'; // one character that NFKD writes as eighteen
  const NO_H1 = (ld: unknown) => `<!doctype html><html><head><title>x</title><script type="application/ld+json">${JSON.stringify(ld)}</script></head><body><p>No heading.</p></body></html>`;
  const candidate = (body: string) => { H.rows = [{ url: PAGE, title: 'Wasl 611', h1: 'Wasl 611' }]; site.set(PAGE, html(body)); };
  /** One call, and how often the event loop was given a turn meanwhile. */
  const paced = async <T>(call: () => Promise<T>) => { const turn = vi.spyOn(globalThis, 'setImmediate'); try { return { ...(await watched(call)), turns: turn.mock.calls.length }; } finally { turn.mockRestore(); } };

  it('an alt text of 100,000 one-letter words: the picture keeps the first 1,001 characters of it, the owner still gets the picture, the automatic search does not take it', async () => {
    const body = subjectPage({ share: '', main: `<img src="/m/front.jpg" alt="${'a '.repeat(100_000)}" width="1600" height="900">` });
    site.set(PAGE, html(body)); site.set(O + '/m/front.jpg', picture());
    const cut = 'a '.repeat(501).slice(0, 1001); // 501 words and the 500 spaces between them
    const read = await watched(() => readPage(body, PAGE, SITE));
    expect(read.value!.pictures).toEqual([{ url: O + '/m/front.jpg', alt: cut, from: 'img' }]);
    const mine = await watched(() => owner(PAGE, 'a')); // even for a subject every one of those words is
    expect(mine.value).toMatchObject({ page: PAGE, src: O + '/m/front.jpg', alt: cut });
    candidate(body); H.fetch.mockClear();
    const auto = await watched(() => find());
    expect(auto.value).toEqual({ picture: null, searched: true }); expect(requested()).toEqual([ROBOTS, PAGE]);
    for (const o of [read, mine, auto]) expect(o.late).toBeLessThan(LATE_MS); // 5.2 s for each of the last two before
  }, 30_000);
  it('an alt text is compared with the subject up to its 1,000 characters: one of exactly that many ties its picture, one character more does not', async () => {
    const alt = 'Wasl 611' + ' photo'.repeat(165) + ' a'; expect(alt).toHaveLength(MAX_COVER_ALT_CHARS);
    const tied = async (text: string) => (await subjectPictures(await readPage(subjectPage({ share: '', main: `<img src="/m/front.jpg" alt="${text}" width="1600" height="900">` }), PAGE, SITE), 'Wasl 611')).map(p => p.alt);
    expect(await tied(alt)).toEqual([alt]);
    expect(await tied(alt + 'n')).toEqual([]);
  });
  it('an entity’s name of 950,000 characters that NFKD writes eighteen times as long: it is nobody’s name, and its pictures are the page’s as before', async () => {
    const ld = { '@type': 'Place', name: FDFA.repeat(950_000), image: ['/m/a.jpg', '/m/b.jpg'] };
    const body = subjectPage({ share: '', ld }); expect(Buffer.byteLength(body)).toBeLessThan(PAGE_MAX_BYTES);
    site.set(PAGE, html(body)); site.set(O + '/m/a.jpg', picture());
    const read = await watched(() => readPage(body, PAGE, SITE));
    expect(read.value!.entityNames).toEqual([FDFA.repeat(1000)]); expect(read.value!.pictures.map(p => [p.url, p.of])).toEqual([[O + '/m/a.jpg', FDFA.repeat(1000)], [O + '/m/b.jpg', FDFA.repeat(1000)]]);
    const mine = await watched(() => owner(PAGE)); // 2.5 s before, and 767 MB
    expect(mine.value).toMatchObject({ page: PAGE, src: O + '/m/a.jpg' });
    // With no h1 the page is judged by that name (1.3 s before).
    const bare = NO_H1(ld); candidate(bare); H.fetch.mockClear();
    const auto = await watched(() => find());
    expect(auto.value).toEqual({ picture: null, searched: true }); expect(requested()).toEqual([ROBOTS, PAGE]);
    for (const o of [read, mine, auto]) expect(o.late).toBeLessThan(LATE_MS);
  }, 30_000);
  it('an h1 of the same 950,000 characters: the page is not the subject’s, and nothing is taken from it', async () => {
    const body = subjectPage({ name: FDFA.repeat(950_000), title: 'A title', share: '', main: '<img src="/m/front.jpg" alt="Wasl 611" width="1600" height="900">' });
    expect(Buffer.byteLength(body)).toBeLessThan(PAGE_MAX_BYTES);
    const read = await watched(() => readPage(body, PAGE, SITE));
    expect(read.value!.h1).toBe(FDFA.repeat(1000));
    candidate(body); site.set(O + '/m/front.jpg', picture());
    const auto = await watched(() => find()); // 1.3 s before
    expect(auto.value).toEqual({ picture: null, searched: true }); expect(requested()).toEqual([ROBOTS, PAGE]);
    for (const o of [read, auto]) expect(o.late).toBeLessThan(LATE_MS);
  }, 30_000);
  it('4,600 entities whose names NFKD writes eighteen times as long: the names that are given are put into words a few at a time', async () => {
    const ld = Array.from({ length: 4_600 }, (_, i) => ({ '@type': 'Place', name: FDFA.repeat(190) + i, image: [`/m/a${i}.jpg`, `/m/b${i}.jpg`] }));
    const body = subjectPage({ share: '', ld }), bare = NO_H1(ld); expect(Buffer.byteLength(body)).toBeLessThan(PAGE_MAX_BYTES);
    site.set(PAGE, html(body)); site.set(O + '/m/a0.jpg', picture());
    const mine = await paced(() => owner(PAGE)); // 2 s before
    expect(mine.value).toMatchObject({ page: PAGE, src: O + '/m/a0.jpg' });
    candidate(bare); H.fetch.mockClear();
    const auto = await paced(() => find()); // 1 s before
    expect(auto.value).toEqual({ picture: null, searched: true }); expect(requested()).toEqual([ROBOTS, PAGE]);
    // 518 names of 191 to 193 characters come to 99,864: some 120 ms of work on the machine this was written on.
    for (const o of [mine, auto]) { expect(o.late).toBeLessThan(LATE_MS); expect(o.turns).toBeGreaterThanOrEqual(2); }
  }, 30_000);
  it('5,000 entities with two pictures each on internationalised hosts of the site: all 10,000 are listed, a few milliseconds’ worth at a time', async () => {
    const body = subjectPage({ share: '', ld: Array.from({ length: 5_000 }, (_, i) => ({ '@type': 'Place', name: `Place ${i}`, image: [`https://${'ü'.repeat(60)}a${i}.lived.ae/x.jpg`, `https://${'ü'.repeat(60)}b${i}.lived.ae/x.jpg`] })) });
    expect(Buffer.byteLength(body)).toBeLessThan(PAGE_MAX_BYTES);
    const read = await paced(() => readPage(body, PAGE, SITE)); // 0.46 s before
    expect(read.value!.pictures).toHaveLength(10_000); expect(read.value!.pictures[9_999]).toMatchObject({ from: 'ld', of: 'Place 4999' }); expect(new URL(read.value!.pictures[9_999].url).hostname).toMatch(/^xn--b4999-.+\.lived\.ae$/);
    expect(read.late).toBeLessThan(LATE_MS); expect(read.turns).toBeGreaterThanOrEqual(3);
  }, 30_000);

  // A sitemap's addresses stay as long as an address may be, so what they cost here is paced and not bounded: 2.7 ms
  // for one whose last segment is 1,970 characters that NFKD writes eighteen times as long.
  const DEAR = (n: number) => urlset(...Array.from({ length: n }, (_, i) => `/${FDFA.repeat(1_970)}${i}`));
  it(`a sitemap of 300 addresses that are dear to put into words: the event loop gets a turn after every ${TURN_MS} ms of them, however few they are`, async () => {
    site.set(SITEMAP, DEAR(300));
    const o = await paced(() => find());
    expect(o.value).toEqual({ picture: null, searched: true }); expect(requested()).toEqual([ROBOTS, SITEMAP]);
    expect(o.late).toBeLessThan(LATE_MS); expect(o.turns).toBeGreaterThanOrEqual(5); // 0.8 s of work in one piece before: by count, the first turn came after 5,000 addresses
  }, 30_000);
  it.each([['of pages', 'url', 'urlset'], ['of sitemaps', 'sitemap', 'sitemapindex']])('a sitemap of 600 addresses %s that are dear to tell from the business’s own (internationalised hosts): a turn after every 10 ms of those too', async (_name, entry, root) => {
    // On another site, so that telling whose they are is all the work there is: 0.4 ms each.
    const body = `<${root}>${Array.from({ length: 600 }, (_, i) => `<${entry}><loc>https://${'ü'.repeat(1_900)}${i}.other.example/x</loc></${entry}>`).join('')}</${root}>`;
    expect(Buffer.byteLength(body)).toBeLessThan(PAGE_MAX_BYTES); site.set(SITEMAP, xml(body));
    const o = await paced(() => find());
    expect(o.value).toEqual({ picture: null, searched: true }); expect(requested()).toEqual([ROBOTS, SITEMAP]);
    expect(o.late).toBeLessThan(LATE_MS); expect(o.turns).toBeGreaterThanOrEqual(5);
  }, 30_000);
  // QA of the integrated branch, F1. Sitemaps waited in a queue that took every address an index named, also one read
  // already, and passing those over had no turn in it: an index naming itself 100,000 times held this process 7.9 s.
  it('a sitemap index that names itself 95,000 times is read once, and nothing is left to pass over', async () => {
    const body = `<sitemapindex>${'<sitemap><loc>/s</loc></sitemap>'.repeat(95_000)}</sitemapindex>`; expect(Buffer.byteLength(body)).toBeLessThan(PAGE_MAX_BYTES);
    site.set(ROBOTS, text('Sitemap: /s\n')); site.set(O + '/s', xml(body));
    const o = await paced(() => find());
    expect(o.value).toEqual({ picture: null, searched: true }); expect(requested()).toEqual([ROBOTS, O + '/s']);
    expect(o.late).toBeLessThan(LATE_MS);
  }, 30_000);
  it('an index that names 60,000 other sitemaps: the first three are read after it, four sitemaps in all, in the order they were named', async () => {
    const child = (i: number) => `${O}/maps/${i}.xml`;
    const body = `<sitemapindex>${Array.from({ length: 60_000 }, (_, i) => `<sitemap><loc>${child(i % 2 ? i : 0)}</loc></sitemap><sitemap><loc>/maps/${i}.xml</loc></sitemap>`).join('')}</sitemapindex>`;
    expect(Buffer.byteLength(body)).toBeGreaterThan(PAGE_MAX_BYTES); // more than is fetched of one: what matters is how many it names
    site.set(SITEMAP, xml(body)); site.set(child(0), urlset(`${O}/places/elsewhere`)); site.set(child(2), urlset(WASL_URL)); site.set(child(3), urlset(PAGE));
    site.set(WASL_URL, html(WASL)); site.set(WASL_PICTURE, picture()); good(); // the fifth sitemap lists a page that would be found first, by its shorter address
    const o = await paced(() => find());
    expect(o.value).toMatchObject({ picture: { page: WASL_URL, src: WASL_PICTURE }, searched: true });
    expect(requested()).toEqual([ROBOTS, SITEMAP, child(0), child(1), child(2), WASL_URL, WASL_PICTURE]); // child(1) is not there (404); child(3) is never asked for
    expect(o.late).toBeLessThan(LATE_MS);
  }, 30_000);
  it('a robots.txt that names 20,000 sitemaps, most of them twice: the first four on the business’s own site are asked for, each once', async () => {
    const lines = Array.from({ length: 20_000 }, (_, i) => `Sitemap: ${i % 3 === 0 ? 'https://other.example' : O}/maps/${i % 3 === 1 ? 1 : i}.xml`);
    site.set(ROBOTS, text(lines.join('\n') + '\n'));
    const o = await paced(() => find());
    expect(o.value).toEqual({ picture: null, searched: true });
    expect(requested()).toEqual([ROBOTS, `${O}/maps/1.xml`, `${O}/maps/2.xml`, `${O}/maps/5.xml`, `${O}/maps/8.xml`]);
    expect(o.late).toBeLessThan(LATE_MS);
  }, 30_000);
  it('the automatic search stops where it is when its budget is over: no address is looked at after that, and the search counts as unfinished', async () => {
    site.set(SITEMAP, DEAR(300));
    // The budget is this test's to end: it ends inside the third turn the search gives, with nearly all of the
    // addresses still to put into words. Each address that is put into words is decoded once (slugTokens), and a
    // search that went on would give a turn for every 10 ms of them.
    const budget = new AbortController(), realImmediate = globalThis.setImmediate, realDecode = globalThis.decodeURIComponent; let turns = 0, turnsAfter = 0, decoded = 0, decodedAfter = 0;
    const timeout = vi.spyOn(AbortSignal, 'timeout').mockReturnValue(budget.signal);
    const turn = vi.spyOn(globalThis, 'setImmediate').mockImplementation(((fn: (...args: unknown[]) => void, ...args: unknown[]) => { if (budget.signal.aborted) turnsAfter++; else if (++turns === 3) budget.abort(); return realImmediate(fn, ...args); }) as typeof setImmediate);
    const decode = vi.spyOn(globalThis, 'decodeURIComponent').mockImplementation(text => { if (budget.signal.aborted) decodedAfter++; else decoded++; return realDecode(text); });
    try {
      expect(await find()).toEqual({ picture: null, searched: false });
      expect(timeout).toHaveBeenCalledTimes(1); expect(turns).toBe(3);
      expect(decoded).toBeLessThan(300); expect([turnsAfter, decodedAfter]).toEqual([0, 0]);
      expect(requested()).toEqual([ROBOTS, SITEMAP]);
    } finally { timeout.mockRestore(); turn.mockRestore(); decode.mockRestore(); }
  }, 30_000);
});

describe('a subject is confirmed by an h1, a name and an alt text as before on a page that also carries over-long ones', () => {
  const LONG = 'Wasl 611 ' + 'and more '.repeat(200); // 1,809 characters
  const ld = [{ '@type': 'Place', name: LONG, image: '/m/long-name.jpg' }, { '@type': 'Place', name: 'Wasl 611', image: '/m/named.jpg' }];
  const imgs = `<img src="/m/long-alt.jpg" alt="${LONG}" width="1600" height="900"><img src="/m/front.jpg" alt="Wasl 611 · photo 1" width="1600" height="900">`;
  const bare = (h1: string, body: string, data?: unknown) => `<!doctype html><html><head><title>x</title>${data ? `<script type="application/ld+json">${JSON.stringify(data)}</script>` : ''}</head><body>${h1}${body}</body></html>`;
  const pictures = () => { for (const file of ['long-name', 'named', 'long-alt', 'front']) site.set(`${O}/m/${file}.jpg`, picture()); };
  it('by its h1: the entity with the subject’s name and the picture whose alt names it are the subject’s, and no other', async () => {
    const body = bare('<h1>Wasl 611</h1>', imgs, ld);
    const facts = await readPage(body, PAGE, SITE);
    expect(await namesSubject(facts, 'Wasl 611')).toBe(true);
    expect((await subjectPictures(facts, 'Wasl 611')).map(p => [p.from, p.url, p.alt])).toEqual([['ld', O + '/m/named.jpg', ''], ['img', O + '/m/front.jpg', 'Wasl 611 · photo 1']]);
    expect(facts.pictures.map(p => p.alt)).toEqual(['', '', LONG.trim().slice(0, 1001), 'Wasl 611 · photo 1']); // the over-long alt is there, cut
    H.rows = [{ url: PAGE, title: 'Wasl 611', h1: 'Wasl 611' }]; site.set(PAGE, html(body)); pictures();
    expect(await find()).toMatchObject({ picture: { page: PAGE, src: O + '/m/named.jpg' }, searched: true });
    expect(await owner(PAGE)).toMatchObject({ page: PAGE, src: O + '/m/named.jpg' });
  });
  it('by an entity’s name, on a page with no h1', async () => {
    const body = bare('', imgs, ld);
    expect(await namesSubject(await readPage(body, PAGE, SITE), 'Wasl 611')).toBe(true);
    H.rows = [{ url: PAGE, title: 'Wasl 611', h1: '' }]; site.set(PAGE, html(body)); pictures();
    expect(await find()).toMatchObject({ picture: { page: PAGE, src: O + '/m/named.jpg' }, searched: true });
  });
  it('by an alt text, when no entity has the subject’s name', async () => {
    const body = bare('<h1>Wasl 611</h1>', imgs, [ld[0]]);
    H.rows = [{ url: PAGE, title: 'Wasl 611', h1: 'Wasl 611' }]; site.set(PAGE, html(body)); pictures();
    expect(await find()).toMatchObject({ picture: { page: PAGE, src: O + '/m/front.jpg', alt: 'Wasl 611 · photo 1' }, searched: true });
  });
  // QA of the integrated branch, F2. An over-long alt came back empty, and an empty alt is replaced by the alt of a
  // later mention of the same picture: a picture the page first labels as another place became the subject's.
  it('an alt text too long to name anybody is still the picture’s alt: a later <img> of the same picture does not name it instead', async () => {
    const other = 'Wasl 611 Annex seen from the car park' + ' word'.repeat(240); expect(other.length).toBeGreaterThan(MAX_COVER_ALT_CHARS);
    const img = (alt: string) => `<img src="/m/a.jpg" alt="${alt}" width="1600" height="900">`;
    const twice = (first: string) => bare('<h1>Wasl 611</h1>', `${img(first)}<p>…</p>${img('Wasl 611')}`);
    const tied = async (first: string) => (await subjectPictures(await readPage(twice(first), PAGE, SITE), 'Wasl 611')).map(p => p.alt);
    const facts = await readPage(twice(other), PAGE, SITE);
    expect(facts.pictures).toEqual([{ url: O + '/m/a.jpg', alt: other.slice(0, 1001), from: 'img' }]);
    expect(await tied(other)).toEqual([]);
    expect(await tied(other.slice(0, 900))).toEqual([]); // as when the first alt is short enough to be read whole
    expect(await tied('')).toEqual(['Wasl 611']); // and a picture whose first mention has no alt at all takes the later one, as before
    H.rows = [{ url: PAGE, title: 'Wasl 611', h1: 'Wasl 611' }]; site.set(PAGE, html(twice(other))); site.set(O + '/m/a.jpg', picture());
    expect(await find()).toEqual({ picture: null, searched: true }); expect(requested()).toEqual([ROBOTS, PAGE]);
    // The owner's picture comes with that alt, of which a cover keeps 200 characters: the same 200 as of the whole.
    expect(await owner(PAGE)).toMatchObject({ page: PAGE, src: O + '/m/a.jpg', alt: other.slice(0, 1001) });
    // By itself, whatever its words are: 1,004 characters of the subject's name and generic words.
    expect(altNamesSubject('Wasl 611' + ' photo'.repeat(166), nameTokens('Wasl 611'))).toBe(false);
  });
  it('a text that was cut is nobody’s name: the subject’s name, a thousand characters that are no words, and then another word, is another place', async () => {
    const annex = `Wasl 611 ${'·'.repeat(1000)} Annex`;
    // As an h1: what is left of it after the cut would read "Wasl 611".
    const byH1 = await readPage(bare(`<h1>${annex}</h1>`, imgs), PAGE, SITE);
    expect(byH1.h1).toHaveLength(MAX_COVER_NAME_CHARS); expect(byH1.h1.replace(/·/g, '').trim()).toBe('Wasl 611');
    expect(await namesSubject(byH1, 'Wasl 611')).toBe(false);
    // As an entity's name: it does not confirm a page with no h1, and its picture is not the subject's.
    const byName = await readPage(bare('', '', { '@type': 'Place', name: annex, image: '/m/annex.jpg' }), PAGE, SITE);
    expect(await namesSubject(byName, 'Wasl 611')).toBe(false);
    expect(await subjectPictures(await readPage(bare('<h1>Wasl 611</h1>', '', { '@type': 'Place', name: annex, image: '/m/annex.jpg' }), PAGE, SITE), 'Wasl 611')).toEqual([]);
    // Short of the cut, the same texts are whole and are still another place's.
    const whole = `Wasl 611 ${'·'.repeat(980)} Annex`; expect(whole.length).toBeLessThan(MAX_COVER_NAME_CHARS);
    expect(await namesSubject(await readPage(bare(`<h1>${whole}</h1>`, ''), PAGE, SITE), 'Wasl 611')).toBe(false);
  });
  it('a text one character short of the cut is whole: an h1 or a name of 999 characters that is the subject’s confirms it, one of 1,000 does not', async () => {
    const padded = (length: number) => `Wasl 611 ${'·'.repeat(length - 'Wasl 611 '.length)}`;
    expect([padded(999).length, padded(1000).length]).toEqual([999, MAX_COVER_NAME_CHARS]);
    const byH1 = async (length: number) => namesSubject(await readPage(bare(`<h1>${padded(length)}</h1>`, ''), PAGE, SITE), 'Wasl 611');
    expect([await byH1(999), await byH1(1000)]).toEqual([true, false]);
    const named = (length: number) => readPage(bare('', '', { '@type': 'Place', name: padded(length), image: '/m/named.jpg' }), PAGE, SITE);
    expect([await namesSubject(await named(999), 'Wasl 611'), await namesSubject(await named(1000), 'Wasl 611')]).toEqual([true, false]);
    expect([(await subjectPictures(await named(999), 'Wasl 611')).length, (await subjectPictures(await named(1000), 'Wasl 611')).length]).toEqual([1, 0]);
  });
});

describe('what a page is for real covers is decided in this process, on the reader’s answer (pageFacts)', () => {
  const answer = (o: Partial<CoverPageRead>): CoverPageRead => ({ entities: [], h1: '', ogType: '', imgs: [], share: [], ...o });
  it('pictures in order: structured data of entities that are not generic, then <img>, then share images; own-site only, each once', async () => {
    const facts = await pageFacts(answer({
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
  it('an article by og:type, by an entity’s type or by the address; a listing by the address or by an entity’s type', async () => {
    const kinds = async (o: Partial<CoverPageRead>, url = PAGE) => { const f = await pageFacts(answer(o), url, SITE); return [f.article, f.listing]; };
    expect(await kinds({})).toEqual([false, false]);
    expect(await kinds({ ogType: 'Article' })).toEqual([true, false]);
    expect(await kinds({ entities: [{ types: ['NewsArticle'], name: '', images: [] }] })).toEqual([true, false]);
    expect(await kinds({ entities: [{ types: ['WebPage', 'CollectionPage'], name: '', images: [] }] })).toEqual([false, true]);
    expect(await kinds({}, O + '/blog/a-post')).toEqual([true, false]);
    expect(await kinds({}, O + '/tag/wasl-611')).toEqual([false, true]);
  });
});

// QA of the integrated branch, F3 and F4. Each loop over an answer asks its pace before every item. Here the pace is
// the test's: always due, so every item of a paced loop takes one turn and the turns are the items looked at. No clock
// is in it, and no machine.
describe('every loop over an answer asks its pace before each item', () => {
  const answer = (o: Partial<CoverPageRead>): CoverPageRead => ({ entities: [], h1: '', ogType: '', imgs: [], share: [], ...o });
  /** `endsAt`: the budget is over at that turn, and no turn is taken after it. */
  const counting = (endsAt = Infinity) => { const pace = { turns: 0, due: () => true, turn: async () => pace.turns < endsAt && ++pace.turns < endsAt }; return pace; };
  const READ = answer({
    entities: [{ types: ['Place', 'TouristAttraction'], name: 'Wasl 611', images: ['/m/a.jpg', '/m/b.jpg'] }, { types: ['Organization'], name: 'Lived', images: ['/m/office.jpg'] }],
    imgs: [{ address: '/m/c.jpg', alt: 'Wasl 611' }], share: ['/m/card-1.jpg', '/m/card-2.jpg', '/m/card-3.jpg'],
  });
  it('pageFacts: the types of its entities, the pictures it mentions, its share keys', async () => {
    const pace = counting(), facts = await pageFacts(READ, PAGE, SITE, pace);
    // Three types; six mentions (two pictures of the entity that is not generic, one <img>, three share images); three share keys.
    expect(pace.turns).toBe(3 + 6 + 3);
    expect(facts).toEqual(await pageFacts(READ, PAGE, SITE)); expect(facts.pictures).toHaveLength(6); expect(facts.shareKeys).toHaveLength(3);
  });
  it('pageFacts, a budget that ends: it stops where it is, with what it has', async () => {
    const pace = counting(6), facts = await pageFacts(READ, PAGE, SITE, pace); // over at the third mention
    expect(pace.turns).toBe(6); expect(facts.pictures.map(p => p.url)).toEqual([O + '/m/a.jpg', O + '/m/b.jpg']); expect(facts.shareKeys).toEqual([]);
    expect((await pageFacts(READ, PAGE, SITE, counting(2))).entityNames).toEqual([]); // over among the types: no entity is taken for specific on half its types
  });
  const page = (o: Partial<PageFacts>): PageFacts => ({ h1: '', entityNames: [], article: false, listing: false, pictures: [], offSite: [], shareKeys: [], ...o });
  it('namesSubject: the names, up to the one that is the subject’s; none when the page has an h1', async () => {
    const names = page({ entityNames: ['Wasl 610', 'Wasl 612', 'Wasl 611', 'Wasl 613'] });
    let pace = counting(); expect(await namesSubject(names, 'Wasl 611', pace)).toBe(true); expect(pace.turns).toBe(3);
    pace = counting(); expect(await namesSubject(names, 'Wasl 614', pace)).toBe(false); expect(pace.turns).toBe(4);
    pace = counting(); expect(await namesSubject({ ...names, h1: 'Wasl 611' }, 'Wasl 611', pace)).toBe(true); expect(pace.turns).toBe(0);
    pace = counting(3); expect(await namesSubject(names, 'Wasl 611', pace)).toBe(false); // the budget ended before the third name was looked at
  });
  it('subjectPictures: every picture of the page', async () => {
    const facts = await pageFacts(READ, PAGE, SITE);
    let pace = counting(); expect((await subjectPictures(facts, 'Wasl 611', pace)).map(p => p.url)).toEqual([O + '/m/a.jpg', O + '/m/b.jpg', O + '/m/c.jpg']); expect(pace.turns).toBe(6);
    pace = counting(2); expect((await subjectPictures(facts, 'Wasl 611', pace)).map(p => p.url)).toEqual([O + '/m/a.jpg']); // the budget ended at the second
  });
  it('the automatic search: each crawled address is put into words, and each candidate address is asked of robots.txt, at that pace', async () => {
    // Forty crawled pages named after the subject, every one of them forbidden by robots.txt, so all forty are asked
    // about and none is read. The clock moves 10 ms each time it is looked at: every item of a paced loop is due a turn.
    const N = 40;
    H.rows = Array.from({ length: N }, (_, i) => ({ url: `${O}/places/wasl-611-${i}`, title: 'Wasl 611', h1: 'Wasl 611' }));
    site.set(ROBOTS, text('User-agent: *\nDisallow: /places/\n'));
    let at = 0; const clock = vi.spyOn(performance, 'now').mockImplementation(() => (at += TURN_MS)), turn = vi.spyOn(globalThis, 'setImmediate');
    try {
      expect(await find()).toEqual({ picture: null, searched: true });
      expect(turn.mock.calls.length).toBe(2 * N); // forty addresses put into words, forty candidates asked about
      expect(requested()).toEqual([ROBOTS]);
    } finally { clock.mockRestore(); turn.mockRestore(); }
  });
  it('the owner’s path does not stop at its budget: with the budget over once the page has answered, its pictures are still listed, and the answer is "could not reach", not "no picture"', async () => {
    good();
    const budget = new AbortController(), timeout = vi.spyOn(AbortSignal, 'timeout').mockReturnValue(budget.signal), served = H.fetch.getMockImplementation()!;
    H.fetch.mockImplementation(async (address: URL, o: any) => { const answer = await served(address, o); if (address.href === PAGE) budget.abort(); return answer; });
    try {
      const o = await watched(() => owner(PAGE));
      expect(code(o)).toBe('unreachable'); expect(requested()).toEqual([PAGE, O + '/m/front.jpg']); // the picture was found on the page, and asked for too late
    } finally { timeout.mockRestore(); }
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
