// Reads one page of the business's own site for real covers: what the page calls its subject, and which pictures on
// it are on the business's own site. No request is made here and nothing is site-specific: only signals any website
// has (h1, share tags, image alt text, structured data).
// The page is not parsed in this process: a page can keep a parser busy for tens of seconds or end the process (see
// ../analysis/pageReader.ts), and the owner's action runs in the web process. The page reader's child process gives
// what the page says: its structured-data entities, its first h1, its og:type, its first <img> and its share images.
// Everything that is decided is decided here, on that answer: which addresses are the business's own, which files are
// not pictures of anything, what kind of page it is, whether it is the subject's. A page the reader cannot read
// rejects with its PageUnreadable, and each caller in ./index.ts says what that means there.
// What the answer holds is bounded where the work here grows with it: how many entities, images and share images, how
// long an address, and how long an h1, an entity's name (and all names together) and an alt text (the MAX_COVER_
// constants of pageReader.ts). A text that reaches its bound was cut, and names nobody. How many types an entity has
// is not bounded. Within those bounds one item can still cost a millisecond or two (an address on an internationalised
// host, a name NFKD writes eighteen times as long) and there are up to 10,000 of them, so the loops that work on
// each item of the answer are paced by time (pacer): once TURN_MS of work have passed, the event loop gets a turn
// before the next item. A pass that only gathers items into a list or a set is not paced.
import { ownSiteUrl } from '@/lib/ownSite';
import { ARTICLE_PATH, LISTING_PATH } from '../analysis/crawl';
import { MAX_COVER_ALT_CHARS, MAX_COVER_NAME_CHARS, readCoverPage, readShareAddresses, type CoverPageRead } from '../analysis/pageReader';

/** How long this process works on a reader's answer before the event loop gets a turn. */
export const TURN_MS = 10;
/** The pace of the loops over a reader's answer, here and in ./index.ts. A loop asks before each item:
 *  `if (pace.due() && !(await pace.turn())) break;`. `due`: TURN_MS have passed since the last turn, or the budget is
 *  over. `turn`: the event loop gets a turn; false when the budget is over, and the loop stops with what it has. */
export interface Pace { due(): boolean; turn(): Promise<boolean> }
/** By time and not by count: what one item costs is the site's to choose, so no count is small enough. `budget`: the
 *  signal that ends a search (the automatic one's); without it the loops run to their end. */
export function pacer(budget?: AbortSignal): Pace {
  let since = performance.now();
  return {
    due: () => !!budget?.aborted || performance.now() - since >= TURN_MS,
    turn: async () => {
      if (!budget?.aborted) { await new Promise<void>(resolve => { setImmediate(resolve); }); since = performance.now(); }
      return !budget?.aborted;
    },
  };
}

/** Lower-cased words of a name: NFKD, combining marks removed, '&' read as 'and', split on anything that is not a
 *  letter or digit. No stemming, no stop words: "611" and "61" are different words. */
export function nameTokens(s: string): string[] {
  return String(s ?? '').normalize('NFKD').replace(/\p{M}+/gu, '').replace(/&/g, ' and ').toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean);
}
export const sameTokens = (a: string[], b: string[]) => a.length === b.length && a.every((t, i) => t === b[i]);
/** An h1 or an entity's name is the subject's name, word for word. One as long as the reader gives at most may have
 *  been cut there, and what was cut may have been more words: it is nobody's name. */
const isNamed = (text: string, subject: string[]) => text.length < MAX_COVER_NAME_CHARS && sameTokens(nameTokens(text), subject);
const startsWith = (list: string[], head: string[]) => head.length > 0 && list.length >= head.length && head.every((t, i) => t === list[i]);

const LEAD_ENDS = [' — ', ' – ', ' - ', ' | ', ' · ', ' • ', ': ', ', '];
/** The lead of a title: the text before the first separator ("Wasl 611 — Apartments in Al Warsan" → "Wasl 611").
 *  A hint for where to look, never proof: "Harbour House - Annex" leads with another place's name. */
export function titleLead(title: string): string {
  const t = String(title ?? '').replace(/\s+/g, ' ').trim();
  const cut = Math.min(...LEAD_ENDS.map(sep => { const i = t.indexOf(sep); return i < 0 ? Infinity : i; }));
  return (Number.isFinite(cut) ? t.slice(0, cut) : t).trim();
}

