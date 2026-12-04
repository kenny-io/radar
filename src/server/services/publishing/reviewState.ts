// The stored shape of `calendar_entries.publish_review` and the pure rules around it (no database, no network), shared by
// the publisher, the review watcher (review.ts) and the workspace mapping. See .factory/github-pr-merge-state/brief.md D2.
import type { PublishReview } from '@/lib/types';
import type { ReviewRef } from './types';

/** Server view of the pull request a GitHub publish opened. `connId` is the connection whose token reads it (null for a
 *  backfilled entry, which uses any GitHub connection of the business on the same repository); `nextCheckAt` is when
 *  the watcher looks again (null once merged: nothing more to learn). */
export interface ServerReview {
  connId: string | null;
  repo: string; number: number; url: string;
  /** When the PR was created on GitHub (null for a backfilled entry until its first successful check). */
  openedAt: string | null;
  checkedAt: string | null; nextCheckAt: string | null;
  mergedAt: string | null; closedAt: string | null;
  checkError: string | null;
  /** Classified from an entry that was already `published` before merge tracking: its transitions are silent. */
  backfilled?: boolean;
}

const MIN = 60e3; const HOUR = 60 * MIN; const DAY = 24 * HOUR;

/** D2 cadence. Open: by the PR's age. Closed: hourly for a week after closing (so a reopen on GitHub is noticed), then
 *  every 12 hours. An unknown age counts as new. */
export function reviewCadenceMs(state: 'open' | 'closed', r: Pick<ServerReview, 'openedAt' | 'closedAt'>, now: Date): number {
  if (state === 'closed') {
    const closed = r.closedAt ? now.getTime() - new Date(r.closedAt).getTime() : 0;
    return closed < 7 * DAY ? HOUR : 12 * HOUR;
  }
  const age = r.openedAt ? now.getTime() - new Date(r.openedAt).getTime() : 0;
  if (age < HOUR) return 2 * MIN;
  if (age < DAY) return 10 * MIN;
  if (age < 7 * DAY) return 30 * MIN;
  if (age < 30 * DAY) return 2 * HOUR;
  return 12 * HOUR;
}

/** Why a check could not read the pull request, and the least time before the next try. */
export type CheckFailure = 'rate' | 'auth' | 'missing' | 'network' | 'no_connection';
export const FAILURE_DELAY_MS: Record<CheckFailure, number> = { rate: 15 * MIN, auth: HOUR, missing: HOUR, network: 10 * MIN, no_connection: HOUR };

/** How long the cron hook holds a row it enqueued before it may enqueue it again (the job writes the real next time). */
export const REVIEW_LEASE_MS = 10 * MIN;

/** The review recorded when the publisher opens a pull request. */
export function newReview(connId: string, ref: ReviewRef, url: string, now: Date): ServerReview {
  return { connId, repo: ref.repo, number: ref.number, url, openedAt: now.toISOString(), checkedAt: null, nextCheckAt: new Date(now.getTime() + reviewCadenceMs('open', { openedAt: now.toISOString(), closedAt: null }, now)).toISOString(), mergedAt: null, closedAt: null, checkError: null };
}

/** Client view (types.ts PublishReview): no connection id, no schedule, no backfill flag. `fallbackOpenedAt` stands in
 *  while a backfilled entry has not been read from GitHub yet. */
export function clientReview(v: unknown, fallbackOpenedAt: string): PublishReview | null {
  const r = v as Partial<ServerReview> | null | undefined;
  if (!r || typeof r !== 'object' || typeof r.repo !== 'string' || typeof r.number !== 'number' || typeof r.url !== 'string') return null;
  return { repo: r.repo, number: r.number, url: r.url, openedAt: r.openedAt || fallbackOpenedAt, checkedAt: r.checkedAt || null, mergedAt: r.mergedAt || null, closedAt: r.closedAt || null, checkError: r.checkError || null };
}
