import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
const state = vi.hoisted(() => ({ job: null as any, updates: [] as any[], rowCount: 1, deliver: vi.fn(async (..._args: any[]) => {}) }));
vi.mock('../db', () => ({
  // `businesses` is read by the queue's deleted check before a job runs; the row this mock returns has no `status`, so it is not deleted.
  schema: { jobs: { id: 'id', lockedBy: 'lockedBy', status: 'status' }, businesses: { id: 'id', status: 'status' } }, pool: {},
  db: {
    select: () => ({ from: () => ({ where: () => ({ limit: async () => state.job ? [state.job] : [] }) }) }),
    update: () => ({ set: (values: any) => ({ where: async () => { state.updates.push(values); return { rowCount: state.rowCount }; } }) }),
  },
}));
vi.mock('../workspace', () => ({ bump: vi.fn(async (..._args: any[]) => {}) }));
vi.mock('../events', () => ({ JOB_OUTCOME: {}, jobProducedOutcome: () => false, trackSoon: vi.fn() }));
vi.mock('../billing/access', () => ({ bizAccess: vi.fn(async () => true) }));
vi.mock('../flags', () => ({ billingFlag: () => false, billingFlagNeedsEmail: () => false }));
vi.mock('../observability/delivery', () => ({ persistAndDeliverAlert: state.deliver }));
import { defineJob, runJobNow } from './queue';
import { reportFailure } from '../observability/failures';

