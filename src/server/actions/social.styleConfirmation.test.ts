import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ActCtx } from './define';

const M = vi.hoisted(() => ({ start: vi.fn() }));
vi.mock('../services/social/regenerate', () => ({ startPackRegeneration: M.start, regenerationContentHash: vi.fn() }));
import { actions } from './social';

const definition = actions['social.regeneratePack'];
const ctx = { biz: { id: 'tenant-one' }, bid: 'tenant-one', role: 'Editor' } as ActCtx;
beforeEach(() => { vi.clearAllMocks(); M.start.mockResolvedValue({ jobId: 'job-one' }); });

describe('explicit image style confirmation contract', () => {
  it('forwards a validated style only after the explicit image action', async () => {
    const input = definition.input!.parse({ packId: 'pack-one', kind: 'image', style: 'photography' });
    expect(M.start).not.toHaveBeenCalled();
    await expect(definition.run(ctx, input)).resolves.toEqual({ jobId: 'job-one' });
    expect(M.start).toHaveBeenCalledWith(ctx.biz, { packId: 'pack-one', kind: 'image', style: 'photography' });
    expect(definition.role).toBe('Editor');
  });
  it('preserves the no-override legacy queued request', async () => {
    await definition.run(ctx, definition.input!.parse({ packId: 'pack-one', kind: 'image' }));
    expect(M.start).toHaveBeenCalledWith(ctx.biz, { packId: 'pack-one', kind: 'image' });
  });
  it('canonicalizes duplicate/reordered scopes and forwards selected image or text platforms', async () => {
    await definition.run(ctx, definition.input!.parse({ packId: 'pack-one', kind: 'image', platforms: ['x', 'linkedin', 'x'], style: 'photography' }));
    expect(M.start).toHaveBeenLastCalledWith(ctx.biz, { packId: 'pack-one', kind: 'image', platforms: ['linkedin', 'x'], style: 'photography' });
    await definition.run(ctx, definition.input!.parse({ packId: 'pack-one', kind: 'text', platforms: ['x'] }));
    expect(M.start).toHaveBeenLastCalledWith(ctx.biz, { packId: 'pack-one', kind: 'text', platforms: ['x'] });
  });
  it.each([[], ['mastodon'], ['X'], ['x', 'x', 'x', 'x', 'x', 'x', 'x', 'x', 'x'], 'x'])('rejects invalid scope %j before queuing', platforms => {
    expect(() => definition.input!.parse({ packId: 'pack-one', kind: 'image', platforms })).toThrow();
    expect(M.start).not.toHaveBeenCalled();
  });
  it.each(['custom', 'photo', '', null])('rejects unsupported style %s before queuing', style => {
    expect(() => definition.input!.parse({ packId: 'pack-one', kind: 'image', style })).toThrow();
    expect(M.start).not.toHaveBeenCalled();
  });
  it('rejects a valid image style on text regeneration without reserving a job', async () => {
    const input = definition.input!.parse({ packId: 'pack-one', kind: 'text', style: 'photography' });
    await expect(definition.run(ctx, input)).rejects.toThrow('Image settings apply only to image regeneration.');
    expect(M.start).not.toHaveBeenCalled();
  });
  it('returns a start failure without retrying or losing the requested style', async () => {
    M.start.mockRejectedValueOnce(new Error('regeneration busy'));
    const input = definition.input!.parse({ packId: 'pack-one', kind: 'image', style: 'illustration', prompt: 'Keep the current blue lighting.' });
    await expect(definition.run(ctx, input)).rejects.toThrow('regeneration busy');
    expect(M.start).toHaveBeenCalledTimes(1);
    expect(input.style).toBe('illustration');
  });
});
