// QA (finish-page-reader, A3): one process doing an analysis crawl (robots.txt, pages, sitemaps, then the brand read
// of its home page) while the owner's cover action, the automatic cover search, a pack's source and link checks are
// asked for, through the public functions. Each answer is compared with the answer the same call gave alone, before.
//   node --import tsx .factory/finish-page-reader/qa/join/callers.mjs > evidence/join-callers.jsonl
// Two rounds: every call asked at once (the order of arrival); then three chains beside the crawl with a stalling
// page, a page that ends two readers and a page that answers too much in the middle. The reader is the real one with
// its real five seconds; the sites are functions behind the stubs of ../cover/lib.mjs.
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';
import { createRequire } from 'node:module';
import { isDeepStrictEqual } from 'node:util';
import { ROOT, SITE, O, serve, rows, html, xml, picture, load, readers, said } from '../cover/lib.mjs';
const require = createRequire(import.meta.url);
require('node:dns/promises').lookup = async () => [{ address: '93.184.216.34', family: 4 }];

const api = await load();
const crawl = await import(path.join(ROOT, 'src/server/services/analysis/crawl.ts'));
const fixtures = await import(path.join(ROOT, 'src/server/services/analysis/stalling.fixtures.ts'));
const log = row => console.log(JSON.stringify({ ...row, load1: Math.round(os.loadavg()[0]) }));
const sleep = ms => new Promise(r => setTimeout(r, ms));
function monitor() { let late = 0, last = performance.now(); const tick = setInterval(() => { const now = performance.now(); late = Math.max(late, now - last - 10); last = now; }, 10); return { stop() { clearInterval(tick); return Math.round(late * 10) / 10; } }; }

// ---- The sites. ----
const SHOP = 'shop.example', S = 'https://shop.example';
const doc = (head, body) => `<!doctype html><html lang="en"><head>${head}</head><body>${body}</body></html>`;
const shopPage = (name, links) => html(doc(`<title>${name}</title><meta name="description" content="About ${name}"><meta name="theme-color" content="#123456"><link rel="stylesheet" href="/site.css"><style>:root{--brand:#0a7}</style>`, `<h1>${name}</h1><main><p>Text of ${name}, which says a little about it.</p>${links.map(l => `<a href="${l}">${l}</a>`).join('')}</main>`));
const shop = {
  '/': shopPage('Shop home', ['/about', '/contact', '/private/account', '/gone-1', '/products/1', '/products/2', '/blog/', '/blog/first-post', '/file.pdf']),
  '/robots.txt': { type: 'text/plain', body: `User-agent: *\nDisallow: /private/\nDisallow: /products/hidden\nSitemap: ${S}/sitemap.xml\n` },
  '/sitemap.xml': xml(`<sitemapindex><sitemap><loc>${S}/sitemap-products.xml</loc></sitemap><sitemap><loc>${S}/sitemap-pages.xml</loc></sitemap></sitemapindex>`),
  '/sitemap-products.xml': xml(`<urlset>${Array.from({ length: 30 }, (_, i) => `<url><loc>${S}/products/${i + 1}</loc></url>`).join('')}<url><loc>${S}/products/hidden-9</loc></url></urlset>`),
  '/sitemap-pages.xml': xml(`<urlset>${['/about', '/contact', '/team', '/private/x', '/gone-2'].map(p => `<url><loc>${S}${p}</loc></url>`).join('')}</urlset>`),
  '/about': shopPage('About', ['/team', '/contact']), '/contact': shopPage('Contact', []), '/team': shopPage('Team', ['/team/ada', '/team/bo']), '/team/ada': shopPage('Ada', []), '/team/bo': shopPage('Bo', []),
  '/blog/': shopPage('Blog', ['/blog/first-post', '/blog/second-post']), '/blog/first-post': shopPage('First post', ['/blog/second-post']), '/blog/second-post': shopPage('Second post', []),
  ...Object.fromEntries(Array.from({ length: 30 }, (_, i) => [`/products/${i + 1}`, shopPage(`Product ${i + 1}`, [`/products/${(i + 1) % 30 + 1}`, '/private/cart'])])),
};
const png = await picture();
const STALLS = fixtures.stalling.nestedDivs(), OUT_OF_MEMORY = fixtures.stalling.openFonts(30_000);
const TOO_MUCH = doc(`<meta property="og:title" content="${'\u0001'.repeat(1_400_000)}">`, '<p>Some text.</p>');
let crawlWaitMs = 0;
const site = url => {
  if (url.hostname === SHOP) return shop[url.pathname];
  if (url.hostname === SITE) {
    const p = url.pathname; let m;
    if (p === '/') return html(doc('<meta property="og:image" content="/m/site-card.png">', '<h1>Acme</h1>'));
    if (p === '/sitemap.xml') return xml(`<urlset>${Array.from({ length: 40 }, (_, k) => `<url><loc>${O}/places/tower-${k}</loc></url><url><loc>${O}/blog/tower-${k}-news</loc></url>`).join('')}</urlset>`);
    if ((m = /^\/places\/tower-(\d+)$/.exec(p))) return html(doc(`<meta property="og:image" content="/m/card-${m[1]}.png"><script type="application/ld+json">{"@type":"Place","name":"Tower ${m[1]}","image":"/m/ld-${m[1]}.png"}</script>`, `<h1>Tower ${m[1]}</h1><img src="/m/pic-${m[1]}.png" alt="Tower ${m[1]} · photo 1" width="1200" height="630">`));
    if ((m = /^\/owner\/(\d+)$/.exec(p))) return html(doc(`<meta property="og:image" content="/m/site-card.png">`, `<h1>Owner page ${m[1]}</h1><img src="/m/owner-${m[1]}.png" alt="A picture for ${m[1]}" width="1200" height="630">`));
    if (p === '/owner/stalls') return html(STALLS);
    if (/^\/m\/.*\.png$/.test(p)) return png;
    return undefined;
  }
  if (url.hostname === 'news.example') { const m = /^\/post-(\d+)$/.exec(url.pathname); if (m) return html(doc(`<title>Post ${m[1]}</title><meta name="description" content="What post ${m[1]} is about">`, `<article><h2>Heading ${m[1]}</h2><p>${`The text of post ${m[1]} goes on for a while. `.repeat(8)}</p></article>`)); if (url.pathname === '/out-of-memory') return html(OUT_OF_MEMORY); if (url.pathname === '/too-much') return html(TOO_MUCH); return undefined; }
  if (url.hostname === 'host.example') { const m = /^\/post-(\d+)$/.exec(url.pathname); if (m) return html(doc('', +m[1] % 4 === 3 ? `<a href="https://partner.example/other-${m[1]}">elsewhere</a>` : `<p><a href="https://partner.example/p${m[1]}" rel="${['', 'nofollow', 'sponsored'][+m[1] % 4]}">Partner ${m[1]}</a></p>`)); if (url.pathname === '/stalls') return html(STALLS); return undefined; }
  return { fail: true };
};
serve(site);
// The crawl's site answers a little late in the second round, so that the crawl lasts as long as the other calls do.
const stubbed = globalThis.fetch;
globalThis.fetch = async (href, init) => { if (crawlWaitMs && new URL(String(href)).hostname === SHOP) await sleep(crawlWaitMs); return stubbed(href, init); };

