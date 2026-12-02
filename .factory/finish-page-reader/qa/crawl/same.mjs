// QA's own ordinary sites through crawlSite, everything they give written out in full: every raw request in order
// (address, accept header, agent, how many others were in flight), the result (every field of every page), the onPage
// progress, the warnings. Run it in this worktree and in a checkout of the base, then compare (same-compare.mjs).
//   cd <checkout> && node --import tsx <worktree>/.factory/bounded-crawl/qa/same.mjs <out.json> [only-this-site]
import fs from 'node:fs';
import { load, serve, raw, page, urlset, sitemapIndex, txt, xml, count, b36, ROOT, children } from './lib.mjs';
import { createRequire } from 'node:module';
const robotsParser = createRequire(ROOT + '/package.json')('robots-parser');
const { crawlSite, CrawlError } = await load();
const warnings = []; const warn = console.warn; console.warn = (...a) => { warnings.push(a.join(' ')); };

/** domain → (URL) => served. A site answers only on the origins it names. */
const SITES = {};
const filler = n => count(n, i => `Disallow: /private-area-number-${i}/section/\n`).join('');

// A: a shop. A group for everyone that closes the site, a group for RadarBot that is the one that counts (wildcards, $,
// Allow inside Disallow, equal-length Allow and Disallow, an escape), a group for another bot, sitemap index + url sets
// (one missing, one nested index, addresses on the www. host), a home page of 640 links of every kind.
{
  const S = 'https://shop.example', Wh = 'https://www.shop.example';
  const robots = `# shop\nUser-agent: *\nDisallow: /\n\nUser-agent: RadarBot\nDisallow: /cart\nDisallow: /*/reviews$\nDisallow: /account\nAllow: /account/help\nDisallow: /search\nAllow: /search/about$\nDisallow: /private*/x\nDisallow: /caf%c3%a9\nDisallow: /same\nAllow: /same\nDisallow: /old/1*5$\n${filler(280)}\nUser-agent: OtherBot\nDisallow: /products\n\nSitemap: ${S}/sitemap_index.xml\nSitemap: ${S}/extra.xml\nSitemap: ${S}/sitemap_index.xml\n`;
  const kinds = i => [`/products/p${i}`, `/cart/add/${i}`, `/products/p${i}/reviews`, `/account/orders/${i}`, `/account/help/${i}`, `${Wh}/products/w${i}`, `/search?q=${i}`, `/old/${i}`, `/gone/${i}`, `/file/${i}.pdf`, `/doc/${i}`, `/fail/${i}`, `/out/${i}`, `/private-zone-${i}/x`, `https://other.example/${i}`, `/same/${i}`][i % 16];
  const home = page('Shop', ['/search/about', '/café', '/caf%C3%A9/menu', 'mailto:x@shop.example', '/#top', '/?utm=1', ...count(640, kinds), '/products/p1/', '//www.shop.example/cart/w']);
  const product = i => page(`Product ${i}`, [`/products/p${i + 1000}`, `/products/p${i}/reviews`, '/cart', '/', `/products/p${i + 1}`, `${Wh}/account/x${i}`]);
  SITES['shop.example'] = url => {
    if (url.origin !== S && url.origin !== Wh) return { fail: true };
    const p = url.pathname;
    if (url.origin === Wh) { const m = /^\/products\/w(\d+)$/.exec(p); return m ? page(`W ${m[1]}`, [`/products/ww${m[1]}`, `${S}/cart/from-www`]) : p === '/account/x1' ? page('WX', []) : undefined; }
    if (p === '/') return home;
    if (p === '/robots.txt') return txt(robots);
    if (p === '/sitemap_index.xml') return sitemapIndex([`${S}/sitemap-1.xml`, `${S}/sitemap-2.xml`, `${S}/sitemap-3.xml`, `${S}/nested_index.xml`, `${S}/sitemap-1.xml`]);
    if (p === '/sitemap-1.xml') return urlset(count(120, i => `${S}/blog/post-${i}`));
    if (p === '/sitemap-3.xml') return urlset(count(150, i => (i % 5 === 0 ? `${S}/account/list/${i}` : i % 5 === 1 ? `${Wh}/products/w${i}` : `${S}/pages/s${i}`)));
    if (p === '/nested_index.xml') return sitemapIndex([`${S}/sitemap-4.xml`]);
    if (p === '/sitemap-4.xml') return urlset(count(50, i => `${S}/pages/n${i}`));
    if (p === '/extra.xml') return urlset([`${S}/extra-1`, `${S}/cart/extra`, `${S}/products/p1`]);
    let m;
    if ((m = /^\/products\/p(\d+)$/.exec(p))) return Number(m[1]) % 3 ? product(Number(m[1])) : undefined;
    if ((m = /^\/old\/(\d+)$/.exec(p))) return { redirect: Number(m[1]) % 32 === 7 ? `/products/p${Number(m[1]) - 7}` : `/moved/${m[1]}?from=old` };
    if ((m = /^\/moved\/(\d+)$/.exec(p))) return page(`Moved ${m[1]}`, ['/cart/moved']);
    if (/^\/doc\//.test(p)) return { type: 'application/pdf', body: '%PDF-1.4' };
    if (/^\/fail\//.test(p)) return { fail: true };
    if (/^\/out\//.test(p)) return { redirect: 'https://other.example/landing' };
    if (/^\/blog\/post-\d+$/.test(p)) return page(p, ['/blog', '/products/p2']);
    if (/^\/account\/help\//.test(p) || p === '/search/about' || /^\/same\//.test(p)) return page(p, []);
    return undefined;
  };
}
// B: a small site with a crawl delay for everyone (0.01 s), whose pages link on; the whole site is crawled.
{
  const S = 'https://small.example';
  SITES['small.example'] = url => {
    if (url.origin !== S) return { fail: true };
    const p = url.pathname;
    if (p === '/') return page('Small', ['/p/1', '/cart', '/p/2', '/p/3', '/p/2/reviews', '/p/4', '/missing', '/p/5']);
    if (p === '/robots.txt') return txt('User-agent: *\nCrawl-delay: 0.01\nDisallow: /cart\nDisallow: /*/reviews$\nDisallow: /p/3$\n');
    if (p === '/sitemap.xml') return urlset(['/p/40', '/p/2', '/cart/view', '/p/41', '/p/3/more', '/file'].map(x => S + x));
    if (p === '/p/3/more') return page('more', ['/p/90']);
    const n = Number(/^\/p\/(\d+)$/.exec(p)?.[1] ?? NaN);
    if (Number.isNaN(n) || n > 120) return undefined;
    return n % 7 === 0 ? { type: 'image/png', body: 'x' } : page(`P ${n}`, [`/p/${2 * n + 1}`, `/p/${n}/reviews`, `/cart/${n}`, `/p/${2 * n + 2}`, '/p/1']);
  };
}
// C: a large site. 304 rules, a sitemap of 30,000 addresses one in seven of which is forbidden, a home page of 3,000
// links two in three of which are forbidden, scattered; half of what is allowed is there. A hundred pages are reached.
{
  const S = 'https://big.example';
  const robots = `User-agent: *\n${filler(300)}Disallow: /basket\nDisallow: /*/print$\nDisallow: /member\nAllow: /member/public\n`;
  const homeLinks = count(3000, i => (i % 3 === 0 ? `/c/${i % 50}/item-${i}` : i % 3 === 1 ? `/basket/${i}` : i % 2 ? `/c/${i % 50}/item-${i}/print` : `/member/area/${i}`));
  const map = count(30000, i => (i % 7 === 3 ? `${S}/member/s/${i}` : `${S}/sale/item-${i}`));
  const home = page('Big', homeLinks), sm = urlset(map);
  SITES['big.example'] = url => {
    if (url.origin !== S) return { fail: true };
    const p = url.pathname;
    if (p === '/') return home; if (p === '/robots.txt') return txt(robots); if (p === '/sitemap.xml') return sm;
    const n = Number(/item-(\d+)$/.exec(p)?.[1] ?? NaN);
    if (Number.isNaN(n)) return undefined;
    return n % 2 === 0 ? page(`Item ${n}`, [`/c/9/item-${n + 100000}`, `/c/9/item-${n}/print`, `/basket/x${n}`, '/']) : n % 10 === 3 ? { type: 'application/json', body: '{}' } : n % 10 === 7 ? { fail: true } : undefined;
  };
}
// D: forbidden addresses are nine in ten of what the site links to, so the allowed ones are far apart and many batches
// of checks are needed. D1: 3,800 home links, the 380 allowed are asked for (fewer than 400), 64 are pages.
// D2: 6,000 links, 600 allowed and none there: the base asks for every one, the change stops at 400 (intended).
for (const [name, links] of [['sparse1.example', 3800], ['sparse2.example', 6000]]) {
  const S = `https://${name}`;
  const home = page('Sparse', count(links, i => (i % 10 === 4 ? `/ok/${i}` : `/no/${i}`)));
  SITES[name] = url => {
    if (url.origin !== S) return { fail: true };
    const p = url.pathname;
    if (p === '/') return home; if (p === '/robots.txt') return txt('User-agent: RadarBot\nDisallow: /no/\n\nUser-agent: *\nDisallow: /\n');
    const n = Number(/^\/ok\/(\d+)$/.exec(p)?.[1] ?? NaN);
    return name === 'sparse1.example' && n % 60 === 4 ? page(`Ok ${n}`, ['/no/again', `/ok/${n}`]) : undefined;
  };
}
// E: only the www. host answers. Its robots.txt forbids /x; the home page links to /x on both host forms.
{
  const Wo = 'https://www.onlywww.example';
  SITES['onlywww.example'] = url => {
    const p = url.pathname;
    if (url.origin === 'https://onlywww.example') return p === '/x' || p === '/y' || p === '/bare' ? page('bare ' + p, ['/x', '/z', `${Wo}/x`]) : p === '/robots.txt' ? txt('User-agent: *\nDisallow: /\n') : { fail: true };
    if (url.origin !== Wo) return { fail: true };
    if (p === '/') return page('Www', ['https://onlywww.example/x', '/x', '/y', 'https://onlywww.example/y', 'https://onlywww.example/bare', '/w', 'http://www.onlywww.example/x', 'https://www.onlywww.example:8443/x']);
    if (p === '/robots.txt') return txt('User-agent: *\nDisallow: /x\nDisallow: /z\n');
    return p === '/y' || p === '/w' || p === '/x' || p === '/z' ? page('www ' + p, []) : undefined;
  };
}
// F: what there is at /robots.txt when there are no rules to speak of.
const plain = (S, robots, extra = {}) => url => {
  if (url.origin !== S) return { fail: true };
  const p = url.pathname;
  if (p === '/') return page('Home', ['/a', '/b', '/admin/x', '/c', ...count(130, i => `/l/${i}`)]);
  if (p === '/robots.txt') return robots;
  if (extra[p]) return extra[p];
  if (p === '/sitemap.xml') return urlset([`${S}/from-sitemap`, `${S}/admin/y`]);
  return p === '/a' || p === '/b' || p === '/c' || p === '/admin/x' || p === '/admin/y' || p === '/from-sitemap' || /^\/l\/\d+$/.test(p) && Number(p.slice(3)) % 4 === 0 ? page(p, [`${p}/more`]) : undefined;
};
SITES['f-404.example'] = plain('https://f-404.example', undefined);
SITES['f-500.example'] = plain('https://f-500.example', { status: 500, type: 'text/plain', body: 'User-agent: *\nDisallow: /\n' });
SITES['f-fail.example'] = plain('https://f-fail.example', { fail: true });
SITES['f-html.example'] = plain('https://f-html.example', { type: 'text/html', body: '<!doctype html><html><head><title>Not found</title></head><body><h1>Page not found</h1><p>Disallow: /a</p>\nUser-agent: *\nDisallow: /b\n<a href="/">home: here</a></body></html>' });
SITES['f-empty.example'] = plain('https://f-empty.example', txt(''));
SITES['f-binary.example'] = plain('https://f-binary.example', { type: 'application/octet-stream', body: Buffer.from(count(4000, i => (i * 37) % 256)) });
SITES['f-bom.example'] = plain('https://f-bom.example', txt('﻿User-agent: *\r\nDisallow: /admin\r\nDisallow: /b # not b\r\n'));
SITES['f-other.example'] = plain('https://f-other.example', txt('User-agent: OtherBot\nDisallow: /\n'));
SITES['f-maps.example'] = plain('https://f-maps.example', txt(`${count(15, k => `Sitemap: https://f-maps.example/m${k % 14}.xml\n`).join('')}Sitemap: /relative.xml\nSitemap: https://f-maps.example/m3.xml\nUser-agent: *\nDisallow: /admin\n`), Object.fromEntries(count(14, k => [`/m${k}.xml`, urlset(count(20, i => `https://f-maps.example/m${k}/${i}`))])));
SITES['f-redirect.example'] = plain('https://f-redirect.example', { redirect: 'https://f-redirect.example/robots-real.txt' }, { '/robots-real.txt': txt('User-agent: *\nDisallow: /admin\nDisallow: /l/4$\n') });
SITES['f-closed.example'] = plain('https://f-closed.example', txt('User-agent: *\nDisallow: /\n'));
SITES['f-closed-radar.example'] = plain('https://f-closed-radar.example', txt('User-agent: *\nAllow: /\n\nUser-agent: radarbot/2.0\nDisallow: /\n'));
SITES['f-open-radar.example'] = plain('https://f-open-radar.example', txt('User-agent: *\nDisallow: /\n\nUser-agent: RadarBot\nDisallow: /admin\nAllow: /admin/y$\n'));
SITES['f-root-only.example'] = plain('https://f-root-only.example', txt('User-agent: *\nDisallow: /$\n'));
SITES['f-allow-root.example'] = plain('https://f-allow-root.example', txt('User-agent: *\nAllow: /$\nDisallow: /\n'));
// G: the home address redirects to the www. host and a path. robots.txt is the www. host's.
SITES['moved.example'] = url => {
  const p = url.pathname;
  if (url.origin === 'https://moved.example') return p === '/' ? { redirect: 'https://www.moved.example/en/' } : { fail: true };
  if (url.origin !== 'https://www.moved.example') return { fail: true };
  if (p === '/en/' || p === '/en') return page('En', ['/en/a', '/en/secret/1', 'b', './c', '../top', '/en/']);
  if (p === '/robots.txt') return txt('User-agent: *\nDisallow: /en/secret\n');
  return ['/en/a', '/en/b', '/en/c', '/top'].includes(p) ? page(p, ['/en/secret/2', '/en/d']) : undefined;
};
// H: crawl delays as written in odd ways. (A delay over five seconds is five: two pages, so ten seconds.)
for (const [name, delay] of [['delay-neg.example', '-3'], ['delay-word.example', 'soon'], ['delay-frac.example', '0.02'], ['delay-seven.example', '7'], ['delay-zero.example', '0'], ['delay-radar.example', null]]) {
  const S = `https://${name}`;
  SITES[name] = url => {
    if (url.origin !== S) return { fail: true };
    const p = url.pathname;
    if (p === '/') return page('Delay', name === 'delay-seven.example' ? ['/a', '/no'] : ['/a', '/b', '/no', '/c', '/d', '/e', '/f']);
    if (p === '/robots.txt') return txt(delay === null ? 'User-agent: *\nCrawl-delay: 4\nDisallow: /a\n\nUser-agent: RadarBot\nDisallow: /no\n' : `User-agent: *\nCrawl-delay: ${delay}\nDisallow: /no\n`);
    return /^\/[a-f]$/.test(p) ? page(p, name === 'delay-seven.example' ? [] : ['/g']) : undefined;
  };
}
// I: only http answers. J: a home page that says 403, one that says 401 and then 200 on www., and no site at all.
SITES['plainhttp.example'] = url => (url.origin !== 'http://plainhttp.example' ? { fail: true } : url.pathname === '/' ? page('Http', ['/a', '/no']) : url.pathname === '/robots.txt' ? txt('User-agent: *\nDisallow: /no\n') : url.pathname === '/a' || url.pathname === '/no' ? page('x', []) : undefined);
SITES['forbidden.example'] = url => (url.pathname === '/' ? { status: 403, type: 'text/html', body: 'no' } : url.pathname === '/robots.txt' ? txt('') : undefined);
SITES['login.example'] = url => (url.origin === 'https://login.example' ? (url.pathname === '/' ? { status: 401, type: 'text/html', body: 'no' } : undefined) : url.origin === 'https://www.login.example' ? (url.pathname === '/' ? page('Www', ['/a']) : url.pathname === '/a' ? page('A', []) : undefined) : { fail: true });
SITES['nowhere.example'] = () => ({ fail: true });
// K: 399, 400 and 401 allowed addresses that are not there (with forbidden ones between them). The base asks for
// every one; the change asks for 400 at most, so the third differs by its last request (intended).
for (const n of [399, 400, 401]) {
  const S = `https://k${n}.example`;
  const home = page('K', count(n, i => [`/dead/${i}`, `/no/${i}`]).flat());
  SITES[`k${n}.example`] = url => (url.origin !== S ? { fail: true } : url.pathname === '/' ? home : url.pathname === '/robots.txt' ? txt('User-agent: *\nDisallow: /no/\n') : undefined);
}
// L: pages found late bring many addresses, most of them forbidden, so checks happen with some allowed ones already waiting.
{
  const S = 'https://late.example';
  const links = k => count(600, i => (i % 8 === 0 ? `/t${k}/ok-${i}` : `/t${k}/no-${i}`));
  SITES['late.example'] = url => {
    if (url.origin !== S) return { fail: true };
    const p = url.pathname;
    if (p === '/') return page('Late', ['/hub/1', '/hub/2', '/x/no-0', '/hub/3']);
    if (p === '/robots.txt') return txt('User-agent: *\nDisallow: /*/no-\nAllow: /t2/no-7$\n');
    if (p === '/sitemap.xml') return urlset(count(40, i => `${S}/s/${i % 2 ? 'no-' : 'ok-'}${i}`));
    let m;
    if ((m = /^\/hub\/(\d)$/.exec(p))) return page(p, links(m[1]));
    if ((m = /^\/t(\d)\/ok-(\d+)$/.exec(p))) return Number(m[2]) % 16 === 0 ? page(p, [`/t${m[1]}/deep/ok-${m[2]}`, `/t${m[1]}/deep/no-${m[2]}`]) : undefined;
    return p === '/t2/no-7' ? page(p, []) : undefined;
  };
}

const only = process.argv[3];
const out = { root: ROOT, sites: {} };
for (const [domain, site] of Object.entries(SITES)) {
  if (only && domain !== only) continue;
  warnings.length = 0; serve(site);
  const progress = []; let result; const began = performance.now();
  try { result = await crawlSite(domain, n => progress.push(n)); } catch (e) { if (!(e instanceof CrawlError)) throw e; result = { crawlError: e.reason }; }
  // Held to the library directly, whatever the crawl did: the robots.txt the site served at the crawl's origin, and every
  // address asked for as a page (not the home page tries, robots.txt or a sitemap) that it forbids RadarBot.
  let forbiddenAskedFor = null, rulesText = null;
  if (result.origin) {
    let at = new URL(result.origin + '/robots.txt'), file = site(at); for (let hop = 0; file?.redirect && hop < 5; hop++) { at = new URL(file.redirect, at); file = site(at); }
    if (file && !file.fail && (file.status ?? 200) < 400) { rulesText = Buffer.isBuffer(file.body) ? file.body.toString('utf8') : file.body ?? ''; const rules = robotsParser(result.origin + '/robots.txt', rulesText); forbiddenAskedFor = raw.filter(r => r.accept === 'text/html,application/xhtml+xml' && rules.isAllowed(r.url, 'RadarBot') === false).map(r => r.url); }
  }
  out.sites[domain] = { result, requests: raw.map(r => ({ ...r })), progress, warnings: [...warnings], ms: Math.round(performance.now() - began), forbiddenAskedFor, hasRules: rulesText !== null };
  process.stderr.write(`${domain}: ${result.pages ? result.pages.length + ' pages' : result.crawlError}, ${raw.length} requests, ${Math.round(performance.now() - began)} ms\n`);
}
console.warn = warn;
fs.writeFileSync(process.argv[2], JSON.stringify(out, null, 1));
process.exit(0);
