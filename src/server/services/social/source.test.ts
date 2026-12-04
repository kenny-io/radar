// Reading the page behind a URL a pack is written from (readUrl), when the page reader cannot read it: a page that
// stalls, one that runs the reader out of memory, one cheerio throws on. Then the stalling pages one by one: how long
// the call takes, and that this process stays responsive meanwhile. The web is a table of addresses behind node's own
// request and the reader is the real one. A page that has to run out of time (`hurried`) gets one second here instead
// of five, so a stalling page costs one, and two calls at the end run at the real limit. A page that has to fail by
// itself is not hurried (ROOMY_MS): the out-of-memory page ends a reader by itself in about a second, then a second
// one, and on a crowded machine in more than a document's five, and must not be cut short and mistaken for a stall. A
// page that has to be read with the limit every page gets is `patient`.
// cheerio is replaced by something that throws: nothing in this process may call it.
import { EventEmitter } from 'node:events';
import { Readable } from 'node:stream';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
const H = vi.hoisted(() => ({ request: vi.fn(), limit: 1000 as number | undefined, hurried: (_text: string): boolean => false, patient: (_text: string): boolean => false, broken: false, idleMs: undefined as number | undefined, reads: 0, parsed: 0 }));
vi.mock('../../db', () => ({ db: {}, schema: {} }));
vi.mock('@/server/env', () => ({ env: { devStubs: false, crawlerUserAgent: 'RadarBot/1.0 (+https://radar.test/bot)' } }));
vi.mock('node:https', async original => { const real = await original<typeof import('node:https')>(); return { ...real, default: { ...real, request: H.request }, request: H.request }; });
vi.mock('node:http', async original => { const real = await original<typeof import('node:http')>(); return { ...real, default: { ...real, request: H.request }, request: H.request }; });
vi.mock('cheerio', () => ({ load: () => { H.parsed++; throw new Error('cheerio was called in this process'); } }));
vi.mock('../analysis/pageReader', async original => {
  const real = await original<typeof import('../analysis/pageReader')>();
  const { ROOMY_MS } = await import('../analysis/watched.fixtures');
  return { ...real, readSocialPage: (html: string) => {
    H.reads++;
    // `broken`: the reader cannot run, whatever the page.
    if (H.broken) return Promise.reject(new Error('The page reader could not run: spawn EAGAIN'));
    return real.readSocialPage(html, { timeoutMs: H.hurried(html) ? H.limit : H.patient(html) ? real.PAGE_READ_MS : ROOMY_MS, idleMs: H.idleMs });
  } };
});

import { RadarError } from '../../errors';
import { URL_READ_ERROR, extractPage, readUrl } from './source';
import { PAGE_READ_MS, PageUnreadable } from '../analysis/pageReader';
import { ordinary, stalling } from '../analysis/stalling.fixtures';
import { LATE_MS, ROOMY_MS, SETTLE_MS, WELL_INSIDE_MS, watched, type Watched } from '../analysis/watched.fixtures';

const AT = 'https://news.example/a-post';
// Three ways to be unreadable. Each is far past what it takes: the first needs 24 s to parse, the second builds 90 million elements.
const STALLS = stalling.nestedDivs(), OUT_OF_MEMORY = stalling.openFonts(30_000);
const THROWS = `<!doctype html><html><head></head><body><article><p>${'<span>'.repeat(12_000)}text</p></article></body></html>`; // a paragraph too deep for its text to be collected
const ARTICLE = '<!doctype html><html><head><title>A post</title><meta name="description" content="About the post."></head><body><article><h1>A post</h1><p>What the post says, in a sentence or two.</p></article></body></html>';
/** Pages that have to run out of time: these get this file's limit. */
const hurried = new Set<string>([STALLS]);
/** Pages that have to be read with the limit every page gets. */
const patient = new Set<string>();
H.hurried = text => hurried.has(text); H.patient = text => patient.has(text);

