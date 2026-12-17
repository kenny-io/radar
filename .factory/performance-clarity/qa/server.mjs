// PC-4 QA: the real app (next dev) against the isolated local database. No worker is started, so no collection job runs.
// Usage (repo root): QA_SCRATCH=<dir> node .factory/performance-clarity/qa/server.mjs [port] [cwd]
// Provider keys are deliberately absent and RADAR_DEV_STUBS=1 swaps every external provider for a local stub.
import fs from 'node:fs/promises';
import crypto from 'node:crypto';
import { spawn } from 'node:child_process';
const scratch = process.env.QA_SCRATCH; if (!scratch) throw new Error('QA_SCRATCH is required');
const port = process.argv[2] || '3871'; const cwd = process.argv[3] || process.cwd();
const { databaseUrl } = JSON.parse(await fs.readFile(scratch + '/fixture.json', 'utf8'));
const env = { PATH: process.env.PATH, HOME: process.env.HOME, TMPDIR: process.env.TMPDIR, NODE_ENV: 'development', DATABASE_URL: databaseUrl, RADAR_DEV_STUBS: '1', RADAR_BILLING: 'off', RADAR_FAILURE_ALERTS: 'off', RADAR_SECRET_KEY: crypto.randomBytes(24).toString('hex'), APP_URL: 'http://localhost:' + port, NEXT_DIST_DIR: '.next-pc-qa', NEXT_TELEMETRY_DISABLED: '1' };
const child = spawn(process.execPath, ['node_modules/next/dist/bin/next', 'dev', '-p', port], { env, cwd, stdio: 'inherit' });
child.on('exit', code => { process.exitCode = code ?? 1; }); process.on('SIGTERM', () => child.kill('SIGTERM')); process.on('SIGINT', () => child.kill('SIGINT'));
