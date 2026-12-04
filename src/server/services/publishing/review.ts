// GitHub merge tracking (brief D1–D8). A `nextjs` publish leaves the entry `pr_open` with `publish_review`; this module reads
// the pull request with the business's GitHub connection and moves the entry:
//   merged          → `published` + "Published to {domain}" + `article.published` (no event for a backfilled entry)
//   closed unmerged → `pr_closed` + a bad-tone notification
//   reopened        → `pr_open` (quiet)
// Every write is compare-and-set on the status read before the GitHub call AND on the pull request's identity (repo and
// number), so two concurrent checks, or a check racing Reopen / Publish again, change the row and notify at most once,
// and a check of an old pull request never lands on the entry's new one. A failed read never changes the status: it
// records `checkError`, backs off (reviewState.ts) and, for 401/403, flags the connection like the publisher does.
// Backfill (D8): `published` entries whose publishedUrl is a GitHub pull URL and that have no review get a stub review
// (`backfilled: true`) and go through the same check; their transitions are silent, and nothing changes without GitHub's
// answer. The connector is looked up at call time (stops.db.test mocks the registry without review support).
import { and, eq, sql } from 'drizzle-orm';
import { db, schema } from '@/server/db';
import { reportFailure } from '@/server/observability/failures';
import { notify } from '@/server/notify';
import { track } from '@/server/events';
import { bump, getBiz } from '@/server/workspace';
import { RadarError, notFound } from '@/server/errors';
import type { EntryStatus } from '@/lib/types';
import { connectorFor } from './connectors';
import { parseRepo, pullRef } from './connectors/nextjs';
import { PublishError } from './http';
import { ctxFromRow, type ConnRow } from './store';
import type { ReviewRef, ReviewState } from './types';
import { FAILURE_DELAY_MS, REVIEW_LEASE_MS, reviewCadenceMs, type CheckFailure, type ServerReview } from './reviewState';

const E = schema.calendarEntries;
type EntryRow = typeof E.$inferSelect;
/** Statuses a review can be checked in: waiting, closed, or `published` while a backfill has not been classified yet. */
const WATCHED = ['pr_open', 'pr_closed', 'published'] as const;
const trunc = (t: string) => (t.length > 60 ? t.slice(0, 60).trimEnd() + '…' : t);
const iso = (d: Date) => d.toISOString();
const later = (now: Date, ms: number) => new Date(now.getTime() + ms).toISOString();
const sameRepo = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

export interface CheckResult { status: EntryStatus | null; changed: boolean; checkError?: string | null }

/** Can this row's review still change? (A merged review is final.) */
function watchable(row: EntryRow): ServerReview | null {
  const r = row.publishReview as ServerReview | null;
  if (!r || typeof r.repo !== 'string' || typeof r.number !== 'number' || r.mergedAt) return null;
  if (!(WATCHED as readonly string[]).includes(row.status)) return null;
  if (row.status === 'published' && !r.backfilled) return null;
  return r;
}

/** The connection whose token reads the review: the one that opened it, else any GitHub connection of the business on the
 *  same repository (never another business's, and the repository is the one recorded at open, never the editable field). */
export async function reviewConnection(bid: string, r: Pick<ServerReview, 'connId' | 'repo'>): Promise<ConnRow | null> {
  const rows = await db.select().from(schema.connections).where(and(eq(schema.connections.businessId, bid), eq(schema.connections.type, 'nextjs'))).orderBy(schema.connections.createdAt);
  const own = r.connId ? rows.find(c => c.id === r.connId) : undefined;
  if (own) return own;
  return rows.find(c => { const p = parseRepo(c.fields?.repo || ''); return !!p && sameRepo(`${p.owner}/${p.repo}`, r.repo); }) || null;
}

