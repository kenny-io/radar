// One attempt to make a crawl hold the calling process or run long, in a process of its own (run.mjs starts each and
// stops it at its limit).   node --import tsx .factory/bounded-crawl/qa/hold.mjs <case> | --list
// Each row: the longest a 10 ms timer in this process was late, how long the crawl took, how much of this process's
// thread it used, what was sent to the reader, how many requests were made.
import os from 'node:os';
import { load, serve, raw, html, xml, txt, count, b36, kb, under2mb, monitor, timed, log, sleep, describeError, readSummary, DOMAIN, O, lookups } from './lib.mjs';

const pageOf = paths => html(under2mb(`<!doctype html><html><head><title>x</title></head><body>${paths.map(p => `<a href="${p}">x</a>`).join('')}</body></html>`));
const mapOf = paths => xml(under2mb(`<urlset>${paths.map(p => `<url><loc>${p}</loc></url>`).join('')}</urlset>`));
const short = i => `/${b36(i)}`, long = i => `/${'a'.repeat(2000)}${b36(i)}`, product = i => `/collections/summer-sale/products/item-${i}`, x = i => `/x${b36(i)}`, xlong = i => `/x${'a'.repeat(1999)}${b36(i)}`;
const group = (lines, agent = '*') => `User-agent: ${agent}\n${lines.join('\n')}\n`;
const fill = (text, to = 2 * 1024 * 1024 - 64, line = i => `Disallow: /zz${b36(i)}\n`) => { let s = text, i = 0; const parts = [s]; let size = Buffer.byteLength(s); for (;;) { const l = line(i++); if (size + l.length > to) break; parts.push(l); size += l.length; } return parts.join(''); };

// robots.txt shapes, all within the 2 MB a fetch keeps.
const R = {
  dense: n => group(count(n, i => `Disallow: /${'*a'.repeat(1000)}${b36(i)}!`)),                       // the brief's wildcard rules
  denseDollar: n => group(count(n, i => `Disallow: /${'*a'.repeat(1000)}${b36(i)}!$`)),                 // the same, anchored
  denseMatching: n => group(count(n, i => `Disallow: /x${'*a'.repeat(900)}`)),                          // wildcard rules that do forbid the long /x addresses
  plain: n => group(count(n, i => `Disallow: /private-area-number-${i}/section/`)),
  shortRules: () => fill('User-agent: *\n'),                                                              // as many short rules as fit (some 130,000)
  oneLongRuleStars: () => group([`Disallow: /${'*'.repeat(2 * 1024 * 1024 - 200)}!`]),                  // one rule of two million wildcards that forbids nothing
  oneLongRuleStarsAll: () => group([`Disallow: /${'*'.repeat(2 * 1024 * 1024 - 200)}`]),                // the same, forbidding everything but "/" ... and "/" too
  starsForbidX: () => group([`Disallow: /x${'*'.repeat(2 * 1024 * 1024 - 200)}`]),                      // two million wildcards after /x: forbids /x…, nothing else
  oneLongRulePlain: () => group([`Disallow: /${'a'.repeat(2 * 1024 * 1024 - 200)}`]),
  manyAgentsThenRules: (agents, rules) => `${count(agents, i => `User-agent: bot${b36(i)}\n`).join('')}User-agent: *\n${count(rules, i => `Disallow: /zz${b36(i)}\n`).join('')}`, // every rule is kept once per agent
  manyGroups: () => fill('', undefined, i => `User-agent: bot${b36(i)}\nDisallow: /zz${b36(i)}\n\n`) + 'User-agent: *\nDisallow: /x\n',
  manySitemaps: () => fill('User-agent: *\nDisallow: /x\n', undefined, i => `Sitemap: ${O}/${'s'.repeat(1990)}${b36(i)}.xml\n`),
  manySitemapsShort: () => fill('User-agent: *\nDisallow: /x\n', undefined, i => `Sitemap: ${O}/s${b36(i)}.xml\n`),
  hugeDelay: v => `User-agent: *\nCrawl-delay: ${v}\nDisallow: /x\n`,
  control: () => 'User-agent: *\nDisallow: /x\n#' + '\u0001'.repeat(2 * 1024 * 1024 - 100),              // 2 MB of control characters on one line: 12 MB as JSON
  controlLines: () => 'User-agent: *\nDisallow: /x\n' + '\u0001\n'.repeat(1024 * 1024 - 100),
  controlWide: () => 'User-agent: *\nDisallow: /x\n#€' + '\u0001'.repeat(2 * 1024 * 1024 - 100),         // the same as a two-byte string
  oneLine: () => 'User-agent: *\nDisallow: /x\n#' + 'y'.repeat(2 * 1024 * 1024 - 100),
  nulls: () => 'User-agent: *\nDisallow: /x\n' + '\u0000'.repeat(2 * 1024 * 1024 - 100),
  htmlDoc: () => fill('<!doctype html><html><head><title>Not found</title></head><body>\nUser-agent: *\nDisallow: /x\n', undefined, i => `<p><a href="https://site.example/p/${i}">link: ${i}</a></p>\n`),
  binary: () => Buffer.concat([Buffer.from('User-agent: *\nDisallow: /x\n'), Buffer.from(count(2 * 1024 * 1024 - 100, i => 128 + (i * 31) % 128))]), // invalid UTF-8: every byte becomes U+FFFD
  quotes: () => 'User-agent: *\nDisallow: /x\n#' + '"\\'.repeat(1024 * 1024 - 100),
  colons: () => 'a:b\n'.repeat(520_000) + 'User-agent: *\nDisallow: /x\n',
  crOnly: () => 'User-agent: *\rDisallow: /x\r' + '\r'.repeat(2 * 1024 * 1024 - 100),
};
const robotsFile = body => ({ type: 'text/plain', body: typeof body === 'string' ? under2mb(body) : body });