type Served = { type?: string; body: string; status?: number };
let web: Record<string, Served> = {};
let asked: string[] = [];
/** node's request, answered from the table. An address that is not in it gives no answer. */
function request(url: URL, _options: unknown, onResponse: (res: any) => void) {
  const req = new EventEmitter() as any;
  req.destroy = (error?: Error) => { if (error) queueMicrotask(() => req.emit('error', error)); };
  req.end = () => {
    asked.push(url.href);
    const file = web[url.href];
    if (!file) { queueMicrotask(() => req.emit('error', new Error('connect ECONNREFUSED'))); return; }
    const res = Readable.from([Buffer.from(file.body)]) as any;
    res.statusCode = file.status ?? 200; res.headers = { 'content-type': file.type ?? 'text/html; charset=utf-8' };
    onResponse(res);
  };
  return req;
}
const serve = (body: string, type?: string) => { web = { [AT]: { body, type } }; };

let error: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  H.request.mockReset(); H.request.mockImplementation(request); H.limit = 1000; H.broken = false; H.idleMs = undefined; H.reads = 0; web = {}; asked = [];
  error = vi.spyOn(console, 'error').mockImplementation(() => {});
  return () => { error.mockRestore(); };
});
// The reader is stopped, as thirty idle seconds would stop it.
afterAll(async () => { H.broken = false; H.idleMs = 1; await extractPage(''); });

/** What was logged about a page that could not be read. */
const unread = () => error.mock.calls.filter(call => call[0] === '[social] url read failed').map(call => call.slice(1).join(' '));
const couldNotRead = (o: Watched<unknown>) => o.error instanceof RadarError && o.error.userMessage === URL_READ_ERROR;

describe('a page that can be read grounds a pack as before', () => {
  it('its title, description and text, and the address it answered from', async () => {
    serve(ARTICLE);
    expect(await readUrl(AT)).toEqual({ headline: 'A post', brief: 'Page title: A post\nDescription: About the post.\nContent:\n## A post\nWhat the post says, in a sentence or two.', link: AT });
    expect(asked).toEqual([AT]); expect(H.reads).toBe(1); expect(unread()).toEqual([]);
  });
  it('a text/plain source is not a page: it is not given to the reader, whatever is in it', async () => {
    serve(OUT_OF_MEMORY, 'text/plain');
    const o = await watched(() => readUrl(AT));
    expect(o.value).toMatchObject({ link: AT }); expect((o.value as any).brief).toHaveLength('Page title: \nContent:\n'.length + 3500);
    expect(H.reads).toBe(0); expect(o.ms).toBeLessThan(1000); expect(o.late).toBeLessThan(LATE_MS);
  });
});

describe('the page cannot be read: Radar couldn’t read that page', () => {
  it.each([['stalls', STALLS, 'timed_out'], ['runs the reader out of memory', OUT_OF_MEMORY, 'crashed'], ['makes cheerio throw', THROWS, 'failed']] as const)('a page that %s: RadarError(URL_READ_ERROR), and the next page is read', async (_name, body, reason) => {
    serve(body);
    const o = await watched(() => readUrl(AT));
    expect(o.error).toBeInstanceOf(RadarError); expect(o.error.userMessage).toBe('Radar couldn’t read that page. Check the link and try again.'); expect(o.error.status).toBe(400);
    expect(asked).toEqual([AT]); expect(H.reads).toBe(1);
    expect(unread()).toHaveLength(1); expect(unread()[0]).toContain(`news.example The document could not be read: ${reason}`);
    expect(o.ms).toBeLessThan(reason === 'timed_out' ? H.limit! + SETTLE_MS : 2 * ROOMY_MS); expect(o.late).toBeLessThan(LATE_MS);
    // This process is still here, and so is a reader.
    serve(ARTICLE);
    expect(await readUrl(AT)).toMatchObject({ headline: 'A post', link: AT });
  }, 90_000);
  it('extractPage itself rejects with the reader’s PageUnreadable, which readUrl turns into the message above', async () => {
    const o = await watched(() => extractPage(STALLS));
    expect(o.error).toBeInstanceOf(PageUnreadable); expect(o.error.reason).toBe('timed_out');
    expect(await extractPage(ARTICLE)).toEqual({ title: 'A post', description: 'About the post.', text: '## A post\nWhat the post says, in a sentence or two.' });
  }, 30_000);
  it('the reader cannot run: that is Radar’s fault, not the page’s. The plain Error is thrown on, not the message for a page that could not be read', async () => {
    serve(ARTICLE); H.broken = true;
    const o = await watched(() => readUrl(AT));
    expect(o.error).not.toBeInstanceOf(RadarError); expect(o.error).not.toBeInstanceOf(PageUnreadable); expect(o.error?.message).toBe('The page reader could not run: spawn EAGAIN');
    expect(unread()).toEqual([]);
  });
});