/** Compare-and-set: the row must still be in `from` and still describe the same pull request. Returns the new row or null. */
async function swap(row: EntryRow, r: ServerReview, set: { status?: EntryStatus; review: Partial<ServerReview> }): Promise<EntryRow | null> {
  const [next] = await db.update(E).set({ ...(set.status ? { status: set.status } : {}), publishReview: sql`${E.publishReview} || ${JSON.stringify(set.review)}::jsonb` })
    .where(and(eq(E.id, row.id), eq(E.businessId, row.businessId), eq(E.status, row.status), sql`${E.publishReview}->>'repo' = ${r.repo}`, sql`(${E.publishReview}->>'number')::bigint = ${r.number}`))
    .returning();
  return next || null;
}

function classify(e: unknown): { kind: CheckFailure; message: string; http: number } {
  const pe = e instanceof PublishError ? e : new PublishError(0, String((e as any)?.message || e), '', 'network');
  if (pe.http === 429) return { kind: 'rate', http: 429, message: 'GitHub’s rate limit was reached. Radar will check the pull request again shortly.' };
  if (pe.http === 401 || pe.kind === 'auth-expired') return { kind: 'auth', http: pe.http || 401, message: 'Radar can’t read this pull request because the GitHub connection needs reconnecting. Reconnect GitHub in Settings → Publishing.' };
  if (pe.http === 403) return { kind: 'auth', http: 403, message: pe.kind === 'config' && pe.detail ? pe.detail : 'GitHub refused Radar access to this pull request. Reconnect GitHub in Settings → Publishing.' };
  if (pe.http === 404) return { kind: 'missing', http: 404, message: 'Radar can’t find this pull request on GitHub. Check that the GitHub connection can still see the repository.' };
  return { kind: 'network', http: pe.http, message: 'Radar couldn’t reach GitHub to check this pull request. It will try again.' };
}

async function recordFailure(row: EntryRow, r: ServerReview, conn: ConnRow | null, e: unknown, now: Date): Promise<CheckResult> {
  const f = e === 'no_connection' ? { kind: 'no_connection' as const, http: 0, message: 'Connect GitHub for this repository in Settings → Publishing so Radar can check the pull request.' } : classify(e);
  if (f.kind !== 'rate') await reportFailure(e === 'no_connection' ? new Error('No GitHub connection for the pull request') : e, { source: 'publishing', operation: 'publishing.reviewCheck', businessId: row.businessId, ref: row.id, provider: 'nextjs', status: f.http, degraded: true });
  if (f.kind === 'auth' && conn) await db.update(schema.connections).set({ status: 'error', lastError: e instanceof PublishError ? e.line : 'GitHub refused access' }).where(and(eq(schema.connections.id, conn.id), eq(schema.connections.businessId, row.businessId)));
  const state = row.status === 'pr_closed' ? 'closed' : 'open';
  const wait = Math.max(FAILURE_DELAY_MS[f.kind], reviewCadenceMs(state, r, now));
  const next = await swap(row, r, { review: { checkError: f.message, nextCheckAt: later(now, wait) } });
  if (next) await bump(row.businessId);
  return { status: row.status as EntryStatus, changed: false, checkError: f.message };
}

