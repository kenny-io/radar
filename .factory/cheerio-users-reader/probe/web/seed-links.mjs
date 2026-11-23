// Three tracked links of the seeded business whose pages are on a local server: one that carries the link, one that
// stalls a parser, one that ends a process by memory.
import fs from 'node:fs';
const [root, seedFile, pagesDir] = process.argv.slice(2);
const { db, schema } = await import(root + '/src/server/db/index.ts');
const { stalling } = await import(root + '/src/server/services/analysis/stalling.fixtures.ts');
const seed = JSON.parse(fs.readFileSync(seedFile, 'utf8'));
const TO = 'https://partner.example/notes/x';
fs.mkdirSync(pagesDir, { recursive: true });
fs.writeFileSync(pagesDir + '/good.html', `<!doctype html><html><body><p>See <a href="${TO}">Paper and Pixel</a>.</p></body></html>`);
fs.writeFileSync(pagesDir + '/stall.html', stalling.nestedDivs());
fs.writeFileSync(pagesDir + '/oom.html', stalling.openFonts(30_000));
const rows = await db.insert(schema.liveLinks).values(['good', 'stall', 'oom'].map(name => ({ businessId: seed.bid, fromUrl: `http://127.0.0.1:3492/${name}.html`, toUrl: TO, anchor: 'Paper and Pixel', rel: 'Editorial', since: '2026-11-01', status: name === 'good' ? 'lost' : 'live' }))).returning();
console.log(JSON.stringify(Object.fromEntries(rows.map(r => [r.fromUrl.split('/').pop().replace('.html', ''), r.id]))));
process.exit(0);
