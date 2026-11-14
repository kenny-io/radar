// T1b (engineer): what the dearest robots.txt costs now that a crawl uses its first 500 KiB. QA's three D1 cases
// (qa/hold.mjs) put their 2 MB of control characters on one line, and a line the cut falls in is dropped: of those
// files the crawl now sends 27 bytes, so they no longer measure the cost of writing the text out. These cases are the
// same sites with the control characters in lines of 1,000, so that 500 KiB of them is kept and sent with every batch.
// Rows are QA's (qa/lib.mjs), and qa/run.mjs runs each case in a process of its own:
//   node .factory/bounded-crawl/qa/run.mjs .factory/bounded-crawl/probe/t1b-capped.mjs 150 >> .factory/bounded-crawl/probe/evidence/t1b-capped.jsonl
// QA_ROOT=<a checkout of 3f167e31> gives the same rows for the code before the cap.
import os from 'node:os';
import { load, serve, raw, html, xml, count, b36, kb, under2mb, monitor, timed, log, sleep, describeError, readSummary, DOMAIN, lookups, ROOT } from '../qa/lib.mjs';
const pageOf = paths => html(under2mb(`<!doctype html><html><head><title>x</title></head><body>${paths.map(p => `<a href="${p}">x</a>`).join('')}</body></html>`));
const mapOf = paths => xml(under2mb(`<urlset>${paths.map(p => `<url><loc>${p}</loc></url>`).join('')}</urlset>`));
const x = i => `/x${b36(i)}`;
/** `head`, then comment lines of 1,000 control characters, up to 2 MB. `wide`: each line also holds a character outside Latin-1, which makes the whole text a two-byte string. */
const controlLines = (head, wide) => { const line = `#${wide ? '€' : ''}${'\u0001'.repeat(1000)}\n`; return under2mb(head + line.repeat(Math.floor((2 * 1024 * 1024 - 64 - Buffer.byteLength(head)) / Buffer.byteLength(line)))); };
const FORBID_X = 'User-agent: *\nDisallow: /x\n';
const robotsFile = body => ({ type: 'text/plain', body });
const CASES = {
  'control characters in lines, two-byte, + sitemap 75000 /x': () => ({ '/': pageOf([]), '/robots.txt': robotsFile(controlLines(FORBID_X, true)), '/sitemap.xml': mapOf(count(75_000, x)) }),
  'control characters in lines, one-byte, + sitemap 75000 /x': () => ({ '/': pageOf([]), '/robots.txt': robotsFile(controlLines(FORBID_X, false)), '/sitemap.xml': mapOf(count(75_000, x)) }),
  // QA's "the most reads": 92 chained pages of four links, then pages of 15,000 forbidden links.
  'control characters in lines, two-byte, the most reads': () => { const robots = robotsFile(controlLines(FORBID_X, true)); return url => { const p = url.pathname; if (url.host !== DOMAIN) return { fail: true }; if (p === '/robots.txt') return robots; if (p === '/sitemap.xml') return undefined; const n = p === '/' ? 0 : Number(/^\/c(\d+)$/.exec(p)?.[1] ?? NaN); return Number.isNaN(n) ? undefined : n < 92 ? pageOf([`/x${n}a`, `/x${n}b`, `/x${n}c`, `/c${n + 1}`]) : pageOf([...count(15_000, i => `/x${n}-${b36(i)}`), `/c${n + 1}`]); }; },
  // QA's "counted and uncounted": 100 agents and 10,000 rules in front, so every read also takes the reader a quarter of a second by its own clock.
  'control characters in lines, two-byte, + 100 agents x 10000 rules: counted and uncounted': () => ({ '/': pageOf([]), '/robots.txt': robotsFile(controlLines(count(100, i => `User-agent: bot${b36(i)}\n`).join('') + 'User-agent: *\n' + count(10_000, i => `Disallow: /zz${b36(i)}\n`).join('') + 'Disallow: /x\n', true)), '/sitemap.xml': mapOf(count(75_000, x)) }),
};
if (process.argv[2] === '--list') { console.log(JSON.stringify(Object.keys(CASES))); process.exit(0); }
const name = process.argv[2]; const make = CASES[name]; if (!make) throw new Error('no such case: ' + name);
const { crawlSite, MAX_ROBOTS_BYTES } = await load();
const site = make(); const robots = typeof site === 'function' ? null : site['/robots.txt']?.body;
serve(site);
const warnings = []; console.warn = (...a) => { warnings.push(a.join(' ').slice(0, 160)); };
await sleep(100); const watch = monitor();
const reportAt = Number(process.env.QA_REPORT_AT || 0);
const row = extra => ({ case: name, code: MAX_ROBOTS_BYTES ? `robots.txt capped at ${MAX_ROBOTS_BYTES} bytes` : `no cap (${ROOT.split('/').pop()})`, robotsKb: robots ? kb(robots) : undefined, ...extra, ...watch.stop(), requests: raw.length, lookups, ...readSummary(), warnings, load: os.loadavg().map(l => Math.round(l * 10) / 10) });
const early = reportAt ? setTimeout(() => { log(row({ unfinishedAfterMs: reportAt })); process.exit(0); }, reportAt) : null;
const r = await timed(() => crawlSite(DOMAIN)); if (early) clearTimeout(early); await sleep(30);
log(row({ crawlMs: r.ms, pages: r.value?.pages.length ?? describeError(r.error) }));
process.exit(0);
