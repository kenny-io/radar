// QA harness (T2, cheerio-users-reader). Run a probe with `npx tsx <probe>.mjs` from the root of the checkout under
// test (the branch worktree, or a checkout of the base): the code under test is imported from QA_ROOT (default: the
// working directory) and nothing reaches the network or a database. What is replaced, and only that:
//  - the global fetch (real covers' guarded request and the link check use it): answered by serve()'s function;
//  - node's http/https request (a pack's source uses it): answered by the same function;
//  - the pg pool (findSubjectPicture asks the crawl's pages of it once): answered from `rows`.
// The page reader is the real one, with its real five seconds.
import path from 'node:path';
import { createRequire, syncBuiltinESMExports } from 'node:module';
import { execFile } from 'node:child_process';
import { EventEmitter } from 'node:events';
import { Readable } from 'node:stream';
import { monitorEventLoopDelay } from 'node:perf_hooks';
const require = createRequire(import.meta.url);

export const ROOT = process.env.QA_ROOT || process.cwd();
export const SITE = 'acme.example', O = 'https://acme.example';
if (!process.env.QA_KEEP_STUBS) delete process.env.RADAR_DEV_STUBS;
delete process.env.RADAR_FAILURE_ALERTS;

// Every child process this process starts is recorded (the page reader is one; the picture decoder is another).
export const children = [];
const cp = require('node:child_process');
const realSpawn = cp.spawn;
cp.spawn = function (...args) { const child = realSpawn.apply(this, args); child.qaArgs = args; children.push(child); return child; };
syncBuiltinESMExports();
/** The page readers this process started (by their code string). */
export const readers = () => children.filter(c => Array.isArray(c.qaArgs?.[1]) && c.qaArgs[1].some(a => typeof a === 'string' && a.includes("require('cheerio')")));

// The crawl's pages, as the database would give them (drizzle asks in array mode: url, title, h1).
export const rows = [];
const pool = new EventEmitter();
pool.query = async () => ({ rows: rows.map(r => [r.url, r.title ?? null, r.h1 ?? null]), rowCount: rows.length, fields: [] });
pool.connect = async () => ({ query: pool.query, release() {} });
pool.end = async () => {};
globalThis.__radarPool = pool;

export const asked = [];
let serving = () => undefined;
/** site: (URL) => { type?, body?: string | Buffer, status?, redirect?, fail?, url? } | undefined, or a table of hrefs or paths. */
export function serve(site) { asked.length = 0; serving = typeof site === 'function' ? site : url => site[url.href] ?? site[url.pathname + url.search] ?? site[url.pathname]; }
const brief = url => (url.href.length > 200 ? url.href.slice(0, 80) + `…(${url.href.length})` : url.href);
globalThis.fetch = async (href, init) => {
  const url = new URL(String(href)); asked.push(brief(url));
  // A real fetch waits on the network, so the event loop turns between a request and its answer; so does this one.
  await new Promise(resolve => setImmediate(resolve));
  if (init?.signal?.aborted) throw new DOMException('aborted', 'AbortError');
  const file = serving(url);
  if (file?.fail) throw new TypeError('fetch failed');
  if (!file) return new Response('<!doctype html><html><head><title>Not found</title></head><body><h1>Not found</h1></body></html>', { status: 404, headers: { 'content-type': 'text/html' } });
  if (file.redirect) return new Response(null, { status: file.status ?? 301, headers: { location: file.redirect } });
  const res = new Response(file.status === 204 ? null : file.body ?? '', { status: file.status ?? 200, headers: { 'content-type': file.type ?? 'text/html; charset=utf-8' } });
  if (file.url) Object.defineProperty(res, 'url', { value: file.url });
  return res;
};
function request(url, _options, onResponse) {
  const req = new EventEmitter();
  req.destroy = error => { req.destroyed = true; if (error) queueMicrotask(() => req.emit('error', error)); else if (req.res) req.res.destroy(Object.assign(new Error('aborted'), { code: 'ECONNRESET' })); };
  req.end = () => {
    url = new URL(String(url)); asked.push(brief(url));
    setImmediate(() => {
      const file = serving(url);
      if (!file || file.fail) { req.emit('error', new Error('connect ECONNREFUSED')); return; }
      const body = file.body === undefined ? Buffer.alloc(0) : Buffer.from(file.body);
      // In pieces of 64 KB, as a socket gives them.
      const pieces = []; for (let i = 0; i < body.length; i += 65536) pieces.push(body.subarray(i, i + 65536));
      const res = Readable.from(pieces); req.res = res;
      res.statusCode = file.redirect ? (file.status ?? 301) : (file.status ?? 200);
      res.headers = { 'content-type': file.type ?? 'text/html; charset=utf-8', ...(file.redirect ? { location: file.redirect } : {}) };
      onResponse(res);
    });
  };
  return req;
}
for (const name of ['node:http', 'node:https']) { require(name).request = request; }
syncBuiltinESMExports();

export const html = body => ({ type: 'text/html; charset=utf-8', body });
export const xml = body => ({ type: 'application/xml', body });

let pictures = null;
/** A picture that passes every check real covers make (1200×630 PNG, two colours). */
export async function picture(w = 1200, h = 630, type = 'image/png') {
  pictures ??= new Map(); const key = `${w}x${h} ${type}`;
  if (!pictures.has(key)) { const { createCanvas } = require('@napi-rs/canvas'); const c = createCanvas(w, h); const x = c.getContext('2d'); x.fillStyle = '#1f4d3a'; x.fillRect(0, 0, w, h); x.fillStyle = '#f2b544'; x.fillRect(w / 4, h / 4, w / 2, h / 2); pictures.set(key, c.toBuffer(type)); }
  return { type, body: pictures.get(key) };
}

