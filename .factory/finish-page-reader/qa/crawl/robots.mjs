// Does readRobots answer what robots-parser answers in this process for the same text, agent and addresses?
// A table of awkward inputs, then generated files (a seeded generator, so a failure can be found again).
//   node --import tsx .factory/bounded-crawl/qa/robots.mjs > evidence/robots.jsonl
import { createRequire } from 'node:module';
import { load, log, count, b36, ROOT } from './lib.mjs';
const robotsParser = createRequire(ROOT + '/package.json')('robots-parser');
const { reader } = await load(); const { readRobots, MAX_ADDRESS_CHARS, MAX_CHILD_SITEMAPS } = reader;
const S = 'https://site.example', ROBOTS = S + '/robots.txt';
const direct = (text, url, agent, addresses) => {
  const r = robotsParser(url, text);
  const sitemaps = []; for (const loc of r.getSitemaps()) { if (loc.length > MAX_ADDRESS_CHARS || sitemaps.includes(loc)) continue; sitemaps.push(loc); if (sitemaps.length >= MAX_CHILD_SITEMAPS) break; }
  const d = r.getCrawlDelay(agent) || 0;
  return { disallowed: addresses.flatMap((a, i) => (r.isAllowed(a, agent) === false ? [i] : [])), sitemaps, delay: d === -Infinity ? -1 : Math.min(d, 5), raw: { delay: r.getCrawlDelay(agent), undefinedFor: addresses.flatMap((a, i) => (r.isAllowed(a, agent) === undefined ? [i] : [])) } };
};
let checks = 0, differences = 0;
async function same(what, text, url, agent, addresses) {
  const want = direct(text, url, agent, addresses); let got;
  try { got = await readRobots(text, url, agent, addresses); } catch (e) { got = { threw: String(e.message) }; }
  checks++;
  const ok = JSON.stringify(got) === JSON.stringify({ disallowed: want.disallowed, sitemaps: want.sitemaps, delay: want.delay });
  if (!ok) { differences++; log({ different: what, agent, url, text: text.slice(0, 300), addresses: addresses.slice(0, 12), want, got }); }
  return { ok, want, got };
}

// 1. Awkward inputs.
const addresses = [`${S}/`, `${S}`, `${S}/a`, `${S}/a/`, `${S}/a/b`, `${S}/A`, `${S}/a?x=1`, `${S}/a#frag`, `${S}/a%2Fb`, `${S}/a%2fb`, `${S}/caf%C3%A9`, `${S}/caf%c3%a9`, `${S}/café`, `${S}/日本/ページ`, `${S}/%E6%97%A5%E6%9C%AC/x`, `${S}/a b`, `${S}/a%20b`, `${S}/*`, `${S}/$`, `${S}/a$`, `${S}/%2A`, `${S}/a.php`, `${S}/a.php?x`, `${S}/dir/../a`, `${S}//a`, `${S}/a//b`, `${S}/.`,
  'https://www.site.example/a', 'http://site.example/a', 'https://site.example:443/a', 'https://site.example:8443/a', 'http://site.example:80/a', 'https://SITE.example/a', 'https://site.example./a', 'https://sub.site.example/a', 'https://other.example/a', 'ftp://site.example/a', '//site.example/a', '/a', 'a', '', ' ', 'http://[bad', 'https://user:pw@site.example/a', 'https://xn--caf-dma.example/a', 'https://café.example/a', `${S}/${'a'.repeat(3000)}`, `${S}/a\u0000b`, `${S}/a\nb`, 'javascript:alert(1)', 'mailto:x@site.example', 'data:text/plain,a'];
