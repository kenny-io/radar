import { beforeEach, describe, expect, it, vi } from 'vitest';
import { seenOf, uniqueCands } from '../plan';
import type { SourceCtx } from './types';
import { searchSource } from './search';
import { webSource } from './web';
import { postCandidate } from './discovery';

const h = vi.hoisted(() => ({
  primary: vi.fn(), secondary: vi.fn(), record: vi.fn(), report: vi.fn(), byok: vi.fn(), web: vi.fn(), down: vi.fn(),
}));
vi.mock('@/server/ai', () => ({ ai: { run: h.web } }));
vi.mock('@/server/env', () => ({ env: { perplexityKey: 'key' } }));
vi.mock('@/server/ai/adapters/http', () => ({ fetchJson: h.primary }));
vi.mock('@/server/ai/adapters/openrouter', () => ({
  openrouterDown: h.down, openrouterEnabled: () => true, openrouterTripped: () => false, openrouterId: () => 'short-model',
  openrouterSkips: () => false, openrouterChat: h.secondary, openrouterMessage: vi.fn(),
}));
vi.mock('@/server/observability/failures', () => ({ reportFailure: h.report }));
vi.mock('@/server/ai/record', () => ({ recordAiCall: h.record }));
vi.mock('@/server/billing/byokKeys', () => ({ getBusinessByok: h.byok }));

const ctx = (): SourceCtx => ({
  bid: 'biz', mode: 'again', round: 3, onRead: vi.fn(), setSub: vi.fn(), sinceMs: Date.now() - 48 * 3600e3,
  profile: { business: { industry: 'Software · Project tools', name: 'Biz' }, audience: { segments: [], needs: [], buyers: [] } },
  plan: { queries: ['managing projects', 'project tools', 'work faster', 'project boards'], tokens: ['projec'], competitors: [], alt: [] },
  discovery: { seen: seenOf([], []) },
} as unknown as SourceCtx);
const time = Date.now() - 60000;
const li = (n = 0) => 'https://www.linkedin.com/posts/person_topic-activity-' + (BigInt(time + n) << 22n) + '-a1';
const x = (n = 0) => 'https://x.com/ask/status/' + (BigInt(time + n - 1288834974657) << 22n);
const hit = (url: string, title = 'Project questions') => ({ url, title, snippet: 'I need help choosing my project tools' });
const results = (...urls: string[]) => ({
  choices: [{ message: { content: 'Invented ' + x(100), annotations: urls.map(url => ({
    type: 'url_citation', url_citation: { url, content: 'How do you manage a project?', title: 'Choosing project tools' },
  })) } }], usage: { cost: 0.0084, prompt_tokens: 18, completion_tokens: 2 },
});
beforeEach(() => {
  vi.resetAllMocks();
  h.primary.mockResolvedValue({ results: [] });
  h.secondary.mockResolvedValue(results());
});

