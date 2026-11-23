// The documents sameAsBefore.test.ts puts through real covers, a pack's source and link verification. Nothing here is
// hostile: these are the ordinary and the awkward-but-ordinary cases, one for every signal those three read from a
// page or a sitemap, so that "the same results as before" is checked signal by signal. A site is a table of addresses;
// anything else answers 404.
import { DEFAULT_CARD, HOME, HOME_URL, LISTING, LISTING_URL, PRINCESS, PRINCESS_PICTURE, PRINCESS_URL, REVIEW_POST, REVIEW_POST_URL, SITE, TOWER_B, TOWER_B_URL, WASL, WASL_PICTURE, WASL_URL, subjectPage } from './realCover/page.fixtures';
import { ordinary } from './analysis/stalling.fixtures';

const O = 'https://lived.ae';
const doc = (head: string, body: string) => `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>A title</title>${head}</head><body>${body}</body></html>`;
const ld = (v: unknown) => `<script type="application/ld+json">${typeof v === 'string' ? v : JSON.stringify(v)}</script>`;
const rep = (n: number, f: (i: number) => string) => Array.from({ length: n }, (_, i) => f(i)).join('');
/** An address on the site of exactly `n` characters. 2,000 is the longest a picture's or a page's address may be. */
export const addressOf = (n: number, tail = '.jpg') => `${O}/m/${'a'.repeat(n - `${O}/m/`.length - tail.length)}${tail}`;
const img = (attrs: string) => `<img alt="Wasl 611" ${attrs}>`;
/** An ordinary large page beside the two of stalling.fixtures.ts: a shop's home page, 1.5 MB at 2,500 products (the page
 *  the probes under .factory/bounded-page-parse measure). The 85,000 links of `ordinary.links` are ordinary for real
 *  covers and for link verification, and not for a pack's source, which took over ten seconds on them before: that
 *  page is with the stalling ones in social/source.test.ts. */
export const shop = (n = 2_500) => `<!doctype html><html lang="fr"><head><title>Shop</title><style>:root{--brand-primary:#2563eb}</style><link rel="apple-touch-icon" href="/apple.png"><meta property="og:image" content="/og.png"><meta name="theme-color" content="#0f766e"></head><body>`
  + `<header class="site-header"><div class="logo"><svg viewBox="0 0 10 10"><path fill="#0f766e" d="M0 0h10v10z"/></svg></div><nav>${rep(60, i => `<ul class="menu"><li><a href="/c/${i}">Category ${i}</a><ul>${rep(12, j => `<li><a href="/c/${i}/${j}">Sub ${j}</a></li>`)}</ul></li></ul>`)}</nav></header>`
  + `<main>${rep(n, i => `<div class="product-card" data-id="${i}"><div class="media"><picture><source srcset="/p/${i}.webp 400w, /p/${i}@2x.webp 800w" type="image/webp"><img src="/p/${i}.jpg" alt="Product ${i}" width="400" height="400"></picture></div><div class="info"><a class="title" href="/products/item-${i}">Product ${i} with a longer name</a><div class="price"><span class="was">$29.00</span><span class="now">$19.00</span></div><div class="rating"><span>★</span><span>★</span><span>★</span><span>★</span><span>☆</span></div><button type="button" class="add">Add to cart</button></div></div>`)}</main>`
  + `<footer>${rep(40, i => `<a href="/f/${i}">Footer ${i}</a>`)}</footer></body></html>`;

// --- what the page reader gives at most, reached and not passed -----------------------------------------------------
// Each of these is exactly as much as the reader gives of one thing, so all of it is given, as before. The same
// documents with one more are in the tests of the bounds (realCover/unreadable.test.ts), where the one more is lost.

/** A page of `n` structured-data entities. The last one makes the page an article. */
export const entitiesPage = (n: number) => doc(ld({ '@graph': Array.from({ length: n }, (_, i) => ({ '@type': i === n - 1 ? 'BlogPosting' : 'Place', name: `Place ${i}`, image: `/m/e-${i}.jpg` })) }), '<h1>Places</h1>');
/** A page of `n` share images. */
export const sharePage = (n: number) => doc(rep(n, i => `<meta property="og:image" content="/cards/${i}.jpg">`), '<h1>Cards</h1>');
const filler = (n: number) => 'https://other.example/' + 'f'.repeat(n - 'https://other.example/'.length);
/** As many characters of a sitemap's addresses as the reader gives: the bytes real covers fetch of one (PAGE_MAX_BYTES).
 *  Written out because this file also runs where the reader has no such bound; realCover/unreadable.test.ts holds it equal. */
export const FULL_LOC_CHARS = 3 * 1024 * 1024;
const full = (last: string, over: number) => [...Array.from({ length: Math.floor(FULL_LOC_CHARS / 2000) }, () => filler(2000)), filler(FULL_LOC_CHARS % 2000 - last.length + over), last];
/** A sitemap whose addresses come to FULL_LOC_CHARS characters and `over` more. The last is the subject's page; the others are on another host. */
export const fullSitemap = (over = 0) => ({ xml: `<urlset>${full('https://lived.ae/property/wasl-611-al-warsan', over).map(l => `<url><loc>${l}</loc></url>`).join('')}</urlset>` });
/** A sitemap index whose addresses come to FULL_LOC_CHARS characters and `over` more. The last is the site's own sitemap of pages. */
export const fullIndex = (over = 0) => ({ xml: `<sitemapindex>${full('https://lived.ae/pages.xml', over).map(l => `<sitemap><loc>${l}</loc></sitemap>`).join('')}</sitemapindex>` });

// --- pages of the business's own site, as readPage and shareImages read them ----------------------------------------

export interface CoverPage { name: string; html: string; url?: string; domain?: string }
const GENERIC = ['Organization', 'WebSite', 'WebPage', 'BreadcrumbList', 'ListItem', 'ItemList', 'FAQPage', 'Question', 'Answer', 'Person', 'ImageObject', 'SearchAction', 'Review', 'Rating', 'AggregateRating', 'Comment', 'Offer', 'AggregateOffer', 'VideoObject', 'MediaObject', 'AudioObject'];

