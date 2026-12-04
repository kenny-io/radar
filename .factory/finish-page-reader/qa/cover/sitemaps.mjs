// Recheck of fa16f9d9 (F1): which sitemaps the automatic search asks for, and in what order, on sites of ordinary
// size whose sitemaps name each other in every way I could think of. Run in the branch and in a checkout of main and
// compare the two files line by line: the repeats are few here, so main does not spin and its order can be read.
//   node --import tsx .factory/finish-page-reader/qa/cover/sitemaps.mjs > <out>.jsonl      (from the root of each checkout)
// One line per site: every request in order (robots.txt, sitemaps, pages, pictures) and what the search gave.
import { SITE, O, serve, rows, html, xml, picture, load, asked } from './lib.mjs';

const idx = (...locs) => xml(`<?xml version="1.0"?><sitemapindex>${locs.map(l => `<sitemap><loc>${l}</loc></sitemap>`).join('')}</sitemapindex>`);
const set = (...locs) => xml(`<?xml version="1.0"?><urlset>${locs.map(l => `<url><loc>${l}</loc></url>`).join('')}</urlset>`);
const rep = (n, f) => Array.from({ length: n }, (_, i) => f(i));
const robots = (...lines) => ({ type: 'text/plain', body: lines.join('\n') + '\n' });
const PAGE = '/places/acme-tower';
const page = html('<!doctype html><html><head><title>x</title></head><body><h1>Acme Tower</h1><img src="/m/tower.png" alt="Acme Tower" width="1200" height="630"></body></html>');
const png = await picture();
const base = { [PAGE]: page, '/m/tower.png': png, '/': html('<html><body><h1>Home</h1></body></html>') };
const last = set(PAGE); // the sitemap that lists the subject's page: the search finds a picture only if it reads this one

