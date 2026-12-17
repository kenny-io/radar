// PC-4 QA: seed the isolated local database with synthetic users, businesses, AI questions and answers.
// Usage (from the repo root, after `npm run db:migrate` against the same database):
//   QA_SCRATCH=<dir outside the repo> DATABASE_URL=postgres://postgres@127.0.0.1:55433/radar_pc_qa node .factory/performance-clarity/qa/setup.mjs
// Session tokens and the database URL are written to $QA_SCRATCH/fixture.json (mode 600), never into the repository.
import fs from 'node:fs/promises';
import crypto from 'node:crypto';
import pg from 'pg';
import { ENGINES, DATES, answerText, businesses } from './data.mjs';

const scratch = process.env.QA_SCRATCH; const databaseUrl = process.env.DATABASE_URL;
if (!scratch || !databaseUrl) throw new Error('QA_SCRATCH and DATABASE_URL are required');
if (!/^postgres:\/\/postgres@127\.0\.0\.1:\d+\/radar_pc_qa$/.test(databaseUrl)) throw new Error('Refusing to seed anything but the isolated local QA database');
const db = new pg.Client({ connectionString: databaseUrl }); await db.connect();
if ((await db.query('SELECT count(*)::int n FROM users')).rows[0].n) throw new Error('Database already seeded; recreate it for a clean run');

const label = 'pcqa';
const users = {}, sessions = {};
for (const role of ['Owner', 'Viewer', 'Outsider']) {
  users[role] = (await db.query('INSERT INTO users(name,email,email_verified_at) VALUES($1,$2,now()) RETURNING id,email', ['QA ' + role, `${label}-${role.toLowerCase()}@test.local`])).rows[0];
  const token = crypto.randomBytes(32).toString('base64url'); sessions[role] = token;
  await db.query("INSERT INTO sessions(id,user_id,expires_at) VALUES($1,$2,now()+interval '2 days')", [crypto.createHash('sha256').update(token).digest('hex'), users[role].id]);
}
const profileOf = b => ({ domain: b.domain, business: { name: b.name, description: 'Synthetic workspace for performance-clarity QA.', offerings: [], industry: 'Software', positioning: '', differentiators: [] }, audience: { segments: [], buyers: [], needs: [], competitors: [] }, keywords: { list: b.keywords }, brand: { logo: null, primary: '#17181C', secondary: '#EF6A2E', voice: 'Plain', language: 'English (US)', markets: ['United States'] } });

const ids = {}, questions = {};
let n = 0;
for (const [key, b] of Object.entries(businesses)) {
  const bid = (await db.query("INSERT INTO businesses(owner_id,domain,status,profile,timezone,created_at) VALUES($1,$2,'active',$3,'UTC',now() - interval '30 days' + $4::int * interval '1 minute') RETURNING id", [users.Owner.id, b.domain, profileOf(b), n++])).rows[0].id;
  ids[key] = bid; questions[key] = [];
  await db.query("INSERT INTO members(business_id,user_id,email,role,status) VALUES($1,$2,$3,'Owner','active')", [bid, users.Owner.id, users.Owner.email]);
  if (['mixed', 'empty', 'auto'].includes(key)) await db.query("INSERT INTO members(business_id,user_id,email,role,status) VALUES($1,$2,$3,'Viewer','active')", [bid, users.Viewer.id, users.Viewer.email]);
  let i = 0;
  for (const q of b.questions) {
    const pid = (await db.query("INSERT INTO ai_prompts(business_id,prompt,source,created_at) VALUES($1,$2,$3,now() - interval '10 days' + $4::int * interval '1 minute') RETURNING id", [bid, q.q, q.source || 'user', i++])).rows[0].id;
    const row = { id: pid, q: q.q, results: {} };
    for (let e = 0; e < ENGINES.length; e++) {
      const a = q.a[e]; if (!a) continue;
      const kind = a[0]; const pos = kind === 'm' ? a[1] : null; const cites = (kind === 'm' ? a[2] : a[1]) || [];
      const collected = kind !== '-'; const date = collected ? (q.date || DATES.D1) : null;
      const rid = (await db.query('INSERT INTO ai_results(business_id,prompt_id,engine,date,status,pos,cites,resp,collected_at,attempted_at) VALUES($1,$2,$3,$4::date,$5,$6::int,$7::jsonb,$8,$9::timestamptz,$9::timestamptz) RETURNING id',
        [bid, pid, ENGINES[e], date, kind === 'm' ? 'mentioned' : kind === 'x' ? 'not-mentioned' : 'not-collected', pos, JSON.stringify(cites), collected ? answerText(b, ENGINES[e], kind) : null, collected ? date + 'T09:00:00Z' : null])).rows[0].id;
      row.results[ENGINES[e]] = rid;
    }
    questions[key].push(row);
  }
}

