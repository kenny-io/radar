// Recheck of fa16f9d9 (F2): what becomes of an alt text at and past the reader's 1,000 characters. For each page: what
// the automatic search gave, the alt the owner's path returned (its length), and the alt the owner's cover would be
// stored with when the article has no subject (`fit(alt, 200)` of services/drafting/draft.ts, the checkout's own, as
// actions/article.ts applies it). On the branch also what the reader answered for the page's <img>.
//   node --import tsx .factory/finish-page-reader/qa/cover/alt.mjs > <out>.jsonl      (from the root of each checkout)
import path from 'node:path';
import { createHash } from 'node:crypto';
import { ROOT, SITE, O, serve, rows, html, picture, load } from './lib.mjs';

const doc = body => `<!doctype html><html lang="en"><head><title>x</title></head><body>${body}</body></html>`;
const PAGE = O + '/places/acme-tower', SUBJECT = 'Acme Tower';
const IMG = (alt, src = '/m/a.jpg') => `<img src="${src}" alt="${alt}" width="1200" height="630">`;
/** `start`, then `word` again and again, then "of" and "a" (generic picture words) so that it is exactly `length` characters. */
const words = (start, length, word = 'photo') => { let s = start; while (length - s.length >= word.length + 4) s += ' ' + word; let r = length - s.length; if (r % 2) { s += ' of'; r -= 3; } while (r > 0) { s += ' a'; r -= 2; } if (s.length !== length) throw new Error('length is off'); return s; };
const other = n => words('Acme Tower Annex seen from the car park', n, 'word');
const H1 = `<h1>${SUBJECT}</h1>`;

const pages = {
  'alt names the subject, 200 characters': doc(H1 + IMG(words(SUBJECT, 200))),
  'alt names the subject, 201 characters': doc(H1 + IMG(words(SUBJECT, 201))),
  'alt names the subject, 999 characters': doc(H1 + IMG(words(SUBJECT, 999))),
  'alt names the subject, 1,000 characters': doc(H1 + IMG(words(SUBJECT, 1000))),
  'alt names the subject, 1,001 characters': doc(H1 + IMG(words(SUBJECT, 1001))),
  'alt names the subject, 1,002 characters': doc(H1 + IMG(words(SUBJECT, 1002))),
  'alt names the subject, 100,000 characters': doc(H1 + IMG(words(SUBJECT, 100_000))),
  'alt names the subject and is padded to 1,300 with white space inside (counted after it is collapsed: 1,000)': doc(H1 + IMG(words(SUBJECT, 1000).replace(/ /g, (m, i) => (i < 4000 && i % 10 === 0 ? ' \n\t ' : ' ')).slice(0, 1e6))),
  'alt names another place, 1,000 characters': doc(H1 + IMG(other(1000))),
  'alt names another place, 1,001 characters': doc(H1 + IMG(other(1001))),
  'alt names another place, 1,200 characters': doc(H1 + IMG(other(1200))),
  'the same picture twice: first 1,200 characters naming another place, then the subject alone': doc(H1 + IMG(other(1200)) + '<p>…</p>' + IMG(SUBJECT)),
  'the same picture twice: first 1,001 characters naming another place, then the subject alone': doc(H1 + IMG(other(1001)) + '<p>…</p>' + IMG(SUBJECT)),
  'the same picture twice: first 1,000 characters naming another place, then the subject alone': doc(H1 + IMG(other(1000)) + '<p>…</p>' + IMG(SUBJECT)),
  'the same picture twice: first the subject alone, then 1,200 characters naming another place': doc(H1 + IMG(SUBJECT) + '<p>…</p>' + IMG(other(1200))),
  'the same picture twice: first no alt, then 1,200 characters naming the subject': doc(H1 + IMG('') + '<p>…</p>' + IMG(words(SUBJECT, 1200))),
  'the same picture twice: first 1,200 characters naming the subject, then the subject alone': doc(H1 + IMG(words(SUBJECT, 1200)) + '<p>…</p>' + IMG(SUBJECT)),
  'alt of 1,200 that begins with the subject and 1,000 dots, then "Annex"': doc(H1 + IMG(SUBJECT + ' ' + '·'.repeat(989) + ' Annex and more words to make it longer than the cut by a good way so that the end is lost ' + 'x'.repeat(100))),
  'alt of 600 emoji (1,200 code units): the cut falls inside a pair': doc(H1 + IMG('😀'.repeat(600))),
  'alt that names the subject in 499 emoji-free words and one emoji across the 1,000th unit': doc(H1 + IMG(words(SUBJECT, 999) + '😀')),
  'a structured-data picture of the subject, and the same address as an <img> whose alt is 1,200 characters': doc(`<script type="application/ld+json">${JSON.stringify({ '@type': 'Place', name: SUBJECT, image: '/m/a.jpg' })}</script>` + H1 + IMG(other(1200))),
};

const api = await load();
let fit = null; try { ({ fit } = await import(path.join(ROOT, 'src/server/services/drafting/draft.ts'))); } catch (e) { console.error('fit could not be loaded: ' + String(e.message).slice(0, 200)); }
const png = await picture();
const sha = s => createHash('sha256').update(s).digest('hex').slice(0, 12);
const attempt = async work => { try { return { value: await work() }; } catch (error) { return { error }; } };
const warn = console.warn; console.warn = () => {};
for (const [name, body] of Object.entries(pages)) {
  const site = { [PAGE]: html(body), [O + '/']: html(doc('<h1>Home</h1>')), [O + '/m/a.jpg']: png };
  rows.length = 0; rows.push({ url: PAGE, title: SUBJECT, h1: SUBJECT }); serve(site);
  const auto = await attempt(() => api.findSubjectPicture({ bid: 'biz', domain: SITE, subject: { name: SUBJECT, kind: 'building' } }));
  serve(site);
  const owner = await attempt(() => api.pictureFromAddress({ domain: SITE, address: PAGE, subject: null }));
  const alt = owner.value?.alt ?? null;
  // What actions/article.ts stores for an article without a subject: the picture's own alt when it has three characters, else the title.
  const stored = alt === null || !fit ? null : fit((alt.trim().length >= 3 ? alt : '') || 'The article title', 200);
  const row = { page: name, automatic: auto.error ? 'threw ' + auto.error.message : auto.value.picture ? `picture, alt ${auto.value.picture.alt.length} characters` : `no picture, searched ${auto.value.searched}`,
    ownerAltCharacters: owner.error ? 'threw ' + owner.error.message : alt.length, ownerCoverAlt: stored === null ? null : { characters: stored.length, sha: sha(stored), begins: stored.slice(0, 30) } };
  if (api.reader?.readCoverPage) { const read = await api.reader.readCoverPage(body); row.readerGaveAltCharacters = read.imgs.map(i => i.alt.length); }
  console.log(JSON.stringify(row));
}
console.warn = warn;
process.exit(0);
