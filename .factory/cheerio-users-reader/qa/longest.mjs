// The longest a call can take: documents that each use their whole five seconds, as many as each path will read.
//   npx tsx .factory/cheerio-users-reader/qa/longest.mjs
import path from 'node:path';
import { ROOT, SITE, O, serve, rows, html, xml, picture, load, monitor, timed, outcome, log, said } from './lib.mjs';
const { stalling } = await import(path.join(ROOT, 'src/server/services/analysis/stalling.fixtures.ts'));
const api = await load(); await picture();
const STALL = stalling.nestedDivs(), STALL_XML = '<urlset>' + '<url><loc>x'.repeat(100_000);
const PAGE = O + '/places/acme-tower', P2 = O + '/places/acme-tower-2';
const run = async (name, work) => { said.length = 0; const mon = monitor(); const r = await timed(work); log({ case: name, ms: r.ms, outcome: outcome(r), reader: [...said], ...mon.stop() }); };
// Automatic: four sitemaps that stall (robots.txt names them), nothing else known.
rows.length = 0; serve({ [O + '/robots.txt']: { type: 'text/plain', body: [1, 2, 3, 4].map(i => `Sitemap: ${O}/s${i}.xml`).join('\n') }, ...Object.fromEntries([1, 2, 3, 4].map(i => [`${O}/s${i}.xml`, xml(STALL_XML)])) });
await run('automatic: four sitemaps that stall', () => api.findSubjectPicture({ bid: 'biz', domain: SITE, subject: { name: 'Acme Tower', kind: 'building' } }));
// Automatic: two candidate pages that stall (the crawl knows both by name).
rows.length = 0; rows.push({ url: PAGE, title: 'Acme Tower', h1: 'Acme Tower' }, { url: P2, title: 'Acme Tower', h1: 'Acme Tower' }); serve({ [PAGE]: html(STALL), [P2]: html(STALL) });
await run('automatic: two candidate pages that stall', () => api.findSubjectPicture({ bid: 'biz', domain: SITE, subject: { name: 'Acme Tower', kind: 'building' } }));
// Automatic: a candidate that reads, whose tied picture is its share image, and a home page that stalls; then the second candidate stalls.
const TIED = '<html><head><meta property="og:image" content="/m/tower.png"></head><body><h1>Acme Tower</h1><img src="/m/tower.png" alt="Acme Tower" width="1200"></body></html>';
serve({ [PAGE]: html(TIED), [P2]: html(STALL), [O + '/']: html(STALL), [O + '/m/tower.png']: await picture() });
await run('automatic: home page stalls, then the second candidate stalls', () => api.findSubjectPicture({ bid: 'biz', domain: SITE, subject: { name: 'Acme Tower', kind: 'building' } }));
// Owner: the page reads and has only a share image; the home page stalls.
serve({ [PAGE]: html('<html><head><meta property="og:image" content="/m/own.png"></head><body><h1>x</h1></body></html>'), [O + '/']: html(STALL), [O + '/m/own.png']: await picture() });
await run('owner: the home page stalls', () => api.pictureFromAddress({ domain: SITE, address: PAGE, subject: null }));
// Owner: the page ends two readers by memory (173 KB of open fonts).
serve({ [PAGE]: html(stalling.openFonts(30_000)) });
await run('owner: the page ends two readers', () => api.pictureFromAddress({ domain: SITE, address: PAGE, subject: null }));
process.exit(0);
