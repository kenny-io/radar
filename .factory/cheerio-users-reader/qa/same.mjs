// AC6, independently of the engineer's record: QA's own corpus through the public functions, written out as one JSON
// file per checkout; same-compare.mjs then compares two such files value by value.
//   npx tsx .factory/cheerio-users-reader/qa/same.mjs corpus <out.json>                 (from the root of either checkout)
//   QA_KEEP_STUBS=1 RADAR_DEV_STUBS=1 npx tsx .factory/cheerio-users-reader/qa/same.mjs stubs <out.json>
// The functions are synchronous on the base and asynchronous on the branch; every result is awaited.
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { ROOT, serve, rows, html, xml, picture, load, asked, said } from './lib.mjs';

const [mode, outFile] = process.argv.slice(2);
const api = await load();
const sha = b => createHash('sha256').update(b).digest('hex').slice(0, 16);
const out = {};
const errorOf = e => ({ threw: e?.constructor?.name, code: e?.code ?? null, host: e?.host ?? null, status: e?.status ?? null, reason: e?.reason ?? null, message: String(e?.message ?? e).slice(0, 200) });
const found = p => (p ? { page: p.page, src: p.src, w: p.w, h: p.h, fit: p.fit, alt: p.alt, png: sha(p.png) } : null);
const attempt = async f => { try { return await f(); } catch (e) { return errorOf(e); } };
const record = (kind, name, value) => { const key = `${kind} :: ${name}`; if (key in out) throw new Error('twice: ' + key); out[key] = JSON.parse(JSON.stringify(value ?? null)); };
const rep = (n, f) => Array.from({ length: n }, (_, i) => f(i)).join('');
const doc = (head, body, lang = 'en') => `<!doctype html><html lang="${lang}"><head><meta charset="utf-8"><title>A title</title>${head}</head><body>${body}</body></html>`;
const ld = v => `<script type="application/ld+json">${typeof v === 'string' ? v : JSON.stringify(v)}</script>`;

if (mode === 'stubs') {
  // The dev stub site, through the guarded request's stub branch (env.devStubs): every page of nine stub domains.
  const dev = await import(path.join(ROOT, 'src/server/services/analysis/devsite.ts'));
  const domains = ['acme.test', 'lived.ae', 'northwind-coffee.example', 'harbourlaw.co.uk', 'fieldnote.app', 'baeckerei-mueller.de', 'app.linear.example', 'nologo-studio.example', 'thally.io'];
  for (const domain of domains) {
    const sitemap = (await dev.devFetch(`https://${domain}/sitemap.xml`)).body.toString();
    const pages = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map(m => m[1]);
    const crawl = [];
    for (const url of pages) {
      const r = await dev.devFetch(url); const body = r.body.toString();
      record('stub page', url, { facts: await attempt(() => api.page.readPage(body, url, domain)), share: await attempt(() => api.page.shareImages(body, url, domain)), social: await attempt(() => api.extractPage(body)) });
      crawl.push({ url, title: (/<title>([^<]*)/.exec(body) || [])[1] || '', h1: (/<h1[^>]*>([^<]*)/.exec(body) || [])[1] || '' });
    }
    const addresses = [...dev.DEV_PLACES.map(p => `/places/${p.slug}`), ...dev.DEV_PLACES.map(p => `https://${domain}/places/${p.slug}`), ...['harbour-house', 'harbour-house-annex', 'mill-lane-studios', 'portrait', 'tiny', 'too-large', 'broken', 'page', 'nothing'].map(f => `/media/${f}.png`), '/', '/blog', '/admin', '/sitemap.xml', '/robots.txt', `https://www.${domain}/places/harbour-house`, 'https://elsewhere.example/places/harbour-house'];
    for (const address of addresses) for (const subject of [null, 'Harbour House', 'Harbour House Annex', 'Mill Lane Studios'])
      record('stub owner', `${domain} ${address} subject=${subject}`, await attempt(async () => found(await api.pictureFromAddress({ domain, address, subject }))));
    for (const withRows of [false, true]) for (const name of [...dev.DEV_PLACES.map(p => p.name), 'Harbour', 'Mill Lane', 'Nowhere Hall', 'harbour house']) {
      rows.length = 0; if (withRows) rows.push(...crawl);
      const r = await attempt(() => api.findSubjectPicture({ bid: 'biz', domain, subject: { name, kind: 'place' } }));
      record('stub auto', `${domain} ${name} rows=${withRows}`, r.threw ? r : { picture: found(r.picture), searched: r.searched });
    }
  }
} else {
  const { coverPages, ownerCases, autoCases, socialPages, urlCases, linkCases } = await import('./same-corpus.mjs');
  const D = 'acme.example';
  for (const c of coverPages) {
    const url = c.url ?? 'https://acme.example/places/acme-tower', domain = c.domain ?? D;
    record('page', c.name, { facts: await attempt(() => api.page.readPage(c.html, url, domain)), share: await attempt(() => api.page.shareImages(c.html, url, domain)) });
  }
  const siteOf = async table => { const site = {}; for (const [k, v] of Object.entries(table)) site[k] = v.picture ? { ...(await picture(...v.picture)), ...(v.type ? { type: v.type } : {}) } : v.html !== undefined ? { ...html(v.html), ...(v.url ? { url: v.url } : {}), ...(v.type ? { type: v.type } : {}) } : v.xml !== undefined ? xml(v.xml) : v.text !== undefined ? { type: 'text/plain', body: v.text } : v; return site; };
  for (const c of ownerCases) {
    serve(await siteOf(c.site)); said.length = 0;
    const result = await attempt(async () => found(await api.pictureFromAddress({ domain: c.domain ?? D, address: c.address, subject: c.subject ?? null })));
    record('owner', c.name, { result, asked: [...asked] });
  }
  for (const c of autoCases) {
    serve(await siteOf(c.site)); rows.length = 0; rows.push(...(c.rows ?? [])); said.length = 0;
    const r = await attempt(() => api.findSubjectPicture({ bid: 'biz', domain: c.domain ?? D, subject: { name: c.subject, kind: c.kind ?? 'building' } }));
    record('auto', c.name, { result: r.threw ? r : { picture: found(r.picture), searched: r.searched }, asked: [...asked] });
  }
  for (const c of socialPages) record('social', c.name, await attempt(() => api.extractPage(c.html)));
  for (const c of urlCases) { serve(c.web); record('url', c.name, { result: await attempt(() => api.readUrl(c.url)), asked: [...asked] }); }
  for (const c of linkCases) for (const expectRel of c.rels ?? ['', 'nofollow', 'sponsored', 'dofollow']) {
    serve(() => c.page); said.length = 0;
    record('link', `${c.name} expect=${expectRel || '(any)'}`, { result: await attempt(() => api.checkLink(c.from ?? 'https://host.example/post', c.to ?? 'https://partner.example/p7', expectRel, 'present')), reported: said.filter(s => s.startsWith('reported')).length });
  }
}
fs.writeFileSync(outFile, JSON.stringify({ root: ROOT, mode, cases: Object.keys(out).length, out }, null, 1));
console.log(`${mode}: ${Object.keys(out).length} cases written to ${outFile}`);
process.exit(0);