export const COVER_PAGES: CoverPage[] = [
  // The pages the existing tests use.
  { name: 'fixture: the home page', html: HOME, url: HOME_URL },
  { name: 'fixture: a subject page tied by alt text', html: WASL, url: WASL_URL },
  { name: 'fixture: a subject page tied by structured data', html: PRINCESS, url: PRINCESS_URL },
  { name: 'fixture: one block of a development', html: TOWER_B, url: TOWER_B_URL },
  { name: 'fixture: a blog post', html: REVIEW_POST, url: REVIEW_POST_URL },
  { name: 'fixture: a listing', html: LISTING, url: LISTING_URL },

  // Structured data.
  { name: 'ld: a graph, a typed graph holder, an array inside a graph', html: doc(ld({ '@context': 'https://schema.org', '@type': 'WebSite', name: 'The site', image: '/m/site.jpg',
    '@graph': [{ '@type': 'Place', name: '  Harbour   House ', image: '/m/graph-1.jpg' }, { '@type': 'WebPage', name: 'A page', image: '/m/webpage.jpg' }, [{ '@type': 'Product', name: 'Inside an array', image: '/m/in-array.jpg' }]] }), '<p>x</p>') },
  { name: 'ld: an array of entities, several images each', html: doc(ld([{ '@type': 'Hotel', name: 'Array one', image: ['/m/a1.jpg', '/m/a2.jpg', '/m/a3.jpg'] },
    { '@type': ['LodgingBusiness', 'LocalBusiness'], name: 'Array two', image: { '@type': 'ImageObject', url: '/m/a-url.jpg', contentUrl: '/m/a-content.jpg' } }]), '') },
  { name: 'ld: an entity inside a property is not looked at', html: doc(ld({ '@type': 'TouristAttraction', name: 'Outer', image: { contentUrl: ' /m/content-only.jpg ' }, containsPlace: { '@type': 'Place', name: 'Inner', image: '/m/inner.jpg' } }), '') },
  { name: 'ld: how deep an entity may sit', html: doc([
    ld([[[{ '@type': 'Place', name: 'Three arrays deep', image: '/m/deep-3.jpg' }]]]), ld([[[[{ '@type': 'Place', name: 'Four arrays deep', image: '/m/deep-4.jpg' }]]]]),
    ld({ '@graph': [{ '@type': 'Place', name: 'In a graph', image: '/m/graph.jpg' }] }), ld({ '@graph': [{ '@graph': [{ '@type': 'Place', name: 'A graph in a graph', image: '/m/graph-graph.jpg' }] }] }),
    ld({ '@graph': [{ '@type': 'Place', name: 'Holder with its own graph', image: '/m/holder.jpg', '@graph': [{ '@type': 'Place', name: 'Held', image: '/m/held.jpg' }] }] }),
  ].join(''), '') },
  { name: 'ld: several blocks, some of them not JSON', html: doc([
    ld('{ not json'), ld(''), ld('null'), ld('"a string"'), ld('42'), ld('[]'), ld('{}'), ld('{"@type":"Place","name":"Trailing comma",}'), ld('<!-- {"@type":"Place","name":"In a comment"} -->'),
    ld({ '@type': 'Place', name: 'First good block', image: '/m/first.jpg' }), ld('  \n {"@type":"Place","name":"White space around","image":"/m/spaced.jpg"} \n '),
    '<script type="application/ld+json; charset=utf-8">{"@type":"Place","name":"Another type attribute","image":"/m/other-type.jpg"}</script>',
    '<script type="APPLICATION/LD+JSON">{"@type":"Place","name":"Upper-case type attribute","image":"/m/upper-type.jpg"}</script>',
    '<script>{"@type":"Place","name":"No type attribute"}</script>',
  ].join(''), ld({ '@type': 'Place', name: 'A block in the body', image: '/m/body.jpg' })) },
  { name: 'ld: types as written', html: doc(ld([
    { '@type': 'https://schema.org/Product', name: 'https type', image: '/m/t1.jpg' }, { '@type': 'http://schema.org/Place', name: 'http type', image: '/m/t2.jpg' },
    { '@type': 'HTTPS://SCHEMA.ORG/Hotel', name: 'upper-case address', image: '/m/t3.jpg' }, { '@type': 'schema:Place', name: 'prefixed', image: '/m/t4.jpg' },
    { '@type': 7, name: 'a number for a type', image: '/m/t5.jpg' }, { '@type': [1, 'Place', null, 'Residence'], name: 'mixed array', image: '/m/t6.jpg' },
    { '@type': '', name: 'empty type', image: '/m/t7.jpg' }, { name: 'no type', image: '/m/t8.jpg' }, { '@type': [], name: 'empty array', image: '/m/t9.jpg' },
    { '@type': 'https://schema.org/Organization', name: 'generic by address', image: '/m/t10.jpg' }, { '@type': ['Place', 'http://schema.org/WebPage'], name: 'partly generic', image: '/m/t11.jpg' },
    { '@type': 'organization', name: 'lower-case generic', image: '/m/t12.jpg' },
  ]), '') },
  { name: 'ld: image in every shape', html: doc(ld([
    { '@type': 'Place', name: 'a string', image: '/m/i1.jpg' }, { '@type': 'Place', name: 'an array', image: ['/m/i2.jpg', '/m/i3.jpg'] },
    { '@type': 'Place', name: 'objects in an array', image: [{ url: '/m/i4.jpg' }, { contentUrl: '/m/i5.jpg' }] }, { '@type': 'Place', name: 'url', image: { url: '  /m/i6.jpg  ' } },
    { '@type': 'Place', name: 'contentUrl', image: { contentUrl: '/m/i7.jpg' } }, { '@type': 'Place', name: 'empty url, then contentUrl', image: { url: ' ', contentUrl: '/m/i8.jpg' } },
    { '@type': 'Place', name: 'neither', image: { '@type': 'ImageObject', caption: 'x' } }, { '@type': 'Place', name: 'a number', image: 5 }, { '@type': 'Place', name: 'null', image: null },
    { '@type': 'Place', name: 'arrays in arrays', image: [['/m/i9.jpg', ['/m/i10.jpg']], '/m/i11.jpg'] }, { '@type': 'Place', name: 'empty string', image: '' },
    { '@type': 'Place', name: 'white space first', image: ['  ', '/m/i12.jpg', '/m/i13.jpg'] }, { '@type': 'Place', name: 'empty entries first', image: ['', null, {}, '/m/i14.jpg', '/m/i15.jpg', '/m/i16.jpg'] },
    { '@type': 'Place', name: 'url that is not a string', image: { url: 7, contentUrl: ['/m/i17.jpg'] } }, { '@type': 'Place', name: 'the same twice', image: ['/m/i18.jpg', '/m/i18.jpg', '/m/i19.jpg'] },
    { '@type': 'Place', name: 'no image' },
  ]), `<img src="/m/i18.jpg" alt="The same as a structured-data picture">`) },
  { name: 'ld: names as written', html: doc(ld([
    { '@type': 'Place', name: 'Wasl 611', image: '/m/n1.jpg' }, { '@type': 'Place', name: ' Wasl\n 611 ', image: '/m/n2.jpg' }, { '@type': 'Product', name: 'Wasl 611', image: '/m/n3.jpg' },
    { '@type': 'Place', name: 12, image: '/m/n4.jpg' }, { '@type': 'Place', name: ['A', 'B'], image: '/m/n5.jpg' }, { '@type': 'Place', name: '', image: '/m/n6.jpg' }, { '@type': 'Place', name: { '@value': 'An object' }, image: '/m/n7.jpg' },
    { '@type': 'Place', name: 'Café Müller &amp; Söhne', image: '/m/n8.jpg' },
  ]), '') },
  ...GENERIC.map(type => ({ name: `ld: a ${type} gives no name and no picture`, html: doc(ld({ '@type': type, name: 'Wasl 611', image: '/m/generic.jpg' }), '<h1>Somewhere else</h1>') })),
  ...['Article', 'BlogPosting', 'NewsArticle', 'TechArticle', 'CollectionPage', 'SearchResultsPage', 'Blog', 'ItemList', 'Report', 'article'].map(type => ({ name: `ld: a ${type} and what kind of page that makes`, html: doc(ld({ '@graph': [{ '@type': type, headline: 'x', name: 'Named', image: '/m/kind.jpg' }] }), '<h1>Named</h1>') })),
  { name: 'ld: pictures on other hosts, invalid and over-long addresses', html: doc(ld([
    { '@type': 'Place', name: 'Other host', image: ['https://images.other.net/a.jpg', 'https://cdn.other.com/b.jpg'] }, { '@type': 'Place', name: 'Invalid', image: ['http://[bad', 'javascript:alert(1)'] },
    { '@type': 'Place', name: 'Port and user', image: ['https://lived.ae:8443/a.jpg', 'https://user:pw@lived.ae/b.jpg'] }, { '@type': 'Place', name: 'Exactly as long as allowed', image: addressOf(2000) },
    { '@type': 'Place', name: 'One character too long', image: addressOf(2001) }, { '@type': 'Place', name: 'Too long, then two more', image: [addressOf(2001), '/m/after-long.jpg', '/m/never.jpg'] },
    { '@type': 'Place', name: 'As long as allowed, in white space', image: `  ${addressOf(2000, '.png')}\n` }, { '@type': 'Place', name: 'Longer than allowed only with its white space', image: ['/m/' + 'b'.repeat(1990) + '.jpg ' + ' '.repeat(20)] },
    { '@type': 'Place', name: 'Subdomain, http', image: ['http://media.lived.ae/c.jpg', '//www.lived.ae/d.jpg'] }, { '@type': 'Place', name: 'Backslash and control', image: ['/m\\e.jpg', '/m/f\u0001.jpg'] },
    { '@type': 'Place', name: 'Named like a card or a logo', image: ['/og.png', '/img/logo.png'] }, { '@type': 'Place', name: 'A format Radar refuses', image: ['/m/a.svg', '/m/a.avif'] },
  ]), '') },
  { name: 'ld: three hundred entities in one graph', html: doc(ld({ '@graph': Array.from({ length: 300 }, (_, i) => ({ '@type': i % 3 ? 'Place' : 'ListItem', name: `Place ${i % 50}`, image: [`/m/many-${i}.jpg`, `/m/many-${i}-b.jpg`, `/m/many-${i}-c.jpg`] })) }), '') },

  // The heading.
  { name: 'h1: none', html: doc('<meta property="og:title" content="Wasl 611">', '<h2>Wasl 611</h2><p>No heading.</p>') },
  { name: 'h1: the first has no text', html: doc('', '<h1><img src="/logo.png" alt="Lived"></h1><h1>   </h1><h1>  Wasl   611 </h1><h1>Another</h1>') },
  { name: 'h1: markup and line breaks inside', html: doc('', '<header><h1 class="t"><span>Wasl</span>\n\t<em>611</em>&nbsp;&amp; <a href="/x">Co</a><br>Tower</h1></header>') },
  { name: 'h1: long', html: doc('', `<h1>${'Harbour House '.repeat(60)}</h1>`) },
  { name: 'h1: inside a heading', html: doc('', '<h1>Outer <h1>Inner</h1> after</h1>') },

  // og:type.
  { name: 'og:type: as a property', html: doc('<meta property="og:type" content="article">', '<h1>x</h1>') },
  { name: 'og:type: as a name', html: doc('<meta name="og:type" content="article">', '<h1>x</h1>') },
  { name: 'og:type: upper case and padded', html: doc('<meta property=" OG:Type " content="  ARTICLE ">', '<h1>x</h1>') },
  { name: 'og:type: the first is empty', html: doc('<meta property="og:type" content=""><meta property="og:type" content="   "><meta name="og:type" content="article"><meta property="og:type" content="website">', '<h1>x</h1>') },
  { name: 'og:type: the first with a value wins', html: doc('<meta property="og:type" content="website"><meta property="og:type" content="article">', '<h1>x</h1>') },
  { name: 'og:type: a property of another name hides the name', html: doc('<meta property="other" name="og:type" content="article">', '<h1>x</h1>') },
  { name: 'og:type: an empty property lets the name through', html: doc('<meta property="" name="og:type" content="article">', '<h1>x</h1>') },
  { name: 'og:type: another kind, and in the body', html: doc('<meta property="og:type" content="video.movie">', '<h1>x</h1><meta property="og:type" content="article">') },
  { name: 'og:type: no content attribute', html: doc('<meta property="og:type">', '<h1>x</h1>') },

  // What kind of page, by its address.
  ...['/blog/why-wasl-611', '/blog/', '/', '/news/page/2', '/tag/wasl-611', '/guides/moving/', '/Search/wasl', '/property/wasl-611'].map(path => ({ name: `address: ${path}`, html: subjectPage({}), url: O + path })),
  { name: 'address: not an address', html: subjectPage({ main: img('src="/m/rel.jpg"') + img('src="https://lived.ae/m/abs.jpg"') }), url: 'not an address' },
  { name: 'address: the page is on a subdomain', html: subjectPage({ main: img('src="/m/rel.jpg"') + img('src="//lived.ae/m/abs.jpg"') }), url: 'https://stay.lived.ae/places/wasl-611' },
  { name: 'domain: with www.', html: subjectPage({ main: img('src="/m/rel.jpg"') + img('src="https://www.lived.ae/m/www.jpg"') }), url: 'https://www.lived.ae/p', domain: 'www.lived.ae' },
  { name: 'domain: upper case with a dot', html: subjectPage({ main: img('src="/m/rel.jpg"') }), domain: 'LIVED.AE.' },
  { name: 'domain: not a domain', html: subjectPage({ main: img('src="/m/rel.jpg"') }), domain: 'lived.ae/path' },

  // <img>.
  { name: 'img: sixty of them, the first forty are read', html: doc('', `<header>${rep(3, i => `<img src="/h/${i}.jpg" alt="in the header">`)}</header><main>${rep(60, i => `<img src="/g/${i}.jpg" alt="Photo ${i}">`)}</main>`) },
  { name: 'img: page furniture', html: doc('', [
    '<header><div><p><img src="/f/header.jpg" alt="x"></p></div></header>', '<nav><img src="/f/nav.jpg" alt="x"></nav>', '<footer><span><img src="/f/footer.jpg" alt="x"></span></footer>', '<aside><ul><li><img src="/f/aside.jpg" alt="x"></li></ul></aside>',
    '<main><section><img src="/f/main.jpg" alt="x"><div class="header"><img src="/f/class-header.jpg" alt="x"></div></section></main>', '<article><header><img src="/f/article-header.jpg" alt="x"></header><img src="/f/article.jpg" alt="x"></article>',
  ].join('')) },
  { name: 'img: hidden and decorative', html: doc('', [
    'aria-hidden="true"', 'aria-hidden="TRUE"', 'aria-hidden=" true "', 'aria-hidden="false"', 'aria-hidden', 'role="presentation"', 'role=" Presentation "', 'role="none"', 'role="img"', 'hidden', 'style="display:none"',
  ].map((attrs, i) => `<img src="/a/${i}.jpg" alt="${attrs.replace(/"/g, '')}" ${attrs}>`).join('')) },
  { name: 'img: declared sizes', html: doc('', [
    'width="199"', 'width="200"', 'height="199"', 'height="200"', 'width="1200" height="120"', 'width="150px"', 'width="250PX"', 'width="100%"', 'width="auto"', 'width="12.5"', 'width="199.9"', 'width="0200"', 'width=" 180 "', 'width=""', 'width="2e2"', 'height="1"', 'width="-5"',
  ].map((attrs, i) => `<img src="/s/${i}.jpg" alt="${attrs.replace(/"/g, '')}" ${attrs}>`).join('')) },
  { name: 'img: srcset', html: doc('', [
    'srcset="/a-400.jpg 400w, /a-800.jpg 800w, /a-640.jpg 640w" src="/a.jpg"', 'srcset="/b-2400.jpg 2400w, /b-1600.jpg 1600w, /b-800.jpg 800w" src="/b.jpg"', 'srcset="/c.jpg 1x, /c@2x.jpg 2x" src="/c.jpg"', 'srcset="/d.jpg 1x, /d@2x.jpg 2x"',
    'srcset="/cdn-cgi/w_800,q_80/e.jpg 800w, /cdn-cgi/w_1600,q_80/e.jpg 1600w"', 'srcset="/f-1.jpg, /f-2.jpg 2x"', 'srcset="/g-1200.jpg 1200w"', 'srcset="  /h-1.jpg   600w ,\n /h-2.jpg\t1300w,, "', 'srcset="/i-1.jpg 600W, /i-2.jpg 1300 w, /i-3.jpg 700w"',
    'srcset="/j-1.jpg 1.5x,/j-2.jpg 900w,/j-3.jpg"', 'srcset="" src="/k.jpg"', 'srcset="," src="/l.jpg"', 'srcset="/m-1.jpg 1200w, /m-2.jpg 1200w"', 'srcset="/n-1.jpg 600w 2x, /n-2.jpg 0900w"', 'data-srcset="/o-600.jpg 600w, /o-1400.jpg 1400w" srcset="/o-800.jpg 800w"',
    'srcset="https://cdn.other.com/p-1600.jpg 1600w, /p-800.jpg 800w" src="/p.jpg"', 'srcset="/q.jpg?w=1&amp;h=2,3 1250w"',
  ].map(img).join('')) },
  { name: 'img: lazy loading and inline data', html: doc('', [
    'src="data:image/gif;base64,R0lGODlhAQABAAAAACw=" data-src="/lazy.jpg"', 'src="" data-lazy-src="/lazy2.jpg"', 'data-original="/lazy3.jpg"', 'src="DATA:image/png;base64,AAAA" data-src="data:image/png;base64,BBBB" data-lazy-src=" /lazy4.jpg "',
    'src="data:image/svg+xml,%3Csvg/%3E" data-srcset="/l-600.jpg 600w, /l-1400.jpg 1400w, /l-2000.jpg 2000w"', 'src="data:image/png;base64,AAAA"', 'src="   "', '', 'src=" /spaced.jpg "', 'src="data:image/png;base64,AAAA" srcset="/only-set.jpg 2x"',
    'data-src="/both-a.jpg" data-original="/both-b.jpg"', 'src="/real.jpg" data-src="/not-used.jpg" loading="lazy"',
  ].map(img).join('')) },
  { name: 'img: inside <picture>', html: doc('', [
    `<picture><source type="image/avif" srcset="/p1-1600.avif 1600w"><source type="image/webp" srcset="/p1-1200.webp 1200w, /p1-2400.webp 2400w">${img('src="/p1.jpg" srcset="/p1-800.jpg 800w"')}</picture>`,
    `<picture><source srcset="/p2-1000.jpg 1000w, /p2-1300.jpg 1300w">${img('src="/p2.jpg"')}</picture>`, `<picture><source type="image/avif" srcset="/p3-1600.avif 1600w">${img('src="/p3.jpg"')}</picture>`,
    `<picture><source type=" IMAGE/JPEG " srcset="/p4-1500.jpg 1500w"><source type="image/jpg" data-srcset="/p4-1250.jpg 1250w"><source type="image/png" srcset="/p4.png 1x">${img('src="/p4.jpg"')}</picture>`,
    `<picture><source type="image/svg+xml" srcset="/p5.svg 1600w"><source type="" srcset="/p5-1400.jpg 1400w">${img('')}</picture>`, `<a href="/x"><picture><source srcset="/p6-a.jpg, /p6-b.jpg 2x">${img('')}</picture></a>`,
    `<picture><source srcset="/p7-1300.jpg 1300w"><span>${img('src="/p7.jpg"')}</span></picture>`, `<div><source srcset="/p8-1300.jpg 1300w">${img('src="/p8.jpg"')}</div>`,
  ].join('')) },
  { name: 'img: alt text, and the same picture twice', html: doc('', '<img src="/t/a.jpg"><img src="/t/a.jpg" alt=""><img src="/t/a.jpg" alt="  The   first\n alt "><img src="/t/a.jpg" alt="A later alt"><img src="/t/b.jpg" alt="Kept"><img src="https://lived.ae/t/b.jpg#x" alt="Not this"><img src="/t/c.jpg" alt="Café &amp; bar &quot;x&quot;">') },
  { name: 'img: names, formats, other hosts and addresses that are not addresses', html: doc('', [
    '/img/logo.png', '/img/site-logo-dark.png', '/favicon.png', '/icons/icon_512.png', '/sprite.png', '/img/placeholder.jpg', '/u/avatar-12.jpg', '/img/default.jpg', '/a.svg', '/a.gif', '/a.ico', '/a.avif', '/A.SVG?v=2', '/og.png', '/img/social-card.png',
    '/img/logotype-history.jpg', '/img/iconic-tower.jpg', '/logo/wasl-611.jpg', '/img/wasl-611.webp', '/img/%6Cogo.png', '/img/%ZZ-logo.png',
    'https://cdn.other.com/wasl-611.jpg', '//cdn.other.com/wasl-611-b.jpg', 'https://lived.ae.evil.com/wasl.jpg', 'https://notlived.ae/wasl.jpg', 'https://user:pw@lived.ae/wasl.jpg', 'https://lived.ae:8443/wasl.jpg', 'https://lived.ae:443/default-port.jpg',
    'https://cdn.other.com/logo.svg', 'http://media.lived.ae/wasl-own.jpg', 'javascript:alert(1)', 'http://[bad', 'ftp://lived.ae/x.jpg', '/m\\back.jpg', 'mailto:a@lived.ae', 'HTTPS://LIVED.AE/Caps.JPG', 'https://lived.ae./dot.jpg', '?only=query', '#only-fragment',
    addressOf(2000), addressOf(2001), '/üñí/çö.jpg',
  ].map(src => img(`src="${src}"`)).join('')) },

  // Share images.
  { name: 'share: every tag that carries one', html: doc([
    '<meta property="og:image" content="/card.png">', '<meta property="og:image:secure_url" content="https://lived.ae/card-secure.png">', '<meta name="twitter:image" content="/card-tw.png">', '<meta name="twitter:image:src" content="/card-tw-src.png">',
    '<link rel="image_src" href="/card-link.png">', '<meta property="og:image" content="https://cdn.other.com/card.png">', '<meta property="og:image:width" content="1200">', '<meta property="og:image:alt" content="Wasl 611">', '<meta property="og:image:url" content="/card-url.png">',
  ].join(''), '<h1>Wasl 611</h1>') },
  { name: 'share: the order is by tag, not by place in the page', html: doc('<link rel="image_src" href="/5.jpg"><meta name="twitter:image:src" content="/4.jpg"><meta name="twitter:image" content="/3.jpg"><meta property="og:image:secure_url" content="/2.jpg"><meta property="og:image" content="/1.jpg"><meta property="og:image" content="/1b.jpg">', '<meta property="og:image" content="/1c-in-the-body.jpg">') },
  { name: 'share: keys and values as written', html: doc([
    '<meta name="og:image" content="/name.jpg">', '<meta property="twitter:image" content="/property.jpg">', '<meta property=" OG:IMAGE " content="  /padded.jpg  ">', '<meta property="og:image" content="">', '<meta property="og:image">', '<meta property="og:image" content="   ">',
    '<meta property="other" name="og:image" content="/hidden-by-property.jpg">', '<meta property="" name="og:image" content="/empty-property.jpg">', '<meta itemprop="image" content="/itemprop.jpg">',
    '<link rel="IMAGE_SRC" href="/rel-upper.jpg">', '<link rel=" image_src " href=" /rel-padded.jpg ">', '<link rel="image_src preload" href="/rel-two-words.jpg">', '<link rel="image_src">', '<link rel="icon" href="/favicon.ico">', '<link href="/no-rel.jpg">',
  ].join(''), '') },
  { name: 'share: the same address more than once, in more than one form', html: doc('<meta property="og:image" content="/same.jpg"><meta property="og:image" content="/same.jpg"><meta name="twitter:image" content="https://lived.ae/same.jpg"><meta name="twitter:image" content="http://lived.ae/same.jpg#f"><meta name="twitter:image:src" content="https://www.lived.ae/same.jpg?v=2"><link rel="image_src" href="/same.jpg">', img('src="/same.jpg"')) },
  { name: 'share: other hosts, addresses that are not addresses, over-long ones', html: doc([
    'https://cdn.other.com/card.png', '//cards.other.net/card.png', 'http://[bad', 'javascript:void(0)', 'https://lived.ae:8443/card.png', 'https://user@lived.ae/card.png', '/back\\slash.png', addressOf(2000, '.png'), addressOf(2001, '.png'),
    'http://media.lived.ae/card.png', '/og.png', '/api/og?title=x', '/img/logo.png', '/card.svg',
  ].map(a => `<meta property="og:image" content="${a}">`).join(''), '') },
  { name: 'share: thirty distinct ones', html: doc(rep(30, i => `<meta property="og:image" content="/cards/${i}.jpg">`) + rep(10, i => `<meta name="twitter:image" content="/cards/${i * 2}.jpg">`), '') },
  { name: 'share: also a structured-data picture and an <img>', html: subjectPage({ name: 'Harbour House', share: 'https://lived.ae/media/hh.png', ld: { '@type': 'Place', name: 'Harbour House', image: 'https://www.lived.ae/media/hh.png?w=1200' }, main: '<img src="/media/hh.png" alt="Harbour House · photo 1" width="1600" height="900">' }) },

  // As much as the page reader gives of one thing.
  { name: 'bound: 5,000 entities, the last of them a blog post', html: entitiesPage(5_000) },
  { name: 'bound: 200 share images', html: sharePage(200) },

  // Large and small ordinary pages.
  { name: 'ordinary: a blog index of 4,000 cards (1.5 MB), as an index', html: ordinary.blogIndex(), url: O + '/blog' },
  { name: 'ordinary: a blog index of 4,000 cards (1.5 MB), as a page', html: ordinary.blogIndex(), url: O + '/places/all' },
  { name: 'ordinary: 85,000 links (1.9 MB)', html: ordinary.links(), url: O + '/places/links' },
  { name: 'ordinary: a shop home page of 2,500 products (1.5 MB)', html: shop(), url: O + '/' },
  { name: 'ordinary: a shop home page of 2,500 products (1.5 MB), as a page', html: shop(), url: O + '/places/shop' },
  { name: 'ordinary: a small page', html: ordinary.small('Wasl 611'), url: O + '/places/wasl-611' },
  { name: 'ordinary: an empty document', html: '' },
  { name: 'ordinary: text that is not HTML', html: 'Just some text, with a < and an & in it.' },
];