const sites = {
  'one sitemap that lists the page': { '/sitemap.xml': last },
  'an index of five children, the page in the third': { '/sitemap.xml': idx('/a.xml', '/b.xml', '/c.xml', '/d.xml', '/e.xml'), '/a.xml': set('/x'), '/b.xml': set('/y'), '/c.xml': last, '/d.xml': set('/z'), '/e.xml': set('/w') },
  'an index of five children, the page in the fourth (never read: four sitemaps in all)': { '/sitemap.xml': idx('/a.xml', '/b.xml', '/c.xml', '/d.xml', '/e.xml'), '/a.xml': set('/x'), '/b.xml': set('/y'), '/c.xml': set('/z'), '/d.xml': last },
  'an index that names itself 50 times, then four children 50 times each': { '/sitemap.xml': idx(...rep(50, () => '/sitemap.xml'), ...rep(200, i => `/c${Math.floor(i / 50)}.xml`)), '/c0.xml': set('/x'), '/c1.xml': set('/y'), '/c2.xml': last, '/c3.xml': set('/z') },
  'an index that names four children in turn, 30 times round': { '/sitemap.xml': idx(...rep(120, i => `/c${i % 4}.xml`)), '/c0.xml': set('/x'), '/c1.xml': set('/y'), '/c2.xml': last, '/c3.xml': set('/z') },
  'children that name the index and each other': { '/sitemap.xml': idx('/a.xml', '/b.xml'), '/a.xml': idx('/sitemap.xml', '/b.xml', '/a.xml', '/c.xml'), '/b.xml': idx('/a.xml', '/d.xml'), '/c.xml': last, '/d.xml': set('/z') },
  'the same child written five ways (relative, absolute, upper case, with a fragment, with a dot segment), then two more': { '/sitemap.xml': idx('/a.xml', O + '/a.xml', 'HTTPS://ACME.EXAMPLE/a.xml', '/a.xml#top', '/./a.xml', '/b.xml', '/c.xml'), '/a.xml': set('/x'), '/b.xml': set('/y'), '/c.xml': last },
  'a child with a query string is another sitemap': { '/sitemap.xml': idx('/a.xml', '/a.xml?page=2', '/a.xml?page=3', '/a.xml?page=4'), '/a.xml': set('/x'), '/a.xml?page=2': set('/y'), '/a.xml?page=3': last },
  'children on another host, on a subdomain, over http, with a port, then one of its own': { '/sitemap.xml': idx('https://other.example/s.xml', 'https://cdn.acme.example/s.xml', 'http://acme.example/h.xml', 'https://acme.example:8443/p.xml', '/own.xml'), '/h.xml': set('/x'), '/own.xml': last },
  'children whose names say posts, tags or media are passed over': { '/sitemap.xml': idx('/post-sitemap.xml', '/blog.xml', '/a.xml', '/news/s.xml', '/image-sitemap.xml', '/b.xml', '/category.xml', '/c.xml'), '/a.xml': set('/x'), '/b.xml': set('/y'), '/c.xml': last },
  'a child that is not there, one that does not answer, one that is not XML, then the page': { '/sitemap.xml': idx('/gone.xml', '/down.xml', '/c.xml'), '/down.xml': { fail: true }, '/c.xml': last },
  'three children fail, a fourth is never asked': { '/sitemap.xml': idx('/gone1.xml', '/gone2.xml', '/gone3.xml', '/c.xml'), '/c.xml': last },
  '/sitemap.xml redirects to /real.xml, which names both and three more': { '/sitemap.xml': { redirect: O + '/real.xml' }, '/real.xml': idx('/sitemap.xml', '/real.xml', '/a.xml', '/b.xml', '/c.xml'), '/a.xml': set('/x'), '/b.xml': last, '/c.xml': set('/z') },
  'two sitemaps that redirect to each other': { '/sitemap.xml': { redirect: O + '/s2.xml' }, '/s2.xml': { redirect: O + '/sitemap.xml' } },
  'a child that redirects to another host': { '/sitemap.xml': idx('/away.xml', '/c.xml'), '/away.xml': { redirect: 'https://other.example/s.xml' }, '/c.xml': last },
  'a child that redirects to a sitemap also named': { '/sitemap.xml': idx('/old.xml', '/c.xml'), '/old.xml': { redirect: O + '/c.xml' }, '/c.xml': last },
  'robots.txt names six, some twice, some on other hosts, one relative': { '/robots.txt': robots('Sitemap: https://other.example/s.xml', `Sitemap: ${O}/s1.xml`, `Sitemap: ${O}/s1.xml`, 'Sitemap: /s2.xml', `Sitemap: ${O}/s3.xml`, 'Sitemap: https://elsewhere.example/t.xml', `Sitemap: ${O}/s2.xml`, `Sitemap: ${O}/s4.xml`, `Sitemap: ${O}/s5.xml`, `Sitemap: ${O}/s6.xml`), '/s1.xml': set('/x'), '/s2.xml': set('/y'), '/s3.xml': set('/z'), '/s4.xml': last, '/s5.xml': set('/w') },
  'robots.txt names five, the page in the fifth (never read)': { '/robots.txt': robots(...rep(5, i => `Sitemap: ${O}/s${i + 1}.xml`)), '/s1.xml': set('/x'), '/s2.xml': set('/y'), '/s3.xml': set('/z'), '/s4.xml': set('/w'), '/s5.xml': last },
  'robots.txt names two indexes of three children each': { '/robots.txt': robots(`Sitemap: ${O}/i1.xml`, `Sitemap: ${O}/i2.xml`), '/i1.xml': idx('/a.xml', '/b.xml', '/c.xml'), '/i2.xml': idx('/d.xml', '/e.xml', '/f.xml'), '/a.xml': set('/x'), '/b.xml': last, '/d.xml': set('/z') },
  'robots.txt names sitemaps whose names say posts and tags (what robots.txt names is not passed over)': { '/robots.txt': robots(`Sitemap: ${O}/post-sitemap.xml`, `Sitemap: ${O}/tag.xml`, `Sitemap: ${O}/a.xml`, `Sitemap: ${O}/b.xml`, `Sitemap: ${O}/c.xml`), '/post-sitemap.xml': set('/x'), '/tag.xml': set('/y'), '/a.xml': last, '/b.xml': set('/z') },
  'robots.txt names only sitemaps on other hosts: /sitemap.xml is asked': { '/robots.txt': robots('Sitemap: https://other.example/s.xml', 'Sitemap: https://elsewhere.example/t.xml'), '/sitemap.xml': last },
  'robots.txt forbids the page the sitemap lists': { '/robots.txt': robots('User-agent: *', 'Disallow: /places/', `Sitemap: ${O}/s1.xml`), '/s1.xml': last },
  'the first sitemap lists 20,000 pages: the second is not read': { '/sitemap.xml': xml(`<sitemapindex><sitemap><loc>/big.xml</loc></sitemap><sitemap><loc>/c.xml</loc></sitemap></sitemapindex>`), '/big.xml': set(...rep(20_000, i => `/p/${i}`)), '/c.xml': last },
  'one document that is an index and a list at once': { '/sitemap.xml': xml(`<root><sitemapindex><sitemap><loc>/a.xml</loc></sitemap></sitemapindex><urlset><url><loc>${PAGE}</loc></url></urlset></root>`), '/a.xml': set('/x') },
  'an index of 500 distinct children': { '/sitemap.xml': idx(...rep(500, i => `/n${i}.xml`)), '/n0.xml': set('/x'), '/n1.xml': set('/y'), '/n2.xml': last, '/n3.xml': set('/z') },
  'no sitemap at all': {},
};

const api = await load();
const warn = console.warn, error = console.error; console.warn = () => {}; console.error = () => {};
for (const [name, files] of Object.entries(sites)) {
  const site = { ...base, ...files };
  serve(url => (url.hostname === SITE ? site[url.pathname + url.search] ?? site[url.pathname] : url.hostname === 'cdn.acme.example' ? undefined : { fail: true }));
  rows.length = 0;
  let got; try { const r = await api.findSubjectPicture({ bid: 'biz', domain: SITE, subject: { name: 'Acme Tower', kind: 'building' } }); got = `${r.picture ? 'picture ' + r.picture.src.replace(O, '') : 'no picture'}, searched ${r.searched}`; } catch (e) { got = 'threw ' + e.message; }
  console.log(JSON.stringify({ site: name, asked: asked.map(u => u.replace(O, '')), gave: got }));
}
console.warn = warn; console.error = error;
process.exit(0);
