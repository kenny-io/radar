// PC-4 QA: is the "keyword questions created twice on the first AI Visibility view" behaviour new?
// Opens the AI report for a business with keywords and no questions, several times, on base (66f54b74) and head,
// and records how many times the page asked for the list and what the server created. Nothing is collected.
import fs from 'node:fs/promises';
import { scene, finish, close, q, f, sleep, dir, HEAD, BASE } from './lib.mjs';
const TRIES = Number(process.env.QA_TRIES || 5);
const clear = async () => { await q('DELETE FROM jobs WHERE business_id=$1', [f.ids.auto]); await q('DELETE FROM ai_results WHERE business_id=$1', [f.ids.auto]); await q('DELETE FROM ai_prompts WHERE business_id=$1', [f.ids.auto]); };
const out = { tries: TRIES, base: [], head: [] };
for (let i = 0; i < TRIES; i++) for (const [side, base] of [['base', BASE], ['head', HEAD]]) {
  await clear();
  const times = [];
  const { p, acts } = await scene({ biz: 'auto', path: '/performance?tab=ai', base, wait: false, before: async p => { p.on('request', r => { if (r.url().endsWith('/act')) { try { if (r.postDataJSON()?.action === 'visibility.list') times.push(Date.now()); } catch {} } }); } });
  await p.locator('.ai-verdict-h, .ai-summary, .ai-intro').first().waitFor({ timeout: 90000 }); await sleep(4000);
  const [c] = await q('SELECT (SELECT count(*)::int FROM ai_prompts WHERE business_id=$1) prompts, (SELECT count(DISTINCT prompt)::int FROM ai_prompts WHERE business_id=$1) distinct_questions, (SELECT count(*)::int FROM jobs WHERE business_id=$1) jobs', [f.ids.auto]);
  out[side].push({ listRequestsInFirst4s: acts.filter(a => a === 'visibility.list').length, msBetweenFirstTwo: times.length > 1 ? times[1] - times[0] : null, otherActions: [...new Set(acts.filter(a => a !== 'visibility.list'))], ...c, duplicated: c.prompts > c.distinct_questions });
  await finish();
}
await clear();
out.summary = Object.fromEntries(['base', 'head'].map(s => [s, out[s].filter(x => x.duplicated).length + ' of ' + TRIES + ' first views created the questions twice']));
await fs.writeFile(dir + '/race-results.json', JSON.stringify(out, null, 1));
console.log(JSON.stringify(out, null, 1)); await close();
