// One reader per process, one document at a time: what an ordinary read waits for when stalling documents are in
// front of it, as in the web process where requests of different people run side by side.
//   npx tsx .factory/cheerio-users-reader/qa/queue.mjs
import path from 'node:path';
import { ROOT, SITE, O, serve, html, picture, load, monitor, timed, outcome, sleep, log, said } from './lib.mjs';
const fixtures = await import(path.join(ROOT, 'src/server/services/analysis/stalling.fixtures.ts'));
const api = await load(); await picture();
const STALL = fixtures.stalling.nestedDivs();
const PAGE = O + '/places/acme-tower';
const ORDINARY = '<!doctype html><html><body><h1>Acme Tower</h1><img src="/m/tower.png" alt="Acme Tower" width="1200" height="630"></body></html>';
const site = { [PAGE]: html(ORDINARY), [O + '/m/tower.png']: await picture(), 'https://host.example/good': html('<a href="https://partner.example/p7">Partner</a>') };
serve(url => site[url.href] ?? (url.host.startsWith('stall') ? html(STALL) : undefined));
// warm
await api.checkLink('https://host.example/good', 'https://partner.example/p7', '', 'present');
for (const n of [0, 1, 3, 6]) {
  said.length = 0; const mon = monitor();
  const stalls = Array.from({ length: n }, (_, i) => timed(() => api.checkLink(`https://stall${i}.example/page`, 'https://partner.example/p7', '', 'present')));
  await sleep(100);
  const [cover, link] = await Promise.all([timed(() => api.pictureFromAddress({ domain: SITE, address: PAGE, subject: 'Acme Tower' })), timed(() => api.checkLink('https://host.example/good', 'https://partner.example/p7', '', 'present'))]);
  const s = await Promise.all(stalls);
  log({ stallingChecksInFront: n, ordinaryCoverAction: { ms: cover.ms, outcome: outcome(cover) }, ordinaryLinkCheck: { ms: link.ms, outcome: outcome(link) }, stallingChecks: s.map(x => x.ms), ...mon.stop() });
}
process.exit(0);
