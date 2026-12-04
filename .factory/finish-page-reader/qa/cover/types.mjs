// Recheck of fa16f9d9 (F3): an entity of several types is generic when any of them is, wherever in the list it stands.
// The walk over types was rewritten, and no test has an entity whose generic type is not its last. Run in both checkouts.
//   node --import tsx .factory/finish-page-reader/qa/cover/types.mjs > <out>.jsonl
import { SITE, O, serve, rows, html, picture, load } from './lib.mjs';
const PAGE = O + '/places/acme-tower', SUBJECT = 'Acme Tower';
const doc = entities => `<!doctype html><html><head><title>x</title>${entities.map(e => `<script type="application/ld+json">${JSON.stringify(e)}</script>`).join('')}</head><body></body></html>`;
const e = (types, name = SUBJECT, image = '/m/a.jpg') => ({ '@type': types, name, image });
const pages = {
  'one type, not generic: Place': [e('Place')],
  'one type, generic: Organization': [e('Organization')],
  'generic first: Organization, Place': [e(['Organization', 'Place'])],
  'generic last: Place, Organization': [e(['Place', 'Organization'])],
  'generic in the middle: Place, WebPage, TouristAttraction': [e(['Place', 'WebPage', 'TouristAttraction'])],
  'generic first of three: Person, Place, Product': [e(['Person', 'Place', 'Product'])],
  'three types, none generic': [e(['Place', 'LocalBusiness', 'TouristAttraction'])],
  'a generic entity, then the subject': [e(['Organization', 'Corporation'], 'Acme Ltd', '/m/logo-of-acme.jpg'), e('Place')],
  'an article type first among a place\'s types: Article, Place': [e(['Article', 'Place'])],
  'a listing type among them: Place, ItemList': [e(['Place', 'ItemList'])],
  'schema.org addresses as types: https://schema.org/Organization, http://schema.org/Place': [e(['https://schema.org/Organization', 'http://schema.org/Place'])],
};
const api = await load(); const png = await picture();
const warn = console.warn; console.warn = () => {};
for (const [name, entities] of Object.entries(pages)) {
  const body = doc(entities); const site = { [PAGE]: html(body), [O + '/']: html('<html><body><h1>Home</h1></body></html>'), [O + '/m/a.jpg']: png, [O + '/m/logo-of-acme.jpg']: png };
  const facts = await api.page.readPage(body, PAGE, SITE);
  rows.length = 0; rows.push({ url: PAGE, title: SUBJECT, h1: SUBJECT }); serve(site);
  let auto; try { const r = await api.findSubjectPicture({ bid: 'biz', domain: SITE, subject: { name: SUBJECT, kind: 'building' } }); auto = r.picture ? 'picture ' + r.picture.src.replace(O, '') : `no picture, searched ${r.searched}`; } catch (x) { auto = 'threw ' + x.message; }
  console.log(JSON.stringify({ page: name, entityNames: facts.entityNames, pictures: facts.pictures.map(p => `${p.from} ${p.url.replace(O, '')}${p.of ? ' of ' + p.of : ''}`), article: facts.article, listing: facts.listing, automatic: auto }));
}
console.warn = warn; process.exit(0);
