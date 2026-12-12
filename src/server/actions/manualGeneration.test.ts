import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { manualGeneration } from './define';
import { RadarError } from '../errors';
import { reportFailure, withFailureContext } from '../observability/failures';

const { deliver } = vi.hoisted(() => ({ deliver: vi.fn() }));
vi.mock('../observability/delivery', () => ({ persistAndDeliverAlert: deliver }));

beforeEach(() => {
  vi.stubEnv('RADAR_FAILURE_ALERTS', 'on');
  vi.stubEnv('RADAR_DEV_STUBS', '0');
  vi.spyOn(console, 'error').mockImplementation(() => {});
  deliver.mockClear();
});
afterEach(() => { vi.unstubAllEnvs(); vi.restoreAllMocks(); });

it('emails once when a requested rewrite fails, including the provider detail', async () => {
  const error = Object.assign(new Error('Provider unavailable'), { status: 503 });
  await withFailureContext({ source: 'action', operation: 'article.rewrite' }, async () => {
    const generate = async () => {
      await reportFailure(error, { source: 'ai', operation: 'article.rewrite', provider: 'test-provider' });
      throw error;
    };
    await expect(manualGeneration(generate(), 'article.rewrite', 'business', 'entry')).rejects.toBe(error);
    await reportFailure(error, { source: 'http', operation: 'POST /api/b/business/act' });
  });
  expect(deliver).toHaveBeenCalledTimes(1);
  expect(deliver.mock.calls[0][0]).toMatchObject({ disposition: 'manual-intervention', context: { businessId: 'business', ref: 'entry', provider: 'test-provider' } });
});

it('stays quiet when generation recovers or input is refused', async () => {
  const generate = async () => {
    await reportFailure(new Error('First provider unavailable'), { source: 'ai', operation: 'article.rewrite', retrying: true });
    return 'recovered text';
  };
  await expect(manualGeneration(generate(), 'article.rewrite', 'business', 'entry')).resolves.toBe('recovered text');
  const denied = new RadarError('Permission denied', 403);
  await expect(manualGeneration(Promise.reject(denied), 'article.rewrite', 'business', 'entry')).rejects.toBe(denied);
  expect(deliver).not.toHaveBeenCalled();
});
