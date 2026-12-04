// AC5 as a person meets it: each outcome of an unreadable document through the HTTP route a browser calls
// (POST /api/b/{bid}/act), a real session, real Postgres, the real page reader. Replaced: the global fetch (the
// business's site and the pages links sit on), node's request (a pack's source), and the cookie jar of next/headers.
// Every case writes a line to evidence/outcomes.jsonl.
import fs from 'node:fs';
import path from 'node:path';
import { EventEmitter } from 'node:events';
import { Readable } from 'node:stream';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
const H = vi.hoisted(() => ({ jar: new Map(), request: null }));
vi.mock('next/headers', async () => (await import('@/server/testing/jar')).headersMock(() => H.jar));
vi.mock('node:https', async original => { const real = await original(); const request = (...a) => H.request(...a); return { ...real, default: { ...real, request }, request }; });
vi.mock('node:http', async original => { const real = await original(); const request = (...a) => H.request(...a); return { ...real, default: { ...real, request }, request }; });

import { eq } from 'drizzle-orm';
import { createCanvas } from '@napi-rs/canvas';
import { db, schema } from '@/server/db';
import { Fixtures, clearLimits, uniq } from '@/server/testing/fixtures';
import { POST as ACT } from '@/app/api/b/[bid]/act/route';
import { runJobNow, getJob } from '@/server/jobs/queue';
import '@/server/services/social/jobs';
import { verifyBusiness } from '@/server/services/backlinks/verify';
import { findSubjectPicture } from '@/server/services/realCover';
import { defaultArticle } from '@/features/article/blocks';
import { entryFromRow } from '@/server/workspace';
import { stalling } from '@/server/services/analysis/stalling.fixtures';

const OUT = path.resolve('.factory/cheerio-users-reader/qa/evidence/outcomes.jsonl');
fs.mkdirSync(path.dirname(OUT), { recursive: true }); fs.writeFileSync(OUT, '');
const note = row => fs.appendFileSync(OUT, JSON.stringify(row) + '\n');

// Documents the reader cannot read, one for each way.
const UNREADABLE = { 'stalls (64,000 nested divs)': stalling.nestedDivs(), 'runs the reader out of memory (173 KB of open fonts)': stalling.openFonts(30_000), 'makes cheerio throw (text 12,000 spans deep)': `<html><head><title>x</title></head><body><article><h1>${'<span>'.repeat(12_000)}Acme Tower</h1><p>${'<span>'.repeat(12_000)}text</p><a href="https://partner.example/p7">${'<span>'.repeat(12_000)}text</a></article></body></html>`, 'has an answer too large to send (1.4 M control characters in an alt, a title and a link text)': `<html><head><title>${'\u0001'.repeat(1_400_000)}</title></head><body><h1>Acme Tower</h1><img src="/m/a.jpg" alt="${'\u0001'.repeat(1_400_000)}" width="1200"><a href="https://partner.example/p7">${'\u0001'.repeat(10)}</a></body></html>` };

const F = new Fixtures();
let user, biz, domain, O, entryId, site = {}, web = {}, asked = [], logs = [];
const png = (() => { const c = createCanvas(1200, 630); const x = c.getContext('2d'); x.fillStyle = '#1f4d3a'; x.fillRect(0, 0, 1200, 630); x.fillStyle = '#f2b544'; x.fillRect(300, 150, 600, 330); return c.toBuffer('image/png'); })();
const realCwd = process.cwd();

