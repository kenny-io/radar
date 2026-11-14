// The pages of run-callers.mjs through the four public functions as the code stands after this work: pictureFromAddress
// and findSubjectPicture (real covers), readUrl (a pack's source) and checkLink (link verification), all in this one
// process, one call after another, with the real page reader and its real five seconds. For each call: how long it took
// to settle, what the caller answered, what the reader said of the document, and the longest a 10 ms timer of this
// process was kept waiting meanwhile. Only the network is replaced (the guarded request of real covers, node's request,
// the global fetch); it runs under vitest for that. From the repository root, with nothing else running:
//   npx vitest run --config .factory/cheerio-users-reader/probe/vitest.probe.config.mjs
// It writes probe/evidence/after.json and prints one line per call.
import fs from 'node:fs';
import path from 'node:path';
import { EventEmitter } from 'node:events';
import { Readable } from 'node:stream';
import { afterAll, describe, expect, it, vi } from 'vitest';
const H = vi.hoisted(() => ({ fetchOwn: vi.fn(), request: vi.fn(), report: vi.fn(), rows: [] }));
vi.mock('../../../src/server/services/realCover/fetch', async original => ({ ...(await original()), fetchOwn: H.fetchOwn }));
vi.mock('../../../src/server/db', () => ({ db: { select: () => ({ from: () => ({ where: async () => H.rows }) }) }, schema: { crawlPages: { businessId: 'businessId', url: 'url', title: 'title', h1: 'h1' } } }));
vi.mock('../../../src/server/services/storage', () => ({ putObject: vi.fn(), objectKey: () => 'k' }));
vi.mock('@/server/env', () => ({ env: { devStubs: false, crawlerUserAgent: 'RadarBot/1.0 (+https://radar.test/bot)' } }));
vi.mock('@/server/observability/failures', () => ({ reportFailure: H.report }));
vi.mock('node:https', async original => { const real = await original(); return { ...real, default: { ...real, request: H.request }, request: H.request }; });
vi.mock('node:http', async original => { const real = await original(); return { ...real, default: { ...real, request: H.request }, request: H.request }; });

import { createCanvas } from '@napi-rs/canvas';
import { pages } from '../../bounded-page-parse/probe/pages.mjs';
import { SitePictureError } from '../../../src/server/services/realCover/fetch';
import { findSubjectPicture, pictureFromAddress } from '../../../src/server/services/realCover/index';
import { readUrl } from '../../../src/server/services/social/source';
import { checkLink } from '../../../src/server/services/backlinks/linkcheck';
import { watched } from '../../../src/server/services/analysis/watched.fixtures';

const O = 'https://acme.test', PAGE = O + '/places/acme-tower', HOME = O + '/', SITEMAP = O + '/sitemap.xml', SITE = 'acme.test';
const cases = [['style elements', 100_000], ['images in a header', 60_000], ['header svg nested deep', 64_000], ['nested divs', 64_000], ['nested divs then images', 16_000], ['nested spans with text between', 100_000], ['links', 85_000],
  ['k open font elements, then n paragraphs (each paragraph rebuilds the k fonts)', 3_000], ['k open font elements, then n paragraphs (each paragraph rebuilds the k fonts)', 30_000],
  ['ordinary: blog index of n cards', 4_000], ['ordinary: shop home page of n products', 2_500]];

let site = {};
H.fetchOwn.mockImplementation(async (address, o) => {
  if (o.requests.left-- <= 0 || o.signal.aborted) throw new SitePictureError('unreachable');
  const hit = site[address.href];
  if (!hit) throw new SitePictureError('unreachable', undefined, 404);
  return { url: address.href, type: hit.type, body: hit.body };
});
let served = '';
H.request.mockImplementation((url, _options, onResponse) => {
  const req = new EventEmitter(); req.destroy = () => {};
  req.end = () => { const res = Readable.from([Buffer.from(served)]); res.statusCode = 200; res.headers = { 'content-type': 'text/html; charset=utf-8' }; onResponse(res); };
  return req;
});
vi.stubGlobal('fetch', async () => new Response(served, { status: 200, headers: { 'content-type': 'text/html; charset=utf-8' } }));
H.report.mockResolvedValue(undefined);
const html = body => ({ type: 'text/html; charset=utf-8', body: Buffer.from(body) });
const card = (() => { const c = createCanvas(1200, 630); const x = c.getContext('2d'); x.fillStyle = '#1f4d3a'; x.fillRect(0, 0, 1200, 630); x.fillStyle = '#f2b544'; x.fillRect(300, 150, 600, 330); return { type: 'image/png', body: c.toBuffer('image/png') }; })();
const SHARING = '<!doctype html><html><head><meta property="og:image" content="/m/own-card.png"></head><body><h1>Acme Tower</h1></body></html>';