// ---- The calls, and a plain form of what each gave. ----
const sha = b => crypto.createHash('sha256').update(b).digest('hex').slice(0, 16);
const pic = p => (p ? { page: p.page, src: p.src, w: p.w, h: p.h, fit: p.fit, alt: p.alt, png: sha(p.png) } : null);
const plain = async work => { try { const v = await work(); return v && typeof v === 'object' && 'png' in v ? pic(v) : v && typeof v === 'object' && 'searched' in v ? { searched: v.searched, picture: pic(v.picture) } : v; } catch (e) { return { threw: `${e.constructor.name}${e.code ? `(${e.code})` : ''}${e.reason ? `(${e.reason})` : ''}: ${String(e.message).slice(0, 80)}` }; } };
const calls = {
  owner: k => plain(() => api.pictureFromAddress({ domain: SITE, address: `${O}/owner/${k}`, subject: null })),
  automatic: k => plain(() => { rows.length = 0; return api.findSubjectPicture({ bid: 'biz', domain: SITE, subject: { name: `Tower ${k}`, kind: 'building' } }); }),
  pack: k => plain(() => api.readUrl(`https://news.example/post-${k}`)),
  link: k => plain(() => api.checkLink(`https://host.example/post-${k}`, `https://partner.example/p${k}`, ['', 'nofollow', 'sponsored', ''][k % 4], 'present')),
};
const theCrawl = async () => { const warned = []; const r = await plain(async () => { const c = await crawl.crawlSite(SHOP); const brand = await api.reader.readBrandPage(c.homeHtml, c.origin); return { origin: c.origin, pages: c.pages.map(p => ({ url: p.url, title: p.title, h1: p.h1, description: p.description, text: p.text, links: p.links, kind: p.kind, kindSure: p.kindSure })), brand }; }); return r; };
const K = 12;

