// QA round 2: what the two paths decide on pages whose h1, entity names and alt texts sit at the reader's cut
// (1,000 characters; 100,000 of names for a page). Run in the branch and in a checkout of main, then compare:
//   node --import tsx .factory/finish-page-reader/qa/cover/decide.mjs > <out>.jsonl      (from the root of each checkout)
// One line per page: what findSubjectPicture gave for the subject "Acme Tower" and what pictureFromAddress gave.
import path from 'node:path';
import { ROOT, SITE, O, serve, rows, html, picture, load } from './lib.mjs';

const doc = (head, body) => `<!doctype html><html lang="en"><head><title>x</title>${head}</head><body>${body}</body></html>`;
const ld = value => `<script type="application/ld+json">${JSON.stringify(value)}</script>`;
const PAGE = O + '/places/acme-tower', SUBJECT = 'Acme Tower';
const IMG = (alt, src = '/m/a.jpg') => `<img src="${src}" alt="${alt}" width="1200" height="630">`;
/** `start`, then dots (no words) up to `length` characters in all, then `end`. */
const padded = (start, length, end = '') => start + ' ' + '·'.repeat(length - start.length - 1) + end;
/** `start`, then `word` again and again, then "of" and "a" (generic picture words) so that it is exactly `length` characters. */
const words = (start, length, word = 'photo') => { let s = start; while (length - s.length >= word.length + 4) s += ' ' + word; let r = length - s.length; if (r % 2) { s += ' of'; r -= 3; } while (r > 0) { s += ' a'; r -= 2; } if (s.length !== length) throw new Error('length is off'); return s; };

