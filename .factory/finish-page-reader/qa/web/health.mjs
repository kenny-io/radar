// QA, browser pass: asks the web server's /api/health every 10 ms for a number of seconds and says how slow its
// slowest answer was, how many failed, and which page readers were children of which process meanwhile.
//   node .factory/finish-page-reader/qa/web/health.mjs <base url> <seconds>
import { execFile } from 'node:child_process';
const [base, seconds = '30'] = process.argv.slice(2); const until = Date.now() + Number(seconds) * 1000;
let asked = 0, failed = 0, slowest = 0; const over100 = []; const readers = new Map();
const ps = () => new Promise(r => execFile('/bin/ps', ['-Ao', 'pid,ppid,command'], { maxBuffer: 16 << 20 }, (_e, out) => r(String(out || ''))));
const look = setInterval(async () => { const out = await ps(); const lines = out.split('\n'); const name = pid => (lines.find(l => l.trim().startsWith(pid + ' ')) || '').trim().split(/\s+/).slice(2).join(' ').slice(0, 60);
  for (const l of lines) if (l.includes('--max-old-space-size=384') && l.includes('cheerio')) { const [pid, ppid] = l.trim().split(/\s+/); readers.set(pid, `reader ${pid}, child of ${ppid} (${name(ppid)})`); } }, 500);
while (Date.now() < until) {
  const t = performance.now();
  try { const r = await fetch(base + '/api/health', { signal: AbortSignal.timeout(5000) }); await r.arrayBuffer(); if (!r.ok) failed++; } catch { failed++; }
  const ms = performance.now() - t; asked++; slowest = Math.max(slowest, ms); if (ms > 100) over100.push(Math.round(ms));
  await new Promise(r => setTimeout(r, 10));
}
clearInterval(look);
console.log(JSON.stringify({ at: new Date().toISOString(), seconds: Number(seconds), asked, failed, slowestMs: Math.round(slowest * 10) / 10, answersOver100ms: over100.length, readers: [...readers.values()] }));
process.exit(0);
