// Hostile documents of QA's own, each through one of the four public functions, one case per process.
//   npx tsx .factory/cheerio-users-reader/qa/hostile.mjs --list
//   node --expose-gc --import tsx .factory/cheerio-users-reader/qa/hostile.mjs "<case name>"
// Prints one JSON line: how long the call took to settle, what the caller gave, what the reader said of the document,
// the longest this process's 10 ms timer was kept waiting, and the memory of the reader and of this process.
// (run-hostile.mjs runs them all, one after another.)
import path from 'node:path';
import { ROOT, SITE, O, serve, rows, html, xml, picture, load, monitor, timed, watchMemory, said, outcome, sleep, readers, alive, asked } from './lib.mjs';

const rep = (n, f) => { const out = new Array(n); for (let i = 0; i < n; i++) out[i] = f(i); return out.join(''); };
const MB3 = 3 * 1024 * 1024, SOCIAL_MAX = 2_000_000, LINK_MAX = 3_000_000;
/** As many of f(i) as fit in `bytes`, counted as UTF-8. */
const fill = (bytes, f, head = '', tail = '') => { const parts = []; let size = Buffer.byteLength(head) + Buffer.byteLength(tail); for (let i = 0; ; i++) { const s = f(i); const b = Buffer.byteLength(s); if (size + b > bytes) break; parts.push(s); size += b; } return head + parts.join('') + tail; };
const doc = (head, body) => `<!doctype html><html lang="en"><head><title>x</title>${head}</head><body>${body}</body></html>`;
const ld = value => `<script type="application/ld+json">${typeof value === 'string' ? value : JSON.stringify(value)}</script>`;
const FDFA = 'ﷺ'; // one character that NFKD writes as eighteen

const PAGE = O + '/places/acme-tower', SUBJECT = 'Acme Tower';
const H1 = '<h1>Acme Tower</h1>';

// ---- The callers. Each takes the hostile document and gives a promise of what the public function gave. ----
const fixtures = await import(path.join(ROOT, 'src/server/services/analysis/stalling.fixtures.ts'));
let api;
const SHARING = doc('<meta property="og:image" content="/m/own-card.png">', H1);
const TIED = doc('<meta property="og:image" content="/m/tower.png">', `${H1}<img src="/m/tower.png" alt="Acme Tower" width="1200" height="630">`);
const callers = {
  // pictureFromAddress, the document is the page a person gave (web process)
  owner: async (body, o = {}) => { serve({ [PAGE]: html(body), [O + '/']: html(doc('', '<h1>Home</h1>')), ...(o.site || {}) }); return api.pictureFromAddress({ domain: SITE, address: o.address || PAGE, subject: 'subject' in o ? o.subject : SUBJECT }); },
  // pictureFromAddress, the document is the home page, read for its share images
  ownerHome: async body => { serve({ [PAGE]: html(SHARING), [O + '/']: html(body), [O + '/m/own-card.png']: await picture() }); return api.pictureFromAddress({ domain: SITE, address: PAGE, subject: null }); },
  // findSubjectPicture, the document is the one candidate page (worker)
  auto: async (body, o = {}) => { rows.length = 0; rows.push({ url: o.address || PAGE, title: SUBJECT, h1: SUBJECT }); serve({ [PAGE]: html(body), ...(o.site || {}) }); return api.findSubjectPicture({ bid: 'biz', domain: SITE, subject: { name: SUBJECT, kind: 'building' } }); },
  // findSubjectPicture, the document is the home page, read because the tied picture is also the page's share image
  autoHome: async body => { rows.length = 0; rows.push({ url: PAGE, title: SUBJECT, h1: SUBJECT }); serve({ [PAGE]: html(TIED), [O + '/']: html(body), [O + '/m/tower.png']: await picture() }); return api.findSubjectPicture({ bid: 'biz', domain: SITE, subject: { name: SUBJECT, kind: 'building' } }); },
  // findSubjectPicture, the document is the site's sitemap
  autoSitemap: async (body, o = {}) => { rows.length = 0; serve({ [O + '/sitemap.xml']: xml(body), ...(o.site || {}) }); return api.findSubjectPicture({ bid: 'biz', domain: SITE, subject: { name: SUBJECT, kind: 'building' } }); },
  // readUrl, the document is the page behind the address a user gave (web process, worker)
  social: async (body, o = {}) => { serve(() => ({ type: o.type || 'text/html; charset=utf-8', body })); return api.readUrl('https://news.example/a-post'); },
  // checkLink, the document is the page that should carry the link (web process, worker)
  link: async (body, o = {}) => { serve(() => html(body)); return api.checkLink('https://host.example/post', 'https://partner.example/p7', o.expectRel ?? '', 'present'); },
};
const HTML_CALLERS = ['owner', 'ownerHome', 'auto', 'autoHome', 'social', 'link'];

