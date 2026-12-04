// Round 2. The cut of a robots.txt to its first 500 KiB in whole lines (robotsText in crawl.ts), through crawlSite.
// For each body: the text the crawl handed to the reader is compared, exactly, with a reference written here from the
// rule alone ("the lines that are whole within the first 500 KiB"), and what the crawl then asked the site for is
// compared with what robots-parser, in this process, allows for that reference text. A body within the cap must be
// used byte for byte. Named cases first, then generated bodies (seeded) with mixed line endings and multi-byte
// characters and the cut at every offset near a line end.
//   node --import tsx .factory/bounded-crawl/qa/cut.mjs > evidence/round2-cut.jsonl
import { createRequire } from 'node:module';
import { load, serve, raw, html, txt, log, count, robotsTexts, reads, ROOT, DOMAIN, O } from './lib.mjs';
const robotsParser = createRequire(ROOT + '/package.json')('robots-parser');
const { crawlSite, CrawlError, MAX_ROBOTS_BYTES } = await load();
const CAP = 500 * 1024; if (MAX_ROBOTS_BYTES !== CAP) throw new Error('the cap is not 500 KiB: ' + MAX_ROBOTS_BYTES);

/** The reference: of a body over the cap, everything up to the end of the last line whose own bytes all lie within the
 *  first CAP bytes (a line ends at LF, CR or CRLF; of its line break as much as fits within CAP is kept). */