// --- a scripted site, for the two ways to a real cover --------------------------------------------------------------

export type Answer = { html: string; url?: string } | { xml: string } | { text: string } | { picture: [number, number, ('image/png' | 'image/jpeg' | 'image/webp')?] } | { down: true } | { status: number };
export type Site = Record<string, Answer>;
const ROBOTS = O + '/robots.txt', SITEMAP = O + '/sitemap.xml';
const XMLNS = 'http://www.sitemaps.org/schemas/sitemap/0.9';
const urlset = (locs: string[], more = '') => ({ xml: `<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="${XMLNS}">${locs.map(l => `<url><loc>${l}</loc><lastmod>2026-11-01</lastmod>${more}</url>`).join('')}</urlset>` });
const index = (locs: string[]) => ({ xml: `<?xml version="1.0" encoding="UTF-8"?><sitemapindex xmlns="${XMLNS}">${locs.map(l => `<sitemap><loc>${l}</loc><lastmod>2026-11-01</lastmod></sitemap>`).join('')}</sitemapindex>` });
const photo = (name: string, src: string, more = '') => `<img src="${src}" alt="${name} · photo 1" width="1600" height="900"${more}>`;
const home: Site = { [HOME_URL]: { html: HOME } };

export interface OwnerCase { name: string; site: Site; address: string; subject: string | null }
export const OWNER: OwnerCase[] = [
  { name: 'a page whose structured data gives the subject’s picture', site: { ...home, [PRINCESS_URL]: { html: PRINCESS }, [PRINCESS_PICTURE]: { picture: [740, 1110, 'image/jpeg'] } }, address: PRINCESS_URL, subject: 'Princess Tower' },
  { name: 'a page whose picture is tied by alt text, typed without a scheme', site: { ...home, [WASL_URL]: { html: WASL }, [WASL_PICTURE]: { picture: [1200, 800, 'image/webp'] } }, address: 'lived.ae/property/wasl-611-al-warsan', subject: 'Wasl 611' },
  { name: 'no subject: structured data, then share images, then <img>', site: { ...home, [O + '/p']: { html: subjectPage({ share: '/p-card.jpg', ld: { '@type': 'Place', name: 'Somewhere', image: '/m/ld.jpg' }, main: photo('Wasl 611', '/m/img.jpg') }) }, [O + '/m/ld.jpg']: { status: 404 }, [O + '/p-card.jpg']: { picture: [1200, 630] }, [O + '/m/img.jpg']: { picture: [1600, 900] } }, address: '/p', subject: null },
  { name: 'only a share image, and the home page carries another', site: { ...home, [O + '/p']: { html: subjectPage({ share: '/m/own-card.jpg' }) }, [O + '/m/own-card.jpg']: { picture: [1200, 630, 'image/jpeg'] } }, address: O + '/p', subject: 'Wasl 611' },
  { name: 'only a share image, and it is the home page’s', site: { ...home, [O + '/p']: { html: subjectPage({ share: DEFAULT_CARD.replace('https://lived.ae', 'https://www.lived.ae') + '?v=3' }) }, [DEFAULT_CARD]: { picture: [1200, 630] } }, address: O + '/p', subject: 'Wasl 611' },
  { name: 'only a share image, and the home page does not answer', site: { [HOME_URL]: { down: true }, [O + '/p']: { html: subjectPage({ share: '/m/own-card.jpg' }) }, [O + '/m/own-card.jpg']: { picture: [1200, 630] } }, address: O + '/p', subject: null },
  { name: 'only a share image, and the home page is not HTML', site: { [HOME_URL]: { text: 'hello' }, [O + '/p']: { html: subjectPage({ share: '/m/own-card.jpg' }) }, [O + '/m/own-card.jpg']: { picture: [1200, 630] } }, address: O + '/p', subject: null },
  { name: 'only a share image, and the home page is a large blog index', site: { [HOME_URL]: { html: ordinary.blogIndex() }, [O + '/p']: { html: subjectPage({ share: '/m/own-card.jpg' }) }, [O + '/m/own-card.jpg']: { picture: [1200, 630] } }, address: O + '/p', subject: null },
  { name: 'the only picture is on another host', site: { ...home, [O + '/p']: { html: subjectPage({ share: '', main: photo('Wasl 611', 'https://cdn.other.com/wasl-611.jpg') }) } }, address: O + '/p', subject: 'Wasl 611' },
  { name: 'the address is a picture', site: { [O + '/m/direct.png']: { picture: [1400, 900] } }, address: O + '/m/direct.png', subject: 'Wasl 611' },
  { name: 'the address is neither a page nor a picture', site: { [O + '/notes.txt']: { text: 'Some notes.' } }, address: O + '/notes.txt', subject: null },
  { name: 'a page with no picture at all', site: { ...home, [O + '/p']: { html: doc('', '<h1>Wasl 611</h1><p>Nothing to see.</p>') } }, address: O + '/p', subject: 'Wasl 611' },
  { name: 'the first picture is too small, the second is taken', site: { ...home, [O + '/p']: { html: subjectPage({ share: '', main: photo('Wasl 611', '/m/small.jpg') + photo('Wasl 611', '/m/good.jpg') }) }, [O + '/m/small.jpg']: { picture: [300, 200] }, [O + '/m/good.jpg']: { picture: [1600, 900] } }, address: O + '/p', subject: 'Wasl 611' },
  { name: 'the first two pictures fail, the third is not tried', site: { ...home, [O + '/p']: { html: subjectPage({ share: '', main: photo('Wasl 611', '/m/small.jpg') + photo('Wasl 611', '/m/gone.jpg') + photo('Wasl 611', '/m/good.jpg') }) }, [O + '/m/small.jpg']: { picture: [300, 200] }, [O + '/m/good.jpg']: { picture: [1600, 900] } }, address: O + '/p', subject: 'Wasl 611' },
  { name: 'the one picture does not answer', site: { ...home, [O + '/p']: { html: subjectPage({ share: '', main: photo('Wasl 611', '/m/down.jpg') }) }, [O + '/m/down.jpg']: { down: true } }, address: O + '/p', subject: 'Wasl 611' },
  { name: 'the page answers from another address', site: { ...home, [O + '/old']: { html: subjectPage({ share: '', main: photo('Wasl 611', 'pictures/front.jpg') }), url: O + '/places/wasl-611/' }, [O + '/places/wasl-611/pictures/front.jpg']: { picture: [1600, 900] } }, address: O + '/old', subject: 'Wasl 611' },
  { name: 'a structured-data picture takes the alt of the <img> with its address', site: { ...home, [O + '/p']: { html: subjectPage({ share: '', ld: { '@type': 'Place', name: 'Wasl 611', image: '/m/front.jpg' }, main: '<img src="/m/front.jpg" alt="The front of the building">' }) }, [O + '/m/front.jpg']: { picture: [1600, 900] } }, address: O + '/p', subject: 'Wasl 611' },
  { name: 'ordinary: a blog index of 4,000 cards as the page', site: { ...home, [O + '/blog']: { html: ordinary.blogIndex() }, [O + '/img/1.jpg']: { picture: [1600, 900] } }, address: O + '/blog', subject: null },
  { name: 'ordinary: 85,000 links as the page', site: { ...home, [O + '/links']: { html: ordinary.links() } }, address: O + '/links', subject: null },
  { name: 'ordinary: a shop home page of 2,500 products as the page', site: { ...home, [O + '/shop']: { html: shop() }, [O + '/p/1@2x.webp']: { picture: [800, 800, 'image/webp'] } }, address: O + '/shop', subject: null },
  { name: 'ordinary: only a share image, and the home page is a shop’s', site: { [HOME_URL]: { html: shop() }, [O + '/p']: { html: subjectPage({ share: '/m/own-card.jpg' }) }, [O + '/m/own-card.jpg']: { picture: [1200, 630] } }, address: O + '/p', subject: null },
  { name: 'an address on another site', site: {}, address: 'https://other.example/p', subject: null },
];