/** Apply what GitHub reported. One row comes back from at most one of any set of concurrent calls per transition. */
async function apply(row: EntryRow, r: ServerReview, st: ReviewState, conn: ConnRow, now: Date): Promise<CheckResult> {
  const base: Partial<ServerReview> = { connId: conn.id, url: st.url || r.url, openedAt: r.openedAt || st.openedAt || null, checkedAt: iso(now), checkError: null };
  const from = row.status as EntryStatus;
  const quiet = from === 'published';            // a backfill classification is always silent
  const known = { ...r, ...base };
  if (st.state === 'merged') {
    const next = await swap(row, r, { status: 'published', review: { ...base, mergedAt: st.mergedAt || iso(now), closedAt: st.closedAt || r.closedAt || null, nextCheckAt: null } });
    if (!next) return { status: from, changed: false };
    await bump(row.businessId);
    if (!quiet) {
      const b = await getBiz(row.businessId);
      await notify(row.businessId, `Published to ${b.domain}`, { tone: 'ok', action: { label: 'Open', href: `/article/${row.id}` } });
      if (!r.backfilled) await track('article.published', { bid: row.businessId, ref: row.id, props: { url: next.publishedUrl, platform: 'nextjs', title: row.title, keyword: row.kw, via: 'merge' } });
    }
    return { status: 'published', changed: from !== 'published' };
  }
  if (st.state === 'closed') {
    const closedAt = st.closedAt || r.closedAt || iso(now);
    const next = await swap(row, r, { status: 'pr_closed', review: { ...base, closedAt, nextCheckAt: later(now, reviewCadenceMs('closed', { ...known, closedAt }, now)) } });
    if (!next) return { status: from, changed: false };
    await bump(row.businessId);
    if (from === 'pr_open') await notify(row.businessId, `Pull request closed without merging: “${trunc(row.title)}”. Nothing was published.`, { tone: 'bad', action: { label: 'Open', href: `/article/${row.id}` } });
    return { status: 'pr_closed', changed: from !== 'pr_closed' };
  }
  // Just reopened (here or on GitHub): a merge often follows, so the first look comes at the shortest interval.
  const wait = from === 'pr_open' ? reviewCadenceMs('open', known, now) : reviewCadenceMs('open', { openedAt: null, closedAt: null }, now);
  const next = await swap(row, r, { status: 'pr_open', review: { ...base, closedAt: null, nextCheckAt: later(now, wait) } });
  if (!next) return { status: from, changed: false };
  await bump(row.businessId);
  return { status: 'pr_open', changed: from !== 'pr_open' };
}

/** Check one entry's pull request now. `bid` scopes the read to a business (the action and the job pass it). */
export async function checkEntryReview(entryId: string, o: { bid?: string; now?: Date } = {}): Promise<CheckResult> {
  const now = o.now || new Date();
  const row = (await db.select().from(E).where(o.bid ? and(eq(E.id, entryId), eq(E.businessId, o.bid)) : eq(E.id, entryId)).limit(1))[0];
  if (!row) return { status: null, changed: false };
  const r = watchable(row);
  if (!r) return { status: row.status as EntryStatus, changed: false };
  const connector = connectorFor('nextjs');
  if (!connector.checkReview) return { status: row.status as EntryStatus, changed: false };
  const conn = await reviewConnection(row.businessId, r);
  if (!conn) return recordFailure(row, r, null, 'no_connection', now);
  const ref: ReviewRef = { repo: r.repo, number: r.number };
  let st: ReviewState;
  try { st = await connector.checkReview(ctxFromRow(await getBiz(row.businessId), conn), ref); }
  catch (e) { return recordFailure(row, r, conn, e, now); }
  return apply(row, r, st, conn, now);
}

/** "Reopen pull request" (D6): GitHub reopens it first; only then does the entry move `pr_closed` → `pr_open`. */
export async function reopenEntryReview(bid: string, entryId: string, now = new Date()): Promise<{ status: EntryStatus }> {
  const row = (await db.select().from(E).where(and(eq(E.id, entryId), eq(E.businessId, bid))).limit(1))[0];
  if (!row) throw notFound('Article');
  const r = row.publishReview as ServerReview | null;
  if (row.status !== 'pr_closed' || !r || typeof r.number !== 'number') throw new RadarError('This article’s pull request isn’t closed.', 400, 'not_pr_closed');
  const connector = connectorFor('nextjs');
  const conn = await reviewConnection(bid, r);
  if (!conn || !connector.reopenReview) throw new RadarError('Connect GitHub for this repository in Settings → Publishing, then try again.', 400, 'no_connection');
  let st: ReviewState;
  try { st = await connector.reopenReview(ctxFromRow(await getBiz(bid), conn), { repo: r.repo, number: r.number }); }
  catch (e) {
    const pe = e instanceof PublishError ? e : new PublishError(0, String((e as any)?.message || e), '', 'network');
    await reportFailure(pe, { source: 'publishing', operation: 'publishing.reviewReopen', businessId: bid, ref: entryId, provider: 'nextjs', status: pe.http, degraded: true });
    if (pe.http === 422) throw new RadarError(pe.detail || 'GitHub couldn’t reopen this pull request. Use Publish again to open a new one.', 400, 'reopen_refused');
    if (pe.http === 429) throw new RadarError('GitHub’s rate limit was reached. Try again in a few minutes.', 429, 'github_rate_limited');
    if (pe.http === 401 || pe.http === 403 || pe.kind === 'auth-expired') {
      await db.update(schema.connections).set({ status: 'error', lastError: pe.line }).where(and(eq(schema.connections.id, conn.id), eq(schema.connections.businessId, bid)));
      throw new RadarError(pe.kind === 'config' && pe.detail ? pe.detail : 'Reconnect GitHub in Settings → Publishing, then try again.', 400, 'auth_expired');
    }
    throw new RadarError('Radar couldn’t reach GitHub. Try again in a moment.', 502, 'github_unavailable');
  }
  // GitHub's answer decides the status (it may report the pull request merged or still closed).
  const res = await apply(row, r, st, conn, now);
  return { status: (res.status || row.status) as EntryStatus };
}