vi.stubGlobal('fetch', async href => {
  const url = new URL(String(href)); asked.push(url.href);
  await new Promise(resolve => setImmediate(resolve));
  const file = site[url.href];
  if (!file) return new Response('<html><body><h1>Not found</h1></body></html>', { status: 404, headers: { 'content-type': 'text/html' } });
  return new Response(file.body, { status: 200, headers: { 'content-type': file.type ?? 'text/html; charset=utf-8' } });
});
H.request = (url, _options, onResponse) => {
  const req = new EventEmitter(); req.destroy = error => { if (error) queueMicrotask(() => req.emit('error', error)); };
  req.end = () => setImmediate(() => { asked.push(String(url)); const body = web[String(url)]; if (body === undefined) { req.emit('error', new Error('connect ECONNREFUSED')); return; } const res = Readable.from([Buffer.from(body)]); res.statusCode = 200; res.headers = { 'content-type': 'text/html; charset=utf-8' }; onResponse(res); });
  return req;
};
const realError = console.error, realWarn = console.warn;
console.error = (...a) => { const s = a.map(String).join(' '); logs.push('error: ' + (s.startsWith('[radar.failure]') ? s : s.slice(0, 400))); };
console.warn = (...a) => { logs.push('warn: ' + a.map(String).join(' ').slice(0, 300)); };