export interface AutoCase { name: string; site: Site; rows?: { url: string; title: string | null; h1: string | null }[]; subject: string; kind?: string }
const wasl: Site = { ...home, [WASL_URL]: { html: WASL }, [WASL_PICTURE]: { picture: [1200, 800, 'image/webp'] } };
const place = (i: number) => `${O}/property/place-${i}`;
/** A subject page whose picture, tied by structured data, is also its share image. */
const SHARED = subjectPage({ name: 'Harbour House', share: O + '/media/hh.png', ld: { '@type': 'Place', name: 'Harbour House', image: O + '/media/hh.png' } });
const HARBOUR = O + '/places/harbour-house';

export const AUTO: AutoCase[] = [
  { name: 'through the sitemap', site: { ...home, [ROBOTS]: { text: 'User-agent: *\nDisallow: /admin\n' }, [SITEMAP]: urlset([HOME_URL, WASL_URL, PRINCESS_URL]), [PRINCESS_URL]: { html: PRINCESS }, [PRINCESS_PICTURE]: { picture: [740, 1110, 'image/jpeg'] } }, subject: 'Princess Tower' },
  { name: 'through the crawl’s pages: no sitemap is asked for', site: { ...wasl, [SITEMAP]: urlset([PRINCESS_URL]) }, rows: [{ url: WASL_URL, title: 'Wasl 611 — Apartment', h1: 'Wasl 611' }, { url: HOME_URL, title: 'Lived', h1: 'Honest reviews' }], subject: 'Wasl 611' },
  { name: 'sitemaps named by robots.txt, one of them on another host', site: { ...wasl, [ROBOTS]: { text: `Sitemap: ${O}/maps/a.xml\nSitemap: https://other.example/b.xml\nSitemap: /maps/c.xml\nUser-agent: *\nAllow: /\n` }, [O + '/maps/a.xml']: urlset([HOME_URL]), [O + '/maps/c.xml']: urlset([WASL_URL]), [SITEMAP]: urlset([PRINCESS_URL]) }, subject: 'Wasl 611' },
  { name: 'a sitemap index: which of the sitemaps it names are read', site: { ...wasl, [SITEMAP]: index([`${O}/sitemap-posts.xml`, `${O}/blog-sitemap.xml`, `${O}/image-sitemap.xml`, `${O}/sitemap-authors.xml`, `${O}/category-sitemap.xml`, `${O}/video.xml`, `${O}/TAGS.xml`, 'https://other.example/pages.xml', 'properties.xml', ` ${O}/sitemap-pages.xml\n`, `${O}/sitemap-pages.xml`, `${O}/sitemap-more.xml`, `${O}/sitemap-last.xml`]),
    [O + '/properties.xml']: urlset([place(1)]), [O + '/sitemap-pages.xml']: urlset([place(2)]), [O + '/sitemap-more.xml']: urlset([WASL_URL]), [O + '/sitemap-last.xml']: urlset([place(3)]), [O + '/sitemap-posts.xml']: urlset([WASL_URL]) }, subject: 'Wasl 611' },
  { name: 'a sitemap index that also lists pages, and names itself', site: { ...wasl, [SITEMAP]: { xml: `<sitemapindex xmlns="${XMLNS}"><sitemap><loc>${SITEMAP}</loc></sitemap><sitemap><loc>${O}/pages.xml</loc></sitemap><url><loc>${place(1)}</loc></url></sitemapindex>` }, [O + '/pages.xml']: urlset([WASL_URL]) }, subject: 'Wasl 611' },
  { name: 'a sitemap with relative, padded, other-host and invalid addresses', site: { ...wasl, [SITEMAP]: urlset(['/property/wasl-611-al-warsan', `\n   ${O}/property/wasl-611-tower-b  \n`, 'https://other.example/property/wasl-611', 'http://[bad', '', 'property/wasl-611-relative', `${O}:8443/property/wasl-611-port`, addressOf(2001, '/wasl-611'), `${O}/property/wasl-611?x=1&amp;y=2#f`]), [TOWER_B_URL]: { html: TOWER_B } }, subject: 'Wasl 611' },
  { name: 'a sitemap in CDATA, with image entries and comments', site: { ...wasl, [SITEMAP]: { xml: `<?xml version="1.0"?><!-- made by a plugin --><urlset xmlns="${XMLNS}" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1"><url><loc><![CDATA[${WASL_URL}]]></loc><image:image><image:loc>${O}/m/wasl-611-in-a-sitemap.jpg</image:loc></image:image></url><url><loc><![CDATA[ ${place(4)} ]]></loc></url><url><!-- <loc>${O}/property/wasl-611-commented</loc> --></url></urlset>` } }, subject: 'Wasl 611' },
  { name: 'a sitemap whose elements carry a prefix', site: { ...wasl, [SITEMAP]: { xml: `<sm:urlset xmlns:sm="${XMLNS}"><sm:url><sm:loc>${WASL_URL}</sm:loc></sm:url></sm:urlset>` } }, subject: 'Wasl 611' },
  { name: 'a sitemap in upper case, with a loc that is not a child of url', site: { ...wasl, [SITEMAP]: { xml: `<URLSET><URL><LOC>${place(5)}</LOC></URL><url><data><loc>${O}/property/wasl-611-nested</loc></data></url><loc>${O}/property/wasl-611-loose</loc><url><loc>${WASL_URL}</loc><loc>${O}/property/wasl-611-second-loc</loc></url></URLSET>` } }, subject: 'Wasl 611' },
  { name: 'a sitemap that is an HTML page', site: { ...wasl, [SITEMAP]: { html: HOME } }, subject: 'Wasl 611' },
  { name: 'a sitemap that is empty', site: { ...wasl, [SITEMAP]: { xml: '' } }, subject: 'Wasl 611' },
  { name: 'no sitemap', site: { ...wasl }, subject: 'Wasl 611' },
  { name: 'the sitemap does not answer', site: { ...wasl, [SITEMAP]: { down: true } }, subject: 'Wasl 611' },
  { name: 'the 20,000th address of a sitemap is a candidate', site: { ...wasl, [SITEMAP]: urlset(Array.from({ length: 25_000 }, (_, i) => (i === 19_999 ? WASL_URL : place(i)))) }, subject: 'Wasl 611' },
  { name: 'the 20,001st address of a sitemap is not', site: { ...wasl, [SITEMAP]: urlset(Array.from({ length: 25_000 }, (_, i) => (i === 20_000 ? WASL_URL : place(i)))) }, subject: 'Wasl 611' },
  { name: 'addresses on other hosts do not count towards the 20,000', site: { ...wasl, [SITEMAP]: urlset([...Array.from({ length: 5_000 }, (_, i) => `https://other.example/property/place-${i}`), ...Array.from({ length: 19_999 }, (_, i) => place(i)), WASL_URL, place(30_000)]) }, subject: 'Wasl 611' },
  { name: 'the 20,000 are counted across sitemaps', site: { ...wasl, [SITEMAP]: index([`${O}/s1.xml`, `${O}/s2.xml`]), [O + '/s1.xml']: urlset(Array.from({ length: 19_999 }, (_, i) => place(i))), [O + '/s2.xml']: urlset([TOWER_B_URL, WASL_URL]), [TOWER_B_URL]: { html: TOWER_B } }, subject: 'Wasl 611' },
  { name: 'ordinary: a sitemap of 35,000 addresses (1.8 MB)', site: { ...wasl, [SITEMAP]: { xml: ordinary.wideSitemap(35_000, O).replace('/page-7<', '/wasl-611-al-warsan<') }, [O + '/wasl-611-al-warsan']: { html: WASL } }, subject: 'Wasl 611' },
  { name: 'the candidate is a blog post', site: { ...home, [SITEMAP]: urlset([O + '/places/wasl-611']), [O + '/places/wasl-611']: { html: REVIEW_POST } }, subject: 'Wasl 611' },
  { name: 'the candidate is a listing by its structured data', site: { ...home, [SITEMAP]: urlset([O + '/explore/wasl-611']), [O + '/explore/wasl-611']: { html: LISTING } }, subject: 'Wasl 611' },
  { name: 'the candidate names another place', site: { ...home, [SITEMAP]: urlset([TOWER_B_URL]), [TOWER_B_URL]: { html: TOWER_B } }, subject: 'Wasl 611' },
  { name: 'the candidate is not HTML', site: { ...home, [SITEMAP]: urlset([O + '/property/wasl-611']), [O + '/property/wasl-611']: { text: 'Wasl 611' } }, subject: 'Wasl 611' },
  { name: 'the tied picture is also the share image, and the home page carries another', site: { ...home, [SITEMAP]: urlset([HARBOUR]), [HARBOUR]: { html: SHARED }, [O + '/media/hh.png']: { picture: [1600, 900] } }, subject: 'Harbour House', kind: 'place' },
  { name: 'the tied picture is also the share image, and it is the home page’s too', site: { [HOME_URL]: { html: HOME.replaceAll(DEFAULT_CARD, O + '/media/hh.png?v=9') }, [SITEMAP]: urlset([HARBOUR]), [HARBOUR]: { html: SHARED }, [O + '/media/hh.png']: { picture: [1600, 900] } }, subject: 'Harbour House', kind: 'place' },
  { name: 'the tied picture is also the share image, and the home page does not answer', site: { [HOME_URL]: { down: true }, [SITEMAP]: urlset([HARBOUR]), [HARBOUR]: { html: SHARED }, [O + '/media/hh.png']: { picture: [1600, 900] } }, subject: 'Harbour House', kind: 'place' },
  { name: 'the tied picture is also the share image, and the home page is a large blog index', site: { [HOME_URL]: { html: ordinary.blogIndex() }, [SITEMAP]: urlset([HARBOUR]), [HARBOUR]: { html: SHARED }, [O + '/media/hh.png']: { picture: [1600, 900] } }, subject: 'Harbour House', kind: 'place' },
  { name: 'ordinary: a blog index of 4,000 cards as the candidate', site: { ...home, [O + '/places/blog-index']: { html: ordinary.blogIndex() } }, rows: [{ url: O + '/places/blog-index', title: 'Blog', h1: 'Blog' }], subject: 'Blog', kind: 'product' },
  { name: 'ordinary: 85,000 links as the candidate', site: { ...home, [O + '/places/link-list']: { html: ordinary.links() } }, rows: [{ url: O + '/places/link-list', title: 'Link list — Lived', h1: null }], subject: 'Link list', kind: 'product' },
  { name: 'ordinary: a shop home page of 2,500 products as the candidate', site: { ...home, [O + '/places/shop']: { html: shop().replace('<main>', '<main><h1>Shop</h1><img src="/p/front.jpg" alt="Shop · photo 1" width="1600" height="900">') }, [O + '/p/front.jpg']: { picture: [1600, 900] } }, rows: [{ url: O + '/places/shop', title: 'Shop', h1: 'Shop' }], subject: 'Shop', kind: 'product' },
  { name: 'bound: a sitemap whose addresses come to 3,145,728 characters, the subject’s page last', site: { ...wasl, [SITEMAP]: fullSitemap() }, subject: 'Wasl 611' },
  { name: 'bound: a sitemap index whose addresses come to 3,145,728 characters, the site’s own sitemap last', site: { ...wasl, [SITEMAP]: fullIndex(), [O + '/pages.xml']: urlset([WASL_URL]) }, subject: 'Wasl 611' },
  { name: 'a subject too short to look for', site: { ...wasl, [SITEMAP]: urlset([WASL_URL]) }, subject: 'W 1' },
];

