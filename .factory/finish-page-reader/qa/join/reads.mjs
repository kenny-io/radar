// QA (finish-page-reader, A3): every kind of read the merged reader has, in one process, with answers that are known
// by construction (each document carries its own number), so a crossed, lost or repeated answer shows.
//   node --import tsx .factory/finish-page-reader/qa/join/reads.mjs [scenario filter] > evidence/join-reads.jsonl
// The reader is the real one. Scenarios: all at once in a shuffled order; the same with documents that stall, run the
// reader out of memory, or give an answer that is too large, in the middle; three chains that each wait for their
// answers (a crawl's order beside a cover's and a link check's); a reader killed from outside once and twice; the
// idle stop; a reader that cannot load cheerio, or robots-parser; a document that finishes at its limit.
import path from 'node:path';
import os from 'node:os';
import fs from 'node:fs';
import { createRequire, syncBuiltinESMExports } from 'node:module';
import { isDeepStrictEqual } from 'node:util';
const require = createRequire(import.meta.url);
const ROOT = process.env.QA_ROOT || process.cwd();

const children = [];
const cp = require('node:child_process'); const realSpawn = cp.spawn;
cp.spawn = function (...args) { const child = realSpawn.apply(this, args); child.qaCwd = args[2]?.cwd; children.push(child); return child; };
syncBuiltinESMExports();
const alive = c => c.exitCode === null && c.signalCode === null;

const R = await import(path.join(ROOT, 'src/server/services/analysis/pageReader.ts'));
const fixtures = await import(path.join(ROOT, 'src/server/services/analysis/stalling.fixtures.ts'));
const log = row => console.log(JSON.stringify({ ...row, load1: Math.round(os.loadavg()[0]) }));
const sleep = ms => new Promise(r => setTimeout(r, ms));
const random = seed => n => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return (((t ^ (t >>> 14)) >>> 0) % n); };
function monitor() { let late = 0, last = performance.now(); const tick = setInterval(() => { const now = performance.now(); late = Math.max(late, now - last - 10); last = now; }, 10); return { stop() { clearInterval(tick); return Math.round(late * 10) / 10; } }; }