// ---- The cases. ----
const cases = [];
const add = (name, caller, build, o) => cases.push({ name: `${caller} | ${name}`, caller, build, o });

// 1. The shapes of analysis/stalling.fixtures.ts, each through every caller.
const shapes = { 'style elements (1.8 MB)': () => fixtures.stalling.styleElements(), 'images in a header (1.5 MB)': () => fixtures.stalling.headerImages(), 'stylesheet links (1.9 MB)': () => fixtures.stalling.stylesheetLinks(),
  'header svg nested 64,000 deep': () => fixtures.stalling.deepHeaderSvg(), '64,000 nested divs': () => fixtures.stalling.nestedDivs(), '16,000 nested divs then images': () => fixtures.stalling.nestedDivsThenImages(),
  '100,000 nested spans': () => fixtures.stalling.nestedSpans(), '300 open fonts, 3,000 p (17 KB)': () => fixtures.stalling.openFonts(3000), '3,000 open fonts, 30,000 p (173 KB)': () => fixtures.stalling.openFonts(30_000),
  'sitemap: one address under 200,000 nested elements': () => fixtures.stalling.deepSitemap(), 'sitemap: loc inside 64,000 nested url': () => fixtures.stalling.nestedSitemap(),
  'ordinary blog index (1.5 MB)': () => fixtures.ordinary.blogIndex(), 'ordinary 85,000 links (1.9 MB)': () => fixtures.ordinary.links() };
for (const [name, build] of Object.entries(shapes)) for (const caller of [...HTML_CALLERS, 'autoSitemap']) add(`shape: ${name}`, caller, build);
// The same shapes grown to the caller's own cap (3 MB for covers and link checks).
add('shape at 3 MB: 480,000 nested divs', 'owner', () => doc('', '<div>'.repeat(600_000)).slice(0, MB3));
add('shape at 3 MB: 480,000 nested divs', 'link', () => doc('', '<div>'.repeat(590_000)));
add('shape at 3 MB: 3,000 open fonts, 500,000 p', 'owner', () => fixtures.stalling.openFonts(30_000) + '<p>x'.repeat(700_000));
add('shape at 3 MB: 3,000 open fonts, 500,000 p', 'link', () => (fixtures.stalling.openFonts(30_000) + '<p>x'.repeat(700_000)).slice(0, LINK_MAX));
add('shape at 2 MB: 3,000 open fonts, 450,000 p', 'social', () => (fixtures.stalling.openFonts(30_000) + '<p>x'.repeat(450_000)).slice(0, SOCIAL_MAX));