export async function load() {
  const at = f => path.join(ROOT, 'src/server/services', f);
  const cover = await import(at('realCover/index.ts'));
  const page = await import(at('realCover/page.ts'));
  const source = await import(at('social/source.ts'));
  const linkcheck = await import(at('backlinks/linkcheck.ts'));
  let reader = null; try { reader = await import(at('analysis/pageReader.ts')); } catch { /* none */ }
  return { ...cover, page, readUrl: source.readUrl, extractPage: source.extractPage, checkLink: linkcheck.checkLink, reader };
}

/** How late a 10 ms timer in this process ever was (AC3), and the event-loop delay histogram's maximum beside it. */
export function monitor() {
  let late = 0, last = performance.now();
  const tick = setInterval(() => { const now = performance.now(); late = Math.max(late, now - last - 10); last = now; }, 10);
  const h = monitorEventLoopDelay({ resolution: 10 }); h.enable();
  return { get late() { return late; }, stop() { clearInterval(tick); h.disable(); const now = performance.now(); late = Math.max(late, now - last - 10); return { lateMs: Math.round(late * 10) / 10, loopMaxMs: Math.round(h.max / 1e5) / 10 }; } };
}
export async function timed(work) {
  const began = performance.now(); let value, error;
  try { value = await work(); } catch (e) { error = e; }
  return { value, error, ms: Math.round(performance.now() - began) };
}
export const describeError = e => (e == null ? null : `${e.constructor?.name}${e.code ? `(${e.code})` : ''}${e.reason ? `(${e.reason})` : ''}: ${String(e.message).slice(0, 160)}`);

const ps = args => new Promise(resolve => execFile('/bin/ps', args, (_e, out) => resolve(String(out || ''))));
export const rssMb = async pid => Math.round((parseInt((await ps(['-o', 'rss=', '-p', String(pid)])).trim()) || 0) / 1024);
export const alive = pid => { try { process.kill(pid, 0); return true; } catch { return false; } };
/** Samples the resident memory of every page reader of this process, and of this process, until stopped. */
export function watchMemory(everyMs = 50) {
  let reader = 0, caller = 0, heap = 0, on = true;
  const loop = (async () => { while (on) { for (const c of readers()) if (c.pid && c.exitCode === null && c.signalCode === null) reader = Math.max(reader, await rssMb(c.pid)); const m = process.memoryUsage(); caller = Math.max(caller, Math.round(m.rss / 1048576)); heap = Math.max(heap, Math.round(m.heapUsed / 1048576)); await new Promise(r => setTimeout(r, everyMs)); } })();
  return { async stop() { on = false; await loop; return { readerRssMb: reader, callerRssMb: caller, callerHeapPeakMb: heap }; } };
}
export const sleep = ms => new Promise(r => setTimeout(r, ms));
export const mb = s => Math.round((typeof s === 'string' ? Buffer.byteLength(s) : s.length) / 1048576 * 100) / 100;
export const log = row => console.log(JSON.stringify(row));

/** What the caller logged about a document the reader could not read: its reason(s), in order. */
export const said = [];
const realWarn = console.warn, realError = console.error;
console.warn = (...a) => { const s = a.map(String).join(' '); const m = /could not be read \((\w+)\)/.exec(s) || /link check failed .*?(timed_out|crashed|failed|could not run.*)/.exec(s); said.push(m ? m[1].slice(0, 80) : 'warn: ' + s.slice(0, 120)); if (process.env.QA_VERBOSE) realWarn(...a); };
console.error = (...a) => { const s = a.map(String).join(' ');
  if (s.startsWith('[radar.failure]')) { try { const f = JSON.parse(s.slice(s.indexOf('{'))); said.push(`reported: ${f.context.operation}${f.context.degraded ? ' degraded' : ''}${f.context.status ? ' status ' + f.context.status : ''} "${String(f.error?.message).slice(0, 70)}"`); } catch { said.push('reported: ' + s.slice(0, 100)); } if (process.env.QA_VERBOSE) realError(...a); return; }
  const m = /url read failed \S+ .*?(timed_out|crashed|failed|too large)/i.exec(s); said.push(m ? m[1] : 'error: ' + s.slice(0, 160)); if (process.env.QA_VERBOSE) realError(...a); };

/** A short account of what a caller gave. */
export function outcome(r) {
  if (r.error) return describeError(r.error);
  const v = r.value;
  if (v && typeof v === 'object' && 'searched' in v) return `${v.picture ? 'a picture from ' + v.picture.src.slice(0, 80) : 'no picture'}, searched: ${v.searched}`;
  if (v && typeof v === 'object' && 'png' in v) return `a picture from ${v.src.slice(0, 80)} (page ${String(v.page).slice(0, 60)}), alt ${v.alt.length} chars`;
  if (v && typeof v === 'object' && 'reachable' in v) return `reachable: ${v.reachable}, found: ${v.found}, relOk: ${v.relOk}, rel: ${v.rel}, anchor: ${v.anchorText === null ? null : v.anchorText.length + ' chars'}, http: ${v.http}`;
  if (v && typeof v === 'object' && 'headline' in v) return `read: headline ${v.headline.length} chars, brief ${v.brief.length} chars`;
  return JSON.stringify(v)?.slice(0, 200);
}