/** name → () => site table or function. Addresses under /x are the ones the "forbid /x" shapes forbid. */
const CASES = {
  // The brief's AC2 list, built here independently.
  'ac2a dense1000 + home 240 long + sitemap 950 long': () => ({ '/': pageOf(count(240, long)), '/robots.txt': robotsFile(R.dense(1000)), '/sitemap.xml': mapOf(count(950, i => long(1000 + i))) }),
  'ac2b dense7 + home 240 long': () => ({ '/': pageOf(count(240, long)), '/robots.txt': robotsFile(R.dense(7)) }),
  'ac2c plain10000 + sitemap 75000 short': () => ({ '/': pageOf([]), '/robots.txt': robotsFile(R.plain(10_000)), '/sitemap.xml': mapOf(count(75_000, short)) }),
  'ac2d plain45000 + home 20000 short': () => ({ '/': pageOf(count(20_000, short)), '/robots.txt': robotsFile(R.plain(45_000)) }),
  // Other shapes.
  'dense$ 1000 + home 240 long': () => ({ '/': pageOf(count(240, long)), '/robots.txt': robotsFile(R.denseDollar(1000)) }),
  'dense1000 + home 20000 short': () => ({ '/': pageOf(count(20_000, short)), '/robots.txt': robotsFile(R.dense(1000)) }),
  'dense1000 + sitemap 75000 short': () => ({ '/': pageOf([]), '/robots.txt': robotsFile(R.dense(1000)), '/sitemap.xml': mapOf(count(75_000, short)) }),
  'dense1000 + long links only on crawled pages': () => { const t = { '/': pageOf(count(8, i => `/live-${i}`)), '/robots.txt': robotsFile(R.dense(1000)) }; for (let i = 0; i < 8; i++) t[`/live-${i}`] = pageOf(count(240, j => long(i * 1000 + j))); return t; },
  'dense7 + long links only on crawled pages': () => { const t = { '/': pageOf(count(8, i => `/live-${i}`)), '/robots.txt': robotsFile(R.dense(7)) }; for (let i = 0; i < 8; i++) t[`/live-${i}`] = pageOf(count(240, j => long(i * 1000 + j))); return t; },
  'dense2 (4 KB): 200 long addresses in ~3.5 s, home 240 long + sitemap 950 long': () => ({ '/': pageOf(count(240, long)), '/robots.txt': robotsFile(R.dense(2)), '/sitemap.xml': mapOf(count(950, i => long(1000 + i))) }),
  'denseMatching3 forbids /x long, sitemap 950 xlong': () => ({ '/': pageOf(count(240, xlong)), '/robots.txt': robotsFile(R.denseMatching(3)), '/sitemap.xml': mapOf(count(950, i => xlong(1000 + i))) }),
  'shortRules 2MB + home 240 long': () => ({ '/': pageOf(count(240, long)), '/robots.txt': robotsFile(R.shortRules()) }),
  'shortRules 2MB + sitemap 75000 short': () => ({ '/': pageOf([]), '/robots.txt': robotsFile(R.shortRules()), '/sitemap.xml': mapOf(count(75_000, short)) }),
  'one rule of 2M stars (forbids nothing) + home 240 long': () => ({ '/': pageOf(count(240, long)), '/robots.txt': robotsFile(R.oneLongRuleStars()) }),
  'one rule of 2M stars (forbids nothing) + home 20000 short': () => ({ '/': pageOf(count(20_000, short)), '/robots.txt': robotsFile(R.oneLongRuleStars()) }),
  'one rule of 2M stars forbidding everything': () => ({ '/': pageOf(count(20_000, short)), '/robots.txt': robotsFile(R.oneLongRuleStarsAll()) }),
  '2M stars after /x + sitemap 75000 /x short (all forbidden)': () => ({ '/': pageOf([]), '/robots.txt': robotsFile(R.starsForbidX()), '/sitemap.xml': mapOf(count(75_000, x)) }),
  'one plain rule of 2 MB + home 240 long': () => ({ '/': pageOf(count(240, long)), '/robots.txt': robotsFile(R.oneLongRulePlain()) }),
  '3000 agents then 60000 rules (180 M rules kept)': () => ({ '/': pageOf(count(200, short)), '/robots.txt': robotsFile(R.manyAgentsThenRules(3000, 60_000)) }),
  '200 agents then 10000 rules (2 M rules kept) + sitemap 75000 /x': () => ({ '/': pageOf([]), '/robots.txt': robotsFile(R.manyAgentsThenRules(200, 10_000) + 'Disallow: /x\n'), '/sitemap.xml': mapOf(count(75_000, x)) }),
  'many groups 2 MB + sitemap 75000 /x (all forbidden)': () => ({ '/': pageOf([]), '/robots.txt': robotsFile(R.manyGroups()), '/sitemap.xml': mapOf(count(75_000, x)) }),
  'many long Sitemap lines 2 MB (every one of them serves 75000 /x)': () => { const sm = mapOf(count(75_000, x)), r = robotsFile(R.manySitemaps()); return (url => (url.host !== DOMAIN ? { fail: true } : url.pathname === '/' ? pageOf([]) : url.pathname === '/robots.txt' ? r : url.pathname.endsWith('.xml') ? sm : undefined)); },
  'many short Sitemap lines 2 MB + home 20000 /x': () => ({ '/': pageOf(count(20_000, x)), '/robots.txt': robotsFile(R.manySitemapsShort()) }),
  'control characters 2 MB one line + sitemap 75000 /x (250 batches, 12 MB of JSON each)': () => ({ '/': pageOf([]), '/robots.txt': robotsFile(R.control()), '/sitemap.xml': mapOf(count(75_000, x)) }),
  'control characters, two-byte, + sitemap 75000 /x': () => ({ '/': pageOf([]), '/robots.txt': robotsFile(R.controlWide()), '/sitemap.xml': mapOf(count(75_000, x)) }),
  'control characters on a million lines + sitemap 75000 /x': () => ({ '/': pageOf([]), '/robots.txt': robotsFile(R.controlLines()), '/sitemap.xml': mapOf(count(75_000, x)) }),
  'nulls 2 MB + sitemap 75000 /x': () => ({ '/': pageOf([]), '/robots.txt': robotsFile(R.nulls()), '/sitemap.xml': mapOf(count(75_000, x)) }),
  'quotes and backslashes 2 MB + sitemap 75000 /x': () => ({ '/': pageOf([]), '/robots.txt': robotsFile(R.quotes()), '/sitemap.xml': mapOf(count(75_000, x)) }),
  'one 2 MB line + sitemap 75000 /x': () => ({ '/': pageOf([]), '/robots.txt': robotsFile(R.oneLine()), '/sitemap.xml': mapOf(count(75_000, x)) }),
  'binary 2 MB + sitemap 75000 /x': () => ({ '/': pageOf([]), '/robots.txt': robotsFile(R.binary()), '/sitemap.xml': mapOf(count(75_000, x)) }),
  'html 2 MB + sitemap 75000 /x': () => ({ '/': pageOf([]), '/robots.txt': robotsFile(R.htmlDoc()), '/sitemap.xml': mapOf(count(75_000, x)) }),
  'half a million a:b lines + sitemap 75000 /x': () => ({ '/': pageOf([]), '/robots.txt': robotsFile(R.colons()), '/sitemap.xml': mapOf(count(75_000, x)) }),
  'carriage returns 2 MB + sitemap 75000 /x': () => ({ '/': pageOf([]), '/robots.txt': robotsFile(R.crOnly()), '/sitemap.xml': mapOf(count(75_000, x)) }),
  'control characters + long /x addresses (the largest batches): sitemap 950 xlong, home 240 xlong': () => ({ '/': pageOf(count(240, xlong)), '/robots.txt': robotsFile(R.control()), '/sitemap.xml': mapOf(count(950, i => xlong(1000 + i))) }),
  // Batches smaller than 200: each page that is read brings a few new addresses, so there is a check for nearly every request.
  'control characters, 99 pages in a chain, each bringing 3 forbidden and 1 allowed address (a check per page)': () => (url => { const p = url.pathname; if (url.host !== DOMAIN) return { fail: true }; if (p === '/robots.txt') return robotsFile(R.control()); if (p === '/sitemap.xml') return undefined; const n = p === '/' ? 0 : Number(/^\/c(\d+)$/.exec(p)?.[1] ?? NaN); return Number.isNaN(n) ? undefined : pageOf([`/x${n}a`, `/x${n}b`, `/c${n + 1}`, `/x${n}c`]); }),
  // The most reads a crawl can be made to ask for: a batch is smaller than 200 only when it takes the last of what has been
  // found, which can happen once per page read; so 92 pages in a chain bring a few addresses each (92 small batches), and
  // the next ones bring 15,000 forbidden addresses each and the next page's address after them (full batches until
  // the cap of 50,000 checks). The robots.txt is the dearest to write out: control characters in a two-byte string.
  'control characters two-byte, the most reads: 92 chained pages of 4 links, then pages of 15,000 forbidden links': () => (url => { const p = url.pathname; if (url.host !== DOMAIN) return { fail: true }; if (p === '/robots.txt') return robotsFile(R.controlWide()); if (p === '/sitemap.xml') return undefined; const n = p === '/' ? 0 : Number(/^\/c(\d+)$/.exec(p)?.[1] ?? NaN); return Number.isNaN(n) ? undefined : n < 92 ? pageOf([`/x${n}a`, `/x${n}b`, `/x${n}c`, `/c${n + 1}`]) : pageOf([...count(15_000, i => `/x${n}-${b36(i)}`), `/c${n + 1}`]); }),
  // Reader time that is counted and reader time that is not, together: every read takes the reader about a quarter of a
  // second by its own clock (100 agents x 10,000 rules to parse), and its 12 MB of JSON take longer than that to arrive.
  'control characters two-byte + 100 agents x 10000 rules + sitemap 75000 /x: counted and uncounted time together': () => ({ '/': pageOf([]), '/robots.txt': robotsFile(count(100, i => `User-agent: bot${b36(i)}\n`).join('') + 'User-agent: *\n' + count(10_000, i => `Disallow: /zz${b36(i)}\n`).join('') + 'Disallow: /x\n#€' + '\u0001'.repeat(2 * 1024 * 1024 - 200_000)), '/sitemap.xml': mapOf(count(75_000, x)) }),
  // The crawl delay.
  'Crawl-delay 1e308 + 6 dead links (5 s each)': () => ({ '/': pageOf(count(6, short)), '/robots.txt': robotsFile(R.hugeDelay('1e308')) }),
  'Crawl-delay Infinity + 3 dead links': () => ({ '/': pageOf(count(3, short)), '/robots.txt': robotsFile(R.hugeDelay('Infinity')) }),
  'Crawl-delay -Infinity + 400 dead links': () => ({ '/': pageOf(count(500, short)), '/robots.txt': robotsFile(R.hugeDelay('-Infinity')) }),
  // An ordinary large site, for the same numbers (300 rules, sitemap of 75,000, home of 4,000 links, every page there).
  'ordinary: plain300 + sitemap 30000 products + home 4000 links, all there': () => { const home = pageOf(count(4000, product)), sm = mapOf(count(30_000, i => product(10_000 + i))), r = robotsFile(R.plain(300)), pg = pageOf(count(40, i => product(200_000 + i))); return (url => (url.host !== DOMAIN ? { fail: true } : url.pathname === '/' ? home : url.pathname === '/robots.txt' ? r : url.pathname === '/sitemap.xml' ? sm : pg)); },
  'ordinary: plain300 + sitemap 30000 products + home 4000 links, none there': () => ({ '/': pageOf(count(4000, product)), '/robots.txt': robotsFile(R.plain(300)), '/sitemap.xml': mapOf(count(30_000, i => product(10_000 + i))) }),
  'ordinary: plain300 + sitemap 75000 short + home 4000 links, none there': () => ({ '/': pageOf(count(4000, product)), '/robots.txt': robotsFile(R.plain(300)), '/sitemap.xml': mapOf(count(75_000, short)) }),
};