// ---- One document of each kind for a number, the call that reads it, and what the answer has to be. ----
const KINDS = {
  page: i => ({ call: o => R.readPage(`<!doctype html><html><head><title>T${i}</title><meta name="description" content="D${i}"></head><body><h1>H${i}</h1><main><p>text of page ${i}</p><a href="/p${i}/a">a</a><a href="/p${i}/b#x">b</a><a href="https://other.example/p${i}">off</a><a href="/p${i}/c.pdf">pdf</a></main></body></html>`, `https://site${i}.example/about`, `https://site${i}.example`, o),
    want: { title: `T${i}`, h1: `H${i}`, description: `D${i}`, text: `text of page ${i}aboffpdf`, links: [`https://site${i}.example/p${i}/a`, `https://site${i}.example/p${i}/b`], kind: 'page', kindSure: true } }),
  sitemap: i => ({ call: o => R.readSitemap(`<?xml version="1.0"?><sitemapindex><sitemap><loc>https://site${i}.example/sm${i}-a.xml</loc></sitemap></sitemapindex><urlset><url><loc>https://site${i}.example/s${i}/1</loc></url><url><loc>https://elsewhere.example/s${i}</loc></url><url><loc>/s${i}/2?q=1</loc></url></urlset>`, `https://site${i}.example/sitemap.xml`, `site${i}.example`, o),
    want: { sitemaps: [`https://site${i}.example/sm${i}-a.xml`], urls: [`https://site${i}.example/s${i}/1`, `https://site${i}.example/s${i}/2`] } }),
  brand: i => ({ call: o => R.readBrandPage(`<!doctype html><html lang="l${i}"><head><meta name="theme-color" content="#${String(i).padStart(6, '0')}"><link rel="stylesheet" href="/c${i}.css"><style>:root{--brand-${i}:#fff}</style><link rel="apple-touch-icon" href="/touch${i}.png"></head><body><p>x</p></body></html>`, `https://site${i}.example`, o),
    want: { css: `:root{--brand-${i}:#fff}`, stylesheets: [`/c${i}.css`], theme: `#${String(i).padStart(6, '0')}`, candidates: [`https://site${i}.example/touch${i}.png`], svg: null, htmlLang: `l${i}` } }),
  robots: i => ({ call: o => R.readRobots(`User-agent: *\nDisallow: /x${i}/\nAllow: /x${i}/open\nCrawl-delay: ${i % 4}\nSitemap: https://site${i}.example/sm${i}.xml\n`, `https://site${i}.example/robots.txt`, 'RadarBot', [`https://site${i}.example/x${i}/a`, `https://site${i}.example/y`, `https://site${i}.example/x${i}/open`, `https://site${i}.example/x${i}/`, `https://site${i + 1}.example/x${i}/a`], o),
    want: { disallowed: [0, 3], sitemaps: [`https://site${i}.example/sm${i}.xml`], delay: i % 4 } }),
  cover: i => ({ call: o => R.readCoverPage(`<!doctype html><html><head><meta property="og:type" content="type${i}"><meta property="og:image" content="/og${i}.png"><script type="application/ld+json">{"@type":"Place","name":"E${i}","image":["/ld${i}-a.jpg","/ld${i}-b.jpg","/ld${i}-c.jpg"]}</script></head><body><h1>C${i}</h1><img src="/m/c${i}.jpg" alt="alt ${i}" width="1200" height="630"><img src="/m/small${i}.jpg" width="20"></body></html>`, o),
    want: { entities: [{ types: ['Place'], name: `E${i}`, images: [`/ld${i}-a.jpg`, `/ld${i}-b.jpg`] }], h1: `C${i}`, ogType: `type${i}`, imgs: [{ address: `/m/c${i}.jpg`, alt: `alt ${i}` }], share: [`/og${i}.png`] } }),
  share: i => ({ call: o => R.readShareAddresses(`<!doctype html><html><head><meta property="og:image" content="/sh${i}.png"><meta name="twitter:image" content="/tw${i}.png"><link rel="image_src" href="/src${i}.png"></head><body></body></html>`, o), want: [`/sh${i}.png`, `/tw${i}.png`, `/src${i}.png`] }),
  coverSitemap: i => ({ call: o => R.readCoverSitemap(`<sitemapindex><sitemap><loc> /child${i}.xml </loc></sitemap></sitemapindex><urlset><url><loc>/cs${i}</loc></url><url><loc>https://elsewhere.example/cs${i}</loc></url></urlset>`, o), want: { sitemaps: [`/child${i}.xml`], urls: [`/cs${i}`, `https://elsewhere.example/cs${i}`] } }),
  social: i => ({ call: o => R.readSocialPage(`<!doctype html><html><head><title>S${i}</title><meta name="description" content="SD${i}"></head><body><nav>menu</nav><article><h2>Head ${i}</h2><p>social text ${i}</p></article></body></html>`, o), want: { title: `S${i}`, description: `SD${i}`, text: `## Head ${i}\nsocial text ${i}` } }),
  link: i => ({ call: o => R.readLink(i % 3 === 2 ? `<p>no link here ${i}</p><a href="https://partner.example/t${i}x">near</a>` : `<p><a href="https://www.partner.example/t${i}/?utm=1" rel="${i % 3 ? 'nofollow' : ''}">Anchor ${i}</a></p>`, `https://host${i}.example/post`, `partner.example/t${i}`, i % 3 ? 'nofollow' : '', o),
    want: i % 3 === 2 ? null : { relOk: true, rel: i % 3 ? 'nofollow' : 'Editorial', anchorText: `Anchor ${i}` } }),
};
const kinds = Object.keys(KINDS);
/** Documents that are their own fault. `reason` is what PageUnreadable has to say. */
const BAD = {
  'page stalls': () => ({ call: o => R.readPage(fixtures.stalling.nestedDivs(), 'https://stall.example/', 'https://stall.example', { ...o, timeoutMs: 700 }), reason: 'timed_out' }),
  'cover stalls': () => ({ call: o => R.readCoverPage(fixtures.stalling.nestedDivs(), { ...o, timeoutMs: 700 }), reason: 'timed_out' }),
  'link stalls': () => ({ call: o => R.readLink(fixtures.stalling.nestedDivs(), 'https://stall.example/', 'partner.example/p', '', { ...o, timeoutMs: 700 }), reason: 'timed_out' }),
  'cover sitemap stalls': () => ({ call: o => R.readCoverSitemap(fixtures.stalling.nestedSitemap(), { ...o, timeoutMs: 700 }), reason: 'timed_out' }),
  'social stalls': () => ({ call: o => R.readSocialPage(fixtures.stalling.nestedDivs(), { ...o, timeoutMs: 700 }), reason: 'timed_out' }),
  'robots stalls': () => ({ call: o => R.readRobots(Array.from({ length: 1000 }, (_, i) => `User-agent: b${i}\n`).join('') + Array.from({ length: 10000 }, (_, i) => `Disallow: /z${i}\n`).join(''), 'https://stall.example/robots.txt', 'RadarBot', ['https://stall.example/'], { ...o, timeoutMs: 300 }), reason: 'timed_out' }),
  'cover ends two readers (open fonts, 173 KB)': () => ({ call: o => R.readCoverPage(fixtures.stalling.openFonts(30_000), { ...o, timeoutMs: 30_000 }), reason: 'crashed' }),
  'link ends two readers (open fonts, 173 KB)': () => ({ call: o => R.readLink(fixtures.stalling.openFonts(30_000), 'https://x.example/', 'partner.example/p', '', { ...o, timeoutMs: 30_000 }), reason: 'crashed' }),
  'social answer over 8 MB': () => ({ call: o => R.readSocialPage(`<html><head><meta property="og:title" content="${'\u0001'.repeat(1_400_000)}"></head><body><p>x</p></body></html>`, { ...o, timeoutMs: 30_000 }), reason: 'failed' }),
  'an unknown kind of sitemap text makes nothing fail (empty answer)': null,
};

