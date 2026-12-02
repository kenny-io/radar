// QA round 2 (finish-page-reader): documents aimed at what real covers still do in the calling process with the
// reader's answer, at the reader's bounds and just past them. One case per process, as hostile.mjs.
//   node --import tsx .factory/finish-page-reader/qa/cover/attack.mjs --list
//   node --expose-gc --import tsx .factory/finish-page-reader/qa/cover/attack.mjs "<case name>"
// (run-attack.mjs runs them all, one after another, and records the load average with each row.)
import path from 'node:path';
import os from 'node:os';
import { ROOT, SITE, O, serve, rows, html, xml, picture, load, monitor, timed, watchMemory, said, outcome, sleep, readers, alive, asked } from './lib.mjs';

const rep = (n, f) => { const out = new Array(n); for (let i = 0; i < n; i++) out[i] = f(i); return out.join(''); };
const MB3 = 3 * 1024 * 1024;
const fill = (bytes, f, head = '', tail = '') => { const parts = []; let size = Buffer.byteLength(head) + Buffer.byteLength(tail); for (let i = 0; ; i++) { const s = f(i); const b = Buffer.byteLength(s); if (size + b > bytes) break; parts.push(s); size += b; } return head + parts.join('') + tail; };
const doc = (head, body) => `<!doctype html><html lang="en"><head><title>x</title>${head}</head><body>${body}</body></html>`;
const ld = value => `<script type="application/ld+json">${typeof value === 'string' ? value : JSON.stringify(value)}</script>`;
const FDFA = 'ﷺ'; // one character that NFKD writes as eighteen
const IDN = n => 'ü'.repeat(n);

const PAGE = O + '/places/acme-tower', SUBJECT = 'Acme Tower';
const H1 = '<h1>Acme Tower</h1>';
let api;
const callers = {
  owner: async (body, o = {}) => { serve({ [PAGE]: html(body), [O + '/']: html(o.home || doc('', '<h1>Home</h1>')), ...(o.site || {}) }); return api.pictureFromAddress({ domain: SITE, address: o.address || PAGE, subject: 'subject' in o ? o.subject : SUBJECT }); },
  auto: async (body, o = {}) => { rows.length = 0; rows.push({ url: o.address || PAGE, title: SUBJECT, h1: SUBJECT }); serve({ [PAGE]: html(body), [O + '/']: html(o.home || doc('', '<h1>Home</h1>')), ...(o.site || {}) }); return api.findSubjectPicture({ bid: 'biz', domain: SITE, subject: { name: o.subjectName || SUBJECT, kind: 'building' } }); },
  autoSitemap: async (body, o = {}) => { rows.length = 0; serve({ [O + '/sitemap.xml']: xml(body), ...(o.site || {}) }); return api.findSubjectPicture({ bid: 'biz', domain: SITE, subject: { name: SUBJECT, kind: 'building' } }); },
};

const cases = [];
const add = (name, caller, build, o) => cases.push({ name: `${caller} | ${name}`, caller, build, o });
const both = (name, build, o) => { add(name, 'owner', build, o); add(name, 'auto', build, o); };

// 1. Types are not bounded by the reader: every entity's @type strings come back, and pageFacts walks them before its first turn.
both('types: one entity whose @type is 700,000 one-letter strings (2.8 MB)', () => doc('', H1) + ld('{"@type":[' + fill(MB3 - 400, i => `${i ? ',' : ''}"a"`) + '],"name":"Acme Tower","image":"/m/a.jpg"}'));
both('types: 5,000 entities of 140 one-letter types each (2.9 MB)', () => doc('', H1) + ld('[' + rep(5000, i => `${i ? ',' : ''}{"@type":[${rep(140, k => `${k ? ',' : ''}"a"`)}],"name":"P${i}"}`) + ']'));
both('types: 5,000 entities of 140 distinct types each (3 MB)', () => (doc('', H1) + ld('[' + rep(5000, i => `${i ? ',' : ''}{"@type":[${rep(120, k => `${k ? ',' : ''}"${(i * 140 + k).toString(36)}"`)}],"name":"P${i}"}`) + ']')).slice(0, MB3 * 2));
both('types: one entity whose one @type is 2.9 MB long', () => doc('', H1) + ld('{"@type":"' + 'T'.repeat(MB3 - 400) + '","name":"Acme Tower","image":"/m/a.jpg"}'));
both('og:type of 2.9 MB', () => doc(`<meta property="og:type" content="${'Article '.repeat(360_000)}">`, H1 + '<img src="/m/a.jpg" alt="Acme Tower" width="1200" height="630">'));