/** What the reader said of the document, from what the caller logged or reported about it. */
const said = [];
vi.spyOn(console, 'warn').mockImplementation((...a) => { const m = /could not be read \((\w+)\)/.exec(a.join(' ')); if (m) said.push(m[1]); });
vi.spyOn(console, 'error').mockImplementation((...a) => { const m = /could not be read: (\w+)/.exec(a.join(' ')); if (m) said.push(m[1]); else said.push('error: ' + a.join(' ').slice(0, 80)); });
const cover = async call => { try { const p = await call(); return p && 'searched' in p ? `${p.picture ? 'a picture' : 'no picture'}, searched: ${p.searched}` : 'a picture'; } catch (e) { if (e instanceof SitePictureError) return `SitePictureError(${e.code})`; throw e; } };

const callers = {
  // realCover pictureFromAddress: the document is the page a person gave
  'cover page (owner)': body => { site = { [PAGE]: html(body), [HOME]: html('<html></html>') }; return cover(() => pictureFromAddress({ domain: SITE, address: PAGE, subject: 'Acme Tower' })); },
  // realCover findSubjectPicture: the document is the one candidate page (named by the crawl's rows)
  'cover page (automatic)': body => { H.rows = [{ url: PAGE, title: 'Acme Tower', h1: 'Acme Tower' }]; site = { [PAGE]: html(body) }; return cover(() => findSubjectPicture({ bid: 'biz', domain: SITE, subject: { name: 'Acme Tower', kind: 'building' } })); },
  // realCover pictureFromAddress: the document is the home page, read for its share images
  'cover home share (owner)': body => { site = { [PAGE]: html(SHARING), [HOME]: html(body), [O + '/m/own-card.png']: card }; return cover(() => pictureFromAddress({ domain: SITE, address: PAGE, subject: null })); },
  // realCover findSubjectPicture: the document is the site's sitemap
  'cover sitemap (automatic)': body => { H.rows = []; site = { [SITEMAP]: { type: 'application/xml', body: Buffer.from(body) } }; return cover(() => findSubjectPicture({ bid: 'biz', domain: SITE, subject: { name: 'Acme Tower', kind: 'building' } })); },
  // social readUrl: the document is the page behind the address
  'social page': async body => { served = body; try { const g = await readUrl('https://news.test/a-post'); return `read: headline ${JSON.stringify(g.headline.slice(0, 20))}, ${g.brief.length} characters`; } catch (e) { if (e?.constructor?.name === 'RadarError') return `RadarError(${e.message})`; throw e; } },
  // backlinks checkLink: the document is the page that should carry the link
  'link check': async body => { served = body; H.report.mockClear(); const r = await checkLink('https://host.test/post', 'https://partner.test/p7', '', 'present'); for (const [e] of H.report.mock.calls) said.push(e?.reason ?? 'error: ' + e?.message); return `reachable: ${r.reachable}, found: ${r.found}`; },
};

