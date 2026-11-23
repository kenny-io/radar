// Seeds, in the database DATABASE_URL names: one signed-in owner, a business, and tracked links whose pages are the
// files written to <pages dir> (served by pages-server.mjs). Prints what the driver needs.
//   DATABASE_URL=… node --import tsx .factory/cheerio-users-reader/qa/web/seed.mjs <pages dir> <pages port> > seed.json
import fs from 'node:fs';
import path from 'node:path';
const [dir, port] = process.argv.slice(2); const root = process.cwd();
const { db, schema } = await import(root + '/src/server/db/index.ts');
const { Fixtures, uniq } = await import(root + '/src/server/testing/fixtures.ts');
const { stalling, ordinary } = await import(root + '/src/server/services/analysis/stalling.fixtures.ts');
const F = new Fixtures(); const user = await F.user(); const jar = new Map(); await F.signIn(user, jar);
const domain = `qa2-${uniq()}.test`;
const biz = await F.biz(user, { domain, profile: { domain, business: { name: 'QA Two', description: 'x', offerings: ['x'], industry: 'x', positioning: '', differentiators: ['x'] }, audience: { segments: ['x'], buyers: ['x'], needs: ['x'], competitors: [] }, keywords: { list: [] }, brand: { logo: null, primary: '#123456', secondary: '#abcdef', voice: 'Clear', language: 'English', markets: [] } } });
const TO = 'https://partner.example/notes/x';
const link = `<a href="${TO}" rel="nofollow">Paper and Pixel</a>`;
const pages = {
  good: `<!doctype html><html><body><p>See ${link}.</p></body></html>`,
  stall: stalling.nestedDivs(), oom: stalling.openFonts(30_000), spans: stalling.nestedSpans(), svg: stalling.deepHeaderSvg(),
  big: ordinary.blogIndex().replace('</main>', `${link}</main>`),
  links: ordinary.links().replace('</body>', `${link}</body>`),
  hundredk: `<!doctype html><html><body>${Array.from({ length: 100_000 }, (_, i) => `<a href="${TO}?ref=${i}">P${i}</a>`).join('')}</body></html>`,
  control: '\u0001'.repeat(3_000_000),
};
for (let i = 0; i < 6; i++) pages['stall' + i] = stalling.nestedDivs();
fs.mkdirSync(dir, { recursive: true });
for (const [name, body] of Object.entries(pages)) fs.writeFileSync(path.join(dir, name + '.html'), body);
const rows = await db.insert(schema.liveLinks).values(Object.keys(pages).map(name => ({ businessId: biz.id, fromUrl: `http://127.0.0.1:${port}/${name}.html`, toUrl: TO, anchor: 'Paper and Pixel', rel: 'Editorial', since: '2026-11-01', status: ['good', 'big', 'links', 'hundredk'].includes(name) ? 'lost' : 'live' }))).returning();
console.log(JSON.stringify({ bid: biz.id, domain, cookie: [...jar].map(([k, v]) => `${k}=${v}`).join('; '), links: Object.fromEntries(rows.map(r => [r.fromUrl.split('/').pop().replace('.html', ''), { id: r.id, status: r.status }])) }));
process.exit(0);