// 2. Names, h1 and alt at their cut.
for (const n of [999, 1000]) both(`names: 100 entities whose names are ${n} × U+FDFA, no h1`, () => doc('', '') + ld(Array.from({ length: 100 }, (_, i) => ({ '@type': 'Place', name: FDFA.repeat(n), image: [`/m/a${i}.jpg`, `/m/b${i}.jpg`] }))));
both('names: 5,000 entities named 19 × U+FDFA and a number (100,000 characters of names), two own images each, no h1', () => doc('', '') + ld(Array.from({ length: 5000 }, (_, i) => ({ '@type': 'Place', name: FDFA.repeat(15) + String(i).padStart(4, '0'), image: [`/m/a${i}.jpg`, `/m/b${i}.jpg`] }))));
both('h1 of 999 × U+FDFA', () => doc('', `<h1>${FDFA.repeat(999)}</h1><img src="/m/a.jpg" alt="Acme Tower" width="1200" height="630">`));
both('alt: 40 <img> whose alts are 1,000 × U+FDFA', () => doc('', H1 + rep(40, i => `<img src="/m/a${i}.jpg" alt="${FDFA.repeat(1000)}" width="1200" height="630">`)));
both('alt: 40 <img> whose alts are 500 one-letter words', () => doc('', H1 + rep(40, i => `<img src="/m/a${i}.jpg" alt="${'a '.repeat(499)}b" width="1200" height="630">`)));

// 3. Addresses at their length, as many as the reader gives.
both('5,000 entities, two images each of 1,000 path segments (3 MB cut)', () => doc('', H1) + ld(Array.from({ length: 800 }, (_, i) => ({ '@type': 'Place', name: 'P' + i, image: [`/${'a-b_c.d/'.repeat(230)}a${i}.jpg`, `/${'%61/'.repeat(480)}b${i}.jpg`] }))));
{ // 200 share images on IDN hosts of 1,990 characters, on the page and on the home page: shareKey of each, in homeShare's map and in includes.
  const tags = rep(200, i => `<meta property="og:image" content="https://${IDN(1955)}${i}.acme.example/p.png">`);
  both('share: 200 share images on IDN hosts of 1,990 characters, the home page carries the same 200', () => doc(tags, H1 + `<img src="https://${IDN(1955)}0.acme.example/p.png" alt="Acme Tower" width="1200" height="630">`), { home: doc(tags, '<h1>Home</h1>') });
  const plain = rep(200, i => `<meta property="og:image" content="/m/${'s'.repeat(1980)}${i}.png">`);
  both('share: 200 share images of 1,990 characters on the site, the home page carries the same 200', () => doc(plain, H1 + `<img src="/m/${'s'.repeat(1980)}0.png" alt="Acme Tower" width="1200" height="630">`), { home: doc(plain, '<h1>Home</h1>') });
}

// 4. Sitemaps: what sitemapAddresses and the search do after the read.
const S = (name, build, o) => add(name, 'autoSitemap', build, o);
S('sitemap index naming the same own-site child 55,000 times (3 MB)', () => `<sitemapindex>${fill(MB3 - 200, () => `<sitemap><loc>${O}/sitemap.xml</loc></sitemap>`)}</sitemapindex>`);
S('sitemap index naming 4 children, each naming the same child 55,000 times', () => `<sitemapindex>${fill(MB3 - 200, () => `<sitemap><loc>${O}/s1.xml</loc></sitemap>`)}</sitemapindex>`, { site: { [O + '/s1.xml']: 'SITEMAP' } });
{ // The longest queue of addresses already read: three indexes (the search reads four sitemaps), each naming the next once and itself as often as fits.
  const index = (next, self) => `<sitemapindex>${next ? `<sitemap><loc>${next}</loc></sitemap>` : ''}${fill(MB3 - 200, () => `<sitemap><loc>${self}</loc></sitemap>`)}</sitemapindex>`;
  S('sitemap indexes /s, /a and /b, each naming itself 100,000 times (3 MB each) and the next one once', () => index('/a', '/s'), { site: { [O + '/robots.txt']: { type: 'text/plain', body: 'Sitemap: /s\n' }, [O + '/s']: 'SITEMAP', [O + '/a']: xml(index('/b', '/a')), [O + '/b']: xml(index('', '/b')) } });
}
S('sitemap index of 190,000 nested <sitemap><loc> (texts of up to 2,000 characters)', () => '<sitemapindex>' + fill(MB3 - 100, () => '<sitemap><loc>a'.repeat(1_999) + '</loc></sitemap>'.repeat(1_999)) + '</sitemapindex>');
S('robots.txt of 45,000 Sitemap lines (500 KB), relative', () => '<urlset></urlset>', { site: { [O + '/robots.txt']: { type: 'text/plain', body: fill(500 * 1024 - 10, i => `Sitemap:/s${i}\n`) } } });
S('robots.txt of 250 Sitemap lines on IDN hosts of 1,990 characters (500 KB)', () => '<urlset></urlset>', { site: { [O + '/robots.txt']: { type: 'text/plain', body: fill(500 * 1024 - 10, i => `Sitemap: https://${IDN(970)}${i}.acme.example/s.xml\n`) } } });
S('sitemap: 20,000 addresses that all begin with the subject and are all articles by their path', () => `<urlset>${rep(20_000, i => `<url><loc>/blog/acme-tower-${i}</loc></url>`)}</urlset>`);
S('sitemap: 1,500 addresses whose last segment is 1,970 × U+FDFA after the subject (3 MB)', () => `<urlset>${fill(MB3 - 200, i => `<url><loc>/acme-tower-${FDFA.repeat(640)}${i}</loc></url>`)}</urlset>`);