// 2. Real covers: what the cover read does (JSON-LD, images, share tags), page up to 3 MB.
const coverBoth = (name, build, o) => { add(name, 'owner', build, o); add(name, 'auto', build, o); };
coverBoth('json-ld: one entity whose name is 2.9 MB of ordinary words', () => doc(ld({ '@type': 'Place', name: 'acme tower '.repeat(260_000), image: ['/m/a.jpg', '/m/b.jpg'] }), ''));
coverBoth('json-ld: one entity whose name is 950,000 × U+FDFA (2.85 MB), two own images', () => doc(ld({ '@type': 'Place', name: FDFA.repeat(950_000), image: ['/m/a.jpg', '/m/b.jpg'] }), ''));
coverBoth('json-ld: 5,000 entities named 190 × U+FDFA, two own images each (3 MB)', () => doc(ld(Array.from({ length: 4_600 }, (_, i) => ({ '@type': 'Place', name: FDFA.repeat(190) + i, image: [`/m/a${i}.jpg`, `/m/b${i}.jpg`] }))), ''));
coverBoth('h1 of 950,000 × U+FDFA (2.85 MB)', () => doc('', `<h1>${FDFA.repeat(950_000)}</h1><img src="/m/a.jpg" alt="Acme Tower" width="1200" height="630">`));
for (const n of [20_000, 50_000, 100_000, 1_400_000])
  coverBoth(`one <img> whose alt is ${n.toLocaleString('en')} one-letter words (${Math.round(n * 2 / 1024)} KB)`, () => doc('', `${H1}<img src="/m/a.jpg" alt="${'a '.repeat(n)}" width="1200" height="630">`), { slow: n >= 100_000 });