const texts = {
  empty: '', spaces: '   \n\n\t\n', onlySitemaps: `Sitemap: ${S}/a.xml\nSitemap: ${S}/b.xml\nsitemap:${S}/a.xml\nSitemap: relative.xml\nSitemap: \n`, onlyComment: '# nothing\n',
  all: 'User-agent: *\nDisallow: /\n', none: 'User-agent: *\nDisallow:\n', allowAll: 'User-agent: *\nAllow: /\n', noAgent: 'Disallow: /a\n', agentLater: 'Disallow: /a\nUser-agent: *\nDisallow: /a/b\n',
  equal: 'User-agent: *\nDisallow: /a\nAllow: /a\n', equalReversed: 'User-agent: *\nAllow: /a\nDisallow: /a\n', longer: 'User-agent: *\nAllow: /a\nDisallow: /a/b\nAllow: /a/b/c\n', wildEqual: 'User-agent: *\nDisallow: /*a\nAllow: /a*\n',
  groups: 'User-agent: *\nDisallow: /\n\nUser-agent: RadarBot\nDisallow: /a\n\nUser-agent: OtherBot\nDisallow: /A\n', groupCase: 'user-agent: RADARBOT\ndisallow: /a\n', groupVersion: 'User-agent: RadarBot/1.0\nDisallow: /a\n', groupPrefix: 'User-agent: Radar\nDisallow: /a\n\nUser-agent: RadarBotX\nDisallow: /A\n',
  twoGroupsSame: 'User-agent: RadarBot\nDisallow: /a\n\nUser-agent: *\nDisallow: /A\n\nUser-agent: RadarBot\nDisallow: /dir\n', shared: 'User-agent: a\nUser-agent: RadarBot\nUser-agent: b\nDisallow: /a\nCrawl-delay: 2\n', blankBetween: 'User-agent: RadarBot\n\nDisallow: /a\n',
  wild: 'User-agent: *\nDisallow: /*.php$\nDisallow: /a*b\nDisallow: /*?\nDisallow: *a/b\nDisallow: /**//\nDisallow: $\nDisallow: /$\nAllow: /a.php?x$\n', dollarMid: 'User-agent: *\nDisallow: /a$b\nDisallow: /$$\n', star: 'User-agent: *\nDisallow: *\n', starOnly: 'User-agent: *\nDisallow: /*\nAllow: /a$\n',
  encoded: 'User-agent: *\nDisallow: /caf%c3%a9\nDisallow: /日本\nDisallow: /a%2fb\nDisallow: /a b\nDisallow: /%2a\nDisallow: /%\nDisallow: /%zz\n', relativeRule: 'User-agent: *\nDisallow: a\nDisallow: ?x\nDisallow: https://site.example/a\n',
  crlf: 'User-agent: *\r\nDisallow: /a\r\n\r\nSitemap: https://site.example/s.xml\r\n', cr: 'User-agent: *\rDisallow: /a\rCrawl-delay: 3\r', bom: '\ufeffUser-agent: *\nDisallow: /a\n', comments: 'User-agent: * # all\nDisallow: /a # x\n#Disallow: /\nDisallow: # nothing\n',
  junk: '<html><body>User-agent: *\nDisallow: /a</body></html>\nfoo\n:\n::\nDisallow\nUser-agent:\nDisallow: /A\n', colonsInValue: 'User-agent: *\nDisallow: /a:b\nSitemap: https://site.example:8443/s.xml\n', tabs: 'User-agent:\t*\nDisallow:\t/a\t\n', nul: 'User-agent: *\nDisallow: /a\u0000b\n', unicodeSpace: 'User-agent: *\nDisallow:\u00a0/a\nDisallow: /A\u2028Disallow: /dir\n',
  delays: 'User-agent: *\nCrawl-delay: 7\n\nUser-agent: RadarBot\nCrawl-delay: 0.5\nCrawl-delay: 2\n', delayWord: 'User-agent: *\nCrawl-delay: fast\nDisallow: /a\n', delayNeg: 'User-agent: RadarBot\nCrawl-delay: -Infinity\n', delayNan: 'User-agent: *\nCrawl-delay: NaN\n', delayHex: 'User-agent: *\nCrawl-delay: 0x3\n', delayEmpty: 'User-agent: *\nCrawl-delay:\n', delayNoAgent: 'Crawl-delay: 4\n', delayBig: 'User-agent: *\nCrawl-delay: 1e400\n', delayTiny: 'User-agent: *\nCrawl-delay: 1e-320\n', delayNegZero: 'User-agent: *\nCrawl-delay: -0\n',
  proto: 'User-agent: __proto__\nDisallow: /a\n\nUser-agent: constructor\nDisallow: /A\n\nUser-agent: toString\nDisallow: /\n', host: 'Host: www.site.example\nUser-agent: *\nDisallow: /a\n',
  manySitemaps: count(250, i => `Sitemap: ${S}/s${i % 130}.xml\n`).join(''), longSitemaps: `Sitemap: ${S}/${'l'.repeat(2048)}\nSitemap: ${S}/${'m'.repeat(2048 - S.length - 1)}\nSitemap: ${'n'.repeat(5000)}\nSitemap: ok\n`, sitemapOdd: 'Sitemap: https://other.example/s.xml\nSitemap: javascript:alert(1)\nSitemap: \u00e9\u0000\nSitemap: a # b\nSITEMAP : spaced\n',
};
const agents = ['RadarBot', 'radarbot', 'RadarBot/1.0', 'RadarBot/1.0 (+https://radar.test/bot)', 'OtherBot', '*', '', '__proto__', 'constructor', 'toString', 'Radar'];
const robotsUrls = [ROBOTS, 'https://www.site.example/robots.txt', 'http://site.example/robots.txt', 'https://site.example:8443/robots.txt', 'https://site.example/sub/robots.txt', 'not a url', ''];
let table = 0;
for (const [name, text] of Object.entries(texts)) for (const agent of agents) { await same(`table:${name}`, text, ROBOTS, agent, addresses); table++; }
for (const url of robotsUrls) for (const name of ['all', 'groups', 'wild', 'encoded']) { await same(`url:${name}`, texts[name], url, 'RadarBot', addresses); table++; }
log({ part: 'table', files: Object.keys(texts).length, agents: agents.length, robotsUrls: robotsUrls.length, addresses: addresses.length, reads: table, differences });

