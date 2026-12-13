import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { env } from '../env';
import { parseChange, verifyChange } from './byokValidation';
import { byokAvailable, readByok, sealByok } from './byokKeys';

const openrouter = 'sk-or-v1-' + 'a'.repeat(64);
const elevenlabs = 'sk_' + 'b'.repeat(48);
const flags = { isProd: env.isProd, devStubs: env.devStubs };

describe('customer key validation', () => {
  const call = vi.fn();
  beforeEach(() => {
    env.devStubs = false;
    vi.stubGlobal('fetch', call.mockReset());
  });
  afterEach(() => {
    Object.assign(env, flags);
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it('checks only the submitted credentials at fixed origins without generation, redirects or caches', async () => {
    call.mockResolvedValueOnce(Response.json({ data: { label: 'test', limit_remaining: null } }))
      .mockResolvedValueOnce(Response.json({ tier: 'free' }));
    await verifyChange(parseChange({ openrouter: ' ' + openrouter + ' ', elevenlabs }));
    expect(call).toHaveBeenCalledTimes(2);
    expect(call).toHaveBeenNthCalledWith(1, 'https://openrouter.ai/api/v1/key', expect.objectContaining({
      headers: { authorization: 'Bearer ' + openrouter }, redirect: 'error', cache: 'no-store',
    }));
    expect(call).toHaveBeenNthCalledWith(2, 'https://api.elevenlabs.io/v1/user/subscription', expect.objectContaining({
      headers: { 'xi-api-key': elevenlabs }, redirect: 'error', cache: 'no-store',
    }));
    await verifyChange({ elevenlabs: null });
    expect(call).toHaveBeenCalledTimes(2);
  });

  it('rejects unknown fields, damaged and swapped keys without including any input in errors', () => {
    for (const input of [{ openrouter: elevenlabs }, { elevenlabs: openrouter }, { openrouter, [elevenlabs]: true }, { openrouter: openrouter + '\nx' }, {}]) {
      let error;
      try { parseChange(input); } catch (e) { error = e; }
      expect(error).toMatchObject({ status: 400 });
      expect(JSON.stringify(error)).not.toContain(openrouter);
      expect(JSON.stringify(error)).not.toContain(elevenlabs);
    }
    expect(call).not.toHaveBeenCalled();
  });

  it('does not persist credentials on ambiguous authentication, disabled keys or a depleted cap', async () => {
    for (const data of [{ label: 'x', is_management_key: true }, { label: 'x', disabled: true },
      { label: 'x', expires_at: '2000-01-01' }, { label: 'x', limit_remaining: 0 }]) {
      call.mockResolvedValueOnce(Response.json({ data }));
      await expect(verifyChange({ openrouter })).rejects.toMatchObject({ status: 400 });
    }
    call.mockResolvedValueOnce(Response.json({}));
    await expect(verifyChange({ openrouter })).rejects.toMatchObject({ status: 503 });
  });

  it('drops upstream error bodies and thrown messages for both providers', async () => {
    for (const [name, key] of Object.entries({ openrouter, elevenlabs })) {
      call.mockResolvedValueOnce(new Response(key, { status: 401 })).mockRejectedValueOnce(new Error(key));
      for (const status of [400, 503]) {
        const err = await verifyChange({ [name]: key }).catch(e => e);
        expect(err).toMatchObject({ status });
        expect(JSON.stringify(err)).not.toContain(key);
        expect(err.cause).toBeUndefined();
      }
    }
  });

  it('requires opt-in for production enrollment and never stubs real key verification there', async () => {
    env.isProd = env.devStubs = true;
    vi.stubEnv('RADAR_BYOK', '');
    expect(byokAvailable()).toBe(false);
    vi.stubEnv('RADAR_BYOK', 'on');
    expect(byokAvailable()).toBe(true);
    call.mockResolvedValueOnce(new Response(null, { status: 401 }));
    await expect(verifyChange({ openrouter })).rejects.toMatchObject({ status: 400 });
  });

  it('binds ciphertext to its owner and refuses to decrypt invalid or missing envelopes', () => {
    const encrypted = sealByok('owner', { openrouter, elevenlabs });
    expect(encrypted).not.toContain(openrouter);
    expect(readByok('owner', encrypted)).toEqual({ openrouter, elevenlabs });
    for (const other of [encrypted, null, 'garbage', 'v1.invalid.input.data'])
      expect(() => readByok('someone else', other)).toThrow(expect.objectContaining({ code: 'byok_unavailable' }));
  });
});