// --- a pack's source: extractPage, and readUrl over a scripted web --------------------------------------------------

const para = (i: number) => `Paragraph ${i} says something about the subject that runs to a line or so of text.`;
export const SOCIAL_PAGES: { name: string; html: string }[] = [
  { name: 'an article inside main: the article is read', html: doc('<meta property="og:title" content="  The   og title "><meta name="description" content=" The  description. "><meta property="og:description" content="The og description.">', `<main><p>In main, outside the article.</p><article><h1>Heading one</h1><p>${para(1)}</p><h2>Heading two</h2><ul><li>First item</li><li>Second item</li></ul><blockquote>A quoted line.</blockquote><h3>Heading three</h3><h4>Heading four is not read</h4><div>A div is not read</div></article><article><p>A second article is not read.</p></article></main><p>After main.</p>`) },
  { name: 'main and no article', html: doc('', `<p>Before main.</p><main><h2>In main</h2><p>${para(2)}</p></main><main><p>A second main is not read.</p></main>`) },
  { name: 'neither article nor main: the body', html: doc('', `<div><h1>The page</h1><p>${para(3)}</p><section><h2>A section</h2><p>${para(4)}</p></section></div>`) },
  { name: 'everything that is removed before the text is read', html: doc('<script>var p = "<p>script</p>";</script><style>p{color:red}</style>', [
    '<script>document.write("<p>in a script</p>")</script>', '<style>.x{}</style>', '<noscript><p>In a noscript element.</p></noscript>', '<svg><text><p>In an svg element.</p></text></svg>', '<iframe><p>In an iframe.</p></iframe>',
    '<nav><ul><li>In a nav element</li></ul></nav>', '<footer><p>In a footer.</p></footer>', '<header><h1>In a header</h1></header>', '<form><p>In a form.</p></form>', '<aside><blockquote>In an aside.</blockquote></aside>',
    '<article><header><h1>The article’s own header is removed too</h1></header><p>What is left of the article.</p><footer><p>And its footer.</p></footer><template><p>In a template.</p></template><p hidden>Hidden, and still read.</p></article>',
  ].join('')) },
  { name: 'the article is inside something removed', html: doc('', `<aside><article><p>${para(5)}</p></article></aside><main><p>Main is read in its place.</p></main>`) },
  { name: 'headings and paragraphs, nested and short', html: doc('', `<article><h1> A   heading\n one </h1><h2>ab</h2><h2>abc</h2><p>x</p><p>xy</p><p>xyz</p><p>   </p><p></p><ul><li><p>A paragraph in an item is read twice.</p></li><li>Item with <b>bold</b> and <a href="/x">a link</a>.</li></ul><blockquote><p>Quoted paragraph.</p></blockquote><H3>Upper-case tag</H3><p>Café &amp; bar — “quotes”.</p><p>Line<br>break</p></article>`) },
  { name: 'text longer than 3,500 characters', html: doc('', `<article><h1>Long</h1>${rep(80, i => `<p>${para(i)}</p>`)}</article>`) },
  { name: 'one paragraph longer than 3,500 characters', html: doc('', `<article><p>${'word '.repeat(1500)}</p></article>`) },
  { name: 'title: og:title is empty, so the title element', html: `<!doctype html><html><head><meta property="og:title" content=""><title>  The\n title element </title></head><body><h1>The h1</h1><p>${para(6)}</p></body></html>` },
  { name: 'title: no title element, so the h1', html: `<!doctype html><html><head></head><body><h1>The <em>h1</em></h1><p>${para(7)}</p></body></html>` },
  { name: 'title: an empty title element, so the h1', html: `<!doctype html><html><head><title></title></head><body><header><h1>The h1 in a header</h1></header><p>${para(8)}</p></body></html>` },
  { name: 'title: none at all', html: `<!doctype html><html><head></head><body><p>${para(9)}</p><p>${para(10)}</p></body></html>` },
  { name: 'title: og:title as a name is not looked at', html: `<!doctype html><html><head><meta name="og:title" content="As a name"><title>The title element</title><title>A second title</title></head><body><svg><title>An svg title</title></svg><p>${para(11)}</p></body></html>` },
  { name: 'description: only og:description', html: doc('<meta property="og:description" content="  Only  the og description. ">', `<p>${para(12)}</p>`) },
  { name: 'description: an empty description, so og:description', html: doc('<meta name="description" content=""><meta property="og:description" content="The og description."><meta name="description" content="A second description.">', `<p>${para(13)}</p>`) },
  { name: 'description: none', html: doc('<meta name="Description" content="Upper-case name is not looked at.">', `<p>${para(14)}</p>`) },
  { name: 'ordinary: a blog index of 4,000 cards (1.5 MB)', html: ordinary.blogIndex() },
  { name: 'ordinary: a shop home page of 2,500 products (1.5 MB)', html: shop() },
  { name: 'ordinary: a small page', html: ordinary.small('Small') },
  { name: 'an empty document', html: '' },
  { name: 'text that is not HTML', html: 'Just some text, with a < and an & in it.' },
];