/** The words of an address's last path segment ("/property/wasl-611-al-warsan.html" → wasl, 611, al, warsan). */
export function slugTokens(address: string): string[] {
  let segment = '';
  try { segment = new URL(address).pathname.split('/').filter(Boolean).pop() || ''; } catch { return []; }
  try { segment = decodeURIComponent(segment); } catch { /* keep as written */ }
  return nameTokens(segment.replace(/\.(html?|php|aspx)$/i, ''));
}
/** How many words the address's last path segment has beyond the subject's, when it starts with the subject's words;
 *  null when it does not ("wasl-611-al-warsan" for "Wasl 611" → 2; for "Wasl 61" → null). */
export function slugExtra(address: string, subject: string[]): number | null {
  const slug = slugTokens(address);
  return startsWith(slug, subject) ? slug.length - subject.length : null;
}

export interface PagePicture { url: string; alt: string; from: 'ld' | 'img' | 'share'; /** from 'ld': the entity's name */ of?: string }
export interface PageFacts {
  /** The page's first h1 that has text; '' when it has none. */
  h1: string;
  /** The names of the page's structured-data entities that are not generic. */
  entityNames: string[];
  article: boolean; listing: boolean;
  /** Own-site pictures in document order: structured data, then <img>, then share images. */
  pictures: PagePicture[];
  /** Hosts of pictures that were skipped because they are not on the business's site. */
  offSite: string[];
  /** The page's own share images (og:image and the like), own-site, as comparison keys (shareKey). Every one of them,
   *  whether or not it is also listed in `pictures`. */
  shareKeys: string[];
}

// Their `name` is not a subject and their `image` is not a picture of one: the site itself, page furniture, people,
// and things said about or attached to a subject (a review of it carries the reviewer's photo, an offer a price tag).
const GENERIC = new Set(['Organization', 'WebSite', 'WebPage', 'BreadcrumbList', 'ListItem', 'ItemList', 'FAQPage', 'Question', 'Answer', 'Person', 'ImageObject', 'SearchAction',
  'Review', 'Rating', 'AggregateRating', 'Comment', 'Offer', 'AggregateOffer', 'VideoObject', 'MediaObject', 'AudioObject']);
const ARTICLE_TYPES = ['Article', 'BlogPosting', 'NewsArticle', 'TechArticle'];
const LISTING_TYPES = ['CollectionPage', 'SearchResultsPage', 'Blog', 'ItemList'];
// A path with one of these segments lists things filed under a name; it is not that name's own page.
const LISTING_SEGMENTS = new Set(['tag', 'tags', 'tagged', 'label', 'labels', 'category', 'categories', 'topic', 'topics', 'author', 'authors', 'search', 'archive', 'archives']);
/** The address is a listing by its path alone: the home page, a blog or news index, or a tag, category, topic, author, search or archive page. */
export function listingPath(path: string): boolean {
  return path === '/' || path === '' || LISTING_PATH.test(path) || path.toLowerCase().split('/').some(segment => LISTING_SEGMENTS.has(segment));
}
/** Words an alt text may carry besides the subject's name and still be a picture of the subject, nothing more
 *  ("Wasl 611 · photo 1", "Exterior of Wasl 611"). Only words that are not part of names: "view", "gallery", "main"
 *  and "building" are not here, because "Harbour House View" and "Main Street Cafe" are other places. English only. */
export const GENERIC_PICTURE_WORDS = new Set(['photo', 'photos', 'image', 'images', 'picture', 'pictures', 'pic', 'of', 'the', 'a', 'an', 'exterior', 'interior']);
/** A numeral is a picture's number only straight after one of these ("photo 1"); anywhere else it may be part of a name ("1 Hyde Park", "Building 2"). */
const COUNTED_WORDS = new Set(['photo', 'photos', 'image', 'images', 'picture', 'pictures', 'pic']);
const SKIP_EXT = /\.(svg|gif|ico|avif)$/i;
const SKIP_WORDS = new Set(['logo', 'favicon', 'icon', 'sprite', 'placeholder', 'avatar', 'default']);
// A share card by its address, wherever in the path the word is: /og.png, /api/og, /places/x/opengraph-image, /social-card.png.
const CARD_WORDS = new Set(['opengraph', 'og', 'twitter', 'social', 'share']);
/** A file that is not a picture of anything: a format Radar refuses, a logo, icon or stand-in by its file name, or a
 *  share card by any part of its path. */
function skippedByName(raw: string, pageUrl: string): boolean {
  let path: string;
  try { path = new URL(raw, pageUrl).pathname; } catch { return false; }
  if (SKIP_EXT.test(path)) return true;
  const words = (segment: string) => { let name = segment; try { name = decodeURIComponent(segment); } catch { /* keep as written */ } return name.toLowerCase().split(/[-_.]+/); };
  const segments = path.split('/').filter(Boolean);
  return words(segments[segments.length - 1] || '').some(word => SKIP_WORDS.has(word)) || segments.some(segment => words(segment).some(word => CARD_WORDS.has(word)));
}