function reference(body) {
  if (body.length <= CAP) return body.toString('utf8');
  const s = body.toString('latin1'); let keep = 0;
  for (const m of s.matchAll(/\r\n|\r|\n/g)) { if (m.index > CAP) break; keep = Math.min(m.index + m[0].length, CAP); }
  return body.subarray(0, keep).toString('utf8');
}
const PROBES = ['/a', '/ab', '/a/b', '/x', '/x/y', '/x/z', '/x/yz', '/priv', '/privet', '/private', '/private-zone', '/private-zone/x', '/privat-x', '/open', '/head-forbidden', '/head-forbidden/1', '/tail-forbidden', '/before', '/last', '/las', '/lastly', '/cut', '/cu', '/caf', '/caf%C3%A9', '/caf%C3%A9/menu', '/caf%C3', '/%F0%9F%98%80', '/emoji', '/radar-only', '/delay-probe'];
const home = html(`<!doctype html><html><head><title>Home</title></head><body>${PROBES.map(p => `<a href="${p}">x</a>`).join('')}</body></html>`);
const pageHtml = html('<!doctype html><html><head><title>p</title></head><body><p>p</p></body></html>');
let cases = 0, failures = 0;
async function check(name, body, note) {
  body = Buffer.isBuffer(body) ? body : Buffer.from(body, 'utf8');
  robotsTexts.length = 0; reads.length = 0;
  serve(url => (url.origin !== O ? { fail: true } : url.pathname === '/' ? home : url.pathname === '/robots.txt' ? { type: 'text/plain', body } : url.pathname.endsWith('.xml') ? undefined : pageHtml));
  let result, error = null; const warn = console.warn; console.warn = () => {};
  try { result = await crawlSite(DOMAIN); } catch (e) { if (!(e instanceof CrawlError)) throw e; error = e.reason; } finally { console.warn = warn; }
  const want = reference(body), rules = robotsParser(O + '/robots.txt', want);
  const wantBlocked = rules.isAllowed(O + '/', 'RadarBot') === false;
  const asked = raw.map(r => new URL(r.url).pathname).filter(p => p !== '/' && p !== '/robots.txt' && !p.endsWith('.xml'));
  const wantAsked = wantBlocked ? [] : PROBES.filter(p => rules.isAllowed(O + p, 'RadarBot') !== false);
  const maps = raw.map(r => r.url).filter(u => u.endsWith('.xml'));
  const wantMaps = wantBlocked ? [] : (() => { const all = [...new Set(rules.getSitemaps())]; return all.length ? all.slice(0, 12) : [O + '/sitemap.xml']; })();
  const delay = rules.getCrawlDelay('RadarBot') || 0, inFlight = Math.max(0, ...raw.map(r => r.inFlight)) + 1;
  const got = robotsTexts.length === 1 ? robotsTexts[0] : null;
  // The full file, for the record: what it would have forbidden that the kept text does not (rules after the cut, which are ignored by decision).
  const full = robotsParser(O + '/robots.txt', body.subarray(0, 2 * 1024 * 1024).toString('utf8'));
  const row = { case: name, bytes: body.length, overCap: body.length > CAP, keptBytes: Buffer.byteLength(want), sentBytes: got === null ? null : Buffer.byteLength(got), sentCharacters: got === null ? null : got.length, distinctTextsSent: robotsTexts.length,
    textIsReference: got === want, withinCapUsedByteForByte: body.length > CAP ? undefined : got === body.toString('utf8'), endsWithReplacementCharacter: got !== null && body.length > CAP && got.endsWith('�') && !want.endsWith('�'),
    blocked: [wantBlocked, error === 'blocked'], asked: asked.length, askedIsWhatTheKeptLinesAllow: JSON.stringify(asked) === JSON.stringify(wantAsked), forbiddenByKeptLinesButAsked: asked.filter(p => rules.isAllowed(O + p, 'RadarBot') === false), allowedByKeptLinesButNotAsked: wantAsked.filter(p => !asked.includes(p)),
    sitemapsAskedAreTheKeptOnes: JSON.stringify(maps) === JSON.stringify(wantMaps), oneAtATimeOnlyWithAKeptDelay: wantBlocked || (delay ? inFlight === 1 : inFlight > 1 || asked.length <= 1),
    forbiddenOnlyAfterTheCut: wantBlocked ? [] : asked.filter(p => full.isAllowed(O + p, 'RadarBot') === false), note };
  row.ok = row.textIsReference && row.withinCapUsedByteForByte !== false && !row.endsWithReplacementCharacter && row.blocked[0] === row.blocked[1] && row.askedIsWhatTheKeptLinesAllow && row.sitemapsAskedAreTheKeptOnes && row.oneAtATimeOnlyWithAKeptDelay && got.length <= CAP;
  cases++; if (!row.ok) failures++;
  return row;
}
const bytes = s => Buffer.byteLength(s);
/** A seeded generator (mulberry32): rnd(n) is a whole number under n. */
const random = seed => n => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return (((t ^ (t >>> 14)) >>> 0) % n); };
/** `head`, comment lines, then `line` beginning exactly `before` bytes ahead of the cut, then `tail`. `nl` is the line break of the padding. */
function place(head, line, before, tail = '', nl = '\n') {
  let pad = CAP - before - bytes(head); if (pad < 3000) throw new Error('head too long');
  const parts = [head]; const full = '#' + 'p'.repeat(998) + nl;
  while (pad > 2500) { parts.push(full); pad -= bytes(full); }
  parts.push('#' + 'p'.repeat(pad - 1 - nl.length) + nl);
  if (bytes(parts.join('')) !== CAP - before) throw new Error('padding is off');
  return Buffer.from(parts.join('') + line + tail, 'utf8');
}
const HEAD = 'User-agent: *\nDisallow: /head-forbidden\n', TAIL = 'Disallow: /tail-forbidden\nSitemap: https://site.example/after-the-cut.xml\nCrawl-delay: 3\n';
const named = [];
const add = (name, body, note) => named.push([name, body, note]);
// Sizes about the cap. The last line is "Disallow: /last", unterminated, ending exactly at the size named.
const sized = (size, last = 'Disallow: /last') => { const b = place(HEAD, last, bytes(last) - (size - CAP)); if (b.length !== size) throw new Error('size'); return b; };
add('a small file', HEAD + 'Disallow: /x$\nAllow: /x/y\n');
add('one byte under the cap, last line unterminated', sized(CAP - 1));
add('exactly the cap, last line unterminated', sized(CAP));
add('one byte over the cap: the last line reads "Disallow: /las" within it', sized(CAP + 1), 'expected: the line is dropped, /las and /lastly and /last all asked for');
add('one byte over the cap, and that byte is the line feed after the last line', Buffer.concat([sized(CAP), Buffer.from('\n')]), 'expected: /last forbidden');
add('one byte over the cap, and that byte is a carriage return', Buffer.concat([sized(CAP), Buffer.from('\r')]));
add('two bytes over: CRLF after a line that ends at the cap', Buffer.concat([sized(CAP), Buffer.from('\r\n')]));
add('the cut between CR and LF (CR is the last byte within the cap)', Buffer.concat([sized(CAP - 1), Buffer.from('\r\nDisallow: /open\r\n')]), 'expected: /last forbidden, /open asked for');
add('the cut just after LF', Buffer.concat([sized(CAP - 1), Buffer.from('\nDisallow: /open\n')]));
add('the cut just after CRLF', Buffer.concat([sized(CAP - 2), Buffer.from('\r\nDisallow: /open\r\n')]));
add('a blank line at the cut (LF, LF)', Buffer.concat([sized(CAP - 1), Buffer.from('\n\nDisallow: /open\n')]));
add('LF then CR about the cut', Buffer.concat([sized(CAP - 1), Buffer.from('\n\rDisallow: /open\r')]));
// The cut inside a rule: never a shorter rule.
add('the cut inside "Disallow: /private-zone" after "/priv"', place(HEAD, 'Disallow: /private-zone\n', bytes('Disallow: /priv'), TAIL), 'half a rule would forbid /priv, /privet, /private');
add('the cut inside "Disallow: /a$" before the $', place(HEAD, 'Disallow: /a$\n', bytes('Disallow: /a'), TAIL), 'half a rule would be broader: /ab, /a/b');
add('the cut inside "Allow: /x/y" after "/x", with "Disallow: /x" kept', place(HEAD + 'Disallow: /x\n', 'Allow: /x/y\n', bytes('Allow: /x'), TAIL), 'half a rule would allow all of /x');
add('the cut inside "Disallow: /" (after the colon)', place(HEAD, 'Disallow: /\n', bytes('Disallow:'), TAIL));
add('the cut inside "User-agent: RadarBot" after "Radar"', place(HEAD + 'Disallow: /x\n', 'User-agent: RadarBot\n', bytes('User-agent: Radar'), 'Allow: /\n'), 'the group for everyone goes on applying');
add('the cut inside a Sitemap line', place(HEAD + 'Sitemap: https://site.example/kept.xml\n', 'Sitemap: https://site.example/half-of-this.xml\n', bytes('Sitemap: https://site.example/half'), TAIL), 'only kept.xml is asked for');
add('the cut inside "Crawl-delay: 10" after the 1', place(HEAD, 'Crawl-delay: 10\n', bytes('Crawl-delay: 1'), TAIL), 'no delay: four at a time');
add('a rule whose line ends exactly at the cap, LF being the first byte beyond', place(HEAD, 'Disallow: /cut\n', bytes('Disallow: /cut'), TAIL), 'kept: /cut forbidden');
add('the same with CRLF line ends throughout', place(HEAD.replaceAll('\n', '\r\n'), 'Disallow: /cut\r\n', bytes('Disallow: /cut'), TAIL.replaceAll('\n', '\r\n'), '\r\n'));
add('the same with CR line ends throughout', place(HEAD.replaceAll('\n', '\r'), 'Disallow: /cut\r', bytes('Disallow: /cut'), TAIL.replaceAll('\n', '\r'), '\r'));
add('CR line ends throughout, the cut inside a rule', place(HEAD.replaceAll('\n', '\r'), 'Disallow: /private-zone\r', bytes('Disallow: /priv'), TAIL.replaceAll('\n', '\r'), '\r'));
// Multi-byte characters.
add('the cut inside é of "Disallow: /café" (between its two bytes)', place(HEAD, 'Disallow: /café\n', bytes('Disallow: /caf') + 1, TAIL), 'dropped: no /caf rule, no replacement character at the end');
add('the cut inside a four-byte character of a rule', place(HEAD, 'Disallow: /😀\n', bytes('Disallow: /') + 2, TAIL));
add('"Disallow: /café" ending exactly at the cap', place(HEAD, 'Disallow: /café\n', bytes('Disallow: /café'), TAIL), 'kept: /caf%C3%A9 forbidden');
add('a comment of three-byte characters across the cut', Buffer.from(HEAD + '#' + '€'.repeat(CAP / 2) + '\nDisallow: /open\n'));
add('a byte-order mark, then over the cap with the cut inside a rule', place('﻿User-agent: *\nDisallow: /head-forbidden\n', 'Disallow: /private-zone\n', bytes('Disallow: /priv'), TAIL));
add('a byte-order mark, a file within the cap', '﻿' + HEAD + 'Disallow: /x\n');
// No line break, or nearly none.
add('over the cap with no line break at all', Buffer.from('#' + 'y'.repeat(CAP + 100)));
add('no line break within the cap, and after it a group that closes the site', Buffer.from('#' + 'y'.repeat(CAP) + '\nUser-agent: *\nDisallow: /\n'), 'no text at all: the site is crawled (rules after the cut are ignored)');
add('the only line break is the first byte', Buffer.from('\n' + '#' + 'y'.repeat(CAP + 100)));
add('exactly the cap with no line break', Buffer.from('#' + 'y'.repeat(CAP - 1)));
// Rules after the cut are ignored (decided, and stated in O11): recorded, not a defect.
add('2 MB of rules: a rule in the last line is ignored', Buffer.from(HEAD + count(40_000, i => `Disallow: /private-area-number-${i}/section/\n`).join('') + 'Disallow: /tail-forbidden\n'));
add('a group for RadarBot that closes the site, after the cut', Buffer.concat([place('User-agent: *\nAllow: /\n', '# the last kept line\n', bytes('# the last kept line\n')), Buffer.from('User-agent: RadarBot\nDisallow: /\n')]), 'intended consequence: the site is crawled');
// Bytes that are not text.
{ const rnd = random(7);
  add('binary within the cap (line feeds and carriage returns among the bytes)', Buffer.from(count(CAP - 5, () => rnd(256))));
  add('binary over the cap', Buffer.concat([Buffer.from(HEAD), Buffer.from(count(CAP + 5000, () => rnd(256)))]));
  add('bytes that are not UTF-8, in lines, over the cap', Buffer.concat([Buffer.from(HEAD), Buffer.from(count(CAP + 5000, i => (i % 97 === 96 ? 0x0a : 128 + rnd(128))))])); }