export interface Served { type?: string; body?: string; status?: number; redirect?: string; fail?: true }
const W = 'https://news.example';
const post = doc('<meta property="og:title" content="A post"><meta name="description" content="About the post.">', `<article><h1>A post</h1><p>${para(1)}</p><p>${para(2)}</p></article>`);
export const URLS: { name: string; url: string; web: Record<string, Served> }[] = [
  { name: 'an article', url: W + '/a-post', web: { [W + '/a-post']: { type: 'text/html; charset=utf-8', body: post } } },
  { name: 'an address with white space around it, over http', url: '  http://news.example/a-post \n', web: { ['http://news.example/a-post']: { type: 'text/html', body: post } } },
  { name: 'application/xhtml+xml', url: W + '/x', web: { [W + '/x']: { type: 'application/xhtml+xml', body: post } } },
  { name: 'a redirect, then the article', url: W + '/old', web: { [W + '/old']: { status: 301, redirect: '/new?x=1' }, [W + '/new?x=1']: { status: 302, redirect: 'https://www.news.example/final' }, ['https://www.news.example/final']: { type: 'text/html', body: post } } },
  { name: 'five redirects', url: W + '/r0', web: Object.fromEntries(Array.from({ length: 6 }, (_, i) => [`${W}/r${i}`, { status: 302, redirect: `/r${i + 1}` } as Served])) },
  { name: 'no title and little text', url: W + '/thin', web: { [W + '/thin']: { type: 'text/html', body: '<html><body><p>Too little to ground a pack on.</p></body></html>' } } },
  { name: 'no title and enough text', url: W + '/untitled', web: { [W + '/untitled']: { type: 'text/html', body: `<html><body><p>${para(1)}</p><p>${para(2)}</p></body></html>` } } },
  { name: 'a title and no text', url: W + '/title-only', web: { [W + '/title-only']: { type: 'text/html', body: '<html><head><title>Only a title</title></head><body></body></html>' } } },
  { name: 'text/plain', url: W + '/notes.txt', web: { [W + '/notes.txt']: { type: 'text/plain; charset=utf-8', body: `Some   notes,\n\nover several lines.\n${rep(60, i => para(i) + '\n')}` } } },
  { name: 'text/plain, short', url: W + '/short.txt', web: { [W + '/short.txt']: { type: 'text/plain', body: 'Short.' } } },
  { name: 'text/plain that holds HTML is not parsed', url: W + '/html.txt', web: { [W + '/html.txt']: { type: 'text/plain', body: `<html><head><title>Not a title</title></head><body><script>x</script>${rep(4, i => `<p>${para(i)}</p>`)}</body></html>` } } },
  { name: 'a picture', url: W + '/a.png', web: { [W + '/a.png']: { type: 'image/png', body: 'PNG' } } },
  { name: 'not found', url: W + '/gone', web: { [W + '/gone']: { status: 404, type: 'text/html', body: post } } },
  { name: 'a server error', url: W + '/broken', web: { [W + '/broken']: { status: 500, type: 'text/html', body: post } } },
  { name: 'no answer', url: W + '/down', web: { [W + '/down']: { fail: true } } },
  { name: 'not an address', url: 'not an address', web: {} },
  { name: 'ordinary: a blog index of 4,000 cards (1.5 MB)', url: W + '/blog', web: { [W + '/blog']: { type: 'text/html', body: ordinary.blogIndex() } } },
  { name: 'ordinary: a shop home page of 2,500 products (1.5 MB)', url: W + '/shop', web: { [W + '/shop']: { type: 'text/html', body: shop() } } },
];

