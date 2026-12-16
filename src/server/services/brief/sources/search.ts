// Reddit, LinkedIn, Quora and X without their own APIs: Perplexity's Search API (PERPLEXITY_API_KEY) restricted to the
// platform's domain and the past week. It returns real page URLs with publish dates (no model in between), so every
// candidate is a thread that exists. Falls back to the research model's web search (web.ts) when no key is set.
import { getBusinessByok } from '@/server/billing/byokKeys';
import { env } from '@/server/env';
import { fetchJson } from '@/server/ai/adapters/http';
import { recordAiCall } from '@/server/ai/record';
import { BPLAT } from '@/lib/constants';
import { listL } from '@/lib/format';
import type { BriefPlatform } from '@/lib/types';
import { clip, queriesFor, shortHash, type Candidate } from '../plan';
import { HOSTS, PATHS, norm, webSource } from './web';
import { conversationQueries, extraPosts, postCandidate } from './discovery';
import { SourceError, withRetry, type Source } from './types';

export const hasSearchApi = () => !!env.perplexityKey;

// Scope search itself to conversation paths so profiles and company pages don't crowd out the result budget.
const DOMAINS: Partial<Record<BriefPlatform, string[]>> = {
  reddit: ['reddit.com'], linkedin: ['linkedin.com/posts', 'linkedin.com/feed/update'],
  quora: ['quora.com'], x: ['x.com'],
};

/** "How do I … : r/webdev" · "r/webdev on Reddit: How do I …" · "… | LinkedIn" → "How do I …" */
export function cleanTitle(t: string): string {
  return (t || '')
    .replace(/^r\/[\w-]+ on Reddit:\s*/i, '')
    .replace(/\s*:\s*r\/[\w-]+\s*$/i, '')
    .replace(/\s*[|–-]\s*(LinkedIn|Quora|Reddit|X)\s*$/i, '')
    .replace(/\s+on X:\s*"?/i, ': ')
    .trim();
}

export const searchSource = (plat: BriefPlatform): Source => async (ctx) => {
  const domains = DOMAINS[plat];
  if (!domains) return [];
  const direct = plat === 'linkedin' || plat === 'x';
  const queries = direct && ctx.discovery && ctx.plan.queries.length ? conversationQueries(ctx) : queriesFor(ctx.plan.queries, 5, ctx.round);
  if (!queries.length) return [];
  // The managed Perplexity search key must never be used for a customer-funded business.
  if (await getBusinessByok(ctx.bid)) return webSource(plat)(ctx);
  let j: any;
  try {
    j = await withRetry(async () => {
      // One ai_calls row per HTTP request, so a retry writes its own. Perplexity bills the request, not each query in
      // it; a request that failed logs no cost.
      const t0 = Date.now(); const row = { businessId: ctx.bid, task: 'search', purpose: 'brief.search', model: 'perplexity-search', provider: 'Perplexity' };
      try {
        const res = await fetchJson('https://api.perplexity.ai/search', {
          method: 'POST', timeoutMs: 30000,
          headers: { authorization: `Bearer ${env.perplexityKey}`, 'content-type': 'application/json' },
          body: JSON.stringify({ query: queries, max_results: 20, search_domain_filter: domains, search_recency_filter: 'week' }),
        });
        if (!Array.isArray(res?.results)) throw new Error('Invalid Perplexity search response');
        recordAiCall({ ...row, latencyMs: Date.now() - t0, requests: 1, ok: true });
        return res;
      } catch (e) { recordAiCall({ ...row, latencyMs: Date.now() - t0, ok: false, error: e }); throw e; }
    }, 2, { source: 'brief', operation: 'brief.search', businessId: ctx.bid, provider: 'Perplexity', degraded: true });
  } catch (e: any) {
    if (direct) {
      const backup = await extraPosts(plat, ctx, []);
      if (backup.length) return backup;
    }
    throw new SourceError(`${BPLAT[plat]} search failed`, e);
  }
  // A multi-query request returns one result list per query.
  const rows: any[] = Array.isArray(j?.results?.[0]) ? j.results.flat() : (j?.results || []);
  ctx.onRead(rows.length);
  const out = new Map<string, Candidate>();
  for (const r of rows) {
    if (direct) {
      const post = r && postCandidate(plat, { url: r.url, title: typeof r.title === 'string' ? cleanTitle(r.title) : '', snippet: r.snippet });
      if (post) out.set(post.postKey!, post);
      continue;
    }
    let u: URL; try { u = new URL(r.url); } catch { continue; }
    if (!HOSTS[plat]!.test(u.hostname) || !PATHS[plat]!.test(u.pathname)) continue;
    const id = `${plat}:s${shortHash(norm(r.url))}`;
    if (out.has(id)) continue;
    const posted = r.date && !isNaN(Date.parse(r.date)) ? new Date(r.date).toISOString() : null;
    const seg = u.pathname.split('/');
    const sub = plat === 'reddit' ? seg[2] : undefined;
    out.set(id, {
      id, plat, url: r.url, title: clip(cleanTitle(r.title || ''), 300), body: clip(r.snippet || '', 600), postedAt: posted,
      where: plat === 'reddit' ? 'r/' + sub : 'Quora',
      who: '', engN: 0, eng: '', engagementKnown: false, community: sub,
      // Subreddit rules can't be read without the Reddit API: the plug is drafted, and the user is asked to check them.
      rulesUnknown: plat === 'reddit' ? true : undefined,
    });
  }
  if (direct) {
    for (const post of await extraPosts(plat, ctx, [...out.values()])) {
      if (!out.has(post.postKey!)) out.set(post.postKey!, post);
    }
  }
  const list = [...out.values()];
  if (plat === 'reddit') {
    const subs = [...new Set(list.map(c => c.where))].slice(0, 3);
    if (subs.length) ctx.setSub(listL(subs));
  }
  return list;
};