async function act(action, input) {
  const began = performance.now(); let late = 0, last = began;
  const tick = setInterval(() => { const now = performance.now(); late = Math.max(late, now - last - 10); last = now; }, 10);
  const res = await ACT(new Request(`http://radar.test/api/b/${biz.id}/act`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-radar-client': '1' }, body: JSON.stringify({ action, input, reply: 'rev' }) }), { params: Promise.resolve({ bid: biz.id }) });
  const body = await res.json(); clearInterval(tick);
  return { status: res.status, ok: body.ok, error: body.error, code: body.code, data: body.data, ms: Math.round(performance.now() - began), lateMs: Math.round(late) };
}
const article = async () => (await db.select().from(schema.articles).where(eq(schema.articles.entryId, entryId)))[0].data;
const links = async () => Object.fromEntries((await db.select().from(schema.liveLinks).where(eq(schema.liveLinks.businessId, biz.id))).map(l => [l.fromUrl.split('/').pop(), { status: l.status, checked: !!l.lastCheckedAt, id: l.id }]));
const reported = () => logs.filter(l => l.includes('[radar.failure]')).map(l => { try { const f = JSON.parse(l.slice(l.indexOf('{'))); return `${f.context.operation}${f.context.degraded ? ' degraded' : ''}: ${String(f.error?.message).slice(0, 90)}`; } catch { return l.slice(0, 120); } });
/** The reader is started in a directory where cheerio cannot be found: the way a wrong working directory shows. */
const elsewhere = () => { const spy = vi.spyOn(process, 'cwd').mockReturnValue('/private/tmp'); return () => spy.mockRestore(); };
const settleReader = async () => { const { readSocialPage } = await import('@/server/services/analysis/pageReader'); try { await readSocialPage('<p>x</p>', { idleMs: 1 }); } catch { /* still elsewhere */ } await new Promise(r => setTimeout(r, 60)); };

beforeAll(async () => {
  user = await F.user(); await F.signIn(user, H.jar);
  domain = `acme-${uniq()}.example`; O = `https://${domain}`;
  const profile = { domain, business: { name: 'Acme Stays', description: 'Short lets', offerings: ['Short lets'], industry: 'Hospitality', positioning: '', differentiators: ['Local hosts'] }, audience: { segments: ['Travellers'], buyers: ['Guests'], needs: ['A place'], competitors: [] }, keywords: { list: [] }, brand: { logo: null, primary: '#123456', secondary: '#abcdef', voice: 'Clear', language: 'English', markets: [] } };
  biz = await F.biz(user, { profile, domain });
  entryId = `e_qa2_${F.tag}`;
  const [entry] = await db.insert(schema.calendarEntries).values({ id: entryId, businessId: biz.id, title: 'A stay at Acme Tower', kw: 'acme tower', type: 'Guide', date: '2026-11-20', status: 'review' }).returning();
  const a = { ...defaultArticle(entryFromRow(entry)), generated: true, body: [['p', 'A paragraph.']], brief: { angle: 'x', outline: ['y'], words: 1400 }, seo: { title: 'Acme Tower', meta: 'm', slug: 'acme-tower' }, img: { style: 'branded', seed: 1, prompt: 'A view', promptBy: 'radar', alt: 'Cover alt', url: `/api/files/${biz.id}/hero/cover.png`, urlKey: 'branded:1' },
    imageDirections: { key: 'k', source: 'ai', subject: { name: 'Acme Tower', kind: 'building' }, cover: { prompt: 'A wide view of Acme Tower.', alt: 'Illustration of Acme Tower' }, sections: [], at: '2026-11-01T00:00:00.000Z' } };
  await db.insert(schema.articles).values({ entryId, businessId: biz.id, data: a });
});
afterAll(async () => { console.error = realError; console.warn = realWarn; await F.cleanup(); });

describe('the owner’s “picture from your site” action', () => {
  const PAGE = () => `${O}/places/acme-tower`;
  it.each(Object.entries(UNREADABLE))('the page %s: the “no picture on that page” copy, the cover unchanged', async (name, body) => {
    await clearLimits(biz.id); logs = []; asked = []; site = { [PAGE()]: { body } };
    const before = (await article()).img;
    const r = await act('article.useSitePicture', { entryId, url: PAGE() });
    note({ caller: 'owner action', document: name, ...r, asked: asked.length, logs: logs.filter(l => /real cover/.test(l)).map(l => l.replace(domain, '<domain>')) });
    expect(r).toMatchObject({ status: 422, ok: false, code: 'no_picture', error: 'Radar couldn’t find a picture it can use on that page. Try the address of the picture itself.' });
    expect((await article()).img).toEqual(before);
    expect(asked).toEqual([PAGE()]);
  });
  it('the home page stalls while it is read for its share images: the share image is not used, the same copy', async () => {
    await clearLimits(biz.id); logs = []; asked = []; site = { [PAGE()]: { body: '<html><head><meta property="og:image" content="/m/own-card.png"></head><body><h1>Acme Tower</h1></body></html>' }, [`${O}/`]: { body: stalling.nestedDivs() }, [`${O}/m/own-card.png`]: { body: png, type: 'image/png' } };
    const r = await act('article.useSitePicture', { entryId, url: PAGE() });
    note({ caller: 'owner action', document: 'home page stalls', ...r, asked: asked.map(a => a.replace(domain, '<domain>')), logs: logs.filter(l => /real cover/.test(l)).map(l => l.replace(domain, '<domain>')) });
    expect(r).toMatchObject({ status: 422, code: 'no_picture' });
  });
  it('the reader cannot run (started where cheerio is not found): the generic failure, reported, not the page’s copy', async () => {
    await clearLimits(biz.id); await settleReader(); logs = []; asked = []; site = { [PAGE()]: { body: '<html><body><h1>Acme Tower</h1><img src="/m/a.png" alt="Acme Tower" width="1200"></body></html>' }, [`${O}/m/a.png`]: { body: png, type: 'image/png' } };
    const back = elsewhere(); let r; try { r = await act('article.useSitePicture', { entryId, url: PAGE() }); } finally { back(); }
    note({ caller: 'owner action', document: 'ordinary page, reader cannot run', ...r, reported: reported() });
    expect(r).toMatchObject({ status: 500, code: 'server', error: 'Radar couldn’t finish this. Try again.' });
    expect(reported().join(' ')).toMatch(/page reader could not run/);
    // and with the reader where it belongs the same page gives its picture
    await settleReader(); logs = [];
    const again = await act('article.useSitePicture', { entryId, url: PAGE() });
    note({ caller: 'owner action', document: 'the same page, reader running', ...again, cover: (await article()).img.real ? { by: (await article()).img.real.by, page: (await article()).img.real.page.replace(domain, '<domain>') } : null });
    expect(again).toMatchObject({ status: 200, ok: true });
  });
  it('a page whose one alt text is 50,000 one-letter words: how long this process is held while the action runs', async () => {
    await clearLimits(biz.id); logs = []; site = { [PAGE()]: { body: `<html><body><h1>Acme Tower</h1><img src="/m/a.png" alt="${'a '.repeat(50_000)}" width="1200"></body></html>` }, [`${O}/m/a.png`]: { body: png, type: 'image/png' } };
    const r = await act('article.useSitePicture', { entryId, url: PAGE() });
    note({ caller: 'owner action', document: 'alt of 50,000 one-letter words (98 KB)', ...r });
    expect(r.status).toBe(200);
  });
});

describe('the automatic search', () => {
  it('unreadable candidate, sitemap and home page; and a reader that cannot run', async () => {
    const P = `${O}/places/acme-tower`, TIED = '<html><head><meta property="og:image" content="/m/tower.png"></head><body><h1>Acme Tower</h1><img src="/m/tower.png" alt="Acme Tower" width="1200"></body></html>';
    const run = async (name, table, rowsFor) => { logs = []; asked = []; site = table; await db.delete(schema.crawlPages).where(eq(schema.crawlPages.businessId, biz.id)); if (rowsFor) await db.insert(schema.crawlPages).values({ businessId: biz.id, url: P, path: '/places/acme-tower', title: 'Acme Tower', h1: 'Acme Tower' });
      const began = performance.now(); const r = await findSubjectPicture({ bid: biz.id, domain, subject: { name: 'Acme Tower', kind: 'building' } });
      const row = { caller: 'automatic search', document: name, picture: !!r.picture, searched: r.searched, ms: Math.round(performance.now() - began), asked: asked.map(a => a.replace(O, '')), logs: logs.filter(l => /real cover/.test(l)).map(l => l.replaceAll(domain, '<domain>').slice(0, 160)) }; note(row); return row; };
    expect(await run('the candidate page stalls', { [P]: { body: stalling.nestedDivs() } }, true)).toMatchObject({ picture: false, searched: true });
    expect(await run('the sitemap stalls', { [`${O}/sitemap.xml`]: { body: stalling.nestedSitemap(), type: 'application/xml' } }, false)).toMatchObject({ picture: false, searched: true });
    expect(await run('the sitemap does not answer', {}, false)).toMatchObject({ picture: false, searched: true }); // a 404 is an answer
    expect(await run('the home page stalls, the tied picture is also the share image', { [P]: { body: TIED }, [`${O}/`]: { body: stalling.nestedDivs() }, [`${O}/m/tower.png`]: { body: png, type: 'image/png' } }, true)).toMatchObject({ picture: false, searched: false });
    expect(await run('the same with a home page that reads', { [P]: { body: TIED }, [`${O}/`]: { body: '<html></html>' }, [`${O}/m/tower.png`]: { body: png, type: 'image/png' } }, true)).toMatchObject({ picture: true, searched: true });
    await settleReader(); const back = elsewhere(); let r; try { r = await run('ordinary candidate, reader cannot run', { [P]: { body: TIED }, [`${O}/`]: { body: '<html></html>' }, [`${O}/m/tower.png`]: { body: png, type: 'image/png' } }, true); } finally { back(); }
    expect(r).toMatchObject({ picture: false, searched: false }); expect(r.logs.join(' ')).toMatch(/search failed.*could not run/);
    await settleReader();
  });
});

describe('link verification, through “Re-check” and the weekly check', () => {
  it('a link whose page cannot be read keeps its status, whatever it was, and is checked again by the next weekly run', async () => {
    const T = 'https://partner.example/p7'; const pages = Object.entries(UNREADABLE).slice(0, 3); // a link's answer is never large
    const rows = []; for (const status of ['live', 'lost', 'removal']) pages.forEach(([, body], i) => { const from = `https://host${i}.example/${status}-${i}`; site[from] = { body }; rows.push({ businessId: biz.id, fromUrl: from, toUrl: T, anchor: 'Partner', rel: 'Editorial', since: '2026-11-01', status }); });
    await db.insert(schema.liveLinks).values(rows);
    const before = await links();
    for (const [key, l] of Object.entries(before)) {
      logs = []; asked = [];
      const r = await act('backlinks.recheck', { id: l.id });
      const after = (await links())[key];
      note({ caller: 'backlinks.recheck', link: key, was: l.status, ...r, now: after.status, lastCheckedAtSet: after.checked, reported: reported(), toast: r.data?.status === 'live' ? 'Re-checked. The link is live again.' : 'Re-checked. Still missing — the partner has been notified.' });
      expect(r).toMatchObject({ status: 200, ok: true, data: { status: l.status } }); expect(after.status).toBe(l.status);
      expect(reported().join(' ')).toMatch(/backlinks\.linkcheck degraded: The document could not be read/);
    }
    asked = []; logs = [];
    const began = performance.now(); const weekly = await verifyBusiness(biz.id);
    note({ caller: 'weekly verifyBusiness', checked: weekly.checked, ms: Math.round(performance.now() - began), askedAgain: asked.length, statuses: Object.fromEntries(Object.entries(await links()).map(([k, v]) => [k, v.status])) });
    expect(asked.length).toBeGreaterThanOrEqual(rows.length);
    for (const [key, l] of Object.entries(await links())) expect(l.status).toBe(before[key].status);
    // The page becomes readable and carries the link: the lost link is live again.
    const lost = Object.entries(before).find(([, l]) => l.status === 'lost'); site[`https://host0.example/${lost[0]}`] = { body: `<a href="${T}">Partner</a>` };
    const r = await act('backlinks.recheck', { id: lost[1].id }); note({ caller: 'backlinks.recheck', link: lost[0], was: 'lost', page: 'now readable, carries the link', ...r });
    expect(r.data.status).toBe('live');
  });
  it('the reader cannot run: the link keeps its status, and what is reported says the reader could not run', async () => {
    const T = 'https://partner.example/p7'; const from = 'https://host9.example/live-ordinary'; site[from] = { body: `<a href="${T}">Partner</a>` };
    const [row] = await db.insert(schema.liveLinks).values({ businessId: biz.id, fromUrl: from, toUrl: T, anchor: 'Partner', rel: 'Editorial', since: '2026-11-01', status: 'lost' }).returning();
    await settleReader(); logs = []; const back = elsewhere(); let r; try { r = await act('backlinks.recheck', { id: row.id }); } finally { back(); }
    note({ caller: 'backlinks.recheck', link: 'ordinary page that carries the link, reader cannot run', was: 'lost', ...r, reported: reported(), toast: 'Re-checked. Still missing — the partner has been notified.' });
    expect(r.data.status).toBe('lost'); expect(reported().join(' ')).toMatch(/could not run/);
    await settleReader();
  });
});

describe('a pack from a URL (the social.generate job a person starts)', () => {
  const start = async (name, body, cannotRun) => {
    logs = []; asked = []; const url = `https://news.example/${uniq()}`; web = { [url]: body };
    const r = await act('social.generate', { token: 'qa2-' + uniq(), source: { kind: 'url', label: url }, platforms: ['linkedin'], style: 'branded' });
    expect(r.status).toBe(200);
    if (cannotRun) await settleReader();
    const back = cannotRun ? elsewhere() : () => {}; const began = performance.now();
    try { await runJobNow(r.data.jobId); } finally { back(); }
    const job = await getJob(r.data.jobId);
    const row = { caller: 'social.generate job', document: name, jobStatus: job.status, shown: job.error, attempts: job.attempts, maxAttempts: job.maxAttempts, ms: Math.round(performance.now() - began), reported: reported() }; note(row); return row;
  };
  it.each(Object.entries(UNREADABLE))('the page %s: “Radar couldn’t read that page”, failed for good', async (name, body) => {
    if (name.startsWith('has an answer too large')) body = `<html><head><title>${'\u0001'.repeat(1_400_000)}</title></head><body><p>x</p></body></html>`; // under the 2,000,000 bytes a source may be
    expect(await start(name, body)).toMatchObject({ jobStatus: 'failed', shown: 'Radar couldn’t read that page. Check the link and try again.' });
  });
  it('the reader cannot run: not the page’s copy, and the job is put back for its second attempt', async () => {
    const row = await start('ordinary page, reader cannot run', '<html><head><title>A post</title></head><body><article><p>' + 'Words and more words. '.repeat(20) + '</p></article></body></html>', true);
    expect(row).toMatchObject({ jobStatus: 'queued', shown: 'Radar couldn’t finish this. Try again.' });
    await settleReader();
  });
});
