import { reportFailure } from '@/server/observability/failures';
// Link verification: fetch the page that should carry the link and confirm an <a href> to the target exists with the right rel.
// The page is a partner's or another business's, and it is not parsed in this process (the web process, or the
// worker for verification jobs): its links are looked through in the page reader's child process
// (../analysis/pageReader.ts), which gives a document five seconds and a memory cap. A page it cannot read is a check
// that failed, not a link that is gone: `reachable: false`, reported as degraded, so the link keeps its status and is
// checked again later.
import { env } from '../../env';
import { readLink } from '../analysis/pageReader';
import { absUrl, displayUrl } from './network';

export interface LinkCheck {
  /** the page answered and was parsed */
  reachable: boolean;
  /** a link to the target exists */
  found: boolean;
  /** the found link satisfies the expected rel */
  relOk: boolean;
  /** observed rel short form: 'sponsored' | 'nofollow' | 'Editorial' (no qualifier) */
  rel: string | null;
  anchorText: string | null;
  http: number | null;
}

const norm = (u: string) => displayUrl(u).toLowerCase();

/**
 * expectRel: 'sponsored' → rel must include sponsored; 'nofollow' → nofollow or sponsored; anything else → any rel.
 * stub (dev only): the deterministic outcome to report instead of fetching.
 */
export async function checkLink(from: string, to: string, expectRel: string, stub: 'present' | 'absent'): Promise<LinkCheck> {
  if (env.devStubs) {
    const rel = /sponsored/.test(expectRel) ? 'sponsored' : /nofollow/.test(expectRel) ? 'nofollow' : 'Editorial';
    return stub === 'present' ? { reachable: true, found: true, relOk: true, rel, anchorText: null, http: 200 } : { reachable: true, found: false, relOk: false, rel: null, anchorText: null, http: 200 };
  }
  let http: number | null = null;
  try {
    const r = await fetch(absUrl(from), { headers: { 'user-agent': env.crawlerUserAgent, accept: 'text/html,application/xhtml+xml' }, redirect: 'follow', signal: AbortSignal.timeout(15000) });
    http = r.status;
    // A page that's gone (404/410) no longer carries the link. Anything else non-2xx is inconclusive.
    if (r.status === 404 || r.status === 410) return { reachable: true, found: false, relOk: false, rel: null, anchorText: null, http };
    if (!r.ok) {
      await reportFailure(new Error('Link verification request failed'), { source: 'system', operation: 'backlinks.linkcheck', status: r.status, degraded: true });
      return { reachable: false, found: false, relOk: false, rel: null, anchorText: null, http };
    }
    const html = (await r.text()).slice(0, 3_000_000);
    // PageUnreadable, or the reader could not run: either way the check failed (the catch below).
    const best = await readLink(html, r.url || absUrl(from), norm(to), expectRel);
    return best ? { reachable: true, found: true, ...best, http } : { reachable: true, found: false, relOk: false, rel: null, anchorText: null, http };
  } catch (e: any) {
    await reportFailure(e, { source: 'system', operation: 'backlinks.linkcheck', degraded: true });
    console.warn('[backlinks] link check failed', from, e?.message || e);
    return { reachable: false, found: false, relOk: false, rel: null, anchorText: null, http };
  }
}
