// The same results as before real covers, a pack's source and link verification read their documents through the page
// reader (AC6). The documents of sameAsBefore.fixtures.ts go through the public functions only: readPage, shareImages,
// pictureFromAddress, findSubjectPicture, extractPage, readUrl and checkLink. Everything they give, and what they asked
// of the site on the way, is compared with a stored record. The record was made by this very file on the commit named
// in it, where cheerio ran in this process:
//   git worktree add --detach <dir> <commit> && cd <dir> && npm ci
//   cp <here>/sameAsBefore.{test,fixtures}.ts src/server/services/
//   SAME_AS_BEFORE_RECORD=<commit> npx vitest run src/server/services/sameAsBefore.test.ts
// and the record it writes beside itself copied back. Nothing in here knows how a document is read: a result is
// awaited whether or not the function that gave it is asynchronous.
import { createHash } from 'node:crypto';
import { EventEmitter } from 'node:events';
import fs from 'node:fs';
import path from 'node:path';
import { Readable } from 'node:stream';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
const H = vi.hoisted(() => ({ fetchOwn: vi.fn(), rows: [] as any[], request: vi.fn(), report: vi.fn() }));
vi.mock('./realCover/fetch', async original => ({ ...(await original<typeof import('./realCover/fetch')>()), fetchOwn: H.fetchOwn }));
vi.mock('../db', () => ({
  db: { select: () => ({ from: () => ({ where: async () => H.rows }) }) },
  schema: { crawlPages: { businessId: 'businessId', url: 'url', title: 'title', h1: 'h1' } },
}));
vi.mock('./storage', () => ({ putObject: vi.fn(), objectKey: (bid: string, kind: string, ext: string) => `${bid}/${kind}/test.${ext}` }));
vi.mock('@/server/env', () => ({ env: { devStubs: false, crawlerUserAgent: 'RadarBot/1.0 (+https://radar.test/bot)' } }));
vi.mock('@/server/observability/failures', () => ({ reportFailure: H.report }));
vi.mock('node:https', async original => { const real = await original<typeof import('node:https')>(); return { ...real, default: { ...real, request: H.request }, request: H.request }; });
vi.mock('node:http', async original => { const real = await original<typeof import('node:http')>(); return { ...real, default: { ...real, request: H.request }, request: H.request }; });

import { createCanvas } from '@napi-rs/canvas';
import { SitePictureError } from './realCover/fetch';
import { probeImage } from './realCover/picture';
import { readPage, shareImages } from './realCover/page';
import { findSubjectPicture, pictureFromAddress, type FoundPicture } from './realCover/index';
import { extractPage, readUrl } from './social/source';
import { checkLink } from './backlinks/linkcheck';
import { AUTO, COVER_PAGES, LINKS, OWNER, SITE, SOCIAL_PAGES, URLS, type Answer, type LinkPage, type Served, type Site } from './sameAsBefore.fixtures';

const RECORD = path.join(__dirname, 'sameAsBefore.record.json');
const recording = process.env.SAME_AS_BEFORE_RECORD;
const KINDS = ['pages', 'owner', 'auto', 'social', 'urls', 'links'] as const;
type Kind = typeof KINDS[number];
type Record_ = { from: string } & { [K in Kind]: Record<string, unknown> };
const record: Record_ = recording ? { from: recording, pages: {}, owner: {}, auto: {}, social: {}, urls: {}, links: {} } : JSON.parse(fs.readFileSync(RECORD, 'utf8'));

/** The record keeps long values as their length and a digest, so it stays readable; the comparison is still exact. */
const sha = (s: string) => createHash('sha256').update(s).digest('hex');
function compact(value: unknown): unknown {
  if (typeof value === 'string') return value.length > 1000 ? { characters: value.length, sha256: sha(value) } : value;
  if (Array.isArray(value)) return value.length > 150 ? { entries: value.length, sha256: sha(JSON.stringify(value)) } : value.map(compact);
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, compact(v)]));
  return value;
}
const same = (kind: Kind, name: string, got: unknown) => {
  const value = JSON.parse(JSON.stringify(compact(got)));
  if (recording) { record[kind][name] = value; return; }
  expect(record[kind]).toHaveProperty([name]);
  expect(value).toEqual(record[kind][name]);
};

