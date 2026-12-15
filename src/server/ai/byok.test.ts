// Exercise the real adapters and recorder with an owner-key resolver, provider HTTP and persistence replaced.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { env } from '../env';
import { RadarError } from '../errors';
import { run } from './index';
import { markOpenrouterDown, openrouterDown, openrouterTripped, resetOpenrouterState } from './adapters/openrouter';
import { defaultArticleImageStyle, generatePhotoRaw, imageModelConfigured } from '../services/images';
import { askEngine } from '../services/visibility/engines';
import { sourceFor } from '../services/brief/sources';
import { narrationFor } from '../services/social/media/narration';
import type { Plan } from '../services/social/media/model';

const M = vi.hoisted(() => ({
  report: vi.fn(), rows: [] as any[], keys: vi.fn(), fetch: vi.fn(), query: vi.fn(),
}));
vi.mock('../billing/byokKeys', () => ({ getBusinessByok: M.keys }));
vi.mock('../db', () => ({
  db: {
    select: () => ({ from: () => ({ where: () => ({ limit: async () => [{ ai: {}, status: 'active' }] }) }) }),
    insert: () => ({ values: async (row: any) => { M.rows.push(row); } }),
  },
  schema: { aiCalls: {}, businesses: {} }, pool: { query: M.query },
}));
vi.mock('../observability/failures', () => ({ reportFailure: M.report }));
vi.mock('../services/storage', () => ({}));
vi.mock('../services/social/media/db', () => ({
  transaction: (fn: (tx: unknown) => Promise<any>) => fn({}), query: M.query,
}));

const saved = { ...env };
const A = 'customer-router-token-one', B = 'customer-router-token-two', VOICE = 'customer-voice-token';
const HOUSE = 'managed-router-token';
const answer = (text: string) => Response.json({ choices: [{ message: { content: text }, finish_reason: 'stop' }], usage: { prompt_tokens: 11, completion_tokens: 9, cost: 1 } });
const denied = (status = 401) => Response.json({ error: { code: status, message: 'Invalid account key ' + A } }, { status });
const write = (businessId: string) => run('writing', { purpose: 'article.draft', prompt: businessId }, { businessId, retries: 0 });
const image = (bid: string) => generatePhotoRaw({ bid, kind: 'hero', w: 1200, h: 628, style: 'illustration', seed: 2, brand: { primary: '#fff', secondary: '#222' }, name: 'Example', headline: 'Hello' });
const visibility = (bid: string) => askEngine('ChatGPT', 'question', { stub: { bid, profile: {}, pages: [], manual: false } });
const brief = (bid: string) => sourceFor('linkedin')({
  bid, profile: { audience: { segments: [], buyers: [], needs: [] }, business: { name: 'Example' } },
  plan: { queries: ['query'], competitors: [] }, sinceMs: Date.now(), onRead: vi.fn(), setSub: vi.fn(),
} as any);
const narration = (bid: string, guard: () => Promise<void> = async () => {}) => narrationFor(bid, { scenes: [{ narration: 'A tiny example.' }] } as Plan, guard, new AbortController().signal);
const auths = () => M.fetch.mock.calls.map(([, init]) => init.headers.authorization);