coverBoth('40 <img> whose alts are 23,000 × U+FDFA each (2.8 MB in all)', () => doc('', H1 + rep(40, i => `<img src="/m/a${i}.jpg" alt="${FDFA.repeat(23_000)}" width="1200" height="630">`)));
coverBoth('json-ld: an array of entities to 3 MB, two own images each', () => doc('', H1) + ld('[' + fill(MB3 - 200, i => `${i ? ',' : ''}{"@type":"Place","name":"P${i}","image":["/m/a${i}.jpg","/m/b${i}.jpg"]}`) + ']'));
coverBoth('json-ld: an array of entities to 3 MB, two images each on other hosts', () => doc('', H1) + ld('[' + fill(MB3 - 200, i => `${i ? ',' : ''}{"@type":"Place","name":"P${i}","image":["https://a${i}.other.example/a.jpg","https://b${i}.other.example/b.jpg"]}`) + ']'));
coverBoth('json-ld: 5,000 entities, two images of 290 characters each on IDN hosts (3 MB)', () => doc('', H1) + ld(Array.from({ length: 2_500 }, (_, i) => ({ '@type': 'Place', name: 'P' + i, image: [`https://${'ü'.repeat(280)}${i}.acme.example/a.jpg`, `https://${'ü'.repeat(280)}${i}.acme.example/b.jpg`] }))));
coverBoth('json-ld: 750 entities, two images of 1,990 characters each on IDN hosts (3 MB)', () => doc('', H1) + ld(Array.from({ length: 375 }, (_, i) => ({ '@type': 'Place', name: 'P' + i, image: [`https://${'ü'.repeat(1960)}${i}.acme.example/a.jpg`, `https://${'ü'.repeat(1960)}${i}.acme.example/b.jpg`] }))));
coverBoth('json-ld: 50,000 blocks of one entity each (3 MB)', () => doc('', H1) + fill(MB3 - 200, i => ld(`{"@type":"Place","name":"P${i}"}`)));
coverBoth('json-ld: one entity with an image array of 300,000 addresses', () => doc('', H1) + ld({ '@type': 'Place', name: SUBJECT, image: Array.from({ length: 300_000 }, (_, i) => `/m/${i}.jpg`) }));
coverBoth('json-ld: arrays nested 1,400,000 deep', () => doc('', H1) + ld('['.repeat(1_400_000) + ']'.repeat(1_400_000)));
coverBoth('json-ld: objects nested 400,000 deep', () => doc('', H1) + ld('{"a":'.repeat(400_000) + '1' + '}'.repeat(400_000)));
coverBoth('json-ld: one entity whose image is arrays nested 1,400,000 deep', () => doc('', H1) + ld('{"@type":"Place","name":"Acme Tower","image":' + '['.repeat(1_400_000) + '"/m/a.jpg"' + ']'.repeat(1_400_000) + '}'));
coverBoth('json-ld: a 3 MB block that is not JSON', () => doc('', H1) + ld('{"@type":"Place","name":"' + 'x'.repeat(MB3 - 300)));
coverBoth('json-ld: @graph inside @graph, 100,000 times', () => doc('', H1) + ld('{"@graph":[{"@type":"Place","name":"g"},'.repeat(100_000) + '{}' + ']}'.repeat(100_000)));
coverBoth('one <img> with a srcset of 200,000 width-described candidates (3 MB)', () => doc('', H1 + `<img alt="Acme Tower" srcset="${fill(MB3 - 300, i => `/m/${i}.jpg ${i + 1}w, `)}">`));
coverBoth('one <img> with a srcset that is one address of 1,400,000 commas', () => doc('', H1 + `<img alt="Acme Tower" srcset="a${','.repeat(1_400_000)}b, x 1w">`));
coverBoth('one <img> with a srcset of 2.9 MB of commas and spaces', () => doc('', H1 + `<img alt="Acme Tower" srcset="${', '.repeat(1_450_000)}">`));
coverBoth('40 <img> with a srcset of 70 KB each', () => doc('', H1 + rep(40, k => `<img alt="Acme Tower" srcset="${rep(4_000, i => `/m/${k}-${i}.jpg ${i + 1}w, `)}">`)));
coverBoth('one <picture> of 60,000 <source> and 40 <img>', () => doc('', H1 + `<picture>${rep(60_000, i => `<source srcset="/m/${i}.webp ${i + 1}w" type="image/webp">`)}${rep(40, i => `<img alt="Acme Tower" src="/m/i${i}.jpg">`)}</picture>`));
coverBoth('40 <picture> of 1,500 <source> each', () => doc('', H1 + rep(40, k => `<picture>${rep(1_500, i => `<source srcset="/m/${k}-${i}.webp ${i + 1}w">`)}<img alt="Acme Tower" src="/m/i${k}.jpg"></picture>`)));
coverBoth('one <img> whose width is 2.9 MB of digits and whose data-src is 2,000 characters', () => doc('', H1 + `<img alt="Acme Tower" width="${'9'.repeat(MB3 - 3000)}" data-src="/m/${'a'.repeat(1990)}.jpg">`));
coverBoth('400,000 <img> (3 MB)', () => doc('', H1 + '<img>'.repeat(600_000)).slice(0, MB3));
coverBoth('300,000 empty <h1> (3 MB)', () => doc('', '<h1></h1>'.repeat(330_000)).slice(0, MB3));
coverBoth('55,000 og:image tags, each its own address on the site (3 MB)', () => doc(fill(MB3 - 300, i => `<meta property="og:image" content="/m/pic-${i}.png">`), H1));
coverBoth('55,000 og:image tags, each on another host (3 MB)', () => doc(fill(MB3 - 300, i => `<meta property="og:image" content="https://h${i}.other.example/p.png">`), H1));
coverBoth('70,000 link rel=image_src (3 MB)', () => doc(fill(MB3 - 300, i => `<link rel="image_src" href="/m/pic-${i}.png">`), H1));
coverBoth('one <img> whose alt is 1,300,000 control characters (answer about 7.8 MB)', () => doc('', H1 + `<img src="/m/a.jpg" alt="${'\u0001'.repeat(1_300_000)}" width="1200" height="630">`));
coverBoth('one <img> whose alt is 1,400,000 control characters (answer over 8 MB)', () => doc('', H1 + `<img src="/m/a.jpg" alt="${'\u0001'.repeat(1_400_000)}" width="1200" height="630">`));
coverBoth('a page of 3 MB of control characters', () => doc('', H1 + '\u0001'.repeat(MB3 - 200)));
{ // The page answers from an address of 1,990 characters (a redirect of the site's): every relative picture is written out against it.
  const long = O + '/places/' + 'p'.repeat(1990 - (O + '/places/').length - 11) + '/acme-tower';
  const body = () => doc('', H1) + ld(Array.from({ length: 5_000 }, (_, i) => ({ '@type': 'Place', name: 'P' + i, image: [`a${i}.jpg`, `b${i}.jpg`] })));
  add('5,000 entities with two short relative images each, page answering from an address of 1,990 characters (139 KB)', 'owner', body, { site: { [PAGE]: { redirect: long }, [long]: null }, redirectedTo: long });
  add('5,000 entities with two short relative images each, page at an address of 1,990 characters (139 KB)', 'auto', body, { address: long, site: { [long]: null } });
}