// The business's own site, behind the guarded request real covers make. It honours the request count and the deadline
// as the real one does; an address it does not have answers 404.
let asked: string[] = [];
let site: Site = {};
const pictures = new Map<string, Buffer>();
function pictureOf(w: number, h: number, type: 'image/png' | 'image/jpeg' | 'image/webp') {
  const key = `${w}x${h} ${type}`;
  if (!pictures.has(key)) {
    const canvas = createCanvas(w, h); const ctx = canvas.getContext('2d'); ctx.fillStyle = '#1f4d3a'; ctx.fillRect(0, 0, w, h); ctx.fillStyle = '#f2b544'; ctx.fillRect(w / 4, h / 4, w / 2, h / 2);
    pictures.set(key, canvas.toBuffer(type as 'image/png'));
  }
  return pictures.get(key)!;
}
function ownAnswer(address: URL, o: { requests: { left: number }; signal: AbortSignal }) {
  asked.push(address.href);
  if (o.requests.left-- <= 0 || o.signal.aborted) throw new SitePictureError('unreachable');
  const hit: Answer | undefined = site[address.href];
  if (!hit) throw new SitePictureError('unreachable', undefined, 404);
  if ('down' in hit) throw new SitePictureError('unreachable');
  if ('status' in hit) throw new SitePictureError('unreachable', undefined, hit.status);
  if ('picture' in hit) return { url: address.href, type: hit.picture[2] ?? 'image/png', body: pictureOf(hit.picture[0], hit.picture[1], hit.picture[2] ?? 'image/png') };
  if ('html' in hit) return { url: hit.url ?? address.href, type: 'text/html; charset=utf-8', body: Buffer.from(hit.html) };
  if ('xml' in hit) return { url: address.href, type: 'application/xml', body: Buffer.from(hit.xml) };
  return { url: address.href, type: 'text/plain', body: Buffer.from(hit.text) };
}
/** A found picture without its bytes: where it came from and what the stored file is. */
const found = (p: FoundPicture | null) => (p ? { page: p.page, src: p.src, w: p.w, h: p.h, fit: p.fit, alt: p.alt, png: (({ type, width, height, complete }) => ({ type, width, height, complete }))(probeImage(p.png)!) } : null);

// The web a pack's source is read from: node's own request, answered from a table.
let web: Record<string, Served> = {};
function webRequest(url: URL, _options: unknown, onResponse: (res: any) => void) {
  const req = new EventEmitter() as any;
  req.destroy = (error?: Error) => { if (error) queueMicrotask(() => req.emit('error', error)); };
  req.end = () => {
    asked.push(url.href);
    const file = web[url.href];
    if (!file || file.fail) { queueMicrotask(() => req.emit('error', new Error('connect ECONNREFUSED'))); return; }
    const res = Readable.from(file.body === undefined ? [] : [Buffer.from(file.body)]) as any;
    res.statusCode = file.status ?? 200; res.headers = { ...(file.type ? { 'content-type': file.type } : {}), ...(file.redirect ? { location: file.redirect } : {}) };
    onResponse(res);
  };
  return req;
}

// The page a link is looked for on: the global fetch, answered with one page.
let linkPage: LinkPage = {};
const fetchMock = vi.fn(async (href: string) => {
  asked.push(String(href));
  if (linkPage.fail) throw new TypeError('fetch failed');
  const status = linkPage.status ?? 200;
  const res = new Response(status === 204 ? null : linkPage.body ?? '', { status, headers: { 'content-type': 'text/html; charset=utf-8' } });
  if (linkPage.url) Object.defineProperty(res, 'url', { value: linkPage.url });
  return res;
});

