// How large the reader's answer is for the fullest documents of each new kind of read, and what receiving it costs
// this process.   npx tsx .factory/cheerio-users-reader/qa/answers.mjs
import { load, monitor, timed, log, watchMemory } from './lib.mjs';
const { reader } = await load();
const rep = (n, f) => { const out = new Array(n); for (let i = 0; i < n; i++) out[i] = f(i); return out.join(''); };
const C = '\u0001', MB3 = 3 * 1024 * 1024;
const cases = [
  ['cover: one alt of 1,300,000 control characters', () => reader.readCoverPage(`<img src="/a.jpg" alt="${C.repeat(1_300_000)}" width="1200">`)],
  ['cover: one alt of 1,330,000 control characters', () => reader.readCoverPage(`<img src="/a.jpg" alt="${C.repeat(1_330_000)}" width="1200">`)],
  ['cover: 3 MB of entities with two images each', () => reader.readCoverPage('<script type="application/ld+json">[' + rep(40_000, i => `${i ? ',' : ''}{"@type":"Place","name":"P${i}","image":["/m/a${i}.jpg","/m/b${i}.jpg"]}`) + ']</script>')],
  ['cover: 5,000 entities named 290 characters, two images of 150 characters (3 MB)', () => reader.readCoverPage('<script type="application/ld+json">' + JSON.stringify(Array.from({ length: 5000 }, (_, i) => ({ '@type': 'Place', name: 'N'.repeat(285) + i, image: ['/m/' + 'a'.repeat(145) + i, '/m/' + 'b'.repeat(145) + i] }))) + '</script>')],
  ['share: 200 addresses of 2,000 characters', () => reader.readShareAddresses(rep(200, i => `<meta property="og:image" content="/m/${'a'.repeat(1990)}${i}">`))],
  ['coverSitemap: 3 MB of the shortest addresses', () => reader.readCoverSitemap('<urlset>' + rep(125_000, i => `<url><loc>/${i.toString(36)}</loc></url>`) + '</urlset>')],
  ['coverSitemap: nested groups, both kinds full (3,145,728 characters each)', () => reader.readCoverSitemap('<x>' + ('<url><loc>a'.repeat(1999) + '</loc></url>'.repeat(1999)).repeat(2) + ('<sitemap><loc>a'.repeat(1999) + '</loc></sitemap>'.repeat(1999)).repeat(2) + '</x>')],
  ['coverSitemap: 650 addresses of 2,000 control characters', () => reader.readCoverSitemap('<urlset>' + rep(650, () => `<url><loc>${C.repeat(2000)}</loc></url>`) + '</urlset>')],
  ['social: an og:title of 1,300,000 control characters', () => reader.readSocialPage(`<meta property="og:title" content="${C.repeat(1_300_000)}"><p>x</p>`)],
  ['social: a title and a description of 990,000 characters each', () => reader.readSocialPage(`<title>${'t'.repeat(990_000)}</title><meta name="description" content="${'d'.repeat(990_000)}"><p>x</p>`)],
  ['link: 100,000 matching links', () => reader.readLink(rep(100_000, i => `<a href="https://partner.example/p7?${i}">P${i}</a>`), 'https://host.example/', 'partner.example/p7', '')],
];
for (const [name, run] of cases) {
  const mem = watchMemory(); const mon = monitor(); const r = await timed(run); const late = mon.stop(); const peak = await mem.stop();
  const json = r.error ? null : JSON.stringify(r.value);
  log({ read: name, ms: r.ms, answerBytes: json ? Buffer.byteLength(json) : null, answerMb: json ? Math.round(Buffer.byteLength(json) / 1048576 * 100) / 100 : null, error: r.error ? String(r.error.message) : null, ...late, ...peak, shape: r.value && !Array.isArray(r.value) && typeof r.value === 'object' ? Object.fromEntries(Object.entries(r.value).map(([k, v]) => [k, Array.isArray(v) ? v.length : typeof v === 'string' ? v.length + ' chars' : v])) : Array.isArray(r.value) ? r.value.length : r.value });
}
process.exit(0);