// --- link verification: checkLink over a scripted web ---------------------------------------------------------------

export interface LinkPage { status?: number; body?: string; /** the address the answer came from, after redirects */ url?: string; fail?: true }
export interface LinkCase { name: string; from: string; to: string; expectRel: string; page: LinkPage }
const FROM = 'https://host.example/blog/post', TO = 'https://partner.example/notes/x';
const a = (href: string, text = 'the link', attrs = '') => `<a href="${href}"${attrs ? ' ' + attrs : ''}>${text}</a>`;
const linking = (...links: string[]) => doc('', `<article><p>Before ${links.join(' and ')} after.</p></article>`);
const HREFS = [TO, 'https://www.partner.example/notes/x', 'http://partner.example/notes/x/', TO + '?utm_source=radar', TO + '#top', TO + '/?a=1#b', 'HTTPS://PARTNER.EXAMPLE/Notes/X', '//partner.example/notes/x', 'https://partner.example/notes/x/y', 'https://partner.example/notes',
  'https://partner.example:443/notes/x', 'https://partner.example:8443/notes/x', 'https://sub.partner.example/notes/x', 'https://partner.example/notes/x//', 'https://partner.example/notes/./x', 'https://partner.example/notes/%78', ' https://partner.example/notes/x ', 'https://www.www.partner.example/notes/x', 'https://partner.example'];
