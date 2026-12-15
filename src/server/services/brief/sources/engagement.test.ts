import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { SourceCtx } from './types';
import { hnSource } from './hn';
import { redditSource } from './reddit';
import { xSource } from './x';
import { searchSource } from './search';

const H = vi.hoisted(() => ({ fetch: vi.fn(), run: vi.fn() }));
vi.mock('@/server/ai/adapters/http', () => ({ fetchJson: H.fetch }));
vi.mock('@/server/ai', () => ({ ai: { run: H.run } }));
vi.mock('@/server/billing/byokKeys', () => ({ getBusinessByok: async () => ({ enabled: true }) }));
vi.mock('@/server/env', () => ({ env: { redditClientId: 'test', redditClientSecret: 'test', redditUserAgent: 'test' } }));
vi.mock('@/server/observability/failures', () => ({ reportFailure: vi.fn() }));
vi.mock('@/server/ai/record', () => ({ recordAiCall: vi.fn() }));

const ctx = (round = 0) => ({
  bid: 'biz', mode: 'again', plan: {
    terms: ['one', 'two', 'three', 'four', 'five', 'six'], competitors: ['alpha', 'beta'], queries: ['one', 'two'], alt: [], subreddits: ['test'], tokens: [],
  }, round, sinceMs: Date.now() - 3600e3, onRead: vi.fn(), setSub: vi.fn(),
  profile: { business: { name: 'Test' }, audience: { segments: [], buyers: [], needs: [] } },
} as unknown as SourceCtx);
const missing = { engagementKnown: false, engN: 0, eng: '' };
const zero = { engagementKnown: true, engN: 0, eng: '0 comments' };
beforeEach(() => { H.fetch.mockReset(); H.run.mockReset(); });

describe('source engagement evidence', () => {
  it('preserves the customer-funded search route and distinguishes absent counts from measured zero', async () => {
    const threads = [null, 0, 12].map((engagementCount, i) => ({ url: 'https://www.linkedin.com/posts/author_activity-' + ((BigInt(Date.now() - 5000) << 22n) + BigInt(i)), title: 'A post', engagementCount }));
    H.run.mockResolvedValue({ citations: threads, json: { threads } });
    expect(await searchSource('linkedin')(ctx())).toMatchObject([missing, zero, { engagementKnown: true, engN: 12, eng: '12 comments' }]);
    expect(H.fetch).not.toHaveBeenCalled();
    expect(H.run).toHaveBeenCalledExactlyOnceWith('research', expect.objectContaining({ purpose: 'brief.web' }), expect.objectContaining({ businessId: 'biz' }));
  });

  it('rotates HN requests within the same budget and never invents story or comment engagement', async () => {
    H.fetch.mockImplementation(async (url: string) => ({ hits: url.endsWith('tags=comment')
      ? [{ objectID: 3, story_title: 'A discussion', comment_text: 'Please explain how this works for longer term projects.' }]
      : [{ objectID: 1, title: 'Story' }, { objectID: 2, title: 'Another story', num_comments: 0 }] }));
    const queries = () => H.fetch.mock.calls.filter(([url]) => url.endsWith('tags=comment')).map(([url]) => new URL(url).searchParams.get('query'));
    expect(await hnSource(ctx())).toMatchObject([missing, zero, missing]);
    expect(H.fetch).toHaveBeenCalledTimes(14);
    expect(queries()).toEqual(['one', 'two', 'three', 'four', 'five', 'alpha', 'beta']);
    H.fetch.mockClear(); await hnSource(ctx(1));
    expect(queries()).toContain('six');
    expect(queries().slice(0, 3)).toEqual(['one', 'two', 'three']);
    expect(H.fetch).toHaveBeenCalledTimes(14);
  });

  it('keeps an unknown Reddit count unlabeled and respects a measured zero', async () => {
    H.fetch.mockImplementation(async (url: string) => {
      if (url.includes('/access_token')) return { access_token: 'test', expires_in: 3600 };
      if (!url.includes('/r/test/search')) return {};
      return { data: { children: [null, 0].map((num_comments, i) => ({ data: {
        name: 'post-' + i, created_utc: Date.now() / 1000, subreddit: 'test', title: 'A post', num_comments,
      } })) } };
    });
    expect(await redditSource(ctx())).toMatchObject([missing, zero]);
  });

  it('distinguishes missing X metrics from observed replies and keeps the prior likes weighting', async () => {
    H.fetch.mockResolvedValue({ includes: { users: [{ id: 'a', username: 'author' }] },
      data: [null, { reply_count: 0 }, { reply_count: 1, like_count: 40 }].map((public_metrics, id) => ({ id, author_id: 'a', text: 'A post', public_metrics })) });
    expect(await xSource(ctx())).toMatchObject([missing, { ...zero, eng: '0 replies' }, { engagementKnown: true, engN: 3, eng: '1 reply' }]);
    expect(H.fetch).toHaveBeenCalledTimes(1);
  });
});