beforeEach(() => {
  asked = []; site = {}; web = {}; linkPage = {}; H.rows = [];
  H.fetchOwn.mockReset(); H.fetchOwn.mockImplementation(async (address: URL, o: any) => ownAnswer(address, o));
  H.request.mockReset(); H.request.mockImplementation(webRequest);
  H.report.mockReset(); H.report.mockResolvedValue(undefined);
  vi.stubGlobal('fetch', fetchMock); fetchMock.mockClear();
  const error = vi.spyOn(console, 'error').mockImplementation(() => {}), warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
  return () => { error.mockRestore(); warn.mockRestore(); vi.unstubAllGlobals(); };
});
afterAll(() => { if (recording) fs.writeFileSync(RECORD, JSON.stringify(record, null, 1) + '\n'); });

const named = <T extends { name: string }>(cases: T[]) => cases.map(c => [c.name, c] as const);
const from = record.from.slice(0, 8);

describe(`a page of the business’s own site reads as it did on ${from}`, () => {
  it.each(named(COVER_PAGES))('%s', async (name, c) => {
    const url = c.url ?? 'https://lived.ae/property/wasl-611-al-warsan', domain = c.domain ?? SITE;
    same('pages', name, { facts: await readPage(c.html, url, domain), share: await shareImages(c.html, url, domain) });
  }, 60_000);
});

describe(`the picture for an address a person gives is the one it was on ${from}`, () => {
  it.each(named(OWNER))('%s', async (name, c) => {
    site = c.site;
    let result: unknown;
    try { result = { picture: found(await pictureFromAddress({ domain: SITE, address: c.address, subject: c.subject })) }; }
    catch (e: any) { result = e instanceof SitePictureError ? { error: { code: e.code, host: e.host ?? null, status: e.status ?? null } } : { threw: String(e?.message || e) }; }
    same('owner', name, { result, asked });
  }, 60_000);
});

describe(`the automatic search finds what it found on ${from}`, () => {
  it.each(named(AUTO))('%s', async (name, c) => {
    site = c.site; H.rows = c.rows ?? [];
    const { picture, searched } = await findSubjectPicture({ bid: 'biz', domain: SITE, subject: { name: c.subject, kind: c.kind ?? 'building' } });
    same('auto', name, { picture: found(picture), searched, asked });
  }, 60_000);
});

describe(`a pack’s source reads as it did on ${from}`, () => {
  it.each(named(SOCIAL_PAGES))('extractPage: %s', async (name, c) => { same('social', name, await extractPage(c.html)); }, 60_000);
  it.each(named(URLS))('readUrl: %s', async (name, c) => {
    web = c.web;
    let result: unknown;
    try { result = await readUrl(c.url); } catch (e: any) { result = { threw: e?.constructor?.name, message: String(e?.message || e) }; }
    same('urls', name, { result, asked });
  }, 60_000);
});

describe(`a link is found, or not, as it was on ${from}`, () => {
  it.each(named(LINKS))('%s', async (name, c) => {
    linkPage = c.page;
    same('links', name, { result: await checkLink(c.from, c.to, c.expectRel, 'present'), asked, reported: H.report.mock.calls.map(call => ({ message: String(call[0]?.message || call[0]), ...call[1] })) });
  }, 60_000);
});

describe('the record and the cases', () => {
  const cases: Record<Kind, { name: string }[]> = { pages: COVER_PAGES, owner: OWNER, auto: AUTO, social: SOCIAL_PAGES, urls: URLS, links: LINKS };
  it.each(KINDS)('%s: every case has its own name, and the record has no case this file does not run', kind => {
    const names = cases[kind].map(c => c.name);
    expect(new Set(names).size).toBe(names.length);
    if (recording) return;
    expect(Object.keys(record[kind]).sort()).toEqual([...names].sort());
  });
});
