// PC-4 QA, PC-AC12 (on-screen part): the only collection cadence the Performance page states is weekly.
// Reads the visible text of both reports in every seeded state, and of the three kinds of answer sheet.
import fs from 'node:fs/promises';
import { scene, finish, close, dir } from './lib.mjs';
const OTHER = /\b(daily|every day|each day|per day|hourly|every hour|nightly|every night|monthly|every month|each month|fortnight\w*|bi-?weekly|twice a (day|week|month)|every (two|three|few|\d+) (hours|days|weeks)|real[- ]time|in real time|continuously|every morning)\b/gi;
const WEEKLY = /[^.\n]*\b(weekly|every week|each week|once a week|a week)\b[^.\n]*/gi;
const out = { views: [], other: [], weekly: new Set() };
const read = async (p, view) => { const t = await p.evaluate(() => { const roots = [...document.querySelectorAll('.page, .sheet')]; if (!roots.length) throw new Error('no .page'); // the page and an open sheet, not the app's sidebar ("Daily brief" is a menu item)
    return roots.map(r => r.innerText).join('\n') + '\n' + roots.flatMap(r => [...r.querySelectorAll('[aria-label],[title],[placeholder]')]).map(e => [e.getAttribute('aria-label'), e.getAttribute('title'), e.getAttribute('placeholder')].filter(Boolean).join('\n')).join('\n'); });
  const other = t.match(OTHER) || []; const weekly = (t.match(WEEKLY) || []).map(s => s.trim()); weekly.forEach(w => out.weekly.add(w)); other.forEach(o => out.other.push({ view, text: o }));
  out.views.push({ view, characters: t.length, otherCadenceWords: other, weeklySentences: weekly.length }); };
for (const biz of ['mixed', 'none', 'waiting', 'empty', 'nolinks', 'stress']) for (const path of ['/performance?tab=ai', '/performance']) {
  const { p } = await scene({ biz, path }); await read(p, biz + ' ' + path);
  if (biz === 'mixed' && path.includes('ai')) for (const kind of ['mentioned', 'missed', 'waiting']) { const b = p.locator(`.aiq-result[data-result=${kind}]`).first(); if (!await b.count()) { out.views.push({ view: 'sheet ' + kind, skipped: 'no such result' }); continue; }
    await b.click(); await p.locator('.sheet').waitFor(); await read(p, 'mixed sheet ' + kind); await p.keyboard.press('Escape'); await p.locator('.sheet').waitFor({ state: 'detached' }).catch(() => {}); }
  await finish();
}
out.weekly = [...out.weekly]; out.pass = out.other.length === 0;
await fs.writeFile(dir + '/cadence-results.json', JSON.stringify(out, null, 1));
console.log(JSON.stringify({ pass: out.pass, other: out.other, weekly: out.weekly, views: out.views.map(v => v.view + (v.skipped ? ' SKIPPED' : '')) }, null, 1)); await close();