describe('each stalling page settles at the limit, and this process stays responsive (AC2, AC3)', () => {
  // What each page cost in this process before is in .factory/cheerio-users-reader/brief.md. `unreadable`: far past the
  // limit there (85,000 links took over ten seconds). `either`: about two seconds there, so with this file's one
  // second it is not read, and with the real five it is. `read`: a fraction of a second, and read here with the real limit.
  const PAGES: [string, () => string, 'unreadable' | 'either' | 'read'][] = [
    ['100,000 style elements', stalling.styleElements, 'unreadable'],
    ['85,000 links', ordinary.links, 'unreadable'],
    ['header SVG nested 64,000 deep', stalling.deepHeaderSvg, 'unreadable'],
    ['64,000 nested divs', stalling.nestedDivs, 'unreadable'],
    ['100,000 nested spans', stalling.nestedSpans, 'unreadable'],
    ['a loc inside 64,000 nested url elements, as a page', stalling.nestedSitemap, 'unreadable'],
    ['16,000 nested divs, then 16,000 images', stalling.nestedDivsThenImages, 'either'],
    ['60,000 images in a header', stalling.headerImages, 'read'],
  ];
  it.each(PAGES)('%s', async (_name, make, expected) => {
    const body = make(); serve(body); const given = expected === 'read' ? patient : hurried, added = !given.has(body); given.add(body);
    const o = await watched(() => readUrl(AT)); if (added) given.delete(body);
    const limit = expected === 'read' ? PAGE_READ_MS : H.limit!;
    expect(o.ms).toBeLessThan(limit + SETTLE_MS); expect(o.late).toBeLessThan(LATE_MS); expect(H.reads).toBe(1);
    if (expected !== 'either') expect(unread().length).toBe(expected === 'unreadable' ? 1 : 0);
    if (unread().length) { expect(couldNotRead(o)).toBe(true); expect(unread()[0]).toMatch(/could not be read: (timed_out|failed)/); if (unread()[0].includes('timed_out')) expect(o.ms).toBeGreaterThanOrEqual(limit - 20); }
    else expect(o.value).toMatchObject({ headline: 'x', link: AT }); // the page's title
  }, 20_000);
  it('with the limit every page gets (five seconds): 64,000 nested divs, and the 85,000 links that took ten seconds in this process before', async () => {
    expect(PAGE_READ_MS).toBe(5000); H.limit = undefined;
    for (const body of [STALLS, ordinary.links()]) {
      serve(body); hurried.add(body);
      const o = await watched(() => readUrl(AT)); if (body !== STALLS) hurried.delete(body);
      expect(couldNotRead(o)).toBe(true);
      expect(o.ms).toBeGreaterThanOrEqual(PAGE_READ_MS - 20); expect(o.ms).toBeLessThan(PAGE_READ_MS + SETTLE_MS); expect(o.late).toBeLessThan(LATE_MS);
    }
    expect(unread()).toHaveLength(2); for (const line of unread()) expect(line).toContain('timed_out');
  }, 30_000);
  it('a large ordinary page, a blog index of 4,000 cards, is read well inside the limit', async () => {
    const body = ordinary.blogIndex(); serve(body); patient.add(body);
    const blog = await watched(() => readUrl(AT)); patient.delete(body);
    expect(blog.value).toMatchObject({ headline: 'x', link: AT }); expect((blog.value as any).brief).toContain('## Post number 0: how to do the thing');
    expect(blog.ms).toBeLessThan(WELL_INSIDE_MS); expect(blog.late).toBeLessThan(LATE_MS); expect(unread()).toEqual([]);
  }, 20_000);
});

describe('nothing is parsed in this process (AC1)', () => {
  it('cheerio was not called in this process by anything above', () => { expect(H.parsed).toBe(0); });
});