beforeEach(() => {
  vi.resetAllMocks();
  M.rows.length = 0;
  resetOpenrouterState();
  Object.assign(env, {
    devStubs: false, openrouterKey: HOUSE, openaiKey: 'managed-oa', anthropicKey: 'managed-an', xaiKey: 'managed-x',
    perplexityKey: 'managed-pp', geminiKey: 'managed-gm', elevenlabsKey: 'managed-voice', openrouterModelMap: '', openrouterVisModels: '',
  });
  vi.stubEnv('RADAR_AI_TIERS', '');
  M.keys.mockImplementation(async bid => bid === 'managed' ? null : bid === 'a' ? { openrouter: A, elevenlabs: VOICE } : { openrouter: B });
  M.query.mockResolvedValue({ rows: [{ id: 'voice-id', checkpoint: {} }], rowCount: 1 });
  vi.stubGlobal('fetch', M.fetch);
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => { Object.assign(env, saved); vi.unstubAllGlobals(); vi.unstubAllEnvs(); vi.restoreAllMocks(); });

function privateDiagnostics() {
  const errors = M.report.mock.calls.map(([error, context]) => [error.message, error.stack, error.cause, context]);
  const logs = JSON.stringify([M.rows, errors, vi.mocked(console.warn).mock.calls, vi.mocked(console.error).mock.calls, M.query.mock.calls]);
  for (const secret of [A, B, VOICE, HOUSE]) expect(logs).not.toContain(secret);
}

describe('owner-funded AI', () => {
  it('keeps credentials and spending separate under concurrent worker and managed requests', async () => {
    M.fetch.mockImplementation(async (_url, init) => {
      const body = JSON.parse(init.body);
      await Promise.resolve();
      return answer(body.messages[0].content);
    });
    const results = await Promise.all(['a', 'managed', 'b'].map(write));
    expect(results.map(r => r.provider)).toEqual(['openrouter-byok', 'openrouter', 'openrouter-byok']);
    const keys: Record<string, string> = { a: A, b: B, managed: HOUSE };
    for (const [url, init] of M.fetch.mock.calls) {
      const bid = JSON.parse(init.body).messages[0].content;
      expect(url).toBe('https://openrouter.ai/api/v1/chat/completions');
      expect(init.headers.authorization).toBe('Bearer ' + keys[bid]);
      expect(init.redirect).toBe('error');
      expect(init.body).not.toContain(keys[bid]);
    }
    expect(M.rows).toHaveLength(3);
    for (const row of M.rows) expect(row).toMatchObject({ costUsd: row.businessId === 'managed' ? 1 : 0, inputTokens: 11, ok: true });
    privateDiagnostics();
  });
  it('allows model fallback only on the same account, even during a house cooldown', async () => {
    markOpenrouterDown('managed cooldown');
    M.fetch.mockResolvedValueOnce(Response.json({ error: 'unknown model' }, { status: 404 })).mockResolvedValueOnce(answer('second model'));
    await expect(write('a')).resolves.toMatchObject({ text: 'second model', provider: 'openrouter-byok' });
    expect(auths()).toEqual(['Bearer ' + A, 'Bearer ' + A]);
    expect(openrouterDown()).toBe(true);
  });
  it('runs search and structuring with the same customer token even when Radar has a Perplexity key', async () => {
    M.fetch.mockResolvedValueOnce(answer('No matches')).mockResolvedValueOnce(answer('{"threads":[]}'));
    await expect(brief('a')).resolves.toEqual([]);
    expect(auths()).toEqual(['Bearer ' + A, 'Bearer ' + A]);
    expect(M.fetch.mock.calls.map(([url]) => new URL(url).hostname)).toEqual(['openrouter.ai', 'openrouter.ai']);
    expect(JSON.parse(M.fetch.mock.calls[0][1].body).tools).toEqual([{ type: 'openrouter:web_search' }]);
    expect(JSON.parse(M.fetch.mock.calls[1][1].body).response_format.type).toBe('json_schema');
  });
  it('applies Grok search limits on a customer key without retrying on managed credentials', async () => {
    M.fetch.mockResolvedValueOnce(denied(402));
    await expect(askEngine('Grok', 'question', { stub: { bid: 'a', profile: {}, pages: [], manual: false } })).rejects.toThrow();
    expect(auths()).toEqual(['Bearer ' + A]);
    expect(JSON.parse(M.fetch.mock.calls[0][1].body)).toMatchObject({ model: 'x-ai/grok-4.7', max_tool_calls: 2, tools: [{ parameters: { max_total_results: 10 } }] });
    expect(M.rows).toMatchObject([{ businessId: 'a', provider: 'openrouter-byok', costUsd: 0, ok: false }]);
    expect(openrouterDown()).toBe(false);
    privateDiagnostics();
  });
  it('serves images and visibility without any managed OpenRouter or image route', async () => {
    Object.assign(env, { openrouterKey: '', openaiKey: '', xaiKey: '' });
    M.fetch.mockResolvedValueOnce(Response.json({ data: [{ b64_json: Buffer.from('test image').toString('base64') }] })).mockResolvedValueOnce(answer('visibility'));
    expect(await defaultArticleImageStyle('a')).toBe('illustration');
    expect(await defaultArticleImageStyle('managed')).toBe('illustration');
    expect(await imageModelConfigured('a')).toBe(true);
    expect(await imageModelConfigured('managed')).toBe(false);
    expect((await image('a')).toString()).toBe('test image');
    await expect(visibility('b')).resolves.toMatchObject({ text: 'visibility' });
    expect(auths()).toEqual(['Bearer ' + A, 'Bearer ' + B]);
    expect(M.rows.map(r => [r.task, r.provider, r.costUsd])).toEqual([['image', 'openrouter-byok', 0], ['visibility', 'openrouter-byok', 0]]);
  });
  it('bounds owner-funded visibility and rejects a partial result without falling back to managed credentials', async () => {
    M.fetch.mockResolvedValueOnce(Response.json({
      choices: [{ message: { content: 'partial answer' }, finish_reason: 'length' }],
      usage: { completion_tokens: 8192, cost: 0.08 },
    }));
    await expect(visibility('a')).rejects.toMatchObject({ truncated: true });
    expect(auths()).toEqual(['Bearer ' + A]);
    expect(JSON.parse(M.fetch.mock.calls[0][1].body).max_tokens).toBe(8192);
    expect(M.rows).toMatchObject([{ provider: 'openrouter-byok', ok: false, outputTokens: 8192, costUsd: 0 }]);
    privateDiagnostics();
  });
  it('never tries managed providers or opens shared breakers on key or credit errors', async () => {
    M.fetch.mockImplementation(async () => denied(402));
    await expect(write('a')).rejects.toMatchObject({ code: 'byok_unavailable' });
    await expect(visibility('a')).rejects.toThrow('available credits');
    await expect(image('a')).rejects.toMatchObject({ code: 'byok_unavailable' });
    expect(auths()).toEqual(Array(3).fill('Bearer ' + A));
    expect(openrouterDown()).toBe(false);
    expect(openrouterTripped()).toBe(false);
    M.fetch.mockResolvedValueOnce(answer('managed'));
    await expect(write('managed')).resolves.toMatchObject({ text: 'managed', provider: 'openrouter' });
    expect(auths().at(-1)).toBe('Bearer ' + HOUSE);
    privateDiagnostics();
  });
  it('does not log echoed keys on effort retries or disable effort on other accounts', async () => {
    M.fetch.mockResolvedValueOnce(Response.json({ error: 'reasoning effort ' + A }, { status: 400 })).mockResolvedValueOnce(answer('one')).mockResolvedValueOnce(answer('two'));
    await write('a');
    await write('b');
    expect(auths()).toEqual(['Bearer ' + A, 'Bearer ' + A, 'Bearer ' + B]);
    expect(M.fetch.mock.calls.map(([, init]) => JSON.parse(init.body).reasoning?.effort)).toEqual(['medium', undefined, 'medium']);
    privateDiagnostics();
  });
  it('suppresses a credential split across stream deltas', async () => {
    const stream = [A.slice(0, 10), A.slice(10)].map(content => 'data: ' + JSON.stringify({ choices: [{ delta: { content } }] }) + '\n\n').join('') + 'data: [DONE]\n\n';
    M.fetch.mockImplementation(async () => new Response(stream));
    const onDelta = vi.fn();
    await expect(run('writing', { purpose: 'article.rewrite', prompt: 'sample', onDelta }, { businessId: 'a', retries: 0 })).rejects.toMatchObject({ code: 'ai_failed' });
    expect(onDelta).not.toHaveBeenCalled();
    privateDiagnostics();
  });
  it('fails closed on revocation before any text, image, visibility, Brief or voice dispatch', async () => {
    M.keys.mockRejectedValue(new RadarError('Reconnect your own key.', 409, 'byok_unavailable'));
    for (const call of [write, image, visibility, brief, narration]) await expect(call('a')).rejects.toMatchObject({ code: 'byok_unavailable' });
    expect(M.fetch).not.toHaveBeenCalled();
  });
  it('does not send when the key is disconnected during text admission', async () => {
    const beforeAttempt = async () => { M.keys.mockRejectedValue(new RadarError('Key disconnected.', 409, 'byok_unavailable')); };
    await expect(run('writing', { purpose: 'social.post', prompt: 'sample', beforeAttempt }, { businessId: 'a' })).rejects.toMatchObject({ code: 'byok_unavailable' });
    expect(M.fetch).not.toHaveBeenCalled();
  });
  it('releases the narration lease without sending if a voice key changes during the guard', async () => {
    const guard = async () => { M.keys.mockResolvedValue({ openrouter: A }); };
    await expect(narration('a', guard)).rejects.toMatchObject({ code: 'byok_unavailable' });
    expect(M.fetch).not.toHaveBeenCalled();
    expect(M.query).toHaveBeenLastCalledWith(expect.stringContaining("stage='narration_rejected'"), expect.any(Array));
    privateDiagnostics();
  });
  it('does not bill pass two after the owner replaces a key during research', async () => {
    M.fetch.mockImplementationOnce(async () => { M.keys.mockResolvedValue({ openrouter: B }); return answer('search result'); });
    await expect(run('research', { purpose: 'brief.web', prompt: 'find', webSearch: true, schema: z.object({ list: z.array(z.string()) }) }, { businessId: 'a' })).rejects.toMatchObject({ code: 'byok_unavailable' });
    expect(auths()).toEqual(['Bearer ' + A]);
  });
  it('requires the owner’s separate voice credential without taking Radar’s voice or spend budget', async () => {
    await expect(narration('b')).rejects.toMatchObject({ code: 'media_voice_config' });
    expect(M.fetch).not.toHaveBeenCalled();
    M.fetch.mockResolvedValueOnce(Response.json({ error: VOICE }, { status: 401 }));
    await expect(narration('a')).rejects.toMatchObject({ code: 'media_voice_rejected' });
    expect(M.fetch).toHaveBeenCalledExactlyOnceWith(expect.stringMatching(/^https:\/\/api\.elevenlabs\.io\//), expect.objectContaining({ headers: expect.objectContaining({ 'xi-api-key': VOICE }), redirect: 'error' }));
    const counters = M.query.mock.calls.filter(([, sql]) => typeof sql === 'string' && sql.includes('rate_limits')).map(([, , values]) => values[0]);
    expect(counters).toContain('media:a:usd');
    expect(counters).toContain('media:global:narrations');
    expect(counters).not.toContain('media:global:usd');
    privateDiagnostics();
  });
});