beforeEach(() => {
  vi.stubEnv('NODE_ENV', 'test'); vi.stubEnv('RADAR_FAILURE_ALERTS', 'on'); vi.stubEnv('RADAR_DEV_STUBS', '0');
  state.rowCount = 1; state.updates.length = 0; state.deliver.mockClear();
  state.job = { id: 'job-id', kind: 'test.observability', businessId: 'biz', ref: 'article-id', attempts: 1, maxAttempts: 3, payload: {} };
  vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => { vi.unstubAllEnvs(); vi.restoreAllMocks(); });

describe('job failure observability', () => {
  it('logs a failed attempt that will be retried without alerting, and schedules the retry', async () => {
    defineJob({ kind: state.job.kind, terminalFailureEmail: true, run: async () => { throw new Error('provider exhausted credits'); } });
    await runJobNow(state.job.id);
    expect(state.deliver).not.toHaveBeenCalled();
    const logged = vi.mocked(console.error).mock.calls.filter(c => c[0] === '[radar.failure]').map(c => JSON.parse(c[1] as string));
    expect(logged).toHaveLength(1);
    expect(logged[0]).toMatchObject({ rootOperation: state.job.kind, context: { businessId: 'biz', ref: 'article-id', jobId: 'job-id', attempt: 1, maxAttempts: 3, retrying: true } });
    expect(state.updates).toContainEqual(expect.objectContaining({ status: 'queued', runAt: expect.any(Date) }));
  });
  it('reports a terminal attempt and retains client-safe failed state', async () => {
    state.job.attempts = 3;
    defineJob({ kind: state.job.kind, terminalFailureEmail: true, run: async () => { throw new Error('internal provider failure'); } });
    await runJobNow(state.job.id);
    expect(state.deliver).toHaveBeenCalledTimes(1);
    expect(state.deliver.mock.calls[0][0]).toMatchObject({ context: { attempt: 3, maxAttempts: 3, retrying: false } });
    expect(state.updates).toContainEqual(expect.objectContaining({ status: 'failed', error: 'Radar couldn’t finish this. Try again.' }));
  });
  it('does not send after losing ownership of the terminal transition', async () => {
    state.job.attempts = 3; state.rowCount = 0;
    defineJob({ kind: state.job.kind, terminalFailureEmail: true, run: async () => { throw new Error('No longer owned'); } });
    await runJobNow(state.job.id);
    expect(state.deliver).not.toHaveBeenCalled();
  });
  it('emails only after the failed state was accepted by the database', async () => {
    state.job.attempts = 3;
    let statusWhenSent: string | undefined;
    state.deliver.mockImplementationOnce(async () => { statusWhenSent = state.updates.at(-1)?.status; });
    defineJob({ kind: state.job.kind, terminalFailureEmail: true, run: async () => { throw new Error('Permanent outcome'); } });
    await runJobNow(state.job.id);
    expect(statusWhenSent).toBe('failed');
  });
  it('leaves work owned by a reconciler in diagnostics even after the job stops retrying', async () => {
    state.job.attempts = 3;
    defineJob({ kind: state.job.kind, run: async () => { throw new Error('Cron will recover'); } });
    await runJobNow(state.job.id);
    expect(state.deliver).not.toHaveBeenCalled();
    expect(state.updates).toContainEqual(expect.objectContaining({ status: 'failed' }));
  });
  it.each(['done', 'queued'])('releases long deadlines as soon as the attempt settles (%s)', async status => {
    vi.useFakeTimers();
    try {
      defineJob({ kind: state.job.kind, timeoutMs: 20 * 60_000, run: async () => {
        if (status === 'queued') throw new Error('retry');
      } });
      for (let i = 0; i < 100; i++) await runJobNow(state.job.id);
      expect(state.updates).toHaveLength(100);
      expect(state.updates.every(update => update.status === status)).toBe(true);
      expect(vi.getTimerCount()).toBe(0);
    } finally {
      vi.useRealTimers();
    }
  });
  it('does not page for a queue deadline while the final handler can still finish', async () => {
    state.job.attempts = 3;
    let finish!: () => void;
    defineJob({ kind: state.job.kind, terminalFailureEmail: true, timeoutMs: 1, run: () => new Promise<void>(resolve => { finish = resolve; }) });
    await runJobNow(state.job.id);
    finish();
    expect(state.deliver).not.toHaveBeenCalled();
    expect(state.updates).toContainEqual(expect.objectContaining({ status: 'failed' }));
  });
  it('does not recursively page for an alert-delivery job failure', async () => {
    state.job.kind = 'observability.alert'; state.job.businessId = null;
    defineJob({ kind: state.job.kind, terminalFailureEmail: true, run: async () => { throw new Error('Resend down'); } }); await runJobNow(state.job.id);
    expect(state.deliver).not.toHaveBeenCalled(); expect(state.updates).toContainEqual(expect.objectContaining({ status: 'queued' }));
  });
  const logged = () => vi.mocked(console.error).mock.calls.filter(c => c[0] === '[radar.failure]').map(c => JSON.parse(c[1] as string));
  it('every provider failing inside an attempt that will be retried is logged, not alerted; the last attempt alerts once', async () => {
    const error = Object.assign(new Error('Provider down'), { status: 503 });
    defineJob({ kind: state.job.kind, terminalFailureEmail: true, run: async () => { await reportFailure(error, { source: 'ai', operation: 'article.outline', provider: 'openrouter', retrying: false }); throw error; } });
    await runJobNow(state.job.id);
    expect(state.deliver).not.toHaveBeenCalled(); expect(logged()).toHaveLength(1);
    expect(state.updates).toContainEqual(expect.objectContaining({ status: 'queued' }));
    state.job.attempts = 3; await runJobNow(state.job.id);
    expect(state.deliver).toHaveBeenCalledTimes(1);
    expect(state.deliver.mock.calls[0][0]).toMatchObject({ rootOperation: state.job.kind, context: { operation: 'article.outline', provider: 'openrouter', jobId: 'job-id' } });
    expect(state.updates).toContainEqual(expect.objectContaining({ status: 'failed' }));
  });
  it('a retried attempt drops the alert for the failure being retried, wrapped or not, and logs the failure it worked around', async () => {
    const provider = Object.assign(new Error('Provider down'), { status: 503 });
    defineJob({ kind: state.job.kind, terminalFailureEmail: true, run: async () => {
      await reportFailure(new Error('Image provider down, template used'), { source: 'image', operation: 'image.generate', degraded: true });
      await reportFailure(provider, { source: 'ai', operation: 'article.outline', retrying: false });
      throw Object.assign(new Error('Radar failed'), { cause: provider });
    } });
    await runJobNow(state.job.id);
    expect(state.deliver).not.toHaveBeenCalled(); expect(logged().some(event => event.context.operation === 'image.generate')).toBe(true);
    expect(state.updates).toContainEqual(expect.objectContaining({ status: 'queued' }));
  });
  it('a successful fallback stays in diagnostics when the job finishes', async () => {
    let during = -1;
    defineJob({ kind: state.job.kind, terminalFailureEmail: true, run: async () => { await reportFailure(new Error('Reddit did not respond'), { source: 'brief', operation: 'brief.source', provider: 'Reddit', degraded: true }); during = state.deliver.mock.calls.length; return { ok: true }; } });
    await runJobNow(state.job.id);
    expect(during).toBe(0); expect(state.deliver).not.toHaveBeenCalled();
    expect(logged()[0]).toMatchObject({ context: { operation: 'brief.source', degraded: true } });
    expect(state.updates).toContainEqual(expect.objectContaining({ status: 'done' }));
  });
  it('an attempt that ends the job for good alerts at once, even with attempts left', async () => {
    const { PermanentJobError } = await import('./queue');
    defineJob({ kind: state.job.kind, terminalFailureEmail: true, run: async () => { await reportFailure(new Error('Provider rejected the request'), { source: 'ai', operation: 'article.outline' }); throw new PermanentJobError('This cannot be retried.'); } });
    await runJobNow(state.job.id);
    expect(state.deliver.mock.calls.map(c => (c[0] as any).context.operation)).toEqual([state.job.kind]);
    expect(state.updates).toContainEqual(expect.objectContaining({ status: 'failed' }));
  });
  it('a report made in the job\'s scope after the attempt was settled is not lost', async () => {
    // A timed-out handler keeps running in the job's async scope after the queue has moved on.
    defineJob({ kind: state.job.kind, terminalFailureEmail: true, run: async () => { setTimeout(() => { void reportFailure(new Error('late failure'), { source: 'system', operation: 'late.work' }); }, 20); return null; } });
    await runJobNow(state.job.id); expect(state.deliver).not.toHaveBeenCalled();
    await vi.waitFor(() => expect(logged()).toHaveLength(1));
    expect(state.deliver).not.toHaveBeenCalled(); expect(logged()[0]).toMatchObject({ context: { operation: 'late.work', jobId: 'job-id' } });
  });
});