/** What a page is for real covers, from what the page reader read of it. No parsing and no request. A search whose
 *  budget ends meanwhile gets the pictures listed so far, and takes nothing after that. */
export async function pageFacts(read: CoverPageRead, pageUrl: string, domain: string, pace: Pace = pacer()): Promise<PageFacts> {
  let path = '/'; try { path = new URL(pageUrl).pathname || '/'; } catch { /* keep '/' */ }
  // The reader gives every type an entity has, however many: a page's 3 MB hold 700,000 of them. They are walked at
  // the pace of everything else here (in one piece they held this process 36 to 45 ms).
  const specific: CoverPageRead['entities'] = []; const types = new Set<string>();
  walk: for (const e of read.entities) {
    let generic = false;
    for (const t of e.types) { if (pace.due() && !(await pace.turn())) break walk; types.add(t); generic ||= GENERIC.has(t); }
    if (!generic) specific.push(e);
  }

  // The reader gives up to 10,000 structured-data images. Each is looked up, never searched for in the lists: with
  // `offSite.includes` and `pictures.find`, as this was written when a page had been parsed here anyway, 10,000
  // images on as many hosts held this process for 0.9 s, and 5,000 given twice each for 0.2 s.
  const pictures: PagePicture[] = []; const offSite: string[] = []; const hosts = new Set<string>(); const listed = new Map<string, PagePicture>();
  const add = (raw: string, from: PagePicture['from'], alt: string, of?: string) => {
    if (!raw || skippedByName(raw, pageUrl)) return;
    const own = ownSiteUrl(raw, domain, pageUrl);
    if (!own.ok) { if (own.why === 'off_site' && own.host && !hosts.has(own.host)) { hosts.add(own.host); offSite.push(own.host); } return; }
    const key = from + ' ' + own.url.href;
    // The same picture again: listed once, with the first alt text any mention of it has.
    const first = listed.get(key);
    if (first) { if (!first.alt && alt) first.alt = alt; return; }
    const picture: PagePicture = { url: own.url.href, alt, from, ...(of ? { of } : {}) };
    listed.set(key, picture); pictures.push(picture);
  };

  const mentions: Parameters<typeof add>[] = [
    ...specific.flatMap(e => e.images.map((image): Parameters<typeof add> => [image, 'ld', '', e.name || undefined])),
    ...read.imgs.map((img): Parameters<typeof add> => [img.address, 'img', img.alt]),
    ...read.share.map((raw): Parameters<typeof add> => [raw, 'share', '']),
  ];
  for (const mention of mentions) { if (pace.due() && !(await pace.turn())) break; add(...mention); }
  const shareKeys = new Set<string>();
  for (const raw of read.share) { if (pace.due() && !(await pace.turn())) break; const own = ownSiteUrl(raw, domain, pageUrl); if (own.ok) shareKeys.add(shareKey(own.url.href)); }

  return {
    h1: read.h1, entityNames: [...new Set(specific.map(e => e.name).filter(Boolean))],
    article: read.ogType.toLowerCase() === 'article' || ARTICLE_TYPES.some(t => types.has(t)) || ARTICLE_PATH.test(path),
    listing: listingPath(path) || LISTING_TYPES.some(t => types.has(t)),
    pictures, offSite, shareKeys: [...shareKeys],
  };
}

/** Reads a page, in the page reader. Rejects with PageUnreadable when the page cannot be read, and with a plain Error
 *  when the reader could not run. */
export async function readPage(html: string, pageUrl: string, domain: string, pace?: Pace): Promise<PageFacts> {
  return pageFacts(await readCoverPage(html), pageUrl, domain, pace);
}

/** The own-site share images of a page (owner action only): a share image the home page also carries is the site's
 *  default card, not a picture of anything. Read in the page reader, as readPage is. */
export async function shareImages(html: string, pageUrl: string, domain: string, pace?: Pace): Promise<string[]> {
  const shared = await readShareAddresses(html); const out = new Set<string>();
  pace ??= pacer();
  for (const raw of shared) { if (pace.due() && !(await pace.turn())) break; const own = ownSiteUrl(raw, domain, pageUrl); if (own.ok) out.add(own.url.href); }
  return [...out];
}
/** What two share images are compared by: the host without `www.` and the path. The query string is left out, so a
 *  cache-buster (`/og.png?v=2`) does not make the site's default card look like a page's own. */
export function shareKey(address: string): string {
  try { const u = new URL(address); return u.hostname.replace(/^www\./, '') + u.pathname; } catch { return address; }
}

