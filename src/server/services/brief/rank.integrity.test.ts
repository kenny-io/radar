// Run the actual ai.run conversion, validation and retry loop, replacing only its external dependencies.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Profile } from '@/lib/types';
import { stubRun } from '@/server/ai/adapters/stub';
import { recordAiCall } from '@/server/ai/record';
import { buildPlan, type Candidate } from './plan';
import { rankCandidates, type RankRow } from './rank';

vi.mock('@/server/env', () => ({ env: { devStubs: true } }));
vi.mock('@/server/db', () => ({
  db: { select: () => ({ from: () => ({ where: () => ({ limit: async () => [] }) }) }) },
  schema: { businesses: { id: 'id' } },
}));
vi.mock('@/server/billing/byokKeys', () => ({ getBusinessByok: async () => null }));
vi.mock('@/server/observability/failures', () => ({ reportFailure: vi.fn() }));
vi.mock('@/server/ai/adapters/stub', () => ({ stubRun: vi.fn() }));
vi.mock('@/server/ai/record', () => ({ recordAiCall: vi.fn() }));

const profile: Profile = {
  domain: 'example.test',
  business: { name: 'Example', industry: 'Software', description: '', offerings: ['developer tools'], positioning: '', differentiators: [] },
  audience: { segments: [], buyers: [], needs: ['keep documentation accurate'], competitors: [] },
  keywords: { list: [] },
  brand: { logo: null, primary: '', secondary: '', voice: '', language: 'English', markets: [] },
};
const plan = buildPlan(profile);
const x = 'x:s1f4b80', li = 'linkedin:sBB90';
function post(id: string): Candidate {
  return { id, plat: id.startsWith('x:') ? 'x' : 'linkedin', title: 'How do you keep documentation accurate?',
    who: '', where: '', url: '', postedAt: null, body: '', engN: 0, eng: '' };
}
const rank = (ids: string[]) => rankCandidates(profile, plan, ids.map(post), 'workspace');
function answer(ids: string[]) {
  const results: RankRow[] = ids.map(id => ({ id, fit: id === li ? 0.9 : 0.5, canHelp: 0.8, intent: 'discussion',
    asks: false, reject: 'none', replyTo: null, theme: 'documentation accuracy', brand: false }));
  return { json: { results }, text: '', citations: [], outputTokens: 1534 };
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); vi.resetAllMocks(); });

describe('Daily Brief ranking identity', () => {
  it('labels IDs explicitly, limits the provider schema to this batch, and joins shuffled scores by ID', async () => {
    vi.mocked(stubRun).mockResolvedValue(answer([li, x]));
    const scored = await rank([x, li]);
    const [[input, schema]] = vi.mocked(stubRun).mock.calls;
    for (const id of [x, li]) expect(input.prompt).toContain('Candidate ID: ' + id);
    expect(schema.properties.results.items.properties.id.enum).toEqual([x, li]);
    expect(scored.map(c => [c.id, c.fit])).toEqual([[li, 0.9], [x, 0.5]]);
    expect(stubRun).toHaveBeenCalledTimes(1);
  });

  it.each([
    { issue: 'renumbered', ids: ['1', '2'] }, { issue: 'unknown', ids: [x, 'linkedin:other'] },
    { issue: 'duplicate', ids: [x, x] }, { issue: 'missing', ids: [li] },
    { issue: 'extra', ids: [x, li, x] }, { issue: 'empty', ids: [] },
  ])('rejects $issue IDs inside ai.run and accepts a complete retry', async ({ ids }) => {
    vi.mocked(stubRun).mockResolvedValueOnce(answer(ids)).mockResolvedValue(answer([x, li]));
    const result = rank([x, li]);
    await vi.runAllTimersAsync();
    expect((await result).map(c => c.id)).toEqual([li, x]);
    expect(vi.mocked(recordAiCall).mock.calls.map(([r]) => [r.businessId, r.ok, r.outputTokens]))
      .toEqual([['workspace', false, 1534], ['workspace', true, 1534]]);
  });

  it('fails the scan after bounded retries instead of returning partial or unranked candidates', async () => {
    vi.mocked(stubRun).mockResolvedValue(answer([x]));
    const failure = expect(rank([x, li])).rejects.toMatchObject({ code: 'ai_failed' });
    await vi.runAllTimersAsync();
    await failure;
    expect(stubRun).toHaveBeenCalledTimes(3);
  });

  it('isolates simultaneous batches even if every ID exists somewhere in the scan', async () => {
    const ids = Array.from({ length: 26 }, (_, i) => 'x:s' + i);
    vi.mocked(stubRun).mockResolvedValueOnce(answer(ids.slice(0, 25)))
      .mockResolvedValueOnce(answer([ids[0]])).mockResolvedValueOnce(answer([ids[25]]));
    const result = rank(ids);
    await vi.runAllTimersAsync();
    expect((await result).map(c => c.id)).toEqual(ids);
    const enums = vi.mocked(stubRun).mock.calls.map(([, s]) => s.properties.results.items.properties.id.enum);
    expect(enums).toEqual([ids.slice(0, 25), [ids[25]], [ids[25]]]);
  });

  it('skips an empty pool and sends each distinct candidate ID once', async () => {
    expect(await rank([])).toEqual([]);
    expect(stubRun).not.toHaveBeenCalled();
    vi.mocked(stubRun).mockResolvedValue(answer([x]));
    expect(await rank([x, x])).toHaveLength(1);
    expect(stubRun).toHaveBeenCalledTimes(1);
  });
});