// 5. Recheck of fa16f9d9: the queue of sitemaps holds each address once and never more than the four that are read.
{
  const idx = entries => `<sitemapindex>${entries}</sitemapindex>`;
  const many = (bytes, f) => fill(bytes, i => `<sitemap><loc>${f(i)}</loc></sitemap>`);
  const four = () => idx(many(MB3 - 200, i => `/c${i % 4}.xml`));
  S('recheck: an index naming four different children 26,000 times each, each child the same index again', four, { site: { [O + '/c0.xml']: 'SITEMAP', [O + '/c1.xml']: 'SITEMAP', [O + '/c2.xml']: 'SITEMAP', [O + '/c3.xml']: 'SITEMAP' } });
  S('recheck: an index of 100,000 distinct children, each of which is the same index again', () => idx(many(MB3 - 200, i => `/d${i}`)), { site: { [O + '/d0']: 'SITEMAP', [O + '/d1']: 'SITEMAP', [O + '/d2']: 'SITEMAP' } });
  S('recheck: an index naming a sitemap on another host 60,000 times, then one of its own', () => idx(many(MB3 - 300, () => 'https://other.example/s.xml') + '<sitemap><loc>/own.xml</loc></sitemap>'), { site: { [O + '/own.xml']: xml(`<urlset><url><loc>/places/acme-tower</loc></url></urlset>`), [O + '/places/acme-tower']: html(doc('', H1 + '<img src="/m/a.jpg" alt="Acme Tower" width="1200" height="630">')) } });
  S('recheck: /sitemap.xml redirects to /r.xml, which names /sitemap.xml and /r.xml 50,000 times each', () => '', { site: { [O + '/sitemap.xml']: { redirect: O + '/r.xml' }, [O + '/r.xml']: xml(idx(many(MB3 - 200, i => (i % 2 ? '/r.xml' : '/sitemap.xml')))) } });
  S('recheck: robots.txt naming the same four sitemaps 9,000 times each (500 KB), each an index of the four 26,000 times', four, { site: { [O + '/robots.txt']: { type: 'text/plain', body: fill(500 * 1024 - 10, i => `Sitemap: /c${i % 4}.xml\n`) }, [O + '/c0.xml']: 'SITEMAP', [O + '/c1.xml']: 'SITEMAP', [O + '/c2.xml']: 'SITEMAP', [O + '/c3.xml']: 'SITEMAP' } });
  S('recheck: robots.txt naming 17,000 sitemaps on another host, then one on the site (500 KB)', () => `<urlset><url><loc>/places/acme-tower</loc></url></urlset>`, { site: { [O + '/robots.txt']: { type: 'text/plain', body: fill(500 * 1024 - 60, i => `Sitemap: https://o${i}.other.example/s.xml\n`) + `Sitemap: ${O}/own.xml\n` }, [O + '/own.xml']: 'SITEMAP', [O + '/places/acme-tower']: html(doc('', H1 + '<img src="/m/a.jpg" alt="Acme Tower" width="1200" height="630">')) } });
}

// A control for a crowded machine: the same harness and timer with no work at all, so that what the load alone does to the timer can be read beside a case.
callers.idle = async () => { await sleep(2000); return { picture: null, searched: true }; };
add('control: nothing but a two-second wait', 'idle', () => '');

// ---- Run one. ----
const arg = process.argv[2];
if (arg === '--list') { for (const c of cases) console.log(JSON.stringify({ name: c.name })); process.exit(0); }
const c = cases.find(x => x.name === arg);
if (!c) { console.error('no such case: ' + arg); process.exit(2); }
api = await load();
await picture();
let body = c.build();
const o = c.o || {};
if (o.site) for (const [k, v] of Object.entries(o.site)) { if (v === 'SITEMAP') o.site[k] = xml(body); }
const bytes = Buffer.byteLength(body), chars = body.length;
globalThis.gc?.();
const mem = watchMemory(); const mon = monitor(); const cpu0 = process.cpuUsage();
const r = await timed(() => callers[c.caller](body, o));
const cpu = process.cpuUsage(cpu0); // recheck: this process's processor time over the call, which a crowded machine does not stretch as it stretches the timer
await sleep(20);
const late = mon.stop(); const peak = await mem.stop();
const row = { case: c.name, root: path.basename(ROOT), load1: Math.round(os.loadavg()[0]), bytes, chars, ms: r.ms, cpuMs: Math.round((cpu.user + cpu.system) / 1000), ...late, outcome: outcome(r), reader: [...said], requests: asked.length, asked: asked.slice(0, 12).map(u => u.replace(O, '')), ...peak };
said.length = 0;
serve(() => html('<a href="https://partner.example/p7" rel="nofollow">Partner</a>'));
const after = await timed(() => api.checkLink('https://host.example/post', 'https://partner.example/p7', '', 'present'));
row.nextRead = after.value?.found === true ? `ok in ${after.ms} ms` : `NOT OK: ${outcome(after)}`;
row.readersStarted = readers().length;
console.log(JSON.stringify(row));
process.exit(0);