const pages = {
  // h1
  'h1: the subject, then dots to 999 characters': doc('', `<h1>${padded(SUBJECT, 999)}</h1>${IMG(SUBJECT)}`),
  'h1: the subject, then dots to 1,000 characters': doc('', `<h1>${padded(SUBJECT, 1000)}</h1>${IMG(SUBJECT)}`),
  'h1: the subject, then dots to 1,001 characters': doc('', `<h1>${padded(SUBJECT, 1001)}</h1>${IMG(SUBJECT)}`),
  'h1: the subject, dots to 1,000 characters, then "Annex" (another place)': doc('', `<h1>${padded(SUBJECT, 1000, ' Annex')}</h1>${IMG(SUBJECT)}`),
  'h1: the subject, dots to 995 characters, then "Annex" across the cut': doc('', `<h1>${padded(SUBJECT, 995, ' Annex')}</h1>${IMG(SUBJECT)}`),
  'h1: the subject, 990 spaces and line ends, then "Annex" (white space is not counted)': doc('', `<h1>${SUBJECT}${' \n'.repeat(495)}Annex</h1>${IMG(SUBJECT)}`),
  'h1: an empty h1, then the subject': doc('', `<h1> </h1><h1>${SUBJECT}</h1>${IMG(SUBJECT)}`),
  'h1: another place in 1,200 characters, and an entity named the subject (the h1 decides)': doc(ld({ '@type': 'Place', name: SUBJECT, image: '/m/a.jpg' }), `<h1>${padded('Acme Tower Annex', 1200)}</h1>`),
  // entity names, no h1
  'name: the subject, then dots to 999 characters': doc(ld({ '@type': 'Place', name: padded(SUBJECT, 999), image: '/m/a.jpg' }), ''),
  'name: the subject, then dots to 1,000 characters': doc(ld({ '@type': 'Place', name: padded(SUBJECT, 1000), image: '/m/a.jpg' }), ''),
  'name: the subject, dots to 1,000 characters, then "Annex"': doc(ld({ '@type': 'Place', name: padded(SUBJECT, 1000, ' Annex'), image: '/m/a.jpg' }), ''),
  'names: 100 names of 1,000 characters, then an entity named the subject (past the 100,000)': doc(ld([...Array.from({ length: 100 }, (_, i) => ({ '@type': 'Place', name: padded('Place ' + i, 1000) })), { '@type': 'Place', name: SUBJECT, image: '/m/a.jpg' }]), ''),
  'names: 99 names of 1,000 characters and one of 990, then an entity named the subject (exactly 100,000 with it)': doc(ld([...Array.from({ length: 99 }, (_, i) => ({ '@type': 'Place', name: padded('Place ' + i, 1000) })), { '@type': 'Place', name: padded('Place x', 990) }, { '@type': 'Place', name: SUBJECT, image: '/m/a.jpg' }]), ''),
  'names: the same picture under a name of 1,200 characters first, then under the subject': doc(ld([{ '@type': 'Place', name: padded('Acme Tower Annex', 1200), image: '/m/a.jpg' }, { '@type': 'Place', name: SUBJECT, image: '/m/a.jpg' }]), `<h1>${SUBJECT}</h1>`),
  'names: the same picture under an entity past the 100,000 first (no name), then under the subject (no name either)': doc(ld([...Array.from({ length: 100 }, (_, i) => ({ '@type': 'Place', name: padded('Place ' + i, 1000) })), { '@type': 'Place', name: 'Acme Tower Annex', image: '/m/a.jpg' }, { '@type': 'Place', name: SUBJECT, image: '/m/a.jpg' }]), `<h1>${SUBJECT}</h1>`),
  // alt
  'alt: the subject and "photo" to exactly 1,000 characters': doc('', `<h1>${SUBJECT}</h1>${IMG(words(SUBJECT, 1000))}`),
  'alt: the subject and "photo" to 1,001 characters': doc('', `<h1>${SUBJECT}</h1>${IMG(words(SUBJECT, 1001))}`),
  'alt: 1,200 characters that name another place': doc('', `<h1>${SUBJECT}</h1>${IMG(words('Acme Tower Annex seen from the car park', 1200, 'word'))}`),
  'alt: the same picture twice, first with 1,200 characters that name another place, then with the subject alone': doc('', `<h1>${SUBJECT}</h1>${IMG(words('Acme Tower Annex seen from the car park', 1200, 'word'))}<p>…</p>${IMG(SUBJECT)}`),
  'alt: the same picture twice, first with 900 characters that name another place, then with the subject alone': doc('', `<h1>${SUBJECT}</h1>${IMG(words('Acme Tower Annex seen from the car park', 900, 'word'))}<p>…</p>${IMG(SUBJECT)}`),
  'alt: a structured-data picture of another entity, and the same address as an <img> whose alt is 1,200 characters': doc(ld({ '@type': 'Place', name: 'Somewhere Else', image: '/m/a.jpg' }), `<h1>${SUBJECT}</h1>${IMG(words('Acme Tower Annex', 1200, 'word'))}`),
  // ordinary, for reference
  'ordinary: h1 the subject, one picture whose alt names it': doc('', `<h1>${SUBJECT}</h1>${IMG('Exterior of Acme Tower · photo 1')}`),
  'ordinary: h1 the subject, entity named the subject with a picture': doc(ld({ '@type': 'Place', name: SUBJECT, image: '/m/a.jpg' }), `<h1>${SUBJECT}</h1>`),
};

const api = await load();
const png = await picture();
const say = r => (r.error ? `${r.error.constructor.name}(${r.error.code || ''}) ${String(r.error.message).slice(0, 60)}` : r.value.picture === null ? `no picture, searched ${r.value.searched}` : `picture ${(r.value.picture || r.value).src.replace(O, '')}, alt ${JSON.stringify(((r.value.picture || r.value).alt || '').slice(0, 40))}${((r.value.picture || r.value).alt || '').length > 40 ? `…(${(r.value.picture || r.value).alt.length})` : ''}`);
const attempt = async work => { try { return { value: await work() }; } catch (error) { return { error }; } };
const warn = console.warn; console.warn = () => {};
for (const [name, body] of Object.entries(pages)) {
  const site = { [PAGE]: html(body), [O + '/']: html(doc('', '<h1>Home</h1>')), [O + '/m/a.jpg']: png };
  rows.length = 0; rows.push({ url: PAGE, title: SUBJECT, h1: SUBJECT }); serve(site);
  const auto = await attempt(() => api.findSubjectPicture({ bid: 'biz', domain: SITE, subject: { name: SUBJECT, kind: 'building' } }));
  serve(site);
  const owner = await attempt(() => api.pictureFromAddress({ domain: SITE, address: PAGE, subject: SUBJECT }));
  console.log(JSON.stringify({ page: name, automatic: say(auto), owner: say(owner) }));
}
console.warn = warn;
console.error(`root: ${path.basename(ROOT)}`);
process.exit(0);
