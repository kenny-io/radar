// The page reader inside the web process (`next start`): "Re-check" of tracked links whose pages are served locally,
// through the HTTP action a browser calls, while GET /api/health is asked every 10 ms. For each step: the action's
// answer and time, the slowest health answer meanwhile, the link's status in the database before and after, and the
// page readers that are children of the web server.
//   DATABASE_URL=… node --import tsx .factory/cheerio-users-reader/qa/web/drive.mjs <seed.json> <web port>
import fs from 'node:fs';
import { execFileSync, execFile } from 'node:child_process';
const [seedFile, port] = process.argv.slice(2); const seed = JSON.parse(fs.readFileSync(seedFile, 'utf8'));
const { db, schema } = await import(process.cwd() + '/src/server/db/index.ts');
const { eq } = await import('drizzle-orm');
const base = `http://127.0.0.1:${port}`;
const sh = (cmd, args) => { try { return execFileSync(cmd, args, { encoding: 'utf8' }).trim(); } catch { return ''; } };
const server = sh('lsof', ['-ti', `tcp:${port}`, '-sTCP:LISTEN']).split('\n').filter(Boolean);
const readers = () => server.flatMap(pid => sh('pgrep', ['-P', pid]).split('\n').filter(Boolean)).filter(pid => sh('ps', ['-o', 'command=', '-p', pid]).includes('max-old-space-size=384')).map(pid => ({ pid, rssMb: Math.round((+sh('ps', ['-o', 'rss=', '-p', pid]) || 0) / 1024), cwd: sh('lsof', ['-a', '-p', pid, '-d', 'cwd', '-Fn']).split('\n').find(l => l.startsWith('n'))?.slice(1).split('/').slice(-2).join('/') }));
const serverRss = () => server.map(pid => Math.round((+sh('ps', ['-o', 'rss=', '-p', pid]) || 0) / 1024));
const health = async () => { const t = performance.now(); const r = await fetch(base + '/api/health'); await r.text(); return { ms: performance.now() - t, status: r.status }; };
const act = async (action, input) => { const t = performance.now(); const r = await fetch(`${base}/api/b/${seed.bid}/act`, { method: 'POST', headers: { 'content-type': 'application/json', cookie: seed.cookie, 'x-radar-client': '1', origin: base }, body: JSON.stringify({ action, input, reply: 'rev' }) }); const body = await r.json(); return { http: r.status, ms: Math.round(performance.now() - t), ok: body.ok, data: body.data, error: body.error }; };
const statusOf = async id => (await db.select().from(schema.liveLinks).where(eq(schema.liveLinks.id, id)))[0].status;
async function during(work) {
  let worst = 0, n = 0, bad = 0, on = true;
  const pinger = (async () => { while (on) { try { const h = await health(); worst = Math.max(worst, h.ms); n++; if (h.status !== 200) bad++; } catch { bad++; } await new Promise(r => setTimeout(r, 10)); } })();
  // The readers are looked for without holding this process (a synchronous `ps` here would be counted as the server's delay).
  const ash = (cmd, args) => new Promise(resolve => execFile(cmd, args, { encoding: 'utf8' }, (_e, out) => resolve(String(out || '').trim())));
  let seen = []; let looking = false;
  const watcher = setInterval(async () => { if (looking) return; looking = true; const now = []; for (const pid of server) for (const c of (await ash('pgrep', ['-P', pid])).split('\n').filter(Boolean)) { if ((await ash('ps', ['-o', 'command=', '-p', c])).includes('max-old-space-size=384')) now.push({ pid: c, rssMb: Math.round((+(await ash('ps', ['-o', 'rss=', '-p', c])) || 0) / 1024) }); } if (now.length) seen = now; looking = false; }, 300);
  const value = await work(); on = false; await pinger; clearInterval(watcher);
  return { value, healthRequests: n, slowestHealthMs: Math.round(worst * 10) / 10, healthFailures: bad, readerSeen: seen };
}
const log = row => console.log(JSON.stringify(row));
log({ webServerPids: server, nodeEnv: 'production (next start)', healthOnce: await health(), readersBefore: readers(), serverRssMb: serverRss() });
for (const name of ['good', 'stall', 'oom', 'spans', 'svg', 'big', 'links', 'hundredk', 'control', 'good']) {
  const l = seed.links[name]; const before = await statusOf(l.id);
  const r = await during(() => act('backlinks.recheck', { id: l.id }));
  log({ recheck: name, statusBefore: before, answer: r.value, statusAfter: await statusOf(l.id), healthRequests: r.healthRequests, slowestHealthMs: r.slowestHealthMs, healthFailures: r.healthFailures, readerDuring: r.readerSeen, readersAfter: readers(), serverRssMb: serverRss() });
}
// Six people re-check six stalling pages at once; a seventh re-checks an ordinary page 100 ms later.
const r = await during(async () => { const stalls = Array.from({ length: 6 }, (_, i) => act('backlinks.recheck', { id: seed.links['stall' + i].id })); await new Promise(x => setTimeout(x, 100)); const good = await act('backlinks.recheck', { id: seed.links.good.id }); return { ordinary: good, stalling: (await Promise.all(stalls)).map(s => ({ ms: s.ms, status: s.data?.status })) }; });
log({ concurrent: 'six stalling re-checks, then an ordinary one', ...r.value, healthRequests: r.healthRequests, slowestHealthMs: r.slowestHealthMs, healthFailures: r.healthFailures, readersAfter: readers(), serverRssMb: serverRss() });
log({ serverStillAnswers: await health(), serverPidsNow: sh('lsof', ['-ti', `tcp:${port}`, '-sTCP:LISTEN']).split('\n').filter(Boolean) });
process.exit(0);
