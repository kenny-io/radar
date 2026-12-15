import { openrouterChat, openrouterDown, openrouterEnabled, openrouterId, openrouterMessage, openrouterSkips, openrouterTripped } from '@/server/ai/adapters/openrouter';
import { recordAiCall } from '@/server/ai/record';
import { reportFailure } from '@/server/observability/failures';
import { clip, relevance, uniqueCands, type Candidate } from '../plan';
import type { SourceCtx } from './types';
import { verifiedPost } from './postUrl';

type Platform = 'linkedin' | 'x';
type Hit = { url: string; title?: string; snippet?: string };
const phrase = (s: string) => (s || '').replace(/[^\p{L}\p{N} .-]+/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, 65);
const rotate = (terms: string[], round: number) => {
  const start = round % Math.max(1, terms.length);
  return [...terms.slice(start), ...terms.slice(0, start)];
};

/** Preserve two priority queries. Rotate the rest around the language people use to ask for help. */
export function conversationQueries(ctx: SourceCtx) {
  const { plan, round = 0 } = ctx;
  const [first, second] = rotate(plan.queries, round * 2);
  const topic = phrase(ctx.profile.business.industry?.split('·').at(-1) || first);
  const more = rotate([...plan.queries.slice(2), ...plan.alt], round);
  const english = !ctx.profile.brand?.language || /^english/i.test(ctx.profile.brand.language);
  const prompts = english ? [`how do you ${first}`, `anyone recommend ${second || topic}`] : [first, second];
  return [...new Set([...plan.queries.slice(0, 2), ...prompts, ...more].filter(Boolean))].slice(0, 5);
}

function indexQuery(plat: Platform, ctx: SourceCtx) {
  const { plan, round = 0 } = ctx;
  const topic = phrase(ctx.profile.business.industry?.split('·').at(-1) || plan.queries[0]);
  const terms = rotate(plan.queries, round).map(phrase).filter(Boolean);
  const since = new Date(Date.now() - 7 * 864e5).toISOString().slice(0, 10);
  const month = new Date().toLocaleDateString('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' });
  const site = plat === 'linkedin' ? 'linkedin.com/posts' : 'x.com';
  const english = !ctx.profile.brand?.language || /^english/i.test(ctx.profile.brand.language);
  const ask = english ? (plat === 'linkedin' ? 'latest posts' : '"how do you"') : '';
  const subjects = [...new Set([topic, terms[0], terms[1]].filter(Boolean))].map(t => `"${t}"`).join(' OR ');
  return `site:${site} after:${since} ${month} ${ask} ${subjects}`;
}

/** Use only the provider's actual links and excerpts. Never parse generated prose, follow redirects or use crawl dates. */
export function postCandidate(plat: Platform, hit: Hit): Candidate | null {
  const post = verifiedPost(plat, hit.url);
  if (!post) return null;
  const snippet = typeof hit.snippet === 'string' ? clip(hit.snippet, 600) : '';
  const title = typeof hit.title === 'string' ? clip(hit.title, 300) : '';
  if (!snippet && !title) return null;
  const author = plat === 'linkedin' ? post.url.match(/\/posts\/([^/_]+)_/)?.[1] || '' : post.who;
  const where = plat === 'linkedin' ? (author ? 'LinkedIn · ' + author : 'LinkedIn') : post.who || 'X';
  const generic = !title || /(?:’s|'s) post$| on (?:x|linkedin)$|^linkedin$|^x$/i.test(title);
  return {
    plat, id: post.id, postKey: post.key, url: post.url, postedAt: post.postedAt,
    who: author, where, title: generic && snippet ? clip(snippet, 200) : title, body: snippet,
    engN: 0, eng: '', engagementKnown: false,
  };
}

/** Called only after the managed-credential gate in search.ts. One bounded tool call on a sparse foreground scan.
 * Exa indexes LinkedIn posts. Parallel has better recent X coverage. Failure leaves primary results intact. */
export async function extraPosts(plat: Platform, ctx: SourceCtx, primary: Candidate[]): Promise<Candidate[]> {
  if (!ctx.discovery || !openrouterEnabled() || openrouterDown() || openrouterTripped()) return [];
  const model = openrouterId('gpt-6-luna');
  if (!model || openrouterSkips(model)) return [];
  const fresh = uniqueCands(primary, ctx.discovery.seen);
  if (fresh.filter(c => relevance(c.title + ' ' + c.body, ctx.plan) > 0).length >= 6) return [];
  const engine = plat === 'linkedin' ? 'exa' : 'parallel';
  const limit = plat === 'linkedin' ? 18 : 10;
  const start = Date.now();
  const row = { businessId: ctx.bid, task: 'search', purpose: 'brief.discovery.' + plat, model, provider: 'openrouter' };
  let usage: { inputTokens?: number; outputTokens?: number; costUsd?: number } = {};
  try {
    const response = await openrouterChat({
      model, messages: [{ role: 'user', content: 'Search once for the following exact web search query. Do not summarize. Reply with OK after searching. Query: ' + indexQuery(plat, ctx) }],
      tools: [{ type: 'openrouter:web_search', parameters: { engine, max_uses: 1, max_results: limit, max_total_results: limit,
        max_characters: 600, allowed_domains: [plat + '.com'] } }], max_tokens: 150,
    }, { timeoutMs: 30000 });
    const u = response?.usage;
    usage = { inputTokens: u?.prompt_tokens, outputTokens: u?.completion_tokens, costUsd: typeof u?.cost === 'number' ? u.cost : undefined };
    openrouterMessage(response); // Reject provider errors, even those returned with HTTP 200.
    const message = response?.choices?.[0]?.message;
    if (!message || typeof message !== 'object' || Array.isArray(message) ||
      (typeof message.content !== 'string' && !Array.isArray(message.content) && !Array.isArray(message.annotations)) ||
      (message.annotations != null && !Array.isArray(message.annotations))) throw new Error('Invalid search response');
    const annotations = message.annotations;
    const posts: Candidate[] = [];
    let read = 0;
    for (const a of Array.isArray(annotations) ? annotations : []) {
      if (a?.type !== 'url_citation' || !a.url_citation?.url) continue;
      const { url, title, content } = a.url_citation;
      const post = postCandidate(plat, { url, title, snippet: content });
      if (post) posts.push(post);
      if (++read >= limit) break;
    }
    ctx.onRead(read);
    recordAiCall({ ...row, ...usage, latencyMs: Date.now() - start, ok: true });
    return posts;
  } catch {
    // No third-party response body, prompt, credentials or excerpts in diagnostic records.
    const error = new Error(`Secondary ${plat} search unavailable`);
    recordAiCall({ ...row, ...usage, latencyMs: Date.now() - start, ok: false, error });
    await reportFailure(error, { source: 'brief', operation: 'brief.discovery', businessId: ctx.bid, provider: engine, degraded: true });
    return [];
  }
}
