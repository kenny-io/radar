// QA harness for bounded-crawl (T2). Run a probe with `node --import tsx <probe>.mjs` from the root of the checkout under
// test (this worktree, or a checkout of the base 6f455787): the code under test is imported from QA_ROOT (default: the
// working directory). The site is a function behind a stubbed global fetch, DNS answers a public address, nothing
// reaches the network. Written for this task; it shares the approach of .factory/bounded-page-parse/qa/lib.mjs but
// records more: every raw fetch with its headers and how many were in flight, every message to the page reader and
// when its answer came, and how much of this process's thread a crawl used.
import path from 'node:path';
import { createRequire, syncBuiltinESMExports } from 'node:module';
import { monitorEventLoopDelay, performance } from 'node:perf_hooks';
const require = createRequire(import.meta.url);

export const ROOT = process.env.QA_ROOT || process.cwd();
export const DOMAIN = 'site.example', O = 'https://site.example', W = 'https://www.site.example';
delete process.env.RADAR_DEV_STUBS;

// Every child process this process starts is recorded (the page reader is one), with what it was sent and when it answered.
export const children = [];
/** One row per message sent to a reader: { kind, addresses, textChars, sentAt, answeredAt, readerMs, error } */
export const reads = [];
/** Round 2: every distinct robots.txt text sent to a reader, in order of first sending (the text itself, to compare exactly). */
export const robotsTexts = [];
const cp = require('node:child_process');
const realSpawn = cp.spawn;
cp.spawn = function (...args) {
  const child = realSpawn.apply(this, args); children.push(child);
  if (typeof child.send === 'function') {
    const send = child.send.bind(child); const mine = new Map();
    child.send = (m, ...rest) => {
      if (m && m.kind === 'robots' && !robotsTexts.includes(m.text)) robotsTexts.push(m.text);
      if (m && typeof m === 'object' && 'kind' in m) { const row = { kind: m.kind, addresses: m.addresses?.length ?? null, addressChars: m.addresses ? m.addresses.reduce((n, a) => n + a.length, 0) : null, textChars: m.text?.length ?? 0, sentAt: performance.now(), answeredAt: null, readerMs: null, error: null, sendMs: 0 }; mine.set(m.id, row); reads.push(row); const t = performance.now(); const r = send(m, ...rest); row.sendMs = performance.now() - t; return r; }
      return send(m, ...rest);
    };
    child.on('message', m => { const row = m && mine.get(m.id); if (row) { row.answeredAt = performance.now(); row.readerMs = m.ms ?? null; row.error = m.error ?? m.unavailable ?? null; } });
  }
  return child;
};
syncBuiltinESMExports();

const dns = require('node:dns/promises');
export let lookups = 0;
dns.lookup = async () => { lookups++; return [{ address: '93.184.216.34', family: 4 }]; };

/** Every raw fetch in order: { url, accept, ua, inFlight (others in flight when it began) }. */
export const raw = [];
let serving = () => undefined; let inFlight = 0; export let mostInFlight = 0;
/** site: (URL) => { type?, body?: string | Buffer, status?, redirect?, fail?, wait? } | undefined (a 404 page), or a table of paths on DOMAIN. */
export function serve(site) { raw.length = 0; mostInFlight = 0; lookups = 0; serving = typeof site === 'function' ? site : url => (url.host === DOMAIN ? site[url.pathname + url.search] ?? site[url.pathname] : { fail: true }); }
globalThis.fetch = async (href, init = {}) => {
  const url = new URL(String(href)); const h = init.headers || {};
  raw.push({ url: url.href, accept: h.accept, ua: h['user-agent'], redirect: init.redirect, inFlight });
  mostInFlight = Math.max(mostInFlight, ++inFlight);
  try {
    // A real fetch waits on the network, so the event loop turns between a request and its answer; so does this one.
    await new Promise(resolve => setImmediate(resolve));
    const file = serving(url);
    if (file?.wait) await new Promise(r => setTimeout(r, file.wait));
    if (file?.fail) throw new TypeError('fetch failed');
    if (!file) return new Response('<!doctype html><html><head><title>Not found</title></head><body><h1>Not found</h1><a href="/from-the-404-page">x</a></body></html>', { status: 404, headers: { 'content-type': 'text/html' } });
    if (file.redirect) return new Response(null, { status: file.status ?? 301, headers: { location: file.redirect } });
    return new Response(file.body ?? '', { status: file.status ?? 200, headers: { 'content-type': file.type ?? 'text/html; charset=utf-8' } });
  } finally { inFlight--; }
};