/** Fires `jobs` (each { name, call, want | reason }) in order without waiting, and checks every answer and the order they settle in. */
async function fire(jobs) {
  const settled = []; const spent = [];
  const results = await Promise.all(jobs.map((job, at) => job.call({ spent: ms => spent.push(ms) }).then(value => { settled.push(at); return { value }; }, error => { settled.push(at); return { error }; })));
  let right = 0; const wrong = [];
  results.forEach((r, at) => {
    const job = jobs[at];
    const ok = 'reason' in job ? r.error instanceof R.PageUnreadable && r.error.reason === job.reason : !r.error && isDeepStrictEqual(r.value, job.want);
    if (ok) right++; else wrong.push({ at, name: job.name, got: r.error ? `${r.error.constructor.name}: ${r.error.message}` : JSON.stringify(r.value).slice(0, 300), want: 'reason' in job ? job.reason : JSON.stringify(job.want).slice(0, 300) });
  });
  return { asked: jobs.length, right, wrong, inOrderOfArrival: settled.every((at, i) => at === i), timesReported: spent.length };
}
const good = (kind, i) => ({ name: `${kind} ${i}`, ...KINDS[kind](i) });
const bad = name => ({ name, ...BAD[name]() });
const startedSince = n => children.length - n;

const scenarios = {
  async 'all nine kinds, 40 of each, asked at once in a shuffled order'() {
    const rnd = random(7); const jobs = []; for (let i = 0; i < 40; i++) for (const k of kinds) jobs.push(good(k, i));
    for (let i = jobs.length - 1; i > 0; i--) { const j = rnd(i + 1); [jobs[i], jobs[j]] = [jobs[j], jobs[i]]; }
    const before = children.length; const mon = monitor(); const began = performance.now();
    const r = await fire(jobs);
    return { ...r, ms: Math.round(performance.now() - began), lateMs: mon.stop(), readersStarted: startedSince(before) };
  },
  async 'the same, with nine documents that are their own fault among them (six stall, two end two readers each, one answers too much)'() {
    const rnd = random(11); const jobs = []; for (let i = 100; i < 130; i++) for (const k of kinds) jobs.push(good(k, i));
    for (let i = jobs.length - 1; i > 0; i--) { const j = rnd(i + 1); [jobs[i], jobs[j]] = [jobs[j], jobs[i]]; }
    const bads = Object.keys(BAD).filter(n => BAD[n]); bads.forEach((name, n) => jobs.splice(15 + n * 27, 0, bad(name)));
    const before = children.length; const mon = monitor(); const began = performance.now();
    const r = await fire(jobs);
    // Six stalls end one reader each, two documents end two each; the one that answers too much ends none.
    return { ...r, ms: Math.round(performance.now() - began), lateMs: mon.stop(), readersStarted: startedSince(before), readersExpected: '10: 6 for the stalls, 4 for the two that end two each', badDocuments: bads };
  },
  async 'three chains that each wait for their own answers: a crawl (robots, page, sitemap, brand, then robots and pages by turns), covers, and packs and links, with a stall and an out-of-memory document in the second and third'() {
    const before = children.length; const out = { right: 0, wrong: [] };
    const one = async job => { let r; try { r = { value: await job.call({}) }; } catch (error) { r = { error }; } const ok = 'reason' in job ? r.error instanceof R.PageUnreadable && r.error.reason === job.reason : !r.error && isDeepStrictEqual(r.value, job.want); if (ok) out.right++; else out.wrong.push({ name: job.name, got: r.error ? r.error.message : JSON.stringify(r.value).slice(0, 200) }); };
    const crawl = (async () => { await one(good('robots', 500)); await one(good('page', 500)); await one(good('sitemap', 500)); await one(good('brand', 500)); for (let i = 501; i < 560; i++) { await one(good('robots', i)); await one(good('page', i)); if (i % 10 === 0) await one(good('sitemap', i)); } })();
    const covers = (async () => { for (let i = 600; i < 640; i++) { await one(good('cover', i)); await one(good('share', i)); await one(good('coverSitemap', i)); if (i === 610) await one(bad('cover stalls')); if (i === 620) await one(bad('cover ends two readers (open fonts, 173 KB)')); await sleep(i % 5); } })();
    const others = (async () => { for (let i = 700; i < 740; i++) { await one(good('social', i)); await one(good('link', i)); if (i === 705) await one(bad('link stalls')); if (i === 730) await one(bad('social answer over 8 MB')); await sleep(i % 3); } })();
    const mon = monitor(); const began = performance.now();
    await Promise.all([crawl, covers, others]);
    return { asked: out.right + out.wrong.length, ...out, ms: Math.round(performance.now() - began), lateMs: mon.stop(), readersStarted: startedSince(before), readersExpected: '4: one for each stall, two for the out-of-memory document' };
  },
  async 'the reader is killed from outside while it has a document: once (the document is read by the next reader), then twice (crashed); the documents behind it are read'() {
    const slow = () => ({ name: 'a page of 85,000 links (about 0.5 s in the reader)', call: o => R.readPage(fixtures.ordinary.links(), 'https://big.example/', 'https://big.example', o) });
    const rows = [];
    for (const kills of [1, 2]) {
      await R.readShareAddresses('<html></html>'); // a reader is there
      const before = children.length; let killed = 0;
      const jobs = [slow(), ...kinds.map((k, n) => good(k, 800 + kills * 20 + n))];
      const killer = setInterval(() => { const c = children[children.length - 1]; if (killed < kills && c && alive(c) && !c.qaKilled) { c.qaKilled = true; killed++; process.kill(c.pid, 'SIGKILL'); } }, 40);
      const results = await Promise.all(jobs.map(j => j.call({}).then(value => ({ value }), error => ({ error }))));
      clearInterval(killer);
      const first = results[0]; const rest = results.slice(1);
      rows.push({ kills, killed, firstDocument: first.error ? `${first.error.name}: ${first.error.message}` : `read, ${first.value.links.length} links`, behindIt: `${rest.filter((r, n) => !r.error && isDeepStrictEqual(r.value, jobs[n + 1].want)).length} of ${rest.length} right`, readersStarted: startedSince(before) });
    }
    return { rows, expected: 'one kill: read (the 19,658 links that fit a page\'s 500,000 characters of links); two kills: PageUnreadable crashed (SIGKILL); 9 of 9 right both times' };
  },
  async 'idle stop: the reader is gone after its idle time and the next read of each kind starts one and is right'() {
    await R.readShareAddresses('<html></html>', { idleMs: 300 });
    const c = children[children.length - 1]; const wasAlive = alive(c);
    await sleep(900);
    const goneAfterIdle = !alive(c); const before = children.length;
    const r = await fire(kinds.map((k, n) => good(k, 900 + n)));
    // A read that arrives while the idle timer is pending keeps the reader.
    await R.readShareAddresses('<html></html>', { idleMs: 400 }); const kept = children[children.length - 1];
    await sleep(250); await R.readCoverPage('<h1>x</h1>', { idleMs: 400 }); await sleep(250);
    const stillThere = alive(kept); await sleep(500);
    return { wasAlive, goneAfterIdle, readersStartedForTheNext: startedSince(before), ...r, keptWhileUsedWithinItsIdleTime: stillThere, goneAfterTheSecondIdleTime: !alive(kept) };
  },
  async 'a reader that cannot load cheerio, or robots-parser: every kind is a plain Error naming it, and with the modules back every kind is right'() {
    const rows = []; const home = process.cwd();
    for (const present of [[], ['cheerio'], ['robots-parser']]) {
      const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'qa-reader-')); fs.mkdirSync(path.join(dir, 'node_modules'));
      for (const m of present) fs.symlinkSync(path.join(ROOT, 'node_modules', m), path.join(dir, 'node_modules', m));
      await R.readShareAddresses('<html></html>', { idleMs: 50 }); await sleep(300); // no reader left from before
      process.chdir(dir);
      const results = [];
      for (const k of kinds) { const job = good(k, 950); try { await job.call({}); results.push(`${k}: READ`); } catch (e) { results.push(e instanceof R.PageUnreadable ? `${k}: PageUnreadable ${e.reason}` : `${k}: ${e.message}`); } }
      process.chdir(home);
      const messages = [...new Set(results.map(r => r.replace(/^\w+: /, '')))];
      const after = await fire(kinds.map((k, n) => good(k, 960 + n)));
      rows.push({ modulesTheReaderCanFind: present.join(', ') || 'none', everyKindSaid: messages, kindsAsked: results.length, afterwards: `${after.right} of ${after.asked} right` });
      fs.rmSync(dir, { recursive: true, force: true });
    }
    return { rows };
  },
  async 'a document that finishes just inside its limit, with an ordinary document straight behind it: is the one behind ever blamed?'() {
    // The reader tells its watchdog "no document" after it has written the answer. If the limit runs out in between,
    // the reader ends with the watchdog's signal while this process has already given it the next document.
    const big = process.env.QA_SMALL ? `<html><body>${'<p>x</p><a href="/a">a</a>'.repeat(Number(process.env.QA_SMALL))}</body></html>` : fixtures.ordinary.links(); let ms = 0; // QA_SMALL=<n>: a page of n paragraphs instead, which takes a few milliseconds, so more rounds land on the limit
    for (let n = 0; n < 3; n++) await R.readPage(big, 'https://big.example/', 'https://big.example', { spent: v => { ms = v; }, timeoutMs: 30_000 });
    const tallies = { firstRead: 0, firstTimedOut: 0, behindRight: 0, behindBlamed: 0, behindOther: 0 }; const blamed = [];
    const rounds = Number(process.env.QA_ROUNDS || 150);
    for (let n = 0; n < rounds; n++) {
      const limit = Math.max(process.env.QA_SMALL ? 2 : 20, ms + (process.env.QA_SMALL ? (n % 4) - 1 : (n % 7) - 3)); // about the time the document takes
      const first = R.readPage(big, 'https://big.example/', 'https://big.example', { spent: v => { if (v < limit) ms = Math.round((ms * 3 + v) / 4); }, timeoutMs: limit }).then(() => 'read', e => (e instanceof R.PageUnreadable ? e.reason : 'error ' + e.message));
      const job = good(kinds[n % kinds.length], 1000 + n);
      const behind = job.call({ timeoutMs: 30_000 }).then(v => (isDeepStrictEqual(v, job.want) ? 'right' : 'wrong ' + JSON.stringify(v).slice(0, 100)), e => (e instanceof R.PageUnreadable ? 'PageUnreadable ' + e.reason : 'error ' + e.message));
      const [a, b] = await Promise.all([first, behind]);
      if (a === 'read') tallies.firstRead++; else tallies.firstTimedOut++;
      if (b === 'right') tallies.behindRight++; else if (b.startsWith('PageUnreadable')) { tallies.behindBlamed++; blamed.push({ round: n, limit, first: a, behind: `${job.name}: ${b}` }); } else tallies.behindOther++;
    }
    return { rounds, aboutMs: ms, ...tallies, blamed: blamed.slice(0, 5), expected: 'the document behind is right every time (its own limit is 30 s)' };
  },
};

const filter = process.argv[2];
for (const [name, run] of Object.entries(scenarios)) {
  if (filter && !name.includes(filter)) continue;
  try { log({ scenario: name, ...(await run()) }); } catch (e) { log({ scenario: name, threw: String(e?.stack || e).slice(0, 600) }); }
}
process.exit(0);
