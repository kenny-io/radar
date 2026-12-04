// Does sameAsBefore.test.ts notice a wrong statement in the reader? Each mutant changes one statement of the reads this
// branch added to READER_CODE (or of what the callers do with an answer), in a scratch copy of the checkout, never in
// the worktree; the test is run; the file is put back.
//   node .factory/cheerio-users-reader/qa/mutate.mjs <scratch checkout> <out.jsonl> [filter]
// MUT_TESTS="<paths>" runs other test files than sameAsBefore.test.ts against the mutants.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
const [root, out, filter = ''] = process.argv.slice(2);
if (!root || !fs.existsSync(path.join(root, 'node_modules')) || root.includes('.claude/worktrees')) { console.error('give a scratch checkout with node_modules'); process.exit(2); }
const R = 'src/server/services/analysis/pageReader.ts', P = 'src/server/services/realCover/page.ts', I = 'src/server/services/realCover/index.ts', L = 'src/server/services/backlinks/linkcheck.ts', S = 'src/server/services/social/source.ts';
const mutants = [
  // structured data
  [R, 'entities: depth 3 becomes 2', 'depth > 3) return;', 'depth > 2) return;'],
  [R, 'entities: @graph not followed', "if (Array.isArray(v['@graph'])) take(v['@graph'], depth + 1);", ''],
  [R, 'entities: http schema.org address kept', "t.replace(/^https?:\\/\\/schema\\.org\\//i, '')", "t.replace(/^https:\\/\\/schema\\.org\\//i, '')"],
  [R, 'entities: one image of an entity, not two', 'MAX_ENTITY_IMAGES = ${MAX_ENTITY_IMAGES}', 'MAX_ENTITY_IMAGES = 1'],
  [R, 'entities: three images of an entity', 'MAX_ENTITY_IMAGES = ${MAX_ENTITY_IMAGES}', 'MAX_ENTITY_IMAGES = 3'],
  [R, 'entities: contentUrl before url', '[text(v.url) || text(v.contentUrl)]', '[text(v.contentUrl) || text(v.url)]'],
  [R, 'entities: name not collapsed', 'out.push({ types, name: text(v.name),', "out.push({ types, name: typeof v.name === 'string' ? v.name : '',"],
  [R, 'entities: untyped entities kept', 'if (types.length && out.length < MAX_COVER_ENTITIES)', 'if (out.length < MAX_COVER_ENTITIES)'],
  [R, 'entities: only the first block', "catch { /* not JSON */ } if (out.length >= MAX_COVER_ENTITIES) return false; });", "catch { /* not JSON */ } return false; });"],
  [R, 'entities: 4,999 at most', 'MAX_COVER_ENTITIES = ${MAX_COVER_ENTITIES}', 'MAX_COVER_ENTITIES = 4999'],
  [R, 'entities: too-long image dropped instead of kept as empty', '.slice(0, MAX_ENTITY_IMAGES).map(notTooLong)', '.filter(s => s.trim().length <= MAX_OWN_ADDRESS_CHARS).slice(0, MAX_ENTITY_IMAGES)'],
  [R, 'address bound 1,999', 's.trim().length > MAX_OWN_ADDRESS_CHARS', 's.trim().length >= MAX_OWN_ADDRESS_CHARS'],
  [R, 'address bound without trim', "const notTooLong = s => (s.trim().length > MAX_OWN_ADDRESS_CHARS ? '' : s);", "const notTooLong = s => (s.length > MAX_OWN_ADDRESS_CHARS ? '' : s);"],
  // images
  [R, 'img: 39 looked at', 'MAX_COVER_IMGS = ${MAX_COVER_IMGS}', 'MAX_COVER_IMGS = 39'],
  [R, 'img: furniture without aside', "img.closest('header, nav, footer, aside').length", "img.closest('header, nav, footer').length"],
  [R, 'img: aria-hidden not checked', "(img.attr('aria-hidden') || '').trim().toLowerCase() === 'true' || ", ''],
  [R, 'img: small is under 201', '(w !== null && w < 200) || (h !== null && h < 200)', '(w !== null && w <= 200) || (h !== null && h <= 200)'],
  [R, 'img: height not checked', '(w !== null && w < 200) || (h !== null && h < 200)', '(w !== null && w < 200)'],
  [R, 'img: alt not collapsed', "imgs.push({ address, alt: text(img.attr('alt')) });", "imgs.push({ address, alt: img.attr('alt') || '' });"],
  [R, 'srcset: at least 1,201 wide', 'sized.find(c => c.w >= 1200)', 'sized.find(c => c.w > 1200)'],
  [R, 'srcset: smallest when none is wide enough', '|| sized[sized.length - 1]).url', '|| sized[0]).url'],
  [R, 'srcset: data-srcset of the img ignored', "const sets = [img.attr('srcset'), img.attr('data-srcset'),", "const sets = [img.attr('srcset'),"],
  [R, 'srcset: any source type', "return !type || SOURCE_TYPES.has(type); });", "return true; });"],
  [R, 'srcset: image/jpg not a source type', "['image/jpeg', 'image/jpg', 'image/png', 'image/webp']", "['image/jpeg', 'image/png', 'image/webp']"],
  [R, 'srcset: descriptor may be 2x', "const m = /^(\\d+)w$/.exec(descriptor);", "const m = /^(\\d+)[wx]$/.exec(descriptor);"],
  [R, 'img: data-lazy-src before data-src', "usable(img.attr('data-src')) || usable(img.attr('data-lazy-src'))", "usable(img.attr('data-lazy-src')) || usable(img.attr('data-src'))"],
  [R, 'img: data: address is usable', "return s && !/^data:/i.test(s) ? s : ''; };", "return s; };"],
  [R, 'img: no fallback to the first unsized candidate', "|| sets[0]?.url || '';", "|| '';"],
  // share
  [R, 'share: twitter:image:src not read', "'twitter:image', 'twitter:image:src']", "'twitter:image']"],
  [R, 'share: image_src compared as written', "($(el).attr('rel') || '').trim().toLowerCase() === 'image_src'", "($(el).attr('rel') || '') === 'image_src'"],
  [R, 'share: 199 at most', 'MAX_SHARE_ADDRESSES = ${MAX_SHARE_ADDRESSES}', 'MAX_SHARE_ADDRESSES = 199'],
  [R, 'share: the bound before each-once', "return [...new Set(out.filter(Boolean))].filter(notTooLong).slice(0, MAX_SHARE_ADDRESSES);", "return [...new Set(out.filter(Boolean).slice(0, MAX_SHARE_ADDRESSES))].filter(notTooLong);"],
  [R, 'share: the bound before the too-long are left out', "return [...new Set(out.filter(Boolean))].filter(notTooLong).slice(0, MAX_SHARE_ADDRESSES);", "return [...new Set(out.filter(Boolean))].slice(0, MAX_SHARE_ADDRESSES).filter(notTooLong);"],
  [R, 'cover: the last h1 with text', "const h1 = $('h1').toArray().map(el => text($(el).text())).find(Boolean) || '';", "const h1 = $('h1').toArray().map(el => text($(el).text())).filter(Boolean).pop() || '';"],
  [R, 'cover: og:type takes the last value', "if (!v && (m.attr('property')", "if ((m.attr('property')"],
  // sitemap
  [R, 'sitemap: any loc is a page', "return { sitemaps, urls: locs('url > loc') };", "return { sitemaps, urls: locs('loc') };"],
  [R, 'sitemap: loc not trimmed', "const loc = $(el).text().trim(); if (!loc", "const loc = $(el).text(); if (!loc"],
  [R, 'sitemap: read as HTML', "const $ = cheerio.load(xml, { xmlMode: true });\n  // The text of each loc", "const $ = cheerio.load(xml);\n  // The text of each loc"],
  [R, 'sitemap: one character fewer in all', 'if (chars + loc.length > MAX_COVER_LOC_CHARS) return false;', 'if (chars + loc.length >= MAX_COVER_LOC_CHARS) return false;'],
  [R, 'sitemap: a too-long loc ends the list', 'if (!loc || loc.length > MAX_OWN_ADDRESS_CHARS) return;', 'if (!loc) return; if (loc.length > MAX_OWN_ADDRESS_CHARS) return false;'],
  [R, 'sitemap: the crawler’s 2,000,000', 'MAX_COVER_LOC_CHARS = ${MAX_COVER_LOC_CHARS}', 'MAX_COVER_LOC_CHARS = 2000000'],
  // social
  [R, 'social: title element before og:title', "$('meta[property=\"og:title\"]').attr('content') || $('title').first().text()", "$('title').first().text() || $('meta[property=\"og:title\"]').attr('content')"],
  [R, 'social: og:description before description', "const description = clean($('meta[name=\"description\"]').attr('content') || $('meta[property=\"og:description\"]').attr('content') || '');\n  $('script,style,noscript,svg,iframe,nav,footer,header,form,aside').remove();", "const description = clean($('meta[property=\"og:description\"]').attr('content') || $('meta[name=\"description\"]').attr('content') || '');\n  $('script,style,noscript,svg,iframe,nav,footer,header,form,aside').remove();"],
  [R, 'social: aside kept', "'script,style,noscript,svg,iframe,nav,footer,header,form,aside'", "'script,style,noscript,svg,iframe,nav,footer,header,form'"],
  [R, 'social: main before article', "const root = $('article').first().length ? $('article').first() : $('main').first().length ? $('main').first() : $('body');", "const root = $('main').first().length ? $('main').first() : $('article').first().length ? $('article').first() : $('body');"],
  [R, 'social: pieces of three characters dropped', 'if (t.length > 2) parts.push', 'if (t.length > 3) parts.push'],
  [R, 'social: h4 is text', "root.find('h1,h2,h3,p,li,blockquote')", "root.find('h1,h2,h3,h4,p,li,blockquote')"],
  [R, 'social: 3,499 characters', "text: parts.join('\\n').slice(0, 3500) };\n}", "text: parts.join('\\n').slice(0, 3499) };\n}"],
  [R, 'social: headings not marked', "parts.push(/^h\\d$/.test(el.tagName || '') ? '## ' + t : t);", "parts.push(t);"],
  // link
  [R, 'link: www. kept in the comparison', "const displayUrl = u => u.trim().replace(/^https?:\\/\\//i, '').replace(/^www\\./i, '')", "const displayUrl = u => u.trim().replace(/^https?:\\/\\//i, '')"],
  [R, 'link: query string kept', ".replace(/[?#].*$/, '').replace(/\\/$/, '');\nfunction link", ".replace(/#.*$/, '').replace(/\\/$/, '');\nfunction link"],
  [R, 'link: compared as written, not lower case', "if (displayUrl(abs).toLowerCase() !== target) return;", "if (displayUrl(abs) !== target) return;"],
  [R, 'link: nofollow wins over sponsored', "const rel = /sponsored/.test(relAttr) ? 'sponsored' : /nofollow/.test(relAttr) ? 'nofollow' : 'Editorial';", "const rel = /nofollow/.test(relAttr) ? 'nofollow' : /sponsored/.test(relAttr) ? 'sponsored' : 'Editorial';"],
  [R, 'link: nofollow expected, only nofollow accepted', "/nofollow/.test(expectRel) ? rel !== 'Editorial' : true;", "/nofollow/.test(expectRel) ? rel === 'nofollow' : true;"],
  [R, 'link: the last match wins', 'if (!best || (relOk && !best.relOk)) best = hit;', 'best = hit;'],
  [R, 'link: the first match wins, whatever its rel', 'if (!best || (relOk && !best.relOk)) best = hit;', 'if (!best) best = hit;'],
  [R, 'link: text not trimmed', "anchorText: $(el).text().trim().slice(0, 200) };", "anchorText: $(el).text().slice(0, 200) };"],
  [R, 'link: 199 characters of text', "anchorText: $(el).text().trim().slice(0, 200) };", "anchorText: $(el).text().trim().slice(0, 199) };"],
  [R, 'link: rel compared as written', "const relAttr = ($(el).attr('rel') || '').toLowerCase();", "const relAttr = ($(el).attr('rel') || '');"],
  // the callers
  [P, 'caller: share images before <img>', "  for (const img of read.imgs) add(img.address, 'img', img.alt);\n  for (const raw of read.share) add(raw, 'share', '');", "  for (const raw of read.share) add(raw, 'share', '');\n  for (const img of read.imgs) add(img.address, 'img', img.alt);"],
  [P, 'caller: a later alt replaces the first', "if (first) { if (!first.alt && alt) first.alt = alt; return; }", "if (first) { if (alt) first.alt = alt; return; }"],
  [P, 'caller: the same host noted each time', "if (own.why === 'off_site' && own.host && !hosts.has(own.host)) {", "if (own.why === 'off_site' && own.host) {"],
  [P, 'caller: same picture keyed by address only', "const key = from + ' ' + own.url.href;", "const key = own.url.href;"],
  [I, 'caller: sitemap child not checked against the skip words', "if (child.ok && !SITEMAP_SKIP.test(child.url.href)) queue.push(child.url.href);", "if (child.ok) queue.push(child.url.href);"],
  [I, 'caller: unreadable home page read as having no share images', "catch (error) { unreadable(error, r.url); return null; }", "catch (error) { unreadable(error, r.url); return []; }"],
  [L, 'caller: base is the address asked, not the one that answered', "await readLink(html, r.url || absUrl(from), norm(to), expectRel);", "await readLink(html, absUrl(from), norm(to), expectRel);"],
  [L, 'caller: target not lower-cased', "const norm = (u: string) => displayUrl(u).toLowerCase();", "const norm = (u: string) => displayUrl(u);"],
  [S, 'caller: text/plain given to the reader', "/html/i.test(r.type) ? await extractPage(html)", "/html|plain/i.test(r.type) ? await extractPage(html)"],
].filter(m => m[1].includes(filter));
for (const [file, name, find, replace] of mutants) {
  const at = path.join(root, file); const original = fs.readFileSync(at, 'utf8');
  const count = original.split(find).length - 1;
  if (count !== 1) { const row = { mutant: name, file, result: `NOT APPLIED: the statement was found ${count} times` }; fs.appendFileSync(out, JSON.stringify(row) + '\n'); console.log(JSON.stringify(row)); continue; }
  fs.writeFileSync(at, original.replace(find, replace));
  let row;
  try {
    const r = spawnSync('npx', ['vitest', 'run', ...(process.env.MUT_TESTS ? process.env.MUT_TESTS.split(' ') : ['src/server/services/sameAsBefore.test.ts'])], { cwd: root, encoding: 'utf8', timeout: 300_000, env: { ...process.env, SAME_AS_BEFORE_RECORD: '' } });
    const text = (r.stdout + r.stderr).replace(/\x1b\[[0-9;]*m/g, '');
    const tests = /Tests\s+(.*)/.exec(text)?.[1] || '(no summary)';
    const failed = [...text.matchAll(/FAIL\s+(src\/server\/[^\n]+)/g)].map(m => m[1].trim().slice(0, 110));
    row = { mutant: name, file, noticed: r.status !== 0, tests, firstFailures: [...new Set(failed)].slice(0, 3) };
  } finally { fs.writeFileSync(at, original); }
  fs.appendFileSync(out, JSON.stringify(row) + '\n'); console.log(JSON.stringify(row));
}
