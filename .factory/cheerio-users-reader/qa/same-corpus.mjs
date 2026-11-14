// QA's own ordinary documents for AC6 (same.mjs): realistic pages, sitemaps, sources and link pages, and each bound
// of the page reader from both sides. Nothing here is built to stall. Site: acme.example. Subject: "Acme Tower".
const O = 'https://acme.example';
const rep = (n, f) => Array.from({ length: n }, (_, i) => f(i)).join('');
const doc = (head, body, lang = 'en') => `<!doctype html><html lang="${lang}"><head><meta charset="utf-8"><title>A title</title>${head}</head><body>${body}</body></html>`;
const ld = v => `<script type="application/ld+json">${typeof v === 'string' ? v : JSON.stringify(v)}</script>`;
const addressOf = (n, tail = '.jpg') => `${O}/m/${'a'.repeat(n - `${O}/m/`.length - tail.length)}${tail}`;

// ---------------------------------------------------------------------------------------------------------------------
// Pages of the business's own site.
const chrome = (main, head = '') => doc(`<meta name="viewport" content="width=device-width"><link rel="icon" href="/favicon.ico">${head}`,
  `<header class="site-header"><a href="/"><img src="/assets/logo.png" alt="Acme" width="140" height="40"></a><nav><a href="/places">Places</a><a href="/blog">Blog</a><img src="/assets/menu.svg" alt=""></nav></header><main>${main}</main><aside><img src="/promo/banner.jpg" alt="Offer" width="600" height="400"></aside><footer><img src="/assets/badge.png" alt="Award" width="300" height="300"><p>© Acme</p></footer>`);