// A few things the brief or the engineer's notes say, held to the library by hand.
const facts = {};
{ const r = await readRobots(texts.all, ROBOTS, 'RadarBot', addresses); facts.otherHostPortSchemeAllowed = ['https://www.site.example/a', 'http://site.example/a', 'https://site.example:8443/a', 'https://sub.site.example/a', '/a', 'http://[bad', ''].every(a => !r.disallowed.includes(addresses.indexOf(a))); facts.samePortWrittenOutForbidden = r.disallowed.includes(addresses.indexOf('https://site.example:443/a')); facts.upperCaseHostForbidden = r.disallowed.includes(addresses.indexOf('https://SITE.example/a')); facts.userinfoForbidden = r.disallowed.includes(addresses.indexOf('https://user:pw@site.example/a')); }
{ const r = await readRobots(texts.equal, ROBOTS, 'RadarBot', [`${S}/a`]); const r2 = await readRobots(texts.equalReversed, ROBOTS, 'RadarBot', [`${S}/a`]); facts.allowWinsAtEqualLength = r.disallowed.length === 0 && r2.disallowed.length === 0; }
{ const r = await readRobots(texts.onlySitemaps, ROBOTS, 'RadarBot', [`${S}/`, `${S}/a`]); facts.onlySitemaps = r; }
{ const r = await readRobots('', ROBOTS, 'RadarBot', [`${S}/`]); facts.emptyFile = r; }
{ facts.noAddresses = await readRobots(texts.all, ROBOTS, 'RadarBot', []); }
{ const r = await readRobots(texts.twoGroupsSame, ROBOTS, 'RadarBot', [`${S}/a`, `${S}/A`, `${S}/dir`]); facts.twoGroupsForTheAgentAreMerged = r.disallowed; }
log({ part: 'facts', ...facts });

