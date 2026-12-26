import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { defineJob, startWorker } from './queue';

const state = vi.hoisted(() => ({
  job: { id: 'job', kind: 'test.idle', attempts: 1, maxAttempts: 1, payload: {} },
  query: vi.fn(async (): Promise<{ rows: { id: string }[] }> => ({ rows: [] })),
  write: vi.fn(async (_values: unknown) => ({ rowCount: 1 })),
  report: vi.fn(async () => {}),
}));
vi.mock('../db', () => ({
  schema: { jobs: { id: 'id', status: 'status', lockedBy: 'lockedBy', lockedAt: 'lockedAt' } },
  pool: { query: state.query },
  db: {
    select: () => ({ from: () => ({ where: () => ({ limit: async () => [state.job] }) }) }),
    update: () => ({ set: (values: unknown) => ({ where: () => state.write(values) }) }),
  },
}));
vi.mock('../workspace', () => ({ bump: vi.fn() }));
vi.mock('../events', () => ({ JOB_OUTCOME: {}, jobProducedOutcome: () => false, trackSoon: vi.fn() }));
vi.mock('../billing/access', () => ({ bizAccess: vi.fn() }));
vi.mock('../observability/failures', () => ({
  withFailureContext: (_context: unknown, fn: () => Promise<void>) => fn(),
  reportFailure: state.report,
}));

beforeEach(() => { vi.useFakeTimers({ now: 0 }); vi.clearAllMocks(); });
afterEach(() => { vi.useRealTimers(); });

it('backs off idle claims while keeping the heartbeat and stale recovery running', async () => {
  const worker = await startWorker();
  await vi.advanceTimersByTimeAsync(60_000);
  expect(state.query).toHaveBeenCalledTimes(32);
  expect(state.write).toHaveBeenCalledTimes(7); // startup plus three heartbeats and three recoveries
  await worker.stop();
  await vi.advanceTimersByTimeAsync(20_000);
  expect(state.query).toHaveBeenCalledTimes(33); // lock handback only
  expect(state.write).toHaveBeenCalledTimes(7);
});

it('picks up work within two seconds of an idle poll and immediately looks for more', async () => {
  const run = vi.fn(async () => {});
  defineJob({ kind: state.job.kind, run });
  const worker = await startWorker({ concurrency: 2 });
  await vi.advanceTimersByTimeAsync(2800);
  state.query.mockResolvedValueOnce({ rows: [state.job] });
  await vi.advanceTimersByTimeAsync(2000);
  expect(run).toHaveBeenCalledOnce();
  expect(state.query).toHaveBeenCalledTimes(6);
  await vi.advanceTimersByTimeAsync(400);
  expect(state.query).toHaveBeenCalledTimes(7);
  await worker.stop();
});

it('reports failed claims and retries after 400 ms even after a long idle period', async () => {
  const worker = await startWorker();
  await vi.advanceTimersByTimeAsync(2800);
  state.query.mockRejectedValueOnce(new Error('offline'));
  await vi.advanceTimersByTimeAsync(2000);
  expect(state.report).toHaveBeenCalledWith(expect.any(Error), expect.objectContaining({ operation: 'worker.claim' }));
  const before = state.query.mock.calls.length;
  await vi.advanceTimersByTimeAsync(400);
  expect(state.query).toHaveBeenCalledTimes(before + 1);
  await worker.stop();
});

it('keeps polling spare slots at 400 ms while a job is active', async () => {
  let finish!: () => void;
  defineJob({ kind: state.job.kind, run: () => new Promise<void>(resolve => { finish = resolve; }) });
  state.query.mockResolvedValueOnce({ rows: [state.job] });
  const worker = await startWorker({ concurrency: 2 });
  await vi.advanceTimersByTimeAsync(2000);
  expect(state.query).toHaveBeenCalledTimes(7);
  finish();
  await worker.stop();
});