const TOS = [TO, 'partner.example/notes/x', 'https://www.partner.example/notes/x/', 'http://PARTNER.example/NOTES/x?ref=1#f', '  partner.example/notes/x  ', 'https://partner.example', 'https://partner.example/'];
const RELS = ['', 'rel="sponsored"', 'rel="nofollow"', 'rel="nofollow sponsored"', 'rel="noopener noreferrer"', 'rel="UGC NoFollow"', 'rel="Sponsored"', 'rel="unsponsored-nofollowed"', 'rel=""', 'data-rel="sponsored"'];
const EXPECTS = ['rel="sponsored"', 'rel="nofollow"', 'sponsored', 'nofollow', 'Editorial', '', 'rel="nofollow sponsored"', 'SPONSORED'];
const here = 'host.example/blog/post';

export const LINKS: LinkCase[] = [
  ...HREFS.flatMap(href => TOS.map(to => ({ name: `href ${JSON.stringify(href)} for ${JSON.stringify(to)}`, from: FROM, to, expectRel: 'Editorial', page: { body: linking(a(href)) } }))),
  ...RELS.flatMap(rel => EXPECTS.map(expectRel => ({ name: `a link with ${rel || 'no rel'} when ${JSON.stringify(expectRel)} is expected`, from: FROM, to: TO, expectRel, page: { body: linking(a(TO, 'the link', rel)) } }))),
  ...['other', './other', '../blog/other', '/blog/other', '/blog/other/', 'other?x=1', 'other#f', '/BLOG/Other'].map(href => ({ name: `relative href ${JSON.stringify(href)}`, from: FROM, to: 'host.example/blog/other', expectRel: '', page: { body: linking(a(href)) } })),
  ...['', '?q=1', '#frag', '.', 'post', 'post/'].map(href => ({ name: `href ${JSON.stringify(href)} is the page itself`, from: FROM, to: here, expectRel: '', page: { body: linking(a(href)) } })),
  { name: 'relative links resolve against the address that answered', from: 'https://host.example/old', to: 'host.example/moved/other', expectRel: '', page: { url: 'https://host.example/moved/post', body: linking(a('other')) } },
  { name: 'the page given without a scheme', from: 'host.example/blog/post', to: 'host.example/blog/other', expectRel: '', page: { body: linking(a('other')) } },
  { name: 'the page given with slashes in front', from: '//host.example/blog/post', to: 'host.example/blog/other', expectRel: '', page: { body: linking(a('other')) } },
  ...EXPECTS.slice(0, 6).map(expectRel => ({ name: `three links to the target, editorial then nofollow then sponsored, when ${JSON.stringify(expectRel)} is expected`, from: FROM, to: TO, expectRel, page: { body: linking(a(TO, 'the editorial one'), a(TO + '/', 'the nofollow one', 'rel="nofollow"'), a(TO + '?x', 'the sponsored one', 'rel="sponsored"')) } })),
  ...EXPECTS.slice(0, 2).map(expectRel => ({ name: `two links to the target, sponsored then editorial, when ${JSON.stringify(expectRel)} is expected`, from: FROM, to: TO, expectRel, page: { body: linking(a(TO, 'the sponsored one', 'rel="sponsored"'), a(TO, 'the editorial one')) } })),
  { name: 'two editorial links when sponsored is expected: the first is reported', from: FROM, to: TO, expectRel: 'rel="sponsored"', page: { body: linking(a(TO, 'the first'), a(TO, 'the second')) } },
  { name: 'anchor text over 200 characters', from: FROM, to: TO, expectRel: '', page: { body: linking(a(TO, 'long anchor text '.repeat(20))) } },
  { name: 'anchor text of exactly 200 characters, in white space', from: FROM, to: TO, expectRel: '', page: { body: linking(a(TO, `\n   ${'x'.repeat(200)}   \n`)) } },
  { name: 'anchor text with markup inside', from: FROM, to: TO, expectRel: '', page: { body: linking(a(TO, ' <span>Paper</span>\n <b>&amp; Pixel</b> <img src="/x.png" alt="not text"> ')) } },
  { name: 'an anchor with no text', from: FROM, to: TO, expectRel: '', page: { body: linking(a(TO, '<img src="/x.png" alt="a picture">')) } },
  { name: 'links to other pages only', from: FROM, to: TO, expectRel: '', page: { body: linking(a('https://partner.example/notes/y'), a('https://other.example/notes/x'), a('/notes/x')) } },
  { name: 'no links at all', from: FROM, to: TO, expectRel: '', page: { body: doc('', '<p>No links.</p><a name="x">An anchor without href</a><link href="https://partner.example/notes/x">') } },
  { name: 'hrefs that are not addresses, then the link', from: FROM, to: TO, expectRel: '', page: { body: linking(a('http://[bad'), a('mailto:hello@partner.example'), a('javascript:void(0)'), a('https://'), a(TO, 'after the bad ones')) } },
  { name: 'the link in a nav, a footer and a comment', from: FROM, to: TO, expectRel: 'nofollow', page: { body: doc('', `<!-- ${a(TO, 'in a comment', 'rel="sponsored"')} --><nav>${a(TO, 'in the nav')}</nav><footer>${a(TO, 'in the footer', 'rel="nofollow"')}</footer><script>var x = '${a(TO, 'in a script', 'rel="sponsored"')}';</script>`) } },
  { name: 'an <area> and an svg link are not looked at the same way', from: FROM, to: TO, expectRel: '', page: { body: doc('', `<map><area href="${TO}" alt="An area"></map><svg><a href="${TO}"><text>In an svg</text></a></svg>`) } },
  { name: 'the target is the host’s own home page', from: FROM, to: 'https://host.example/', expectRel: '', page: { body: linking(a('/', 'home')) } },
  { name: 'an empty page', from: FROM, to: TO, expectRel: '', page: { body: '' } },
  ...[404, 410, 500, 503, 403, 204].map(status => ({ name: `the page answers ${status}`, from: FROM, to: TO, expectRel: '', page: { status, body: status === 204 ? undefined : linking(a(TO)) } })),
  { name: 'the page does not answer', from: FROM, to: TO, expectRel: '', page: { fail: true } },
  { name: 'ordinary: a blog index of 4,000 cards (1.5 MB), the link is there', from: 'https://site.example/blog', to: 'site.example/blog/post-3999', expectRel: '', page: { body: ordinary.blogIndex() } },
  { name: 'ordinary: a blog index of 4,000 cards (1.5 MB), the link is not', from: 'https://site.example/blog', to: TO, expectRel: '', page: { body: ordinary.blogIndex() } },
  { name: 'ordinary: 85,000 links (1.9 MB), the last is the link', from: 'https://site.example/', to: 'https://site.example/p84999/', expectRel: 'rel="nofollow"', page: { body: ordinary.links() } },
  { name: 'ordinary: a shop home page of 2,500 products (1.5 MB), the link is in the footer', from: 'https://shop.example/', to: 'shop.example/f/39', expectRel: '', page: { body: shop() } },
  { name: 'ordinary: 85,000 links (1.9 MB), none is the link', from: 'https://site.example/', to: TO, expectRel: '', page: { body: ordinary.links() } },
];
export { SITE };
