// The persisted visibility job runs without a signed-in browser. Only provider HTTP is replaced.
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { inArray } from 'drizzle-orm';
import { AI_ENGINES } from '@/lib/constants';
import { db, schema } from '../db';
import { env } from '../env';
import { Fixtures } from '../testing/fixtures';
import { disconnectByok, saveByok } from '../billing/byok';
import { setProviderNameForTests } from '../billing/config';
import { enqueue, getJob, runJobNow } from '../jobs/queue';
import { addPrompt, listVisibility } from '../services/visibility/collect';
import '../services/visibility/jobs';
import { run } from './index';

const f = new Fixtures();
const ids: string[] = [];
const saved = { ...env };
const A = 'sk-or-v1-test-owner-first-credential', B = 'sk-or-v1-test-owner-rotated-credential';
const OTHER = 'sk-or-v1-test-editor-second-owner', MANAGED = 'managed-provider-test-key';

describe.skipIf(!process.env.DATABASE_URL)('BYOK with an actual worker job and encrypted account records', () => {
  beforeEach(() => {
    vi.stubEnv('RADAR_BILLING', 'on');
    vi.stubEnv('RADAR_BILLING_GRANDFATHER_BEFORE', '');
    vi.stubEnv('RADAR_BYOK', 'on');
    setProviderNameForTests('stub');
    Object.assign(env, { devStubs: false, openrouterKey: MANAGED, openrouterModelMap: '', openrouterVisModels: '' });
  });
  afterEach(() => {
    Object.assign(env, saved);
    setProviderNameForTests(null);
    vi.unstubAllGlobals(); vi.unstubAllEnvs();
  });
  afterAll(async () => {
    await db.delete(schema.aiCalls).where(inArray(schema.aiCalls.businessId, ids));
    await db.delete(schema.events).where(inArray(schema.events.businessId, ids));
    await f.cleanup();
  });

  it('uses the current owner credential for every engine and extraction, then stops work on disconnect', async () => {
    const calls: { url: string; token: string; extraction: boolean }[] = [];
    vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
      if (url === 'https://openrouter.ai/api/v1/key') return Response.json({ data: { label: 'test' } });
      const body = JSON.parse(String(init.body));
      const extraction = !!body.response_format;
      calls.push({ url, token: new Headers(init.headers).get('authorization') || '', extraction });
      const content = extraction ? '{"products":["Fieldnote"]}' : 'Fieldnote is one example.';
      return Response.json({ choices: [{ message: { content }, finish_reason: 'stop' }], usage: { prompt_tokens: 22, completion_tokens: 7, cost: 0.04 } });
    });
    const owner = await f.user(), editor = await f.user();
    const workspace = await f.biz(owner, { profile: { business: { name: 'Fieldnote' }, audience: { competitors: [] } } });
    const editorBiz = await f.biz(editor);
    ids.push(workspace.id, editorBiz.id);
    await f.member(workspace.id, editor, 'Editor');
    await saveByok(owner.id, { openrouter: A });
    await saveByok(editor.id, { openrouter: OTHER });
    await addPrompt(workspace.id, 'Which tools keep docs up to date?');
    const queue = () => enqueue('visibility.run', {}, { businessId: workspace.id });
    const job = await queue();
    await saveByok(owner.id, { openrouter: B });
    vi.stubEnv('RADAR_BYOK', 'off'); // pausing new enrollment cannot switch existing work to a managed key
    await runJobNow(job);
    expect(await getJob(job)).toMatchObject({ status: 'done', result: { total: AI_ENGINES.length, collected: AI_ENGINES.length } });
    const measured = await listVisibility(workspace.id);
    expect(measured.results.filter(r => r.status === 'mentioned')).toHaveLength(AI_ENGINES.length);
    expect(calls.filter(c => c.extraction)).toHaveLength(AI_ENGINES.length);
    expect(calls).toHaveLength(2 * AI_ENGINES.length);
    expect(calls.every(c => c.url === 'https://openrouter.ai/api/v1/chat/completions' && c.token === 'Bearer ' + B)).toBe(true);
    await run('writing', { purpose: 'social.post', prompt: 'Second workspace' }, { businessId: editorBiz.id });
    expect(calls.at(-1)?.token).toBe('Bearer ' + OTHER);
    const pending = await queue();
    const count = calls.length;
    await disconnectByok(owner.id);
    await runJobNow(pending);
    expect(await getJob(pending)).toMatchObject({ status: 'done', result: { skipped: 'no_access' } });
    await expect(run('writing', { purpose: 'social.post', prompt: 'In-flight work' }, { businessId: workspace.id })).rejects.toMatchObject({ code: 'byok_unavailable' });
    expect(calls).toHaveLength(count);
    // Provider usage is deliberately recorded asynchronously.
    const logs = await vi.waitFor(async () => {
      const rows = await db.select().from(schema.aiCalls).where(inArray(schema.aiCalls.businessId, ids));
      expect(rows).toHaveLength(count);
      return rows;
    });
    expect(logs.every(row => row.provider === 'openrouter-byok' && row.ok && row.costUsd === 0)).toBe(true);
    const savedData = JSON.stringify([logs, measured, await getJob(job), await getJob(pending)]);
    for (const key of [A, B, OTHER, MANAGED]) expect(savedData).not.toContain(key);
  });
});
