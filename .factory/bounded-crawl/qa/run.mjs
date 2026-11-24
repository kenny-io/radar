// Runs every case of a probe (or those whose name contains a filter), each in its own process with a time limit, and
// prints one JSON row per case. A case still running at the limit says how far it got five seconds before, and is killed.
//   node .factory/bounded-crawl/qa/run.mjs <probe>.mjs [limit in seconds, default 150] [filter] >> evidence/<name>.jsonl
import { spawn, execFileSync } from 'node:child_process';
import path from 'node:path';
const probe = path.resolve(process.argv[2]); const limit = Number(process.argv[3] || 150) * 1000; const filter = process.argv[4];
const names = JSON.parse(execFileSync(process.execPath, ['--import', 'tsx', probe, '--list'], { encoding: 'utf8' })).filter(n => !filter || n.includes(filter));
for (const name of names) {
  await new Promise(done => {
    const child = spawn(process.execPath, ['--import', 'tsx', probe, name], { stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, QA_REPORT_AT: String(limit - 5000) } });
    let out = '', err = ''; child.stdout.on('data', d => { out += d; }); child.stderr.on('data', d => { err += d; });
    const timer = setTimeout(() => child.kill('SIGKILL'), limit);
    child.on('exit', (status, signal) => { clearTimeout(timer); const rows = out.split('\n').filter(l => l.startsWith('{')); if (rows.length) console.log(rows.join('\n')); else console.log(JSON.stringify({ case: name, killedAtMs: signal ? limit : undefined, exit: status, signal, stderr: err.slice(-400) })); done(); });
  });
}