export const html = body => ({ type: 'text/html; charset=utf-8', body });
export const xml = body => ({ type: 'application/xml', body });
export const txt = body => ({ type: 'text/plain', body });
export const page = (title, links, extra = '') => html(`<!doctype html><html lang="en"><head><title>${title}</title><meta name="description" content="About ${title}"></head><body><h1>${title}</h1><main><p>Text of ${title}.</p>${links.map(p => `<a href="${p}">${p.slice(0, 40)}</a>`).join('')}${extra}</main></body></html>`);
export const urlset = locs => xml(`<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${locs.map(l => `<url><loc>${l}</loc></url>`).join('')}</urlset>`);
export const sitemapIndex = locs => xml(`<?xml version="1.0" encoding="UTF-8"?><sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${locs.map(l => `<sitemap><loc>${l}</loc></sitemap>`).join('')}</sitemapindex>`);
export const b36 = i => i.toString(36);
export const count = (n, f) => Array.from({ length: n }, (_, i) => f(i));
export const kb = s => Math.round(Buffer.byteLength(s) / 1024);
export const under2mb = s => { if (Buffer.byteLength(s) > 2 * 1024 * 1024) throw new Error(`over the 2 MB a fetch keeps: ${kb(s)} KB`); return s; };

export async function load() {
  const at = f => path.join(ROOT, 'src/server/services/analysis', f);
  const crawl = await import(at('crawl.ts'));
  let reader = null; try { reader = await import(at('pageReader.ts')); } catch { /* none */ }
  return { ...crawl, reader };
}

/** How late a 10 ms timer in this process ever was, the event-loop delay histogram's maximum, and how much of this
 *  process's thread was used (event-loop utilization and CPU time) between start and stop. */
export function monitor() {
  let late = 0, last = performance.now(); const lates = [];
  const tick = setInterval(() => { const now = performance.now(); const l = now - last - 10; if (l > 20) lates.push(Math.round(l)); late = Math.max(late, l); last = now; }, 10);
  const h = monitorEventLoopDelay({ resolution: 10 }); h.enable();
  const elu0 = performance.eventLoopUtilization(), cpu0 = process.cpuUsage(), t0 = performance.now();
  return { get late() { return late; }, stop() {
    clearInterval(tick); h.disable(); const now = performance.now(); late = Math.max(late, now - last - 10);
    const elu = performance.eventLoopUtilization(elu0), cpu = process.cpuUsage(cpu0);
    return { lateMs: Math.round(late * 10) / 10, loopMaxMs: Math.round(h.max / 1e5) / 10, over20: lates.length, over50: lates.filter(l => l > 50).length, threadBusyMs: Math.round(elu.active), threadBusyShare: Math.round(elu.utilization * 100) / 100, cpuMs: Math.round((cpu.user + cpu.system) / 1000), wallMs: Math.round(now - t0) };
  } };
}
export async function timed(work) {
  const began = performance.now(); let value, error;
  try { value = await work(); } catch (e) { error = e; }
  return { value, error, ms: Math.round(performance.now() - began) };
}
export const describeError = e => e == null ? null : `${e.constructor?.name}${e.reason ? `(${e.reason})` : ''}: ${String(e.message).slice(0, 160)}`;
export const sleep = ms => new Promise(r => setTimeout(r, ms));
export const log = row => console.log(JSON.stringify(row));
/** A summary of the reads sent to the reader. */
export function readSummary() {
  const robots = reads.filter(r => r.kind === 'robots');
  const wall = r => (r.answeredAt ?? performance.now()) - r.sentAt;
  const runs = []; for (const r of robots) { const lastRun = runs[runs.length - 1]; if (lastRun && lastRun[0] === r.addresses) lastRun[1]++; else runs.push([r.addresses, 1]); }
  return { reads: reads.length, robotsReads: robots.length, robotsBatches: runs.map(([n, times]) => (times > 1 ? `${n}x${times}` : String(n))).join(',').slice(0, 300), addressesChecked: robots.slice(1).reduce((n, r) => n + r.addresses, 0),
    readerMsCounted: reads.reduce((n, r) => n + (r.readerMs ?? 0), 0), robotsReaderMs: robots.slice(0, 6).map(r => r.readerMs), robotsReadWallMs: Math.round(robots.filter(r => r.answeredAt !== null).reduce((n, r) => n + wall(r), 0)), readWallMs: Math.round(reads.filter(r => r.answeredAt !== null).reduce((n, r) => n + wall(r), 0)), longestSendMs: Math.round(Math.max(0, ...reads.map(r => r.sendMs)) * 10) / 10, sendMsTotal: Math.round(reads.reduce((n, r) => n + r.sendMs, 0)),
    unanswered: reads.filter(r => r.answeredAt === null).length, readers: children.length };
}