// 3. Real covers: sitemaps up to 3 MB.
const S = (name, build, o) => add(name, 'autoSitemap', build, o);
const urlset = inner => `<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${inner}</urlset>`;
S('sitemap: 3 MB of addresses whose last segment starts with the subject', () => urlset(fill(MB3 - 200, i => `<url><loc>/acme-tower-${i}</loc></url>`)));
S('sitemap: the same, and a robots.txt of 2,000 rules (the known robots cost)', () => urlset(fill(MB3 - 200, i => `<url><loc>/acme-tower-${i}</loc></url>`)), { site: { [O + '/robots.txt']: { type: 'text/plain', body: 'User-agent: *\n' + rep(2_000, i => `Disallow: /private-${i}/*.html$\n`) } } });
S('sitemap: 100,000 <url><loc> nested inside each other', () => '<urlset>' + '<url><loc>x'.repeat(100_000));
S('sitemap: groups of 1,999 nested <url><loc>, 3 MB', () => '<urlset>' + fill(MB3 - 100, () => '<url><loc>a'.repeat(1_999) + '</loc></url>'.repeat(1_999)) + '</urlset>');
S('sitemap: groups of 1,999 nested <url><loc> of non-ASCII letters, 3 MB', () => '<urlset>' + fill(MB3 - 100, () => `<url><loc>${FDFA}`.repeat(1_999) + '</loc></url>'.repeat(1_999)) + '</urlset>');
S('sitemap: 780 addresses on IDN hosts of 1,990 characters (3 MB)', () => urlset(fill(MB3 - 200, i => `<url><loc>https://${'ü'.repeat(1_950)}${i}.acme.example/x</loc></url>`)));
S('sitemap: 500 addresses whose path is 1,970 × U+FDFA (3 MB)', () => urlset(fill(MB3 - 200, i => `<url><loc>/${FDFA.repeat(1_970)}${i}</loc></url>`)));
S('sitemap: 1,600 addresses whose last segment is 220 × %EF%B7%BA (3 MB)', () => urlset(fill(MB3 - 200, i => `<url><loc>/acme-tower-${'%EF%B7%BA'.repeat(215)}${i}</loc></url>`)));
S('sitemap: 130,000 shortest relative addresses, sitemap answering from an address of 1,990 characters', () => urlset(fill(MB3 - 200, i => `<url><loc>${i.toString(36)}</loc></url>`)), (() => { const long = O + '/' + 's'.repeat(1990 - O.length - 13) + '/sitemap.xml'; return { site: { [O + '/robots.txt']: { type: 'text/plain', body: `Sitemap: ${long}\n` }, [long]: 'SITEMAP' } }; })());
S('sitemap: a DOCTYPE of nested entities (billion laughs) used in a loc', () => `<?xml version="1.0"?><!DOCTYPE lolz [<!ENTITY lol "lol">${rep(9, i => `<!ENTITY lol${i + 1} "${`&lol${i || ''};`.repeat(10)}">`)}]><urlset><url><loc>https://acme.example/&lol9;</loc></url>${rep(20_000, i => `<url><loc>https://acme.example/p${i}&lol9;</loc></url>`)}</urlset>`);
S('sitemap: 600,000 &amp; in addresses (3 MB)', () => urlset(fill(MB3 - 200, i => `<url><loc>/p${i}?a=1${'&amp;b=2'.repeat(200)}</loc></url>`)));
S('sitemap: one loc that is a CDATA of 3 MB', () => urlset(`<url><loc><![CDATA[${'https://acme.example/x '.repeat(130_000)}]]></loc></url>`));
S('sitemap: 650 addresses of 2,000 control characters (answer about 7.8 MB)', () => urlset(rep(650, () => `<url><loc>${'\u0001'.repeat(2_000)}</loc></url>`)));
S('sitemap: 1,500 addresses of 2,000 control characters (answer over 8 MB)', () => urlset(rep(1_500, () => `<url><loc>${'\u0001'.repeat(2_000)}</loc></url>`)));
S('sitemap index of 130,000 child sitemaps on the site (3 MB)', () => `<sitemapindex>${fill(MB3 - 200, i => `<sitemap><loc>/s${i}.xml</loc></sitemap>`)}</sitemapindex>`);
S('sitemap index whose three children stall as it does (four sitemaps that cannot be read)', () => fixtures.stalling.nestedSitemap(), (() => { const stall = { type: 'application/xml', body: null }; return { four: true, site: { [O + '/robots.txt']: { type: 'text/plain', body: `Sitemap: ${O}/s1.xml\nSitemap: ${O}/s2.xml\nSitemap: ${O}/s3.xml\nSitemap: ${O}/s4.xml\n` }, [O + '/s1.xml']: stall, [O + '/s2.xml']: stall, [O + '/s3.xml']: stall, [O + '/s4.xml']: stall } }; })());

// 4. A pack's source: pages up to 2,000,000 bytes.
const So = (name, build, o) => add(name, 'social', build, o);
So('180,000 <p> (2 MB)', () => doc('', fill(SOCIAL_MAX - 200, i => `<p>abc${i}</p>`)));
So('160,000 <h2> in <main> (2 MB)', () => doc('', '<main>' + fill(SOCIAL_MAX - 200, i => `<h2>ab${i}</h2>`) + '</main>'));
So('30,000 <blockquote> nested with text', () => doc('', '<blockquote>some text here '.repeat(30_000)));
So('5,000 <li> nested with text', () => doc('', '<ul>' + '<li>item text <ul>'.repeat(5_000)));
So('1,000 <blockquote> nested, each with 1.9 KB of text', () => doc('', `<blockquote>${'word '.repeat(380)}`.repeat(1_000)));
So('a title of 1.9 MB', () => doc(`<title>${'title '.repeat(316_000)}</title>`, '<p>Some text.</p>'));
So('a description of 1.9 MB', () => doc(`<meta name="description" content="${'word '.repeat(380_000)}">`, '<h1>Title</h1><p>Some text.</p>'));
So('an og:title of 1,300,000 control characters (answer about 7.8 MB)', () => doc(`<meta property="og:title" content="${'\u0001'.repeat(1_300_000)}">`, '<p>Some text.</p>'));
So('an og:title of 1,400,000 control characters (answer over 8 MB)', () => doc(`<meta property="og:title" content="${'\u0001'.repeat(1_400_000)}">`, '<p>Some text.</p>'));
So('2 MB of control characters', () => doc('', '<p>' + '\u0001'.repeat(SOCIAL_MAX - 200)));
So('60,000 <article> (2 MB)', () => doc('', fill(SOCIAL_MAX - 200, i => `<article><p>ab${i}</p></article>`)));
So('100,000 <aside> and <form> to remove (2 MB)', () => doc('', fill(SOCIAL_MAX - 200, i => (i % 2 ? '<aside>x</aside>' : '<form>x</form>')) + '<p>Some text that is long enough to count as a page with a hundred and twenty characters in it, more or less, give or take.</p>'));
So('text/plain: 2 MB of words and line ends', () => 'word \n\t'.repeat(285_000), { type: 'text/plain' });
So('text/plain: 2 MB of spaces', () => ' '.repeat(SOCIAL_MAX - 10) + 'x', { type: 'text/plain' });

// 5. Link verification: pages up to 3,000,000 characters.
const L = (name, build, o) => add(name, 'link', build, o);
L('100,000 links to the target with a query string, rel mixed (3 M characters)', () => doc('', fill(LINK_MAX - 200, i => `<a href="https://partner.example/p7?ref=${i}" rel="${['', 'nofollow', 'sponsored', 'ugc'][i % 4]}">Partner ${i}</a>`)), { expectRel: 'sponsored' });
L('100,000 links to the target, none with the expected rel (3 M characters)', () => doc('', fill(LINK_MAX - 200, i => `<a href="https://partner.example/p7#${i}">Partner ${i}</a>`)), { expectRel: 'sponsored' });
L('110,000 links that almost match the target (3 M characters)', () => doc('', fill(LINK_MAX - 200, i => `<a href="https://partner.example/p7${['x', '0', '/x', '.html', '%20'][i % 5]}${i}">x</a>`)));
L('150,000 relative links that almost match the target (3 M characters)', () => doc('', fill(LINK_MAX - 200, i => `<a href="//partner.example/p${i}">x</a>`)));
L('one link to the target whose text is 2.9 M characters', () => doc('', `<a href="https://partner.example/p7">${'text '.repeat(590_000)}</a>`));
L('one link whose href is 2.9 M characters', () => doc('', `<a href="https://partner.example/p7${'a'.repeat(2_990_000)}">x</a>`));
L('one link to the target whose rel is 2.9 M characters', () => doc('', `<a href="https://partner.example/p7" rel="${'ugc '.repeat(740_000)}">x</a>`));
L('200,000 links whose href is not an address (3 M characters)', () => doc('', fill(LINK_MAX - 200, i => `<a href="http://[${i}">x</a>`)));
L('3,000,000 CJK characters and the link at the end (9 MB as bytes)', () => (doc('', '<p>' + '漢'.repeat(LINK_MAX - 200)).slice(0, LINK_MAX - 60) + '<a href="https://partner.example/p7">x</a>'));
L('3,000,000 control characters', () => '\u0001'.repeat(LINK_MAX));
L('a page of 40 MB, of which 3,000,000 characters are read', () => doc('', '<a href="https://partner.example/p7">x</a>' + '<p>padding</p>'.repeat(3_000_000)));

// ---- Run one. ----
const arg = process.argv[2];
if (arg === '--list') { for (const c of cases) console.log(JSON.stringify({ name: c.name, slow: !!c.o?.slow })); process.exit(0); }
const c = cases.find(x => x.name === arg);
if (!c) { console.error('no such case: ' + arg); process.exit(2); }
api = await load();
await picture(); // drawn before anything is timed
let body = c.build();
const o = c.o || {};
if (o.site) for (const [k, v] of Object.entries(o.site)) { if (v === null) o.site[k] = html(body); else if (v === 'SITEMAP') o.site[k] = xml(body); else if (v && v.body === null) o.site[k] = { ...v, body }; }
const bytes = Buffer.byteLength(body), chars = body.length;
globalThis.gc?.(); const heapBefore = process.memoryUsage().heapUsed;
const mem = watchMemory(); const mon = monitor();
const r = await timed(() => callers[c.caller](body, o));
await sleep(20);
const late = mon.stop(); const peak = await mem.stop();
const row = { case: c.name, root: path.basename(ROOT), bytes, chars, ms: r.ms, ...late, outcome: outcome(r), reader: [...said], requests: asked.length, ...peak };
// What this process still holds once the call is over (the document itself is let go first).
let value = r.value; body = null; if (o.site) o.site = null; serve({});
globalThis.gc?.(); row.callerHeldMb = Math.round((process.memoryUsage().heapUsed - heapBefore) / 1048576 * 10) / 10;
if (value && value.png) row.resultBytes = value.png.length; value = null;
// The next read still works, and through a reader (where there is one).
said.length = 0;
serve(() => html('<a href="https://partner.example/p7" rel="nofollow">Partner</a>'));
const after = await timed(() => api.checkLink('https://host.example/post', 'https://partner.example/p7', '', 'present'));
row.nextRead = after.value?.found === true ? `ok in ${after.ms} ms` : `NOT OK: ${outcome(after)}`;
row.readersStarted = readers().length; row.readersAlive = readers().filter(x => x.pid && alive(x.pid) && x.exitCode === null && x.signalCode === null).length;
console.log(JSON.stringify(row));
process.exit(0);