describe('foreground discussion search', () => {
  it.each([['x', 'parallel', 10, x], ['linkedin', 'exa', 18, li]] as const)('runs one scoped %s lookup, takes only recent direct evidence and records cost', async (p, engine, limit, url) => {
    h.primary.mockResolvedValue({ results: [[hit(url(1))], [hit(url(-9 * 864e5))]] });
    h.secondary.mockResolvedValue(results(url(), url(1), url(-8 * 864e5), 'https://example.com/post', url(3600e3)));
    const c = ctx();
    const found = await searchSource(p)(c);
    expect(found.map(f => f.url)).toEqual([url(1), url()]);
    expect(found[1]).toMatchObject({ postedAt: new Date(time).toISOString(), body: 'How do you manage a project?', engagementKnown: false });
    expect(h.secondary).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ max_tokens: 150,
      tools: [{ type: 'openrouter:web_search', parameters: expect.objectContaining({ engine, allowed_domains: [p + '.com'], max_uses: 1, max_results: limit, max_total_results: limit }) }],
    }), { timeoutMs: 30000 });
    expect(h.record).toHaveBeenCalledWith(expect.objectContaining({ task: 'search', purpose: 'brief.discovery.' + p, provider: 'openrouter', ok: true, costUsd: 0.0084 }));
    expect(c.onRead).toHaveBeenCalledWith(5);
    expect(JSON.parse(h.primary.mock.calls[0][1].body).query).toHaveLength(5);
    expect(JSON.stringify(h.record.mock.calls)).not.toContain('project');
  });
  it('does not run a secondary search on a normal pool, a background scan or during cooldown', async () => {
    const c = ctx();
    h.primary.mockResolvedValue({ results: Array.from({ length: 6 }, (_, i) => hit(x(i))) });
    expect(await searchSource('x')(c)).toHaveLength(6);
    h.primary.mockResolvedValue({ results: [] });
    await searchSource('x')({ ...c, discovery: undefined });
    h.down.mockReturnValueOnce(true);
    await searchSource('linkedin')(c);
    expect(h.secondary).not.toHaveBeenCalled();
  });
  it('looks beyond already-seen matches and suppresses aliases even across scans and changed titles', async () => {
    const rows = Array.from({ length: 6 }, (_, i) => hit(x(i)));
    h.primary.mockResolvedValue({ results: rows });
    const seen = seenOf(rows.map(r => postCandidate('x', r)!), []);
    const alias = x().replace('x.com/ask', 'twitter.com/i');
    h.secondary.mockResolvedValue(results(alias, x(6)));
    const found = await searchSource('x')({ ...ctx(), discovery: { seen } });
    expect(uniqueCands(found, seen).map(f => f.url)).toEqual([x(6)]);
    expect(uniqueCands([postCandidate('x', hit(alias, 'A different title'))!], seen)).toHaveLength(0);
  });
  it('retains usable primary posts after a secondary timeout and logs only a safe error', async () => {
    h.primary.mockResolvedValue({ results: [hit(li())] });
    h.secondary.mockRejectedValue(new Error('private response text'));
    expect(await searchSource('linkedin')(ctx())).toHaveLength(1);
    expect(h.report).toHaveBeenCalledOnce();
    expect(h.record.mock.calls[1][0]).toMatchObject({ ok: false, error: expect.any(Error) });
    expect(h.record.mock.calls[1][0].error.message).not.toContain('private');
  });
  it('does not count malformed response envelopes as successful searches', async () => {
    h.primary.mockResolvedValue({ results: { invalid: true } });
    h.secondary.mockResolvedValueOnce(results(x()));
    const c = ctx();
    expect(await searchSource('x')(c)).toHaveLength(1);
    expect(c.onRead).toHaveBeenCalledExactlyOnceWith(1);
    expect(h.record.mock.calls.map(([r]) => r.ok)).toEqual([false, false, true]);
    h.primary.mockResolvedValue({ results: [] });
    h.secondary.mockResolvedValue({ invalid: 'response' });
    expect(await searchSource('linkedin')(c)).toEqual([]);
    expect(h.record.mock.calls.at(-1)?.[0].ok).toBe(false);
  });

  it('recovers from a primary error only when the backup has verifiable posts', async () => {
    h.primary.mockRejectedValue(Object.assign(new Error('denied'), { permanent: true }));
    h.secondary.mockResolvedValueOnce(results(li()));
    expect(await searchSource('linkedin')(ctx())).toHaveLength(1);
    await expect(searchSource('linkedin')(ctx())).rejects.toThrow('search failed');
  });
  it.each([['x', x], ['linkedin', li]] as const)('keeps %s BYOK searches on the customer route, requires citations and ignores model dates', async (p, url) => {
    h.byok.mockResolvedValue({ enabled: true });
    const threads = [hit(url()), hit(url(-8 * 864e5))].map(t => ({ ...t, postedAt: new Date().toISOString() }));
    h.web.mockResolvedValueOnce({ citations: [], json: { threads } }).mockResolvedValue({ citations: threads, json: { threads } });
    expect(await searchSource(p)(ctx())).toEqual([]);
    expect(await webSource(p)(ctx())).toMatchObject([{ url: url(), postedAt: new Date(time).toISOString() }]);
    expect(h.primary).not.toHaveBeenCalled();
    expect(h.secondary).not.toHaveBeenCalled();
  });
});