if (process.argv[2] === '--list') { console.log(JSON.stringify(Object.keys(CASES))); process.exit(0); }
const name = process.argv[2]; const make = CASES[name]; if (!make) throw new Error('no such case: ' + name);
const { crawlSite } = await load();
const site = make(); const robots = typeof site === 'function' ? null : site['/robots.txt']?.body;
serve(site);
const warnings = []; console.warn = (...a) => { warnings.push(a.join(' ').slice(0, 160)); };
await sleep(100); const watch = monitor();
const reportAt = Number(process.env.QA_REPORT_AT || 0);
const row = extra => ({ case: name, robotsKb: robots ? kb(robots) : undefined, ...extra, ...watch.stop(), requests: raw.length, lookups, ...readSummary(), warnings: warnings.length > 4 ? [...warnings.slice(0, 2), `… ${warnings.length - 3} more …`, warnings[warnings.length - 1]] : warnings, load: os.loadavg().map(l => Math.round(l * 10) / 10) });
const early = reportAt ? setTimeout(() => { log(row({ unfinishedAfterMs: reportAt })); process.exit(0); }, reportAt) : null;
const r = await timed(() => crawlSite(DOMAIN)); if (early) clearTimeout(early); await sleep(30);
log(row({ crawlMs: r.ms, pages: r.value?.pages.length ?? describeError(r.error) }));
process.exit(0);