// ---- Alone: one call at a time. ----
const alone = { crawl: await theCrawl() };
for (const [name, call] of Object.entries(calls)) { alone[name] = []; for (let k = 0; k < K; k++) alone[name].push(await call(k)); }
log({ part: 'alone', crawl: alone.crawl.threw || `${alone.crawl.pages.length} pages: ${alone.crawl.pages.slice(0, 6).map(p => new URL(p.url).pathname).join(' ')} …, brand theme ${alone.crawl.brand.theme}`,
  owner: alone.owner[3], automatic: alone.automatic[3], pack: JSON.stringify(alone.pack[3]).slice(0, 160), link: [alone.link[0], alone.link[1], alone.link[2], alone.link[3]].map(l => `${l.found}/${l.relOk}/${l.rel}/${l.anchorText}`),
  threwAlone: Object.entries(alone).flatMap(([n, v]) => (Array.isArray(v) ? v : [v]).filter(x => x?.threw).map(x => `${n}: ${x.threw}`)) });

const compare = (name, k, got, tally) => { const want = k === null ? alone[name] : alone[name][k]; if (isDeepStrictEqual(got, want)) tally.right++; else tally.wrong.push({ call: `${name} ${k ?? ''}`, got: JSON.stringify(got).slice(0, 240), alone: JSON.stringify(want).slice(0, 240) }); };

// ---- Round 1: everything asked at once. ----
{
  const tally = { right: 0, wrong: [] }; const before = readers().length; const mon = monitor(); const began = performance.now();
  const work = [theCrawl().then(r => compare('crawl', null, r, tally))];
  // The automatic search reads the crawl's pages from the one stubbed table, so its calls are asked one after another; the rest at once.
  work.push((async () => { for (let k = 0; k < K; k++) compare('automatic', k, await calls.automatic(k), tally); })());
  for (let k = 0; k < K; k++) for (const name of ['owner', 'pack', 'link']) work.push(calls[name](k).then(r => compare(name, k, r, tally)));
  await Promise.all(work);
  log({ part: 'round 1: a crawl, and 12 each of the owner\'s action, the automatic search, a pack\'s source and a link check, asked at once', asked: tally.right + tally.wrong.length, ...tally, ms: Math.round(performance.now() - began), lateMs: mon.stop(), readersStarted: readers().length - before });
}

// ---- Round 2: three chains beside a slower crawl, with documents that are their own fault in the middle. ----
{
  crawlWaitMs = 120;
  const tally = { right: 0, wrong: [] }; const faults = []; const before = readers().length; const mon = monitor(); const began = performance.now(); said.length = 0;
  const fault = async (what, work, want) => { const t = performance.now(); const got = await plain(work); const ok = want(got); faults.push({ what, ok, ms: Math.round(performance.now() - t), got: JSON.stringify(got).slice(0, 200) }); };
  let crawlMs = 0;
  const crawling = theCrawl().then(r => { crawlMs = Math.round(performance.now() - began); compare('crawl', null, r, tally); });
  const covers = (async () => { for (let k = 0; k < K; k++) { compare('owner', k, await calls.owner(k), tally); compare('automatic', k, await calls.automatic(k), tally);
    if (k === 4) await fault('the owner\'s action on a page that stalls', () => api.pictureFromAddress({ domain: SITE, address: `${O}/owner/stalls`, subject: null }), g => /SitePictureError\(no_picture\)/.test(g?.threw || '')); } })();
  const others = (async () => { for (let k = 0; k < K; k++) { compare('pack', k, await calls.pack(k), tally); compare('link', k, await calls.link(k), tally);
    if (k === 2) await fault('a link check of a page that stalls', () => api.checkLink('https://host.example/stalls', 'https://partner.example/p1', '', 'present'), g => g?.reachable === false && g?.found === false);
    if (k === 6) await fault('a pack from a page that ends two readers', () => api.readUrl('https://news.example/out-of-memory'), g => /RadarError/.test(g?.threw || ''));
    if (k === 9) await fault('a pack from a page that answers more than 8 MB', () => api.readUrl('https://news.example/too-much'), g => /RadarError/.test(g?.threw || '')); } })();
  await Promise.all([crawling, covers, others]);
  log({ part: 'round 2: the same calls in three chains beside a crawl whose site answers after 120 ms, with a stalling page for the owner and for a link check, a page that ends two readers and a page that answers too much for a pack', asked: tally.right + tally.wrong.length, ...tally, faults, crawlMs, ms: Math.round(performance.now() - began), lateMs: mon.stop(), readersStarted: readers().length - before, readersExpected: '4: one after each of the two stalls, two for the page that ends two', said: [...said] });
}
process.exit(0);