/* ── Watcher ── */

/** Backfill candidates (D8): legacy `published` GitHub pull URLs with no review yet. */
const PULL_URL = '^https://github\\.com/[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+/pull/[0-9]+([/?#].*)?$';
export const BACKFILL_PER_TICK = 20;
export const CHECKS_PER_TICK = 50;

/** Give legacy entries a stub review (due now) so the ordinary check classifies them. Only rows of active businesses. */
export async function seedBackfill(now: Date, limit = BACKFILL_PER_TICK): Promise<number> {
  const rows = await db.select({ id: E.id, url: E.publishedUrl }).from(E).innerJoin(schema.businesses, eq(schema.businesses.id, E.businessId))
    .where(and(eq(E.status, 'published'), sql`${E.publishReview} IS NULL`, sql`${E.publishedUrl} ~ ${PULL_URL}`, eq(schema.businesses.status, 'active'))).limit(limit);
  let n = 0;
  for (const row of rows) {
    const ref = pullRef(row.url);
    // A URL the pattern accepts but the parser refuses is recorded as unreadable (never due) so it can't hold up the queue.
    const review: ServerReview | { backfilled: true; unreadable: true } = ref
      ? { connId: null, repo: ref.repo, number: ref.number, url: row.url!, openedAt: null, checkedAt: null, nextCheckAt: iso(now), mergedAt: null, closedAt: null, checkError: null, backfilled: true }
      : { backfilled: true, unreadable: true };
    const set = await db.update(E).set({ publishReview: review }).where(and(eq(E.id, row.id), eq(E.status, 'published'), sql`${E.publishReview} IS NULL`)).returning({ id: E.id });
    n += set.length;
  }
  return n;
}

/** Due rows of active businesses, oldest first, leased for REVIEW_LEASE_MS in the same statement so a job that never
 *  runs (a business without access, a busy queue) is not enqueued again every minute. */
export async function leaseDueReviews(now: Date, limit = CHECKS_PER_TICK): Promise<{ id: string; businessId: string }[]> {
  const at = iso(now); const lease = later(now, REVIEW_LEASE_MS);
  const res = await db.execute<{ id: string; business_id: string }>(sql`
    WITH due AS (
      SELECT e.id FROM calendar_entries e JOIN businesses b ON b.id = e.business_id
      WHERE b.status = 'active' AND e.status IN ('pr_open', 'pr_closed', 'published') AND e.publish_review IS NOT NULL
        AND e.publish_review->>'mergedAt' IS NULL AND e.publish_review->>'nextCheckAt' IS NOT NULL
        AND (e.status <> 'published' OR e.publish_review->>'backfilled' = 'true')
        AND (e.publish_review->>'nextCheckAt')::timestamptz <= ${at}::timestamptz
      ORDER BY (e.publish_review->>'nextCheckAt')::timestamptz, e.id
      LIMIT ${limit} FOR UPDATE OF e SKIP LOCKED)
    UPDATE calendar_entries e SET publish_review = e.publish_review || jsonb_build_object('nextCheckAt', ${lease}::text)
    FROM due WHERE e.id = due.id RETURNING e.id, e.business_id`);
  return (res.rows as { id: string; business_id: string }[]).map(r => ({ id: r.id, businessId: r.business_id }));
}
