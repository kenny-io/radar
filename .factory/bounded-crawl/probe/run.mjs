// Runs each case of a list in its own process with a time limit and prints one JSON row per case.
//   node .factory/bounded-crawl/probe/run.mjs <list>.mjs [limit in seconds, default 120] > evidence/<name>.jsonl
// A case that is still running at the limit is killed and recorded as such.
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const here = path.dirname(fileURLToPath(import.meta.url));
const { default: cases } = await import(path.resolve(process.argv[2]));
const limit = Number(process.argv[3] || 120) * 1000;
for (const c of cases) {
  await new Promise(done => {
    const child = spawn(process.execPath, ['--import', 'tsx', path.join(here, c.file ?? 'case.mjs'), JSON.stringify({ ...c, reportAt: c.reportAt ?? limit - 5000 })], { stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '', err = ''; child.stdout.on('data', d => { out += d; }); child.stderr.on('data', d => { err += d; });
    const timer = setTimeout(() => child.kill('SIGKILL'), limit);
    child.on('exit', (status, signal) => { clearTimeout(timer); const rows = out.split('\n').filter(l => l.startsWith('{')); if (rows.length) console.log(rows.join('\n')); else console.log(JSON.stringify({ ...c, killedAtMs: signal ? limit : undefined, exit: status, signal, stderr: err.slice(-300) })); done(); });
  });
}
