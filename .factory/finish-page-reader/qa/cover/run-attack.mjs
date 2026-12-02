// Runs the cases of a one-case-per-process probe (attack.mjs by default) one after another and appends one JSON line
// per case to the file given. A case with no line after the limit is killed and recorded as such.
//   node .factory/finish-page-reader/qa/cover/run-attack.mjs <out.jsonl> [filter substring] [limit seconds, default 60] [probe file, default attack.mjs]
// QA_ROOT and the working directory decide which checkout is under test.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
const here = path.dirname(new URL(import.meta.url).pathname);
const [out, filter = '', limitArg, probeArg] = process.argv.slice(2); const limit = (+limitArg || 60) * 1000;
const probe = path.join(here, probeArg || 'attack.mjs');
const list = spawnSync(process.execPath, ['--import', 'tsx', probe, '--list'], { encoding: 'utf8', maxBuffer: 64 << 20 });
if (list.status !== 0) { console.error(list.stderr); process.exit(1); }
const names = list.stdout.trim().split('\n').map(l => JSON.parse(l)).filter(c => c.name.includes(filter));
for (const c of names) {
  const began = Date.now();
  const r = spawnSync(process.execPath, ['--expose-gc', '--import', 'tsx', probe, c.name], { encoding: 'utf8', timeout: limit, killSignal: 'SIGKILL', maxBuffer: 64 << 20 });
  const line = r.stdout.trim().split('\n').filter(l => l.startsWith('{')).pop();
  const row = line ? JSON.parse(line) : { case: c.name, root: path.basename(process.env.QA_ROOT || process.cwd()), load1: Math.round(os.loadavg()[0]), ended: r.error?.code === 'ETIMEDOUT' ? `no answer after ${limit / 1000} s: process killed by the runner` : `process ended: ${r.signal || 'exit ' + r.status}`, wallMs: Date.now() - began, stderr: String(r.stderr).split('\n').filter(l => /FATAL|Error|heap/.test(l)).slice(0, 3).join(' | ').slice(0, 300) };
  fs.appendFileSync(out, JSON.stringify(row) + '\n');
  console.log(`${row.case} | ${row.ended ?? `${row.ms} ms | late ${row.lateMs} ms (load ${row.load1}) | ${row.outcome} | reader: ${(row.reader || []).join(',') || 'read'} | next: ${row.nextRead}`}`);
}
