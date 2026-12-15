// X API v2 recent search (Bearer token, paid tier). Original posts from the last ~48h matching the plan's terms.
import { env } from '@/server/env';
import { fetchJson } from '@/server/ai/adapters/http';
import { clip, engagementFields, queriesFor, type Candidate } from '../plan';
import { withRetry, type Source } from './types';

export const hasXApi = () => !!env.xBearer;

/** `start_time` (epoch ms): the usual ~48h window or, on a background rescan, only posts since the previous scan that read
 *  X; never older than the API's 7 days, nor later than a minute ago. */
export const xStartMs = (sinceMs: number, newSinceMs?: number, now = Date.now()) => Math.min(now - 60e3, Math.max(sinceMs, newSinceMs ?? 0, now - 6.9 * 864e5));

export const xSource: Source = async (ctx) => {
  const { plan } = ctx;
  // Basic tier: 512-char query limit.
  const parts: string[] = [];
  for (const q of [...queriesFor(plan.terms, 4, ctx.round), ...plan.alt.slice(0, 2)]) {
    const next = [...parts, `"${q.replace(/"/g, '')}"`];
    if (`(${next.join(' OR ')}) -is:retweet -is:reply lang:en`.length > 500) break;
    parts.push(`"${q.replace(/"/g, '')}"`);
  }
  if (!parts.length) return [];
  const query = `(${parts.join(' OR ')}) -is:retweet -is:reply lang:en`;
  const start = new Date(xStartMs(ctx.sinceMs, ctx.newSinceMs)).toISOString();
  const qs = new URLSearchParams({ query, max_results: '100', start_time: start, 'tweet.fields': 'created_at,public_metrics,author_id,lang', expansions: 'author_id', 'user.fields': 'username,name' });
  const j = await withRetry(() => fetchJson(`https://api.x.com/2/tweets/search/recent?${qs}`, { headers: { authorization: `Bearer ${env.xBearer}` }, timeoutMs: 20000 }), 2, { source: 'brief', operation: 'brief.xSearch', businessId: ctx.bid, provider: 'X', degraded: true });
  const users = new Map<string, any>((j?.includes?.users || []).map((u: any) => [u.id, u]));
  const tweets: any[] = j?.data || [];
  ctx.onRead(tweets.length);
  const out: Candidate[] = [];
  for (const t of tweets) {
    const u = users.get(t.author_id); if (!u) continue;
    const replies = engagementFields(t.public_metrics?.reply_count, 'replies');
    const likes = t.public_metrics?.like_count;
    if (Number.isFinite(likes) && likes >= 0) {
      replies.engN += Math.round(likes / 20);
      replies.engagementKnown = true;
    }
    out.push({
      id: `x:${t.id}`, plat: 'x', where: '@' + u.username, who: '@' + u.username, url: `https://x.com/${u.username}/status/${t.id}`,
      title: clip(t.text.replace(/https?:\/\/\S+/g, '').trim(), 280), body: '', postedAt: t.created_at || null,
      ...replies,
    });
  }
  return out;
};