// 2. Generated files. A small alphabet so rules and addresses meet often.
let seed = 20261114; const rnd = n => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed % n; }; const pick = a => a[rnd(a.length)];
const seg = () => pick(['a', 'b', 'ab', 'A', 'shop', 'x.php', 'caf%C3%A9', 'caf%c3%a9', 'é', '1', '', '*', 'a*', '*b', '$', 'p?q=1', 'p?q', '%2F', '%2f', '.', '..', 'a b', '%20']);
const path = () => '/' + count(rnd(4), seg).join(pick(['/', '/', '/', '', '*', '-']));
const rule = () => `${pick(['Disallow', 'Disallow', 'Allow', 'disallow', 'ALLOW', 'Dis allow', 'Noindex'])}${pick([':', ': ', ' : ', ':\t'])}${pick([path(), path(), path() + '$', path() + '*', '', '*', path().slice(1)])}${pick(['', '', '', ' # c', '\t'])}`;
const agentLine = () => `User-agent: ${pick(['*', '*', 'RadarBot', 'radarbot', 'RadarBot/2', 'OtherBot', 'Radar', 'RadarBots', ''])}`;
const line = () => pick([rule, rule, rule, rule, agentLine, () => '', () => `Crawl-delay: ${pick(['1', '0.5', '9', '-2', 'x', '', 'Infinity', '-Infinity', '1e999', '0'])}`, () => `Sitemap: ${pick([S + '/s.xml', '/s.xml', '', S + '/t.xml', 's s'])}`, () => '# comment', () => pick(['Host: x', 'garbage', ':', 'a:b'])])();
const file = () => (rnd(4) ? 'User-agent: *\n' : '') + count(1 + rnd(30), line).join(pick(['\n', '\n', '\r\n', '\r']));
const address = () => pick([S, S, S, S, S, S, 'https://www.site.example', 'http://site.example', 'https://site.example:443', 'https://site.example:8443', '']) + path() + pick(['', '', '', '?q=1', '/', '#f']);
const FILES = Number(process.env.QA_FILES || 1500); let generated = 0, withForbidden = 0, withUndefined = 0, forbidden = 0, asked = 0; const before = differences;
for (let i = 0; i < FILES; i++) {
  const text = file(), list = count(60, address), agent = pick(['RadarBot', 'RadarBot', 'RadarBot', 'OtherBot', 'radarbot/3.1', 'Someone']);
  const r = await same(`generated:${i}`, text, pick([ROBOTS, ROBOTS, ROBOTS, 'https://www.site.example/robots.txt']), agent, list);
  generated++; asked += list.length; forbidden += r.want.disallowed.length; if (r.want.disallowed.length) withForbidden++; if (r.want.raw.undefinedFor.length) withUndefined++;
}
log({ part: 'generated', files: generated, addressesAsked: asked, forbidden, filesForbiddingSomething: withForbidden, filesWithAnAddressTheFileDoesNotApplyTo: withUndefined, differences: differences - before });

// 3. Large and odd texts go through the channel unchanged: 2 MB of control characters, of bytes that are not UTF-8, of quotes.
const big = { control: 'User-agent: *\nDisallow: /a\n#' + '\u0001'.repeat(2_000_000), nulls: 'User-agent: *\nDisallow: /a\n' + '\u0000'.repeat(2_000_000) + '\nDisallow: /dir\n', notUtf8: 'User-agent: *\nDisallow: /a\n' + Buffer.from(count(1_900_000, i => 128 + (i * 31) % 128)).toString('utf8') + '\nDisallow: /dir\n', quotes: 'User-agent: *\nDisallow: /a\n#' + '"\\'.repeat(1_000_000) + '\nDisallow: /dir\n', lineSeparators: 'User-agent: *\nDisallow: /a\u2028Disallow: /dir\u2029Disallow: /A\n', surrogate: 'User-agent: *\nDisallow: /\ud83d\ude00\nDisallow: /a\n' };
const beforeBig = differences;
for (const [name, text] of Object.entries(big)) await same(`big:${name}`, text, ROBOTS, 'RadarBot', addresses);
log({ part: 'large', texts: Object.keys(big).length, differences: differences - beforeBig });
log({ part: 'total', reads: checks, differences });
process.exit(0);
