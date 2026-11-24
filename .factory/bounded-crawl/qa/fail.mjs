// What becomes of a crawl when the reader is ended from outside during a robots read, and of an ordinary crawl that
// shares the reader with hostile ones. Each case in a process of its own (run.mjs).
//   node --import tsx .factory/bounded-crawl/qa/fail.mjs <case> | --list
import os from 'node:os';
import { load, serve, raw, html, xml, txt, count, b36, under2mb, monitor, timed, log, sleep, describeError, readSummary, reads, children } from './lib.mjs';
const pageOf = (paths, title = 'x') => html(under2mb(`<!doctype html><html><head><title>${title}</title></head><body><h1>${title}</h1>${paths.map(p => `<a href="${p}">x</a>`).join('')}</body></html>`));
const mapOf = paths => xml(under2mb(`<urlset>${paths.map(p => `<url><loc>${p}</loc></url>`).join('')}</urlset>`));
const long = i => `/${'a'.repeat(2000)}${b36(i)}`;
const dense = n => `User-agent: *\nDisallow: /cart\n${count(n, i => `Disallow: /${'*a'.repeat(1000)}${b36(i)}!\n`).join('')}`;
/** Slow to parse (every rule kept once per agent), quick to ask: about half a second for every read. */
const slowParse = (agents, rules) => `${count(agents, i => `User-agent: bot${b36(i)}\n`).join('')}User-agent: *\n${count(rules, i => `Disallow: /zz${b36(i)}\n`).join('')}Disallow: /cart\n`;

/** domain → site. Each answers on https://<domain> only. */
const SITES = {
  // An ordinary site of 120 pages behind a home page and a sitemap; robots.txt forbids /cart.
  'ordinary.example': (() => { const home = pageOf([...count(60, i => `/p/${i}`), '/cart', '/cart/1'], 'Home'), sm = mapOf(count(80, i => `/s/${i}`)); return url => { const p = url.pathname; return p === '/' ? home : p === '/robots.txt' ? txt('User-agent: *\nDisallow: /cart\n') : p === '/sitemap.xml' ? sm : /^\/(p|s)\/\d+$/.test(p) ? pageOf([`${p}/more`, '/cart/2', '/'], p) : undefined; }; })(),
  // The first robots read is quick; a batch of 200 short addresses is quick; 200 long ones take about two seconds (one dense rule).
  'slowbatch.example': (() => { const home = pageOf([...count(3, i => `/ok-${i}`), '/cart', ...count(196, long)], 'Home'), sm = mapOf([...count(6, i => `/ok2-${i}`), '/cart/x']); return url => { const p = url.pathname; return p === '/' ? home : p === '/robots.txt' ? txt(dense(1)) : p === '/sitemap.xml' ? sm : /^\/ok2?-\d+$/.test(p) ? pageOf([], p) : undefined; }; })(),
  // The first robots read itself takes a second or two.
  'slowfirst.example': (() => { const r = txt(under2mb(slowParse(Number(process.env.QA_AGENTS || 200), Number(process.env.QA_RULES || 10000)))); return url => { const p = url.pathname; return p === '/' ? pageOf(['/a', '/cart', '/b'], 'Home') : p === '/robots.txt' ? r : p === '/a' || p === '/b' ? pageOf([], p) : undefined; }; })(),
  // Hostile: 2 MB of dense rules, long links: three checks fail at five seconds each.
  'hostile1.example': (() => { const home = pageOf(count(240, long)), r = txt(under2mb(dense(990))), sm = mapOf(count(950, i => long(1000 + i))); return url => (url.pathname === '/' ? home : url.pathname === '/robots.txt' ? r : url.pathname === '/sitemap.xml' ? sm : undefined); })(),
  // Hostile and slow rather than failing: every check of 200 addresses takes three to four seconds and forbids them all,
  // so the crawl goes on checking until its 60 s of reader time are used.
  'hostile2.example': (() => { const r = txt(`User-agent: *\nDisallow: /x${'*a'.repeat(900)}\nDisallow: /x${'*a'.repeat(901)}\n`), sm = mapOf(count(950, i => `/x${'a'.repeat(1999)}${b36(i)}`)); return url => (url.pathname === '/' ? pageOf([]) : url.pathname === '/robots.txt' ? r : url.pathname === '/sitemap.xml' ? sm : undefined); })(),
};
SITES['hostile3.example'] = SITES['hostile1.example']; SITES['hostile4.example'] = SITES['hostile2.example'];
// Hostile and slow with enough to check: one rule of two million wildcards after /x and a sitemap of 75,000 short /x addresses,
// every check of 200 takes about two seconds and forbids them all, until the crawl's 60 s of reader time are used.
SITES['hostile5.example'] = (() => { const r = txt(`User-agent: *\nDisallow: /x${'*'.repeat(2 * 1024 * 1024 - 200)}\n`), sm = mapOf(count(75_000, i => `/x${b36(i)}`)); return url => (url.pathname === '/' ? pageOf([]) : url.pathname === '/robots.txt' ? r : url.pathname === '/sitemap.xml' ? sm : undefined); })();

