// Round 2, D1 after the cap: the dearest robots.txt text that survives the cut to 500 KiB, one case per process (run.mjs).
// Round 1's three D1 cases keep their 2 MB of control characters on one line, which the cut now drops; here the control
// characters are in whole lines inside the first 500 KiB, so all of it is kept and sent with every batch of checks.
//   node .factory/bounded-crawl/qa/run.mjs .factory/bounded-crawl/qa/round2-hold.mjs 150 [filter] >> evidence/round2-hold.jsonl
// Each row says how much text was really sent (characters, and bytes as JSON), the longest the 10 ms timer was late, the
// longest single write, this thread's time over the crawl, the robots reads, and the crawl's time by the wall clock.
import os from 'node:os';
import { load, serve, raw, html, xml, count, b36, kb, under2mb, monitor, timed, log, sleep, describeError, readSummary, robotsTexts, DOMAIN, lookups } from './lib.mjs';
const CAP = 500 * 1024;
const pageOf = paths => html(under2mb(`<!doctype html><html><head><title>x</title></head><body>${paths.map(p => `<a href="${p}">x</a>`).join('')}</body></html>`));
const mapOf = paths => xml(under2mb(`<urlset>${paths.map(p => `<url><loc>${p}</loc></url>`).join('')}</urlset>`));
const x = i => `/x${b36(i)}`, xlong = i => `/x${'a'.repeat(1999)}${b36(i)}`;
const bytes = s => Buffer.byteLength(s);
const FORBID_X = 'User-agent: *\nDisallow: /x\n';
// Texts. Each fills the first 500 KiB to the byte with whole lines (its last line feed is the last byte within the cap),
// and goes on to 2 MB with more of the same, which the crawl must not send.
/** One comment line of control characters as long as fits; `wide` puts one character outside Latin-1 in it (a two-byte string). */
const oneLine = (head, wide) => { const start = head + '#' + (wide ? '€' : ''); const kept = start + '\u0001'.repeat(CAP - bytes(start) - 1) + '\n'; if (bytes(kept) !== CAP) throw new Error('not to the byte'); return under2mb(kept + ('#' + '\u0001'.repeat(999) + '\n').repeat(1500)); };
/** Lines of one control character each: a quarter of a million lines for the reader to split. */
const manyLines = (head, wide) => { const start = head + (wide ? '#€\n' : ''); let kept = start + '\u0001\n'.repeat(Math.floor((CAP - bytes(start)) / 2)); if (bytes(kept) < CAP) kept = kept.slice(0, -1) + '\u0001\n'; if (bytes(kept) !== CAP) throw new Error('not to the byte'); return under2mb(kept + '\u0001\n'.repeat(700_000)); };
/** Dear to parse as well: every rule is kept once per agent (agents x rules), so each read takes the reader's own clock too. */
const agentsTimesRules = (agents, rules) => count(agents, i => `User-agent: b${b36(i)}\n`).join('') + 'User-agent: *\n' + count(rules, i => `Disallow: /z${b36(i)}\n`).join('') + 'Disallow: /x\n';
const robotsFile = body => ({ type: 'text/plain', body });
// Sites.
const sitemapOf75000 = robots => ({ '/': pageOf([]), '/robots.txt': robotsFile(robots), '/sitemap.xml': mapOf(count(75_000, x)) });
/** The most robots reads a crawl can be made to ask for (345): 92 chained pages of four links, then pages of 15,000 forbidden links. */
const mostReads = robots => { const file = robotsFile(robots); return url => { const p = url.pathname; if (url.host !== DOMAIN) return { fail: true }; if (p === '/robots.txt') return file; if (p === '/sitemap.xml') return undefined; const n = p === '/' ? 0 : Number(/^\/c(\d+)$/.exec(p)?.[1] ?? NaN); return Number.isNaN(n) ? undefined : n < 92 ? pageOf([`/x${n}a`, `/x${n}b`, `/x${n}c`, `/c${n + 1}`]) : pageOf([...count(15_000, i => `/x${n}-${b36(i)}`), `/c${n + 1}`]); }; };
/** The largest single message: batches of 200 addresses of 2,048 characters beside the text. */
const longAddresses = robots => ({ '/': pageOf(count(240, xlong)), '/robots.txt': robotsFile(robots), '/sitemap.xml': mapOf(count(950, i => xlong(1000 + i))) });
const A = Number(process.env.QA_AGENTS || 800), R = Number(process.env.QA_RULES || 800);
const CASES = {
  'one line of control characters to the byte, two-byte, sitemap of 75,000 forbidden (250 batches)': () => sitemapOf75000(oneLine(FORBID_X, true)),
  'one line of control characters to the byte, one-byte, sitemap of 75,000 forbidden (250 batches)': () => sitemapOf75000(oneLine(FORBID_X, false)),
  'one line of control characters to the byte, two-byte, the most reads (345)': () => mostReads(oneLine(FORBID_X, true)),
  'a quarter of a million lines of one control character, two-byte, sitemap of 75,000 forbidden': () => sitemapOf75000(manyLines(FORBID_X, true)),
  'a quarter of a million lines of one control character, two-byte, the most reads (345)': () => mostReads(manyLines(FORBID_X, true)),
  'one line of control characters, two-byte, with batches of 200 addresses of 2,048 characters (the largest message)': () => longAddresses(oneLine(FORBID_X, true)),
  [`counted and uncounted together: ${A} agents x ${R} rules, then control characters two-byte, the most reads`]: () => mostReads(oneLine(agentsTimesRules(A, R), true)),
  'counted and uncounted together: 100 agents x 10,000 rules, then control characters two-byte, sitemap of 75,000 forbidden': () => sitemapOf75000(oneLine(agentsTimesRules(100, 10_000), true)),
};
if (process.argv[2] === '--list') { console.log(JSON.stringify(Object.keys(CASES))); process.exit(0); }
const name = process.argv[2]; const make = CASES[name]; if (!make) throw new Error('no such case: ' + name);
const { crawlSite } = await load();
serve(make());
const warnings = []; console.warn = (...a) => { warnings.push(a.join(' ').slice(0, 160)); };
await sleep(100); const watch = monitor();
const reportAt = Number(process.env.QA_REPORT_AT || 0);
const row = extra => { const w = watch.stop(), text = robotsTexts[0] ?? ''; return { case: name, ...extra, ...w, requests: raw.length, lookups, ...readSummary(), distinctTextsSent: robotsTexts.length, textSentCharacters: text.length, textSentAsJsonKb: kb(JSON.stringify(text)), twoByteText: /[^\u0000-ÿ]/.test(text), warnings: warnings.length > 3 ? [warnings[0], `… ${warnings.length - 2} more …`, warnings[warnings.length - 1]] : warnings, load: os.loadavg().map(l => Math.round(l * 10) / 10) }; };
const early = reportAt ? setTimeout(() => { log(row({ unfinishedAfterMs: reportAt })); process.exit(0); }, reportAt) : null;
const r = await timed(() => crawlSite(DOMAIN)); if (early) clearTimeout(early); await sleep(30);
log(row({ crawlMs: r.ms, pages: r.value?.pages.length ?? describeError(r.error) }));
process.exit(0);