// Search Console, connected with data, for the mixed business: 120 daily rows, and queries / pages on the last 28 days.
{
  const bid = ids.mixed; const b = businesses.mixed; const last = '2026-12-13';
  const day = k => new Date(Date.parse(last + 'T12:00:00Z') - k * 864e5).toISOString().slice(0, 10);
  await db.query("INSERT INTO gsc_connections(business_id,status,property,progress,error,last_synced_through,tokens_enc) VALUES($1,'connected',$2,100,NULL,$3,NULL)", [bid, 'sc-domain:' + b.domain, last]);
  for (let k = 0; k < 120; k++) { const clicks = 40 + ((k * 7) % 23) + (k < 28 ? 18 : 0); const impr = 2100 + ((k * 37) % 400); await db.query("INSERT INTO gsc_rows(business_id,kind,date,key,clicks,impressions,ctr,position) VALUES($1,'date',$2,'',$3,$4,$5,$6)", [bid, day(k), clicks, impr, clicks / impr, 8 + ((k * 3) % 10) / 4]); }
  const queries = [['design tool for small studios', 9, 240, 6.4], ['design handoff', 5, 310, 12.8], ['paper and pixel', 14, 60, 1.2], ['studio design software', 3, 190, 14.1], ['proposal template for designers', 2, 150, 22.5], ['brand guidelines example', 1, 420, 31.0]];
  const pages = [['https://' + b.domain + '/', 16, 380, 4.1], ['https://' + b.domain + '/pricing', 8, 240, 7.9], ['https://' + b.domain + '/blog/studio-tools', 6, 520, 13.4], ['https://' + b.domain + '/blog/handoff', 4, 230, 18.2]];
  for (let k = 0; k < 28; k++) {
    for (const [key, c, im, p] of queries) await db.query("INSERT INTO gsc_rows(business_id,kind,date,key,clicks,impressions,ctr,position) VALUES($1,'query',$2,$3,$4,$5,$6,$7)", [bid, day(k), key, k % 4 ? 0 : c, im / 28 | 0, 0.02, p]);
    for (const [key, c, im, p] of pages) await db.query("INSERT INTO gsc_rows(business_id,kind,date,key,clicks,impressions,ctr,position) VALUES($1,'page',$2,$3,$4,$5,$6,$7)", [bid, day(k), key, k % 4 ? 0 : c, im / 28 | 0, 0.02, p]);
  }
  await db.query("INSERT INTO suggestions(business_id,data,state) VALUES($1,$2,'open')", [bid, { prio: 'High', title: 'Refresh “Studio tools” for page-two queries', why: 'This page ranks between 10 and 20 for three queries with steady impressions. A clearer title and one added section usually move it up.', impact: 'About +12 clicks a month', page: '/blog/studio-tools', url: 'https://' + b.domain + '/blog/studio-tools', kind: 'refresh', gain: 12, diff: { title: ['Studio tools', 'Studio design tools for small teams (2026)'], meta: ['Our list of tools.', 'The design tools small studios use, compared by price and handoff.'], blocks: [['add', 'How do small studios hand off designs?', 'A short section answering the question directly.']] } }]);
}

await fs.mkdir(scratch, { recursive: true });
await fs.writeFile(scratch + '/fixture.json', JSON.stringify({ databaseUrl, users, sessions, ids, questions }, null, 1), { mode: 0o600 });
await db.end();
console.log('Seeded synthetic users and businesses:', Object.keys(ids).join(', '), '· fixture at $QA_SCRATCH/fixture.json');
