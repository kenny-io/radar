// One stalling or ordinary page through one of the remaining in-process cheerio callers, as the code stands before
// this work: the real functions where they are exported, the statements copied where they are not.
//   node --import tsx .factory/cheerio-users-reader/probe/caller-once.mjs <caller> "<page name>" <n>      (from the repository root)
import * as cheerio from 'cheerio';
import { pages } from '../../bounded-page-parse/probe/pages.mjs';
const [caller, name, nArg] = process.argv.slice(2);
const html = pages[name](+nArg);
const run = {
  // realCover/page.ts readPage: the real function
  'cover page': async () => { const { readPage } = await import('../../../src/server/services/realCover/page.ts'); const p = readPage(html, 'https://acme.test/places/x', 'acme.test'); return { pictures: p.pictures.length, h1: p.h1.length }; },
  // realCover/page.ts shareImages (the home page, read for its share images): the real function
  'cover home share': async () => { const { shareImages } = await import('../../../src/server/services/realCover/page.ts'); return { share: shareImages(html, 'https://acme.test/', 'acme.test').length }; },
  // realCover/index.ts sitemapAddresses: its parse and two selections, copied (the function is not exported)
  'cover sitemap': async () => { const $ = cheerio.load(html, { xmlMode: true }); let a = 0, b = 0; $('sitemap > loc').each((_, el) => { $(el).text().trim(); a++; }); $('url > loc').each((_, el) => { $(el).text().trim(); b++; }); return { sitemaps: a, urls: b }; },
  // social/source.ts extractPage: copied (importing the file opens the database module)
  'social page': async () => {
    const clean = s => s.replace(/\s+/g, ' ').trim();
    const $ = cheerio.load(html);
    const title = clean($('meta[property="og:title"]').attr('content') || $('title').first().text() || $('h1').first().text() || '');
    const description = clean($('meta[name="description"]').attr('content') || $('meta[property="og:description"]').attr('content') || '');
    $('script,style,noscript,svg,iframe,nav,footer,header,form,aside').remove();
    const root = $('article').first().length ? $('article').first() : $('main').first().length ? $('main').first() : $('body');
    const parts = [];
    root.find('h1,h2,h3,p,li,blockquote').each((_, el) => { const t = clean($(el).text()); if (t.length > 2) parts.push(/^h\d$/.test(el.tagName || '') ? `## ${t}` : t); });
    return { title: title.length, description: description.length, text: parts.join('\n').slice(0, 3500).length };
  },
  // backlinks/linkcheck.ts checkLink: its parse and its loop over links, copied (the function fetches)
  'link check': async () => {
    const displayUrl = u => u.trim().replace(/^https?:\/\//i, '').replace(/^www\./i, '').replace(/[?#].*$/, '').replace(/\/$/, ''); const norm = u => displayUrl(u).toLowerCase();
    const $ = cheerio.load(html.slice(0, 3_000_000)); const target = norm('https://partner.test/p7'); const base = 'https://host.test/post'; let best = null;
    $('a[href]').each((_, el) => { const href = $(el).attr('href') || ''; let abs; try { abs = new URL(href, base).toString(); } catch { return; } if (norm(abs) !== target) return; best = { anchorText: $(el).text().trim().slice(0, 200) }; });
    return { found: !!best };
  },
};
console.log(JSON.stringify({ caller, page: name, n: +nArg, bytes: html.length }));
const t = performance.now(); let out, threw;
try { out = await run[caller](); } catch (e) { threw = String(e?.message || e).slice(0, 80); }
console.log(JSON.stringify({ ms: Math.round(performance.now() - t), ...(threw ? { threw } : { out }) }));