/** The page is the subject's own page: its h1 has the subject's words and no others ("Wasl 611 Tower B" is not the
 *  page for "Wasl 611"). Only a page with no h1 at all may be confirmed by structured data instead, when an entity
 *  that is not generic carries exactly the subject's name. The title never confirms a page. */
export async function namesSubject(page: Pick<PageFacts, 'h1' | 'entityNames'>, subject: string, pace: Pace = pacer()): Promise<boolean> {
  const st = nameTokens(subject);
  if (!st.length) return false;
  if (page.h1) return isNamed(page.h1, st);
  for (const name of page.entityNames) { if (pace.due() && !(await pace.turn())) break; if (isNamed(name, st)) return true; }
  return false;
}

/** The alt text names the subject and nothing else: the subject's words as a run, and every other word a generic
 *  picture word, or a numeral straight after "photo", "image", "picture" or "pic". "Harbour House Annex · photo 1" is
 *  not a picture of "Harbour House"; nor is "Harbour House Building 2", "Marina Gate 2" for "Marina Gate" or
 *  "1 Hyde Park" for "Hyde Park". An alt that begins "Illustration" is a cover Radar generated and the site
 *  published, not a picture of the subject. An alt longer than the reader gives whole was cut there, and what was cut
 *  may have been more words: it names nobody. It stays the picture's alt all the same, so that a later mention of the
 *  same picture cannot name it instead. */
export function altNamesSubject(alt: string, subject: string[]): boolean {
  if (alt.length > MAX_COVER_ALT_CHARS) return false;
  const words = nameTokens(alt);
  if (!subject.length || words[0] === 'illustration') return false;
  const numeral = (w: string) => /^\p{N}+$/u.test(w);
  const generic = words.map((w, i) => GENERIC_PICTURE_WORDS.has(w) || (numeral(w) && i > 0 && COUNTED_WORDS.has(words[i - 1])));
  // The run has to cover every word that is not generic, from the first of them to the last, so it can begin in few
  // places: each word of the alt is looked at once, and the subject's words once for each of those places.
  let first = generic.indexOf(false), last = generic.lastIndexOf(false);
  if (first < 0) { first = words.length; last = -1; }
  for (let at = Math.max(0, last - subject.length + 1); at <= Math.min(first, words.length - subject.length); at++) {
    if (subject.every((t, i) => t === words[at + i])) return true;
  }
  return false;
}

/** Pictures the page ties to the subject, best first: structured data of that entity, then pictures whose alt text
 *  names it and nothing else. Never a share image: nothing ties one to the subject, and a card generated for each
 *  page from its title is common. A tied picture that is also one of the page's share images (`shareKeys`) is listed;
 *  the automatic search takes it only after the home page shows it is not the site's default card. */
export async function subjectPictures(page: PageFacts, subject: string, pace: Pace = pacer()): Promise<PagePicture[]> {
  const st = nameTokens(subject);
  if (!st.length) return [];
  const ld: PagePicture[] = [], img: PagePicture[] = []; const named = new Map<string, boolean>(); // an entity's name is put into words once, however many pictures it has
  for (const p of page.pictures) {
    if (pace.due() && !(await pace.turn())) break;
    if (p.from === 'ld' && p.of) { let is = named.get(p.of); if (is === undefined) named.set(p.of, is = isNamed(p.of, st)); if (is) ld.push(p); }
    else if (p.from === 'img' && altNamesSubject(p.alt, st)) img.push(p);
  }
  return unique([...ld, ...img]);
}

/** What the owner action tries on a page, best first: the subject's pictures, then every structured-data picture,
 *  then share images (the caller compares those with the home page's before using one), then every <img>. A picture
 *  with no alt text of its own takes the alt of the <img> on the page with the same address. */
export async function ownerPictures(page: PageFacts, subject: string | null, pace?: Pace): Promise<PagePicture[]> {
  const from = (kind: PagePicture['from']) => page.pictures.filter(p => p.from === kind);
  const alts = new Map<string, string>();
  for (const p of from('img')) if (p.alt && !alts.has(p.url)) alts.set(p.url, p.alt);
  return unique([...(subject ? await subjectPictures(page, subject, pace) : []), ...from('ld'), ...from('share'), ...from('img')]).map(p => (p.alt ? p : { ...p, alt: alts.get(p.url) || '' }));
}

/** No address twice; the first mention keeps its place. */
function unique(list: PagePicture[]): PagePicture[] {
  const seen = new Set<string>();
  return list.filter(p => !seen.has(p.url) && !!seen.add(p.url));
}