for (const [name, body, note] of named) log(await check(name, body, note));
const namedFailures = failures;

// Generated: mixed line ends (LF, CR, CRLF), rules with multi-byte characters, and the cut at each of 60 offsets about a line end.
const rnd = random(20261114); const pick = a => a[rnd(a.length)];
const ruleLine = () => pick(['Disallow: /a', 'Disallow: /a$', 'Allow: /a/b', 'Disallow: /x', 'Allow: /x/y', 'Disallow: /private-zone', 'Disallow: /priv', 'Disallow: /café', 'Disallow: /😀', 'Disallow: /open', 'Disallow: /last', 'Disallow: /cut', 'User-agent: *', 'User-agent: RadarBot', 'User-agent: OtherBot', 'Disallow: /', 'Allow: /', 'Crawl-delay: 0.001', '# é€😀', '', 'Sitemap: https://site.example/g.xml', 'Disallow: /radar-only', 'Disallow: /tail-forbidden']);
const GENERATED = Number(process.env.QA_GENERATED || 1000); let generatedOk = 0; const broke = []; const where = {}; let blockedOnes = 0, forbiddingOnes = 0, droppedALine = 0;
const kind = b => (b === 0x0a ? 'LF' : b === 0x0d ? 'CR' : b >= 0x80 && b < 0xc0 ? 'inside a character' : b >= 0xc0 ? 'first byte of a character' : 'ASCII');
for (let i = 0; i < GENERATED; i++) {
  const nl = () => pick(['\n', '\n', '\r\n', '\r']);
  const about = count(12, () => ruleLine() + nl()).join(''), after = count(8, () => ruleLine() + nl()).join('');
  const head = 'User-agent: *' + nl() + count(rnd(4), () => ruleLine() + nl()).join('');
  // `about` begins up to its own length before the cut, so the cut falls somewhere in it: at every kind of byte in turn.
  const body = place(head, about + after, rnd(bytes(about) + 1), '', pick(['\n', '\r\n', '\r']));
  const row = await check(`generated ${i}`, body);
  const w = `${kind(body[CAP - 1])} | ${kind(body[CAP])}`; where[w] = (where[w] || 0) + 1; if (row.blocked[0]) blockedOnes++; if (row.asked < PROBES.length && !row.blocked[0]) forbiddingOnes++; if (row.keptBytes < CAP) droppedALine++;
  if (row.ok) generatedOk++; else { broke.push(row); log(row); }
}
log({ part: 'summary', namedCases: named.length, namedFailures, generated: GENERATED, generatedOk, generatedByTheBytesEitherSideOfTheCut: where, generatedThatCloseTheSite: blockedOnes, generatedThatForbidSomeProbe: forbiddingOnes, generatedWhereALineWasDropped: droppedALine, cases, failures });
process.exit(0);
