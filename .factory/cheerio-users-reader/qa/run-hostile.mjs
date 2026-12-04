// Runs hostile.mjs cases one after another, each in its own process, and appends one JSON line per case to the file
// given. A case that has not printed its line after the limit is killed and recorded as such.
//   node .factory/cheerio-users-reader/qa/run-hostile.mjs <out.jsonl> [filter substring] [limit seconds, default 60]
// QA_ROOT and the working directory decide which checkout is under test.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
const here = path.dirname(new URL(import.meta.url).pathname);
const [out, filter = '', limitArg] = process.argv.slice(2); const limit = (+limitArg || 60) * 1000;
const list = spawnSync(process.execPath, ['--import', 'tsx', path.join(here, 'hostile.mjs'), '--list'], { encoding: 'utf8', maxBuffer: 64 << 20 });
if (list.status !== 0) { console.error(list.stderr); process.exit(1); }
const names = list.stdout.trim().split('\n').map(l => JSON.parse(l)).filter(c => c.name.includes(filter));
for (const c of names) {
  const began = Date.now();
  const r = spawnSync(process.execPath, ['--expose-gc', '--import', 'tsx', path.join(here, 'hostile.mjs'), c.name], { encoding: 'utf8', timeout: limit, killSignal: 'SIGKILL', maxBuffer: 64 << 20 });
  const line = r.stdout.trim().split('\n').filter(l => l.startsWith('{')).pop();
  const row = line ? JSON.parse(line) : { case: c.name, root: path.basename(process.env.QA_ROOT || process.cwd()), ended: r.error?.code === 'ETIMEDOUT' ? `no answer after ${limit / 1000} s: process killed by the runner` : `process ended: ${r.signal || 'exit ' + r.status}`, wallMs: Date.now() - began, stderr: String(r.stderr).split('\n').filter(l => /FATAL|Error|heap/.test(l)).slice(0, 3).join(' | ').slice(0, 300) };
  fs.appendFileSync(out, JSON.stringify(row) + '\n');
  console.log(`${row.case} | ${row.ended ?? `${row.ms} ms | late ${row.lateMs} ms | ${row.outcome} | reader: ${row.reader.join(',') || 'read'} | reader ${row.readerRssMb} MB, caller ${row.callerRssMb} MB, held ${row.callerHeldMb} MB | next: ${row.nextRead}`}`);
}