const rows = [];
describe.each(cases)('%s n=%i', (name, n) => {
  const body = pages[name](n);
  it.each(Object.keys(callers))('%s', async caller => {
    said.length = 0;
    const o = await watched(() => callers[caller](body));
    const row = { page: name, n, bytes: body.length, caller, ms: Math.round(o.ms), late: Math.round(o.late), outcome: o.error ? 'threw: ' + String(o.error?.message || o.error).slice(0, 120) : o.value, reader: said.length ? said.join(', ') : 'read' };
    rows.push(row);
    console.log(`${name} n=${n} | ${caller} | ${row.ms} ms | timer late ${row.late} ms | reader: ${row.reader} | ${row.outcome}`);
    expect(o.error).toBeNull(); // every call settles with its caller's own outcome; this process is still here to run the next
  });
});
// What the calling process still does itself, on the fullest answers the reader gives: the business's-own-site check
// for every address (ownSiteUrl), and for a page the list of pictures. None of these documents stalls a parser; they
// are the most that the bounds on an answer let through to this process.
const ld = entities => `<!doctype html><html><head><script type="application/ld+json">${JSON.stringify({ '@graph': entities })}</script></head><body><h1>Acme Tower</h1></body></html>`;
const entities = image => Array.from({ length: 5_000 }, (_, i) => ({ '@type': 'Place', name: `Place ${i}`, image: image(i) }));
const urlset = locs => `<urlset>${locs.map(l => `<url><loc>${l}</loc></url>`).join('')}</urlset>`;
/** As many entries as fit in the 3 MB real covers fetch of a sitemap (PAGE_MAX_BYTES): the fullest answer the reader gives of one. */
const fill = (open, close, address, wrap = ['<urlset>', '</urlset>']) => { const parts = []; let bytes = wrap[0].length + wrap[1].length; for (let i = 0; ; i++) { const e = open + address(i) + close; if (bytes + e.length > 3 * 1024 * 1024) break; parts.push(e); bytes += e.length; } return { count: parts.length, body: wrap[0] + parts.join('') + wrap[1] }; };
const shortestOwn = fill('<url><loc>', '</loc></url>', i => i.toString(36)), shortestOther = fill('<url><loc>', '</loc></url>', () => '//o.t'), shortestRefused = fill('<url><loc>', '</loc></url>', () => '\\');
const shortestIndex = fill('<sitemap><loc>', '</loc></sitemap>', i => i.toString(36), ['<sitemapindex>', '</sitemapindex>']);
const own = [
  [`a 3 MB sitemap of the shortest addresses there are, ${shortestOwn.count} of them, all on the site`, 'cover sitemap (automatic)', shortestOwn.body],
  [`a 3 MB sitemap of the shortest addresses on another host, ${shortestOther.count} of them`, 'cover sitemap (automatic)', shortestOther.body],
  [`a 3 MB sitemap of one-character addresses that are refused, ${shortestRefused.count} of them`, 'cover sitemap (automatic)', shortestRefused.body],
  [`a 3 MB sitemap index of the shortest addresses there are, ${shortestIndex.count} of them, all on the site`, 'cover sitemap (automatic)', shortestIndex.body],
  ['a page of 5,000 entities, two images each on the site', 'cover page (owner)', ld(entities(i => [`/m/${i}-a.jpg`, `/m/${i}-b.jpg`]))],
  ['a page of 5,000 entities, two images each, on 10,000 other hosts', 'cover page (owner)', ld(entities(i => [`https://a${i}.other.test/x.jpg`, `https://b${i}.other.test/x.jpg`]))],
  ['a page of 5,000 entities, each giving its one image twice', 'cover page (owner)', ld(entities(i => [`/m/${i}.jpg`, `/m/${i}.jpg`]))],
  ['a page of 5,000 entities, two images each on the site', 'cover page (automatic)', ld(entities(i => [`/m/${i}-a.jpg`, `/m/${i}-b.jpg`]))],
  ['a sitemap of 75,000 addresses on the site (3 MB)', 'cover sitemap (automatic)', urlset(Array.from({ length: 75_000 }, (_, i) => `${O}/p/${i}`))],
  ['a sitemap of 75,000 addresses on another host (3 MB)', 'cover sitemap (automatic)', urlset(Array.from({ length: 75_000 }, (_, i) => `https://o.test/p/${i}`))],
  ['a sitemap of 1,000 addresses of 2,000 characters on the site (2 MB)', 'cover sitemap (automatic)', urlset(Array.from({ length: 1_000 }, (_, i) => `${O}/p/${String(i).padStart(4, '0')}${'a'.repeat(2000 - O.length - 7)}`))],
  ['a page of 85,000 links, the last of them the link', 'link check', pages.links(85_000).replace('</body>', '<a href="https://partner.test/p7">x</a></body>')],
];
describe('the calling process’s own work on the fullest answers', () => {
  it.each(own)('%s | %s', async (name, caller, body) => {
    said.length = 0;
    const o = await watched(() => callers[caller](body));
    const row = { page: 'own work: ' + name, n: null, bytes: body.length, caller, ms: Math.round(o.ms), late: Math.round(o.late), outcome: o.error ? 'threw: ' + String(o.error?.message || o.error).slice(0, 120) : o.value, reader: said.length ? said.join(', ') : 'read' };
    rows.push(row);
    console.log(`own work: ${name} (${Math.round(body.length / 1024)} KB) | ${caller} | ${row.ms} ms | timer late ${row.late} ms | reader: ${row.reader} | ${row.outcome}`);
    expect(o.error).toBeNull();
  });
});

afterAll(() => {
  const out = path.join(process.cwd(), '.factory/cheerio-users-reader/probe/evidence/after.json');
  fs.writeFileSync(out, JSON.stringify({ node: process.version, platform: process.platform + ' ' + process.arch, limitSeconds: 5, longestMs: Math.max(...rows.map(r => r.ms)), latestTimerMs: Math.max(...rows.map(r => r.late)), rows }, null, 1) + '\n');
});
