// Large flat pages at each caller's fetch cap: which of them the reader's 384 MB heap and five seconds still read.
// Each page carries what the caller looks for at its very end, so "read" means the whole page was looked through.
//   npx tsx .factory/cheerio-users-reader/qa/dense.mjs        (from the root of either checkout)
import { SITE, O, serve, html, picture, load, monitor, timed, outcome, log, said, watchMemory } from './lib.mjs';
const api = await load(); await picture();
const fill = (bytes, f, tail) => { const parts = []; let size = tail.length; for (let i = 0; ; i++) { const s = f(i); if (size + s.length > bytes) break; parts.push(s); size += s.length; } return '<!doctype html><html><head><title>Dense</title></head><body>' + parts.join('') + tail + '</body></html>'; };
const shapes = {
  'table of short cells <td>1</td>': i => (i % 8 ? '<td>1</td>' : '<tr><td>1</td>'),
  'paragraphs <p>x</p>': () => '<p>x</p>',
  'list items <li>item</li>': () => '<li>item</li>',
  'line breaks <br>': () => '<br>',
  'spans with a class <span class="a">text</span>': () => '<span class="a">text</span>',
  'links <a href="/p123">x</a>': i => `<a href="/p${i}">x</a>`,
  'product cards (ordinary, 600 bytes each)': i => `<div class="card" data-id="${i}"><a href="/products/item-${i}"><img src="/p/${i}.jpg" alt="Product ${i}" width="400" height="400" loading="lazy"></a><div class="info"><h3>Product ${i} with a longer name</h3><p class="desc">A short description of the product that runs to a line or two of text.</p><div class="price"><span class="was">$29.00</span><span class="now">$19.00</span></div><button type="button" class="add">Add to cart</button></div></div>`,
};
const PAGE = O + '/places/acme-tower';
for (const [name, f] of Object.entries(shapes)) {
  const cover = fill(3 * 1024 * 1024 - 200, f, '<img src="/m/tower.png" alt="Acme Tower" width="1200" height="630">');
  const link = fill(2_999_000, f, '<a href="https://partner.example/p7">Partner</a>');
  const social = fill(1_990_000, f, '');
  const elements = (cover.match(/<[a-z]/g) || []).length;
  for (const [caller, run] of [
    ['owner (3 MB)', async () => { serve({ [PAGE]: html(cover), [O + '/m/tower.png']: await picture() }); return api.pictureFromAddress({ domain: SITE, address: PAGE, subject: null }); }],
    ['link (3 M characters)', async () => { serve(() => html(link)); return api.checkLink('https://host.example/post', 'https://partner.example/p7', '', 'present'); }],
    ['social (2 MB)', async () => { serve(() => html(social)); return api.readUrl('https://news.example/a-post'); }],
  ]) {
    said.length = 0; const mem = watchMemory(); const mon = monitor(); const r = await timed(run); const late = mon.stop(); const peak = await mem.stop();
    log({ page: name, elementsIn3Mb: elements, caller, ms: r.ms, outcome: outcome(r).slice(0, 110), reader: said.filter(s => /timed_out|crashed|failed/.test(s)).map(s => s.replace(/.*(timed_out|crashed|failed).*/, '$1'))[0] || 'read', lateMs: late.lateMs, readerRssMb: peak.readerRssMb });
  }
}
process.exit(0);