serve(url => { const site = SITES[url.hostname]; return url.protocol === 'https:' && site ? site(url) : { fail: true }; });
const { crawlSite } = await load();
const warnings = []; console.warn = (...a) => { warnings.push(a.join(' ').slice(0, 150)); };
const requestsOf = domain => raw.filter(r => new URL(r.url).hostname === domain).map(r => new URL(r.url).pathname.slice(0, 30));
async function crawl(domain) { const r = await timed(() => crawlSite(domain)); return { domain, ms: r.ms, pages: r.value?.pages.map(p => p.path.slice(0, 30)) ?? null, error: describeError(r.error), requests: requestsOf(domain) }; }
const brief = c => ({ domain: c.domain, ms: c.ms, pages: c.pages ? c.pages.length : c.error, requests: c.requests.length });
const sameAs = (a, b) => JSON.stringify([a.pages, a.error, a.requests]) === JSON.stringify([b.pages, b.error, b.requests]);
/** Ends (or freezes) the reader each time a robots read matching `which` has been with it for `afterMs`, `times` times. */
function interfere(which, signal, times, afterMs = 150) {
  let done = 0; const hit = new Set(); const sent = [];
  const timer = setInterval(() => {
    for (const row of reads) {
      if (row.kind !== 'robots' || !which(row) || row.answeredAt !== null || performance.now() - row.sentAt < afterMs || hit.has(row) || done >= times) continue;
      hit.add(row); done++;
      const child = [...children].reverse().find(c => c.exitCode === null && c.signalCode === null); if (child) { process.kill(child.pid, signal); sent.push({ signal, pid: child.pid, addresses: row.addresses, afterMs: Math.round(performance.now() - row.sentAt) }); }
    }
  }, 20);
  return { stop() { clearInterval(timer); return sent; } };
}
const CASES = {
  'killed once during the first robots read': async () => { const clean = await crawl('slowfirst.example'); raw.length = 0; const k = interfere(r => r.addresses === 1, 'SIGKILL', 1); const hit = await crawl('slowfirst.example'); return { clean: brief(clean), killed: brief(hit), sameResult: sameAs(clean, hit), signals: k.stop() }; },
  'killed twice during the first robots read (both tries)': async () => { const k = interfere(r => r.addresses === 1, 'SIGKILL', 2); const hit = await crawl('slowfirst.example'); return { killed: brief(hit), signals: k.stop() }; },
  'frozen (SIGSTOP) during the first robots read': async () => { const k = interfere(r => r.addresses === 1, 'SIGSTOP', 1); const hit = await crawl('slowfirst.example'); const s = k.stop(); for (const c of children) { try { process.kill(c.pid, 'SIGKILL'); } catch { /* gone */ } } return { frozen: brief(hit), signals: s }; },
  'killed once during a batch check': async () => { const clean = await crawl('slowbatch.example'); raw.length = 0; const k = interfere(r => r.addresses === 200, 'SIGKILL', 1); const hit = await crawl('slowbatch.example'); return { clean: brief(clean), killed: brief(hit), sameResult: sameAs(clean, hit), signals: k.stop() }; },
  'killed twice during a batch check (both tries): the batch is dropped': async () => { const clean = await crawl('slowbatch.example'); raw.length = 0; const k = interfere(r => r.addresses === 200, 'SIGKILL', 2); const hit = await crawl('slowbatch.example'); return { clean: { ...brief(clean), paths: clean.pages }, killed: { ...brief(hit), paths: hit.pages, requests: hit.requests }, sameResult: sameAs(clean, hit), signals: k.stop() }; },
  'SIGTERM once during a batch check': async () => { const clean = await crawl('slowbatch.example'); raw.length = 0; const k = interfere(r => r.addresses === 200, 'SIGTERM', 1); const hit = await crawl('slowbatch.example'); return { clean: brief(clean), killed: brief(hit), sameResult: sameAs(clean, hit), signals: k.stop() }; },
  'ordinary alone': async () => ({ ordinary: brief(await crawl('ordinary.example')) }),
  'ordinary beside one hostile crawl whose checks fail (3 x 5 s)': async () => { const alone = await crawl('ordinary.example'); raw.length = 0; const [h, o] = await Promise.all([crawl('hostile1.example'), sleep(300).then(() => crawl('ordinary.example'))]); return { alone: brief(alone), ordinary: brief(o), hostile: brief(h), sameResult: sameAs(alone, o) }; },
  'ordinary beside one hostile crawl whose checks are slow (60 s of reader time)': async () => { const alone = await crawl('ordinary.example'); raw.length = 0; const [h, o] = await Promise.all([crawl('hostile2.example'), sleep(300).then(() => crawl('ordinary.example'))]); return { alone: brief(alone), ordinary: brief(o), hostile: brief(h), sameResult: sameAs(alone, o) }; },
  'ordinary beside one hostile crawl that uses its whole 60 s of reader time': async () => { const alone = await crawl('ordinary.example'); raw.length = 0; const [h, o] = await Promise.all([crawl('hostile5.example'), sleep(300).then(() => crawl('ordinary.example'))]); return { alone: brief(alone), ordinary: brief(o), hostile: brief(h), sameResult: sameAs(alone, o) }; },
  'ordinary beside three hostile crawls (the worker runs four jobs)': async () => { const alone = await crawl('ordinary.example'); raw.length = 0; const [h1, h2, h3, o] = await Promise.all([crawl('hostile1.example'), crawl('hostile2.example'), crawl('hostile3.example'), sleep(300).then(() => crawl('ordinary.example'))]); return { alone: brief(alone), ordinary: brief(o), hostile: [h1, h2, h3].map(brief), sameResult: sameAs(alone, o) }; },
  'four hostile crawls at once': async () => { const all = await Promise.all(['hostile1.example', 'hostile2.example', 'hostile3.example', 'hostile4.example'].map(crawl)); return { hostile: all.map(brief) }; },
};
if (process.argv[2] === '--list') { console.log(JSON.stringify(Object.keys(CASES))); process.exit(0); }
const name = process.argv[2]; if (!CASES[name]) throw new Error('no such case: ' + name);
await sleep(100); const watch = monitor();
const out = await CASES[name](); await sleep(30);
log({ case: name, ...out, ...watch.stop(), ...readSummary(), warnings: warnings.length > 8 ? [...warnings.slice(0, 4), `… ${warnings.length - 5} more …`, warnings[warnings.length - 1]] : warnings, load: os.loadavg().map(l => Math.round(l * 10) / 10) });
process.exit(0);
