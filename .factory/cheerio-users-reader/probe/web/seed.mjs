// Seeds one signed-in owner, a business on a stub-site domain, and one article in review. Prints what a request needs.
const root = process.argv[2];
const { db, schema } = await import(root + '/src/server/db/index.ts');
const { Fixtures, uniq } = await import(root + '/src/server/testing/fixtures.ts');
const { defaultArticle } = await import(root + '/src/features/article/blocks.ts');
const { entryFromRow } = await import(root + '/src/server/workspace.ts').catch(() => ({}));
const F = new Fixtures();
const user = await F.user(); const jar = new Map(); await F.signIn(user, jar);
const domain = `harbour-${uniq()}.test`;
const profile = { domain, business: { name: 'Harbour Stays', description: 'Short lets by the water', offerings: ['Short lets'], industry: 'Hospitality', positioning: '', differentiators: ['Local hosts'] },
  audience: { segments: ['Travellers'], buyers: ['Guests'], needs: ['Find a place to stay'], competitors: [] }, keywords: { list: [] }, brand: { logo: null, primary: '#123456', secondary: '#abcdef', voice: 'Clear', language: 'English', markets: [] } };
const biz = await F.biz(user, { profile, domain });
const id = `e_web_${F.tag}`;
const [entry] = await db.insert(schema.calendarEntries).values({ id, businessId: biz.id, title: 'A stay at Harbour House', kw: 'harbour house', type: 'Guide', date: '2026-11-20', status: 'review' }).returning();
const a = { ...defaultArticle(entryFromRow(entry)), generated: true, body: [['p', 'A paragraph.']], brief: { angle: 'What a stay is like', outline: ['Getting there'], words: 1400 }, seo: { title: 'Harbour House', meta: 'What to expect', slug: 'harbour-house' },
  img: { style: 'branded', seed: 1, prompt: 'A view of the harbour', promptBy: 'radar', alt: 'Cover alt', url: `/api/files/${biz.id}/hero/cover.png`, urlKey: 'branded:1' },
  imageDirections: { key: 'k', source: 'ai', subject: { name: 'Harbour House', kind: 'building' }, cover: { prompt: 'A wide view of Harbour House.', alt: 'Illustration of Harbour House' }, sections: [], at: '2026-11-01T00:00:00.000Z' } };
await db.insert(schema.articles).values({ entryId: id, businessId: biz.id, data: a });
console.log(JSON.stringify({ bid: biz.id, entryId: id, domain, cookie: [...jar].map(([k, v]) => `${k}=${v}`).join('; ') }));
process.exit(0);