const product = chrome(`<h1>Trail Runner 2 <small>Men’s</small></h1>
  <div class="gallery">
    <picture><source type="image/avif" srcset="/cdn/p/tr2-800.avif 800w, /cdn/p/tr2-1600.avif 1600w"><source type="image/webp" srcset="/cdn/p/tr2-800.webp 800w, /cdn/p/tr2-1600.webp 1600w"><img src="/cdn/p/tr2-800.jpg" srcset="/cdn/p/tr2-400.jpg 400w, /cdn/p/tr2-800.jpg 800w, /cdn/p/tr2-1200.jpg 1200w, /cdn/p/tr2-2400.jpg 2400w" sizes="(min-width: 800px) 50vw, 100vw" alt="Trail Runner 2" width="800" height="800"></picture>
    <img class="lazy" src="data:image/gif;base64,R0lGODlhAQABAAAAACw=" data-src="/cdn/p/tr2-side.jpg" data-srcset="/cdn/p/tr2-side-600.jpg 600w, /cdn/p/tr2-side-1500.jpg 1500w" alt="Trail Runner 2 · photo 2">
    <img loading="lazy" data-lazy-src="/cdn/p/tr2-sole.jpg" alt="Sole of the Trail Runner 2" width="1200">
    <img src="/cdn/p/tr2-thumb.jpg" alt="thumb" width="96" height="96"><img src="/cdn/p/tr2-swatch.png?color=red&amp;size=2" alt="Red" width="199.5">
    <img src="https://cdn.shopify.example/s/files/1/tr2-life.jpg?v=1699&amp;width=1200" alt="Runner on a trail">
    <noscript><img src="/cdn/p/tr2-noscript.jpg" alt="Trail Runner 2"></noscript>
  </div><p>From $129.</p>`,
  `<meta property="og:type" content="product"><meta property="og:image" content="${O}/cdn/p/tr2-1200.jpg"><meta property="og:image:secure_url" content="${O}/cdn/p/tr2-1200.jpg"><meta name="twitter:image" content="/cdn/p/tr2-tw.jpg"><meta property="og:image:width" content="1200">`
  + ld({ '@context': 'https://schema.org/', '@type': 'Product', name: 'Trail Runner 2', image: [`${O}/cdn/p/tr2-1x1.jpg`, `${O}/cdn/p/tr2-4x3.jpg`, `${O}/cdn/p/tr2-16x9.jpg`], description: 'A shoe.', sku: 'TR2', brand: { '@type': 'Brand', name: 'Acme', image: '/assets/brand.png' },
    review: { '@type': 'Review', author: { '@type': 'Person', name: 'Sam', image: '/people/sam.jpg' }, reviewRating: { '@type': 'Rating', ratingValue: 4 } }, aggregateRating: { '@type': 'AggregateRating', ratingValue: 4.4, reviewCount: 89 }, offers: { '@type': 'Offer', price: 129, priceCurrency: 'USD', image: '/assets/price-tag.png' } })
  + ld({ '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: [{ '@type': 'ListItem', position: 1, name: 'Shoes', item: `${O}/shoes` }] }));

const property = chrome(`<h1>Acme Tower</h1><p class="lead">Apartments in Al Warsan</p>
  <figure><img src="/media/acme-tower/exterior.jpg" alt="Exterior of Acme Tower" width="1600" height="900"><figcaption>Acme Tower</figcaption></figure>
  <img src="/media/acme-tower/lobby.jpg" alt="Acme Tower · photo 2" width="1600" height="900"><img src="/media/acme-tower/pool.jpg" alt="The pool at Acme Tower Residences" width="1600" height="900"><img src="/media/acme-tower-b/front.jpg" alt="Acme Tower B" width="1600" height="900">
  <img src="/media/acme-tower/plan.svg" alt="Acme Tower"><img src="/media/acme-tower/map.gif" alt="Acme Tower"><img src="/media/acme-tower/placeholder.jpg" alt="Acme Tower"><img src="/media/acme-tower/agent-avatar.jpg" alt="Acme Tower">`,
  `<meta property="og:type" content="website"><meta property="og:image" content="/media/acme-tower/exterior.jpg"><link rel="image_src" href="/media/acme-tower/exterior.jpg">`
  + ld({ '@context': 'https://schema.org', '@graph': [{ '@type': 'WebSite', '@id': `${O}/#website`, name: 'Acme', url: O }, { '@type': 'WebPage', '@id': `${O}/places/acme-tower`, name: 'Acme Tower — Acme', primaryImageOfPage: { '@id': '#primaryimage' } },
    { '@type': 'ImageObject', '@id': '#primaryimage', url: `${O}/media/acme-tower/exterior.jpg`, contentUrl: `${O}/media/acme-tower/exterior.jpg` }, { '@type': 'BreadcrumbList', itemListElement: [] },
    { '@type': ['ApartmentComplex', 'Residence'], name: 'Acme Tower', image: { '@type': 'ImageObject', url: `${O}/media/acme-tower/hero.jpg`, width: 1600 }, address: { '@type': 'PostalAddress', addressLocality: 'Dubai' } },
    { '@type': 'Organization', name: 'Acme', logo: `${O}/assets/logo.png`, image: `${O}/assets/office.jpg` }] }));

const yoastArticle = chrome(`<article><h1>Five things to know about Acme Tower</h1><img src="/wp-content/uploads/2026/01/acme-tower-view-1024x576.jpg" srcset="/wp-content/uploads/2026/01/acme-tower-view-300x169.jpg 300w, /wp-content/uploads/2026/01/acme-tower-view-1024x576.jpg 1024w, /wp-content/uploads/2026/01/acme-tower-view.jpg 1920w" alt="Acme Tower" width="1024" height="576"><p>Text.</p></article>`,
  `<meta property="og:type" content="article"><meta property="og:image" content="${O}/wp-content/uploads/2026/01/acme-tower-view.jpg">`
  + ld({ '@context': 'https://schema.org', '@graph': [{ '@type': 'Article', headline: 'Five things', image: { '@id': '#img' }, author: { '@id': '#p' } }, { '@type': 'WebPage', name: 'Five things' }, { '@type': 'ImageObject', '@id': '#img', url: `${O}/wp-content/uploads/2026/01/acme-tower-view.jpg` }, { '@type': 'Person', '@id': '#p', name: 'Editor', image: { '@type': 'ImageObject', url: 'https://secure.gravatar.example/avatar/1' } }] }));

const hotel = chrome(`<h1>Hôtel Acme Tower</h1><img src="//media.acme.example/hotel/facade.jpg" alt="Hôtel Acme Tower" width="1400"><img src="http://www.acme.example/hotel/room.jpg" alt="Chambre"><img src="HTTPS://ACME.EXAMPLE/hotel/BAR.JPG" alt="Bar">`,
  ld([{ '@type': ['Hotel', 'LocalBusiness'], name: 'Hôtel Acme Tower', image: [{ '@type': 'ImageObject', contentUrl: '/hotel/ld-1.jpg' }, { '@type': 'ImageObject', url: '/hotel/ld-2.jpg' }, '/hotel/ld-3.jpg'], priceRange: '€€' }, { '@type': 'FAQPage', mainEntity: [{ '@type': 'Question', name: 'Parking?', acceptedAnswer: { '@type': 'Answer', text: 'Yes' } }] }]));

const listing = chrome(`<h1>Places</h1>${rep(30, i => `<div class="card"><a href="/places/place-${i}"><img src="/media/place-${i}/thumb.jpg" alt="Place ${i}" width="400" height="300"><h2>Place ${i}</h2></a></div>`)}`, ld({ '@type': 'CollectionPage', name: 'Places' }) + ld({ '@type': 'ItemList', itemListElement: rep(3, i => '') || [] }));

const arabic = doc('<meta property="og:image" content="/media/برج-أكمي/واجهة.jpg">' + ld({ '@type': 'Place', name: 'برج أكمي', image: '/media/برج-أكمي/رئيسية.jpg' }), '<main><h1>برج أكمي</h1><img src="/media/برج-أكمي/صورة ١.jpg" alt="برج أكمي · صورة ١" width="1200" height="800"><img src="/media/%D8%A8%D8%B1%D8%AC/2.jpg" alt="برج أكمي"></main>', 'ar');
const japanese = doc(ld({ '@type': 'TouristAttraction', name: 'アクメタワー', image: ['/media/アクメタワー/外観.jpg'] }), '<h1>アクメタワー</h1><img src="/media/アクメタワー/夜景.webp" alt="アクメタワー　写真１" width="２０００"><img src="/media/ｆｕｌｌｗｉｄｔｈ.jpg" alt="Ａｃｍｅ　Ｔｏｗｅｒ">', 'ja');
const german = doc(ld({ '@type': 'Restaurant', name: 'Café Müller & Söhne', image: '/media/café-müller/außen.jpg' }), '<h1>Café Müller &amp; Söhne</h1><img src="/media/caf%C3%A9-m%C3%BCller/innen.jpg" alt="Café Müller und Söhne – Innenraum 😀" width="1200"><img src="/media/straße.jpg" alt="Straße">', 'de');

const odd = `<!DOCTYPE HTML PUBLIC "-//W3C//DTD HTML 4.01//EN"><HTML><HEAD><TITLE>Odd</TITLE><META PROPERTY=og:image CONTENT=/odd/share.jpg><META NAME='twitter:image:src' CONTENT='/odd/tw.jpg'><LINK REL="IMAGE_SRC" HREF=" /odd/link.jpg "><base href="https://other.example/base/">
<SCRIPT TYPE="application/ld+json"><!--
{"@type":"Place","name":"In a comment","image":"/odd/comment.jpg"}
--></SCRIPT><script type="application/ld+json">//<![CDATA[
{"@type":"Place","name":"In CDATA","image":"/odd/cdata.jpg"}
//]]></script><script type=application/ld+json>{"@type":"Place","name":"Unquoted type attribute","image":"\\/odd\\/escaped.jpg"}</script><script type="application/ld+json">{"@type":"Place","name":"Unicode \\u0041cme \\ud83d\\ude00","image":"/odd/\\u00e9.jpg"}</script>
<BODY><H1>Odd<BR>page</H1><H1>Second</H1><P>Unclosed paragraph<IMG SRC=/odd/unquoted.jpg ALT=Unquoted WIDTH=1200><p><img src='/odd/single.jpg' alt='Single "quotes"'><img src="/odd/a&amp;b.jpg?x=1&y=2" alt="Entities &lt;b&gt; &eacute; &#233; &#x1F600;"><img alt="no src"><img src="" alt="empty src"><img src="   " alt="blank src">
<img src="/odd/tab	and
newline.jpg" alt="  spaced
	alt  "><img src="/odd/dup.jpg"><img src="/odd/dup.jpg" alt="Second mention has the alt"><img src="/odd/dup.jpg" alt="Third mention">
<table><tr><td><img src="/odd/in-table.jpg" alt="In a table" height="200"><tr><td><img src="/odd/small-h.jpg" height="199"></table><svg><image href="/odd/svg-image.jpg"/><img src="/odd/in-svg.jpg" alt="img in svg"></svg><template><img src="/odd/in-template.jpg" alt="template"></template>
<img src="/odd/hidden.jpg" aria-hidden=" TRUE "><img src="/odd/presentation.jpg" role="Presentation"><img src="/odd/aria-false.jpg" aria-hidden="false"><img src="/odd/w-percent.jpg" width="50%"><img src="/odd/w-px.jpg" width="150px"><img src="/odd/w-px-big.jpg" width="1500PX"><img src="/odd/w-e.jpg" width="1e3"><img src="/odd/w-neg.jpg" width="-5"><img src="/odd/w-zero.jpg" height="0">
<img src="/odd/x-desc.jpg" srcset="/odd/x1.jpg 1x, /odd/x2.jpg 2x"><img srcset="/odd/only-set-a.jpg, /odd/only-set-b.jpg 2x"><img src="/odd/commas.jpg" srcset="/odd/c_fill,w_400/a.jpg 400w, /odd/c_fill,w_1300/a.jpg 1300w,/odd/c_fill,w_2000/a.jpg 2000w"><img srcset="/odd/small-only.jpg 300w, /odd/medium-only.jpg 900w"><img src="/odd/h-desc.jpg" srcset="/odd/h.jpg 600h, /odd/wh.jpg 800w 600h">
<picture><source srcset="/odd/s.avif 2000w" type="image/avif"><source srcset="/odd/s.webp 1900w" type=" IMAGE/WEBP "><source srcset="/odd/s.jpg 1800w" type="image/jpg"><source srcset="/odd/s-notype.jpg 1250w"><source data-srcset="/odd/s-data.png 1210w" type="image/png"><source srcset="/odd/s.svg 1205w" type="image/svg+xml"><img src="/odd/picture-fallback.jpg" alt="Picture"></picture>
<div><picture><source srcset="/odd/far.webp 1300w"></picture><img src="/odd/not-in-picture.jpg" alt="Beside a picture"></div><img src="/odd/data-original.jpg" data-original="/odd/original.jpg"><img src="data:image/png;base64,AAAA" data-original="/odd/from-original.jpg"><img src="DATA:image/png;base64,AAAA"><img src="blob:https://acme.example/1"><img src="javascript:void(0)"><img src="mailto:a@acme.example"><img src="ftp://acme.example/f.jpg"><img src="https://acme.example:8443/port.jpg"><img src="https://user:pw@acme.example/user.jpg"><img src="https://acme.example./dot.jpg"><img src="https://evil-acme.example/e.jpg"><img src="https://acme.example.evil.test/e2.jpg"><img src="\\\\acme.example\\back.jpg"><img src="/odd/hash.jpg#frag"><img src="../up/rel.jpg"><img src="?q=only-query"><img src="#only-hash">
</BODY></HTML>`;

const imgsN = n => doc('', '<h1>Gallery</h1>' + rep(n, i => `<img src="/g/${i}.jpg" alt="Photo ${i}" width="1200">`));
const furnitureFirst = doc('', `<header>${rep(39, i => `<img src="/h/${i}.jpg">`)}</header><main><img src="/main/40th.jpg" alt="The fortieth"><img src="/main/41st.jpg" alt="The forty-first"></main>`);
const entitiesPage = (n, last) => doc(ld({ '@graph': Array.from({ length: n }, (_, i) => (i === n - 1 ? last : { '@type': 'Place', name: `Place ${i}`, image: [`/m/e-${i}.jpg`, `/m/e-${i}-b.jpg`, `/m/e-${i}-c.jpg`] })) }), '');
const entitiesBlocks = n => doc(rep(n, i => ld({ '@type': 'Place', name: `Block ${i}`, image: `/m/b-${i}.jpg` })), '<h1>Blocks</h1>');
const sharePage = (n, last = '') => doc(rep(n, i => `<meta property="og:image" content="https://cdn${i}.other.example/c.jpg">`) + last, '<h1>Cards</h1>');
const shareOwn = n => doc(rep(n, i => `<meta property="og:image" content="/cards/${i}.jpg">`), '<h1>Cards</h1>');

export const coverPages = [
  { name: 'realistic: a product page', html: product, url: `${O}/products/trail-runner-2` },
  { name: 'realistic: a property page', html: property },
  { name: 'realistic: a property page on www', html: property, url: 'https://www.acme.example/places/acme-tower' },
  { name: 'realistic: a property page read for a subdomain business', html: property, url: 'https://shop.acme.example/places/acme-tower', domain: 'shop.acme.example' },
  { name: 'realistic: an article with a Yoast graph', html: yoastArticle, url: `${O}/blog/five-things-acme-tower` },
  { name: 'realistic: the same article at a path that is not a blog path', html: yoastArticle, url: `${O}/five-things` },
  { name: 'realistic: a hotel page', html: hotel, url: `${O}/hotel` },
  { name: 'realistic: a listing', html: listing, url: `${O}/places` },
  { name: 'realistic: a listing at a tag path', html: listing, url: `${O}/tag/Towers/acme-tower` },
  { name: 'realistic: the home page', html: property, url: `${O}/` },
  { name: 'script: Arabic', html: arabic, url: `${O}/ar/برج-أكمي` },
  { name: 'script: Japanese', html: japanese, url: `${O}/ja/アクメタワー` },
  { name: 'script: German', html: german, url: `${O}/de/café-müller` },
  { name: 'odd but legal markup', html: odd, url: `${O}/odd/page.html?x=1#top` },
  { name: 'odd but legal markup, page address that is not an address', html: odd, url: 'not a url' },
  { name: 'empty document', html: '' }, { name: 'plain text', html: 'Just words, no tags.' }, { name: 'an XML document', html: '<?xml version="1.0"?><rss><channel><title>x</title><image><url>/rss.jpg</url></image></channel></rss>' },
  { name: 'a BOM and a UTF-16 looking start', html: '﻿' + doc('<meta property="og:image" content="/bom.jpg">', '<h1>BOM</h1>') },
  { name: 'NUL and control characters in text and attributes', html: doc('', '<h1>Acme\u0000 Tower\u0007</h1><img src="/m/nul\u0000.jpg" alt="a\u0000b"><img src="/m/ok.jpg" alt="x\u0001y">') },
  { name: 'astral characters and a lone surrogate', html: doc(ld({ '@type': 'Place', name: 'Tower 😀 𝔸', image: '/m/😀.jpg' }), '<h1>😀 Tower \uD83D</h1><img src="/m/𝔸.jpg" alt="𝔸 \uDE00">') },
  // Bounds, from both sides.
  { name: 'bound: 39 <img>', html: imgsN(39) }, { name: 'bound: 40 <img>', html: imgsN(40) }, { name: 'bound: 41 <img>', html: imgsN(41) }, { name: 'bound: 39 <img> of furniture, then two', html: furnitureFirst },
  { name: 'bound: 4,999 entities, the last an article', html: entitiesPage(4999, { '@type': 'BlogPosting', name: 'Last', image: '/m/last.jpg' }) },
  { name: 'bound: 5,000 entities, the last an article', html: entitiesPage(5000, { '@type': 'BlogPosting', name: 'Last', image: '/m/last.jpg' }) },
  { name: 'bound: 5,001 entities, the last an article', html: entitiesPage(5001, { '@type': 'BlogPosting', name: 'Last', image: '/m/last.jpg' }) },
  { name: 'bound: 5,001 entities, the last the subject with its picture', html: entitiesPage(5001, { '@type': 'Place', name: 'Acme Tower', image: '/m/acme-tower.jpg' }) },
  { name: 'bound: 5,001 entities, the last a listing type', html: entitiesPage(5001, { '@type': 'CollectionPage', name: 'All' }) },
  { name: 'bound: 5,000 blocks of one entity', html: entitiesBlocks(5000) }, { name: 'bound: 5,002 blocks of one entity', html: entitiesBlocks(5002) },
  { name: 'bound: an entity with one, two and three images', html: doc(ld([{ '@type': 'Place', name: 'One', image: ['/m/1.jpg'] }, { '@type': 'Place', name: 'Two', image: ['/m/2a.jpg', '/m/2b.jpg'] }, { '@type': 'Place', name: 'Three', image: ['/m/3a.jpg', '/m/3b.jpg', '/m/3c.jpg'] }, { '@type': 'Place', name: 'Two refused first', image: ['/assets/logo.png', '/m/x.svg', '/m/third-is-good.jpg'] }]), '') },
  { name: 'bound: 199 share images on other hosts, then one on the site', html: sharePage(199, '<meta property="og:image" content="/cards/own.jpg">') },
  { name: 'bound: 200 share images on other hosts, then one on the site', html: sharePage(200, '<meta property="og:image" content="/cards/own.jpg">') },
  { name: 'bound: 200 share images on other hosts, then one on the site as twitter:image', html: sharePage(200, '<meta name="twitter:image" content="/cards/own.jpg">') },
  { name: 'bound: 200 own share images', html: shareOwn(200) }, { name: 'bound: 201 own share images', html: shareOwn(201) }, { name: 'bound: 260 own share images', html: shareOwn(260) },
  { name: 'bound: 300 share tags, 150 addresses each given twice', html: doc(rep(300, i => `<meta property="og:image" content="/cards/${i % 150}.jpg">`), '') },
  { name: 'bound: 250 share tags that are 150 addresses written two ways', html: doc(rep(250, i => `<meta property="og:image" content="${i % 2 ? O : ''}/cards/${Math.floor(i / 2) % 150}.jpg">`), '') },
  { name: 'bound: an address of 1,999, 2,000 and 2,001 characters as <img>, structured data and share image', html: doc([1999, 2000, 2001].map(n => `<meta property="og:image" content="${addressOf(n, '.png')}">`).join('') + ld([1999, 2000, 2001].map(n => ({ '@type': 'Place', name: 'N' + n, image: addressOf(n, '.webp') }))), [1999, 2000, 2001].map(n => `<img src="${addressOf(n)}" alt="n${n}">`).join('') + `<img src="  ${addressOf(2000, '.jpeg')}  " alt="padded"><img srcset="${addressOf(2001)} 1300w, /m/short.jpg 600w" alt="long candidate wins"><img src="/m/kept.jpg" srcset="${addressOf(2001)} 2x" alt="src beside a long candidate">`) },
  { name: 'large and ordinary: a 2.9 MB gallery page', html: chrome('<h1>Acme Tower</h1>' + rep(9000, i => `<figure class="tile"><a href="/g/${i}"><img loading="lazy" src="/g/${i}-400.jpg" srcset="/g/${i}-400.jpg 400w, /g/${i}-1600.jpg 1600w" alt="Acme Tower · photo ${i}" width="400" height="300"></a><figcaption>Photograph number ${i} of the tower, taken from the street on a clear day in the morning.</figcaption></figure>`), '<meta property="og:image" content="/g/0-1600.jpg">' + ld({ '@type': 'Place', name: 'Acme Tower', image: '/g/hero.jpg' })) },
  { name: 'large and ordinary: a 2.9 MB price table', html: chrome('<h1>Price list</h1><table>' + rep(13000, i => `<tr><td>${i}</td><td>Item number ${i}</td><td>SKU-${i}</td><td>${i}.00</td><td>${i * 2}.00</td><td>in stock</td><td><a href="/item/${i}">view</a></td></tr>`) + '</table><img src="/m/after-table.jpg" alt="Acme Tower" width="1200">') },
];

// ---------------------------------------------------------------------------------------------------------------------
// The owner's action: an address, a site.
const PAGE = `${O}/places/acme-tower`;
const pic = (w = 1200, h = 630, type = 'image/png') => ({ picture: [w, h, type] });
const HOME_DEFAULT = doc('<meta property="og:image" content="/assets/default-card.png">', '<h1>Acme</h1>');
export const ownerCases = [
  { name: 'a page: the subject’s picture by alt', subject: 'Acme Tower', address: PAGE, site: { [PAGE]: { html: property }, [`${O}/media/acme-tower/hero.jpg`]: pic(1600, 900, 'image/jpeg'), [`${O}/media/acme-tower/exterior.jpg`]: pic(1600, 900, 'image/jpeg'), [`${O}/`]: { html: HOME_DEFAULT } } },
  { name: 'a page: no subject, structured data first', address: '/places/acme-tower', site: { [PAGE]: { html: property }, [`${O}/media/acme-tower/hero.jpg`]: pic(1600, 900, 'image/webp'), [`${O}/`]: { html: HOME_DEFAULT } } },
  { name: 'a page: structured data missing, next candidate', address: 'acme.example/places/acme-tower', site: { [PAGE]: { html: property }, [`${O}/media/acme-tower/exterior.jpg`]: pic(800, 1200), [`${O}/`]: { html: HOME_DEFAULT } } },
  { name: 'a page: two candidates fail, the third is never tried', address: PAGE, subject: 'Acme Tower', site: { [PAGE]: { html: property }, [`${O}/media/acme-tower/lobby.jpg`]: pic(), [`${O}/`]: { html: HOME_DEFAULT } } },
  { name: 'a page: a picture too small', address: PAGE, site: { [PAGE]: { html: doc('', '<h1>x</h1><img src="/m/small.png" alt="Small">') }, [`${O}/m/small.png`]: pic(300, 200) } },
  { name: 'a page: only a share image, not the home page’s', address: PAGE, site: { [PAGE]: { html: doc('<meta property="og:image" content="/m/own-card.png">', '<h1>x</h1>') }, [`${O}/m/own-card.png`]: pic(), [`${O}/`]: { html: HOME_DEFAULT } } },
  { name: 'a page: only a share image, the home page’s too (query differs)', address: PAGE, site: { [PAGE]: { html: doc('<meta property="og:image" content="https://www.acme.example/assets/default-card.png?v=3">', '<h1>x</h1>') }, [`${O}/assets/default-card.png`]: pic(), [`${O}/`]: { html: HOME_DEFAULT } } },
  { name: 'a page: only a share image, the home page is not HTML', address: PAGE, site: { [PAGE]: { html: doc('<meta property="og:image" content="/m/own-card.png">', '<h1>x</h1>') }, [`${O}/m/own-card.png`]: pic(), [`${O}/`]: { text: 'hello' } } },
  { name: 'a page: only a share image, the home page is missing', address: PAGE, site: { [PAGE]: { html: doc('<meta property="og:image" content="/m/own-card.png">', '<h1>x</h1>') }, [`${O}/m/own-card.png`]: pic() } },
  { name: 'a page: pictures only on another host', address: PAGE, site: { [PAGE]: { html: doc('<meta property="og:image" content="https://cdn.other.example/c.jpg">', '<h1>x</h1><img src="https://images.other.example/a.jpg" alt="A">') } } },
  { name: 'a page: nothing usable', address: PAGE, site: { [PAGE]: { html: doc('', '<h1>Nothing</h1><p>No pictures here.</p><img src="/assets/logo.png" alt="logo">') } } },
  { name: 'a page: the product page', address: `${O}/products/trail-runner-2`, subject: 'Trail Runner 2', site: { [`${O}/products/trail-runner-2`]: { html: product }, [`${O}/cdn/p/tr2-1x1.jpg`]: pic(1200, 1200, 'image/jpeg'), [`${O}/`]: { html: HOME_DEFAULT } } },
  { name: 'a page: the odd page', address: `${O}/odd/page.html`, site: { [`${O}/odd/page.html`]: { html: odd }, [`${O}/odd/unquoted.jpg`]: pic(), [`${O}/odd/comment.jpg`]: pic(), [`${O}/`]: { html: HOME_DEFAULT } } },
  { name: 'a page behind a redirect to www', address: PAGE, site: { [PAGE]: { redirect: 'https://www.acme.example/places/acme-tower' }, ['https://www.acme.example/places/acme-tower']: { html: doc('', '<h1>Acme Tower</h1><img src="pic.jpg" alt="Acme Tower">') }, ['https://www.acme.example/places/pic.jpg']: pic() } },
  { name: 'a page behind a redirect off the site', address: PAGE, site: { [PAGE]: { redirect: 'https://other.example/x' } } },
  { name: 'a picture address', address: `${O}/m/direct.png`, site: { [`${O}/m/direct.png`]: pic(1600, 900) } },
  { name: 'a picture served as text/html', address: `${O}/m/mislabelled`, site: { [`${O}/m/mislabelled`]: { ...{}, type: 'text/html', picture: [1200, 630, 'image/png'] } } },
  { name: 'a text file', address: `${O}/robots.txt`, site: { [`${O}/robots.txt`]: { text: 'User-agent: *' } } },
  { name: 'an address that is missing', address: `${O}/gone`, site: {} },
  { name: 'an address on another site', address: 'https://other.example/x', site: {} },
  { name: 'an address that is not one', address: 'http://[bad', site: {} },
  { name: 'a page with 5,001 entities, the subject’s picture last', address: PAGE, subject: 'Acme Tower', site: { [PAGE]: { html: entitiesPage(5001, { '@type': 'Place', name: 'Acme Tower', image: '/m/acme-tower.jpg' }) }, [`${O}/m/acme-tower.jpg`]: pic(), [`${O}/m/e-0.jpg`]: pic(1300, 700) } },
  { name: 'a page with 200 share images elsewhere and its own after them', address: PAGE, site: { [PAGE]: { html: sharePage(200, '<meta property="og:image" content="/cards/own.jpg">') }, [`${O}/cards/own.jpg`]: pic(), [`${O}/`]: { html: HOME_DEFAULT } } },
  { name: 'a page with 199 share images elsewhere and its own after them', address: PAGE, site: { [PAGE]: { html: sharePage(199, '<meta property="og:image" content="/cards/own.jpg">') }, [`${O}/cards/own.jpg`]: pic(), [`${O}/`]: { html: HOME_DEFAULT } } },
  { name: 'a share image the home page carries as its 201st', address: PAGE, site: { [PAGE]: { html: doc('<meta property="og:image" content="/cards/200.jpg">', '<h1>x</h1>') }, [`${O}/cards/200.jpg`]: pic(), [`${O}/`]: { html: shareOwn(201) } } },
  { name: 'a share image the home page carries as its 200th', address: PAGE, site: { [PAGE]: { html: doc('<meta property="og:image" content="/cards/199.jpg">', '<h1>x</h1>') }, [`${O}/cards/199.jpg`]: pic(), [`${O}/`]: { html: shareOwn(201) } } },
];

// ---------------------------------------------------------------------------------------------------------------------
// The automatic search: crawl rows, robots.txt, sitemaps, candidate pages.
const TOWER = doc('<meta property="og:image" content="/assets/default-card.png">' + ld({ '@type': 'Place', name: 'Acme Tower', image: '/media/acme-tower/hero.jpg' }), '<h1>Acme Tower</h1><img src="/media/acme-tower/exterior.jpg" alt="Exterior of Acme Tower" width="1600">');
const base = { [PAGE]: { html: TOWER }, [`${O}/media/acme-tower/hero.jpg`]: pic(1600, 900, 'image/jpeg'), [`${O}/`]: { html: HOME_DEFAULT } };
const urlset = locs => `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1" xmlns:xhtml="http://www.w3.org/1999/xhtml">\n${locs.map(l => `  <url>\n    <loc>${l}</loc>\n    <lastmod>2026-01-01</lastmod>\n    <xhtml:link rel="alternate" hreflang="ar" href="${O}/ar/x"/>\n    <image:image><image:loc>${O}/media/in-sitemap.jpg</image:loc></image:image>\n  </url>`).join('\n')}\n</urlset>`;
const index = locs => `<?xml version="1.0" encoding="UTF-8"?><sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${locs.map(l => `<sitemap><loc>${l}</loc><lastmod>2026-01-01</lastmod></sitemap>`).join('')}</sitemapindex>`;
const many = (n, at, address = PAGE) => Array.from({ length: n }, (_, i) => (i === at ? address : `${O}/other/page-${i}`));
/** Nested <url><loc>: `depth` of them inside each other, each adding `piece`; the outermost text is piece × depth. */
const nestedGroup = (depth, piece) => '<url><loc>' + `${piece}<url><loc>`.repeat(depth - 1) + piece + '</loc></url>'.repeat(depth);
/** A sitemap whose nested loc elements come to `chars` characters of page addresses before the subject's page is listed. */
const nestedBefore = chars => { const per = 1999 * 2000 / 2; const groups = Math.floor(chars / per); let rest = chars - groups * per; const tail = []; while (rest > 0) { const n = Math.min(2000, rest); tail.push(`<url><loc>${'b'.repeat(n)}</loc></url>`); rest -= n; } return `<urlset>${nestedGroup(1999, 'a').repeat(groups)}${tail.join('')}<url><loc>${PAGE}</loc></url></urlset>`; };
export const autoCases = [
  { name: 'rows: the crawl knows the page by its h1', subject: 'Acme Tower', rows: [{ url: PAGE, title: 'Acme Tower — Acme', h1: 'Acme Tower' }, { url: `${O}/`, title: 'Acme', h1: 'Acme' }], site: base },
  { name: 'rows: the crawl knows the page by its title lead', subject: 'acme tower', rows: [{ url: PAGE, title: 'Acme Tower | Acme', h1: '' }], site: base },
  { name: 'rows: the page by its address only', subject: 'Acme Tower', rows: [{ url: `${O}/places/acme-tower`, title: 'Apartments', h1: 'Apartments' }, { url: `${O}/places/acme-tower-b`, title: 'B', h1: 'B' }], site: base },
  { name: 'rows: off-site and odd rows are ignored', subject: 'Acme Tower', rows: [{ url: 'https://other.example/places/acme-tower', title: 'Acme Tower', h1: 'Acme Tower' }, { url: 'nonsense', title: 'Acme Tower', h1: 'Acme Tower' }, { url: PAGE, title: null, h1: null }], site: base },
  { name: 'sitemap: a plain urlset with namespaces, images and alternates', subject: 'Acme Tower', site: { ...base, [`${O}/sitemap.xml`]: { xml: urlset([`${O}/`, `${O}/about`, PAGE, `${O}/places/acme-tower-b`, `${O}/blog/acme-tower`]) } } },
  { name: 'sitemap: declared in robots.txt, one on another host', subject: 'Acme Tower', site: { ...base, [`${O}/robots.txt`]: { text: `User-agent: *\nDisallow: /admin\nSitemap: https://other.example/sitemap.xml\nSitemap: ${O}/maps/pages.xml\nsitemap: /maps/relative.xml\n` }, [`${O}/maps/pages.xml`]: { xml: urlset([PAGE]) } } },
  { name: 'sitemap: robots.txt disallows the page', subject: 'Acme Tower', site: { ...base, [`${O}/robots.txt`]: { text: 'User-agent: *\nDisallow: /places/\n' }, [`${O}/sitemap.xml`]: { xml: urlset([PAGE]) } } },
  { name: 'sitemap: robots.txt disallows the picture', subject: 'Acme Tower', site: { ...base, [`${O}/robots.txt`]: { text: 'User-agent: *\nDisallow: /media/acme-tower/hero\n' }, [`${O}/media/acme-tower/exterior.jpg`]: pic(1600, 900), [`${O}/sitemap.xml`]: { xml: urlset([PAGE]) } } },
  { name: 'sitemap: an index, children by name skipped or followed', subject: 'Acme Tower', site: { ...base, [`${O}/sitemap.xml`]: { xml: index([`${O}/post-sitemap.xml`, `${O}/sitemap-images.xml`, `${O}/category-sitemap.xml`, 'https://other.example/s.xml', `${O}/page-sitemap.xml`, `${O}/places-sitemap.xml`, `${O}/fifth.xml`, `${O}/sixth.xml`]) }, [`${O}/post-sitemap.xml`]: { xml: urlset([PAGE]) }, [`${O}/page-sitemap.xml`]: { xml: urlset([`${O}/about`]) }, [`${O}/places-sitemap.xml`]: { xml: urlset([PAGE]) }, [`${O}/fifth.xml`]: { xml: urlset([`${O}/places/acme-tower-annex`]) } } },
  { name: 'sitemap: an index whose first three children are missing', subject: 'Acme Tower', site: { ...base, [`${O}/sitemap.xml`]: { xml: index([`${O}/a.xml`, `${O}/b.xml`, `${O}/c.xml`, `${O}/d.xml`]) }, [`${O}/d.xml`]: { xml: urlset([PAGE]) } } },
  { name: 'sitemap: both kinds of entry in one file', subject: 'Acme Tower', site: { ...base, [`${O}/sitemap.xml`]: { xml: `<root><sitemap><loc>${O}/more.xml</loc></sitemap><url><loc>${O}/about</loc></url></root>` }, [`${O}/more.xml`]: { xml: urlset([PAGE]) } } },
  { name: 'sitemap: locs written oddly', subject: 'Acme Tower', site: { ...base, [`${O}/sitemap.xml`]: { xml: `<urlset><url><loc>\n   ${O}/about\n  </loc></url><url><loc><![CDATA[${O}/places/acme-tower?utm=1&x=2]]></loc></url><url><loc>/places/acme-tower-relative</loc></url><url><loc>${O}/places/acme-tower?a=1&amp;b=2</loc></url><url><loc>http://www.acme.example/places/Acme-Tower</loc></url><url><loc></loc></url><url><loc>   </loc></url><url><LOC>${O}/places/acme-tower-upper-tag</LOC></url><URL><loc>${O}/places/acme-tower-upper-url</loc></URL><url><loc>${O}/places/acme-tower<!-- comment -->-commented</loc></url><url><loc>${O}/places/acme-tower-%E2%9C%93</loc></url><url><loc>${O}/places/برج</loc></url><url><x:loc xmlns:x="x">${O}/places/acme-tower-prefixed</x:loc></url><url><loc>https://acme.example:8443/places/acme-tower-port</loc></url><url><loc>${O}/places/acme-tower-html-entity&nbsp;&eacute;</loc></url><url><loc>${'x'.repeat(2001)}</loc></url><url><loc>${O}/${'y'.repeat(2000 - O.length - 1)}</loc></url></urlset>` } } },
  { name: 'sitemap: nested url and loc elements', subject: 'Acme Tower', site: { ...base, [`${O}/sitemap.xml`]: { xml: `<urlset><url><loc>${O}/places/<url><loc>acme-tower</loc></url></loc></url><url><loc>${O}/about<b>bold</b></loc><loc>${O}/second-loc</loc></url></urlset>` } } },
  { name: 'sitemap: a BOM, a doctype, a stylesheet instruction', subject: 'Acme Tower', site: { ...base, [`${O}/sitemap.xml`]: { xml: `﻿<?xml version="1.0"?><?xml-stylesheet type="text/xsl" href="/s.xsl"?><!DOCTYPE urlset [<!ENTITY site "${O}">]><urlset><url><loc>&site;/places/acme-tower</loc></url><url><loc>${PAGE}</loc></url></urlset>` } } },
  { name: 'sitemap: an RSS feed in its place', subject: 'Acme Tower', site: { ...base, [`${O}/sitemap.xml`]: { xml: `<rss><channel><item><link>${PAGE}</link></item></channel></rss>` } } },
  { name: 'sitemap: an HTML page in its place', subject: 'Acme Tower', site: { ...base, [`${O}/sitemap.xml`]: { html: doc('', `<url><loc>${PAGE}</loc></url><a href="${PAGE}">Acme Tower</a>`) } } },
  { name: 'sitemap: cut off in the middle of a tag', subject: 'Acme Tower', site: { ...base, [`${O}/sitemap.xml`]: { xml: urlset([PAGE, `${O}/about`]).slice(0, 330) } } },
  { name: 'sitemap: empty', subject: 'Acme Tower', site: { ...base, [`${O}/sitemap.xml`]: { xml: '' } } },
  { name: 'sitemap: missing, and nothing else known', subject: 'Acme Tower', site: base },
  { name: 'sitemap: the page is the 20,000th address', subject: 'Acme Tower', site: { ...base, [`${O}/sitemap.xml`]: { xml: `<urlset>${many(20_050, 19_999).map(l => `<url><loc>${l}</loc></url>`).join('')}</urlset>` } } },
  { name: 'sitemap: the page is the 20,001st address', subject: 'Acme Tower', site: { ...base, [`${O}/sitemap.xml`]: { xml: `<urlset>${many(20_050, 20_000).map(l => `<url><loc>${l}</loc></url>`).join('')}</urlset>` } } },
  { name: 'sitemap: the page is the last of 60,000 addresses on another host', subject: 'Acme Tower', site: { ...base, [`${O}/sitemap.xml`]: { xml: `<urlset>${Array.from({ length: 60_000 }, (_, i) => `<url><loc>https://other.example/p${i}</loc></url>`).join('')}<url><loc>${PAGE}</loc></url></urlset>` } } },
  { name: 'sitemap: a full 3 MB of 120-character addresses, the page last', subject: 'Acme Tower', site: { ...base, [`${O}/sitemap.xml`]: { xml: (() => { const one = i => `<url><loc>https://other.example/${String(i).padStart(120 - 22, 'p')}</loc></url>`; const tail = `<url><loc>${PAGE}</loc></url></urlset>`; const n = Math.floor((3 * 1024 * 1024 - 8 - tail.length) / one(0).length); return '<urlset>' + Array.from({ length: n }, (_, i) => one(i)).join('') + tail; })() } } },
  { name: 'bound: nested locs come to 3,145,728 characters less the page’s own, then the page', subject: 'Acme Tower', site: { ...base, [`${O}/sitemap.xml`]: { xml: nestedBefore(3 * 1024 * 1024 - PAGE.length) } } },
  { name: 'bound: nested locs come to one character more, then the page', subject: 'Acme Tower', site: { ...base, [`${O}/sitemap.xml`]: { xml: nestedBefore(3 * 1024 * 1024 - PAGE.length + 1) } } },
  { name: 'bound: nested locs come to 2,000,000 characters, then the page', subject: 'Acme Tower', site: { ...base, [`${O}/sitemap.xml`]: { xml: nestedBefore(2_000_000) } } },
  { name: 'candidate: an article by its type', subject: 'Acme Tower', rows: [{ url: PAGE, title: 'Acme Tower', h1: 'Acme Tower' }], site: { ...base, [PAGE]: { html: yoastArticle.replace('Five things to know about Acme Tower', 'Acme Tower') } } },
  { name: 'candidate: the h1 names another place', subject: 'Acme Tower', rows: [{ url: PAGE, title: 'Acme Tower', h1: 'Acme Tower' }], site: { ...base, [PAGE]: { html: TOWER.replace('<h1>Acme Tower</h1>', '<h1>Acme Tower B</h1>') } } },
  { name: 'candidate: no h1, named by structured data', subject: 'Acme Tower', rows: [{ url: PAGE, title: 'Acme Tower', h1: 'Acme Tower' }], site: { ...base, [PAGE]: { html: TOWER.replace('<h1>Acme Tower</h1>', '') } } },
  { name: 'candidate: tied picture is also the share image, home page does not carry it', subject: 'Acme Tower', rows: [{ url: PAGE, title: 'Acme Tower', h1: 'Acme Tower' }], site: { ...base, [PAGE]: { html: TOWER.replace('/assets/default-card.png', '/media/acme-tower/hero.jpg') } } },
  { name: 'candidate: tied picture is also the share image, home page carries it', subject: 'Acme Tower', rows: [{ url: PAGE, title: 'Acme Tower', h1: 'Acme Tower' }], site: { ...base, [PAGE]: { html: TOWER.replace('/assets/default-card.png', '/media/acme-tower/hero.jpg') }, [`${O}/`]: { html: doc('<meta name="twitter:image" content="http://www.acme.example/media/acme-tower/hero.jpg?v=2">', '') } } },
  { name: 'candidate: tied picture is also the share image, home page missing', subject: 'Acme Tower', rows: [{ url: PAGE, title: 'Acme Tower', h1: 'Acme Tower' }], site: { [PAGE]: { html: TOWER.replace('/assets/default-card.png', '/media/acme-tower/hero.jpg') }, [`${O}/media/acme-tower/hero.jpg`]: pic() } },
  { name: 'candidate: the property page', subject: 'Acme Tower', rows: [{ url: PAGE, title: 'Acme Tower', h1: 'Acme Tower' }], site: { ...base, [PAGE]: { html: property }, [`${O}/media/acme-tower/exterior.jpg`]: pic(1600, 900) } },
  { name: 'candidate: the Arabic page', subject: 'برج أكمي', rows: [{ url: `${O}/ar/برج-أكمي`, title: 'برج أكمي', h1: 'برج أكمي' }], site: { [new URL(`${O}/ar/برج-أكمي`).href]: { html: arabic }, [new URL(`${O}/media/برج-أكمي/رئيسية.jpg`).href]: pic() } },
  { name: 'candidate: 5,001 entities, the subject’s last, no h1', subject: 'Acme Tower', rows: [{ url: PAGE, title: 'Acme Tower', h1: 'Acme Tower' }], site: { [PAGE]: { html: entitiesPage(5001, { '@type': 'Place', name: 'Acme Tower', image: '/m/acme-tower.jpg' }) }, [`${O}/m/acme-tower.jpg`]: pic() } },
  { name: 'candidate: 5,001 entities, the last makes it an article', subject: 'Acme Tower', rows: [{ url: PAGE, title: 'Acme Tower', h1: 'Acme Tower' }], site: { [PAGE]: { html: entitiesPage(5001, { '@type': 'Article', name: 'x' }).replace('</body>', '<h1>Acme Tower</h1><img src="/m/tied.jpg" alt="Acme Tower" width="1200"></body>') }, [`${O}/m/tied.jpg`]: pic() } },
  { name: 'subject too short', subject: 'Ac', site: base },
];

// ---------------------------------------------------------------------------------------------------------------------
// A pack's source.
const para = 'Radar reads the page a pack is written from and keeps its title, its description and the first few thousand characters of its text. ';
const post = chrome(`<article><header><h1>How to choose a tower</h1><p class="byline">By Sam</p></header><p>${para}</p><h2>First, the view</h2><p>${para}${para}</p><ul><li>One</li><li>Two has <b>bold</b> text</li><li>x</li></ul><blockquote>“A quote,” someone said.</blockquote><h3>Then the price</h3><p>${para}</p><form><p>Subscribe to our newsletter</p></form><aside><p>Related: nothing</p></aside><footer><p>Filed under towers</p></footer></article><p>Outside the article.</p>`,
  '<meta property="og:title" content="How to choose a tower | Acme"><meta name="description" content="  A guide\n to towers. "><meta property="og:description" content="OG description">');
export const socialPages = [
  { name: 'a blog post', html: post },
  { name: 'no og:title: the title element', html: post.replace(/<meta property="og:title"[^>]*>/, '') },
  { name: 'no title at all: the h1', html: doc('', '<h1>Only an h1</h1><p>' + para + '</p>').replace('<title>A title</title>', '') },
  { name: 'empty og:title falls through', html: doc('<meta property="og:title" content="">', '<h1>H</h1><p>' + para + '</p>') },
  { name: 'description only as og:description', html: doc('<meta property="og:description" content="From OG">', '<p>' + para + '</p>') },
  { name: 'main, no article', html: doc('', `<div><p>Before main, ignored.</p></div><main><h1>In main</h1><p>${para}</p></main><p>After main.</p>`) },
  { name: 'two articles: the first only', html: doc('', `<article><p>First article. ${para}</p></article><article><p>Second article.</p></article>`) },
  { name: 'an article inside the header is removed first', html: doc('', `<header><article><p>In the header.</p></article></header><main><p>${para}</p></main>`) },
  { name: 'body only, with scripts, styles, an iframe, svg, noscript', html: doc('', `<script>var p = "<p>not text</p>";</script><style>p{}</style><noscript><p>Enable JavaScript please</p></noscript><svg><text>svg text</text></svg><iframe src="/x"></iframe><nav><li>Nav item</li></nav><p>${para}</p><li>Loose item</li>`) },
  { name: 'nested lists and quotes repeat their text', html: doc('', `<ul><li>Outer item<ul><li>Inner item one</li><li>Inner item two</li></ul></li></ul><blockquote><p>Quoted paragraph</p></blockquote>`) },
  { name: 'short pieces are dropped', html: doc('', '<p>ab</p><p>abc</p><h2>x</h2><h2>xyz</h2><li>  a  </li>') },
  { name: 'more than 3,500 characters', html: doc('', rep(60, i => `<h2>Section ${i}</h2><p>${para}</p>`)) },
  { name: 'exactly at the cut', html: doc('', `<p>${'x'.repeat(3499)}</p><p>yz and more</p>`) },
  { name: 'entities, white space, other scripts', html: doc('<meta name="description" content="Caf&eacute; &amp; bar &#x1F600;">', '<h1>  Café\n\tMüller &amp; Söhne  </h1><p>برج أكمي في دبي — شقق للبيع والإيجار في الورسان.</p><p>アクメタワーは東京にある高層ビルです。</p><p>&lt;b&gt;not bold&lt;/b&gt; &nbsp; &copy; 2026</p>', 'ar') },
  { name: 'headings h4 to h6 and divs are not text', html: doc('', '<h4>Not taken</h4><h6>Nor this</h6><div>Nor a div</div><span>Nor a span</span><td>Nor a cell</td><p>Only this paragraph is taken as text.</p>') },
  { name: 'upper-case tags and unclosed elements', html: '<HTML><HEAD><TITLE>Upper</TITLE><META NAME="description" CONTENT="Upper description"></HEAD><BODY><H1>Heading<P>First paragraph<P>Second paragraph<UL><LI>Item one<LI>Item two</UL><BLOCKQUOTE>Quote</BODY></HTML>' },
  { name: 'meta tags in the body and twice', html: doc('<meta name="description" content="First"><meta name="description" content="Second">', '<meta property="og:title" content="In the body"><p>' + para + '</p>') },
  { name: 'empty document', html: '' }, { name: 'plain words', html: 'Just words. ' + para },
  { name: 'the product page', html: product }, { name: 'the property page', html: property }, { name: 'the odd page', html: odd }, { name: 'the Arabic page', html: arabic },
  { name: 'large and ordinary: a 1.9 MB post', html: chrome(`<article><h1>Long</h1>${rep(5200, i => `<h2>Part ${i}</h2><p>${para}${para}</p>`)}</article>`) },
];
const W = 'https://news.example/a-post';
export const urlCases = [
  { name: 'a page', url: W, web: { [W]: { body: post } } },
  { name: 'a page with no scheme typed', url: 'news.example/a-post', web: { [W]: { body: post } } },
  { name: 'a page behind two redirects', url: W, web: { [W]: { redirect: '/moved' }, ['https://news.example/moved']: { redirect: 'https://www.news.example/final?x=1' }, ['https://www.news.example/final?x=1']: { body: post } } },
  { name: 'five redirects', url: W, web: Object.fromEntries(Array.from({ length: 6 }, (_, i) => [i ? `https://news.example/r${i}` : W, { redirect: `/r${i + 1}` }])) },
  { name: 'not found', url: W, web: { [W]: { status: 404, body: post } } },
  { name: 'a server error', url: W, web: { [W]: { status: 503, body: post } } },
  { name: 'no answer', url: W, web: {} },
  { name: 'a PDF', url: W, web: { [W]: { type: 'application/pdf', body: '%PDF-1.4' } } },
  { name: 'JSON', url: W, web: { [W]: { type: 'application/json', body: '{"a":1}' } } },
  { name: 'text/plain, long enough', url: W, web: { [W]: { type: 'text/plain; charset=utf-8', body: `Plain   text\n\n${para}${para}` } } },
  { name: 'text/plain that looks like HTML', url: W, web: { [W]: { type: 'text/plain', body: post } } },
  { name: 'text/plain, too short', url: W, web: { [W]: { type: 'text/plain', body: 'short' } } },
  { name: 'application/xhtml+xml', url: W, web: { [W]: { type: 'application/xhtml+xml', body: post } } },
  { name: 'HTML with no title and little text', url: W, web: { [W]: { body: '<html><body><p>Too little.</p></body></html>' } } },
  { name: 'HTML with no title and enough text', url: W, web: { [W]: { body: `<html><body><p>${para}</p></body></html>` } } },
  { name: 'HTML with a title and no text', url: W, web: { [W]: { body: '<html><head><title>Only a title</title></head><body></body></html>' } } },
  { name: 'empty body', url: W, web: { [W]: { body: '' } } },
  { name: 'a page of 1.9 MB', url: W, web: { [W]: { body: chrome(`<article><h1>Long</h1>${rep(5200, i => `<h2>Part ${i}</h2><p>${para}${para}</p>`)}</article>`) } } },
  { name: 'a page over 2,000,000 bytes', url: W, web: { [W]: { body: chrome(`<article><h1>Too long</h1>${rep(5800, i => `<h2>Part ${i}</h2><p>${para}${para}</p>`)}</article>`) } } },
  { name: 'not an address', url: 'http://[bad', web: {} },
  { name: 'an internal address', url: 'http://127.0.0.1/x', web: {} },
  { name: 'another scheme', url: 'ftp://news.example/x', web: {} },
];

// ---------------------------------------------------------------------------------------------------------------------
// Link verification. Target: https://partner.example/p7 unless the case says otherwise.
const T = 'https://partner.example/p7';
const linkPage = body => ({ type: 'text/html; charset=utf-8', body: doc('', body) });
const a = (href, rel, text = 'Partner') => `<a href="${href}"${rel === undefined ? '' : ` rel="${rel}"`}>${text}</a>`;
export const linkCases = [
  ...[undefined, '', 'nofollow', 'sponsored', 'ugc', 'nofollow sponsored', 'NOFOLLOW', ' Sponsored\n', 'noopener noreferrer', 'nofollowed', 'unsponsored', 'external nofollow noopener'].map(rel => ({ name: `rel ${JSON.stringify(rel ?? null)}`, page: linkPage(a(T, rel)) })),
  ...[T, 'http://partner.example/p7', 'https://www.partner.example/p7', 'https://partner.example/p7/', 'https://partner.example/p7?utm_source=x', 'https://partner.example/p7#section', 'https://partner.example/p7/?a=1#b', 'HTTPS://PARTNER.EXAMPLE/P7', 'https://Partner.Example/p7', '//partner.example/p7', 'partner.example/p7', '/p7', 'p7',
    'https://partner.example/p7/more', 'https://partner.example/p70', 'https://partner.example/p', 'https://sub.partner.example/p7', 'https://partner.example:443/p7', 'https://partner.example:8443/p7', 'https://user@partner.example/p7', 'https://partner.example//p7', 'https://partner.example/./p7', 'https://partner.example/x/../p7', 'https://partner.example/%70%37', 'https://partner.example/p7%20', ' https://partner.example/p7 ', 'https://partner.example/p7\n', 'https://partner.example/p&#55;', 'https://partner.example/p7&amp;x', 'https://partner.example/p7;x', 'https://wwww.partner.example/p7', 'https://www.www.partner.example/p7', 'javascript:location="https://partner.example/p7"', 'mailto:p7@partner.example', '', '#', 'http://[bad', 'https://partner.example\\p7', 'https://pärtner.example/p7', 'https://xn--prtner-bua.example/p7']
    .map(href => ({ name: `href ${JSON.stringify(href)}`, page: linkPage(a(href)), rels: ['', 'nofollow'] })),
  { name: 'relative href on the partner’s own page', from: 'https://partner.example/blog/post', to: 'https://partner.example/p7', page: linkPage(a('/p7') + a('../p7', 'nofollow')), rels: ['', 'sponsored'] },
  { name: 'relative href resolved against the address the page answered from', from: 'https://host.example/post', to: 'https://partner.example/p7', page: { ...linkPage(a('/p7', 'sponsored', 'After a redirect')), url: 'https://partner.example/landing' } },
  { name: 'a base element is not used', page: linkPage('<base href="https://partner.example/">' + a('p7')) },
  { name: 'from without a scheme, to with www and a slash', from: 'host.example/post', to: 'www.Partner.example/p7/', page: linkPage(a(T, 'nofollow')) },
  { name: 'to the site’s root', to: 'https://partner.example', page: linkPage(a('https://partner.example/', 'sponsored', 'Root') + a('https://partner.example', undefined, 'Bare')) },
  { name: 'to with a query string', to: 'https://partner.example/p7?id=5', page: linkPage(a('https://partner.example/p7?id=6')) },
  { name: 'several links: the first with the right rel wins', page: linkPage(a(T, undefined, 'Plain first') + a(T, 'nofollow', 'Nofollow second') + a(T, 'sponsored', 'Sponsored third') + a(T, 'sponsored nofollow', 'Both fourth')) },
  { name: 'several links: none right, the first is kept', page: linkPage(a(T, undefined, 'Plain first') + a(T, 'ugc', 'UGC second')) },
  { name: 'anchor text: markup, an image, white space, entities', page: linkPage(`<a href="${T}" rel="nofollow">\n  <span>Read</span> <b>more</b> <img src="/i.png" alt="alt is not text"> &amp; &lt;more&gt;\t</a>`) },
  { name: 'anchor text: longer than 200 characters', page: linkPage(a(T, 'sponsored', 'word '.repeat(100))) },
  { name: 'anchor text: none', page: linkPage(`<a href="${T}"></a><a href="${T}"><img src="/i.png"></a>`) },
  { name: 'anchor text: other scripts and astral characters at the cut', page: linkPage(a(T, '', '😀'.repeat(120)) + a(T, 'nofollow', 'برج أكمي アクメタワー')) },
  { name: 'links that are not <a href>', page: linkPage(`<area href="${T}"><link rel="canonical" href="${T}"><a name="${T}">named</a><a data-href="${T}">data</a><form action="${T}"></form><svg><a xlink:href="${T}">svg</a></svg><p>${T}</p>`) },
  { name: 'a link inside svg with href', page: linkPage(`<svg><a href="${T}" rel="nofollow"><text>In svg</text></a></svg>`) },
  { name: 'links in a comment, a script, a template, a noscript, a textarea', page: linkPage(`<!-- ${a(T)} --><script>document.write('${a(T)}')</script><template>${a(T, 'sponsored', 'In a template')}</template><noscript>${a(T, 'nofollow', 'In noscript')}</noscript><textarea>${a(T)}</textarea>`) },
  { name: 'upper-case markup, unquoted attributes', page: { type: 'text/html', body: `<HTML><BODY><A HREF=${T} REL=NoFollow>Upper</A></BODY></HTML>` } },
  { name: 'an anchor nested in an anchor', page: linkPage(`<a href="https://other.example/"><a href="${T}" rel="sponsored">Inner</a> tail</a>`) },
  { name: 'the realistic post with the link in its text', page: { type: 'text/html', body: post.replace('First, the view', `First, <a href="${T}?ref=acme" rel="sponsored noopener" target="_blank">the view from our partner</a>`) } },
  { name: 'large and ordinary: 2.9 M characters with the link in the middle', page: linkPage(rep(13000, i => `<tr><td>${i}</td><td>Item number ${i}</td><td>SKU-${i}</td><td>${i}.00</td><td>in stock</td><td><a href="/item/${i}">view</a></td></tr>`) + a(T, 'nofollow', 'Deep in the page') + rep(13000, i => `<p>Paragraph ${i} of an ordinary long page with <a href="https://partner.example/p${i}">a link</a>.</p>`)) },
  { name: 'the link past 3,000,000 characters', page: linkPage('<p>' + 'x'.repeat(3_000_100) + '</p>' + a(T)), rels: [''] },
  { name: 'status 404', page: { status: 404, body: a(T) }, rels: [''] }, { name: 'status 410', page: { status: 410, body: a(T) }, rels: [''] }, { name: 'status 500', page: { status: 500, body: a(T) }, rels: [''] }, { name: 'status 403', page: { status: 403, body: a(T) }, rels: [''] },
  { name: 'status 204', page: { status: 204 }, rels: [''] }, { name: 'no answer', page: { fail: true }, rels: [''] }, { name: 'a PDF', page: { type: 'application/pdf', body: '%PDF-1.4 ' + a(T) }, rels: [''] }, { name: 'empty page', page: { body: '' }, rels: [''] },
];
