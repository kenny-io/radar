// GitHub merge tracking on real Postgres (brief D1–D8, PR-1..PR-5, PR-9, PR-10): the transitions a pull request check
// makes, their notifications and events under concurrency, Reopen / Publish again / Check now, failed checks, the
// backfill of legacy entries, and the watcher's due selection. The watcher runs database-wide, so this file works in a
// database of its own. The GitHub side is a fake connector; the real one is covered by connectors/nextjs-review.test.ts.
// Skipped without DATABASE_URL.
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';

const H = await vi.hoisted(async () => {
  process.env.RADAR_DEV_STUBS = '1'; process.env.RADAR_BILLING = 'off';
  return {
    own: await (await import('@/server/testing/privateDb')).privateDatabase(),
    check: null as null | ((ref: { repo: string; number: number }) => Promise<any>),
    reopen: null as null | ((ref: { repo: string; number: number }) => Promise<any>),
    checks: [] as { repo: string; number: number; token: string }[],
  };
});
vi.mock('./connectors', () => ({
  connectorFor: () => ({
    createDraft: async () => ({ id: 'radar/x' }), publish: async () => ({ url: 'https://example.test/x' }),
    checkReview: async (c: any, ref: any) => { H.checks.push({ ...ref, token: c.creds.access_token }); return H.check!(ref); },
    reopenReview: async (_c: any, ref: any) => H.reopen!(ref),
  }),
}));

import { and, eq, inArray } from 'drizzle-orm';
import { db, pool, schema as S } from '@/server/db';
import { encrypt } from '@/server/crypto';
import { ACTIONS } from '@/server/actions';
import { requireRole } from '@/server/access';
import { getJob, runJobNow } from '@/server/jobs/queue';
import { Fixtures, type TUser } from '@/server/testing/fixtures';
import { getBiz, loadWorkspace } from '@/server/workspace';
import * as failures from '@/server/observability/failures';
import type { User } from '@/lib/types';
import { PublishError } from './http';
import { checkEntryReview } from './review';
import { runReviewWatch } from './jobs';
import type { ServerReview } from './reviewState';

const ON = !!process.env.DATABASE_URL;
const F = new Fixtures();
const E = S.calendarEntries;
const MIN = 60e3, HOUR = 60 * MIN;
let owner: TUser, editor: TUser, viewer: TUser;
async function act(name: string, input: unknown, user: TUser, bid: string) {
  const a = ACTIONS[name]; const role = await requireRole(bid, user.id, a.role || (a.read ? 'Viewer' : 'Editor'));
  return a.run({ user: user as unknown as User, bid, role, biz: await getBiz(bid) }, a.input ? a.input.parse(input) : input);
}
const pr = (n: number, repo = 'fieldnote/site') => `https://github.com/${repo}/pull/${n}`;
const gh = (state: 'open' | 'merged' | 'closed', n = 7, extra: Record<string, any> = {}) => async () => ({ state, url: pr(n), openedAt: '2026-12-01T10:00:00.000Z', mergedAt: state === 'merged' ? '2026-12-05T09:00:00.000Z' : null, closedAt: state === 'open' ? null : '2026-12-05T09:00:00.000Z', ...extra });
const review = (o: Partial<ServerReview> = {}): ServerReview => ({ connId: null, repo: 'fieldnote/site', number: 7, url: pr(7), openedAt: new Date(Date.now() - 5 * MIN).toISOString(), checkedAt: null, nextCheckAt: new Date(Date.now() - MIN).toISOString(), mergedAt: null, closedAt: null, checkError: null, ...o });

async function setup(o: { status?: 'active' | 'deleted' } = {}) {
  const biz = await F.biz(owner, o.status === 'deleted' ? { status: 'deleted' } : {});
  await F.member(biz.id, editor, 'Editor'); await F.member(biz.id, viewer, 'Viewer');
  const [conn] = await db.insert(S.connections).values({ businessId: biz.id, type: 'nextjs', url: 'github.com/fieldnote/site', target: 'fieldnote/site', targetId: 'fieldnote/site', fields: { repo: 'fieldnote/site', path: 'content' }, credentialsEnc: encrypt({ access_token: 'gho_one' }) }).returning();
  return { biz, conn };
}
let n = 0;
async function entry(bid: string, status: string, o: { review?: ServerReview | null; publishedUrl?: string | null; activation?: string } = {}) {
  const id = `e_${F.tag}_${++n}`;
  await db.insert(E).values({ id, businessId: bid, title: `Billing tips ${n}`, kw: `billing ${n}`, type: 'Guide', date: '2026-12-01', status, publishedUrl: o.publishedUrl === undefined ? pr(7) : o.publishedUrl, publishReview: o.review === undefined ? review() : o.review, autopilotActivationId: o.activation || null });
  await db.insert(S.articles).values({ entryId: id, businessId: bid, data: { entryId: id, generated: true, body: [['p', 'Content']] } });
  return id;
}
const row = async (id: string) => (await db.select().from(E).where(eq(E.id, id)))[0];
const notes = async (bid: string) => (await db.select().from(S.notifications).where(eq(S.notifications.businessId, bid))).map(x => x.payload as { msg: string; tone?: string; action?: any });
/** The watcher runs database-wide: earlier tests' entries (all on this file's businesses) must not be due. */
const clearMine = async () => { const mine = await db.select({ id: S.businesses.id }).from(S.businesses).where(eq(S.businesses.ownerId, owner.id)); if (mine.length) await db.delete(E).where(inArray(E.businessId, mine.map(b => b.id))); };
const published = async (bid: string, ref: string) => (await db.select().from(S.events).where(and(eq(S.events.businessId, bid), eq(S.events.kind, 'article.published'), eq(S.events.ref, ref)))).length;

describe.skipIf(!ON)('GitHub merge tracking (database)', () => {
  beforeEach(async () => {
    H.check = null; H.reopen = null; H.checks = [];
    vi.restoreAllMocks(); vi.spyOn(console, 'error').mockImplementation(() => {}); vi.spyOn(console, 'warn').mockImplementation(() => {}); vi.spyOn(console, 'info').mockImplementation(() => {});
    if (!owner) { owner = await F.user(); editor = await F.user(); viewer = await F.user(); }
  });
  afterAll(async () => { if (H.own.isolated) { await pool.end(); await H.own.drop(); } else await F.cleanup(); });

  it('a merge moves pr_open to published with exactly one notification and one event, even under two concurrent checks (PR-2)', async () => {
    const { biz, conn } = await setup();
    const id = await entry(biz.id, 'pr_open', { review: review({ connId: conn.id }) });
    // Both checks read the row before either answers.
    let waiting = 0; let release!: () => void; const both = new Promise<void>(r => { release = r; });
    H.check = async ref => { if (++waiting === 2) release(); await both; return gh('merged')(); };
    const results = await Promise.all([checkEntryReview(id, { bid: biz.id }), checkEntryReview(id, { bid: biz.id })]);
    expect(results.map(r => r.status).sort()).toEqual(['pr_open', 'published']);
    expect(H.checks).toEqual([{ repo: 'fieldnote/site', number: 7, token: 'gho_one' }, { repo: 'fieldnote/site', number: 7, token: 'gho_one' }]);
    const after = await row(id);
    expect(after.status).toBe('published');
    expect(after.publishedUrl).toBe(pr(7));                                  // stays the PR (no live-URL resolution)
    expect(after.publishReview).toMatchObject({ mergedAt: '2026-12-05T09:00:00.000Z', nextCheckAt: null, checkError: null, connId: conn.id });
    expect(await notes(biz.id)).toEqual([{ msg: `Published to ${biz.domain}`, tone: 'ok', action: { label: 'Open', href: `/article/${id}` } }]);
    expect(await published(biz.id, id)).toBe(1);
    // A merged review is final: a later check reads nothing.
    expect(await checkEntryReview(id, { bid: biz.id })).toEqual({ status: 'published', changed: false });
    expect(H.checks).toHaveLength(2);
    // The client sees the review without connId / nextCheckAt / backfilled.
    const ws = await loadWorkspace(biz.id, owner.id, 'Owner');
    const seen = ws.calendar.entries.find((e: any) => e.id === id)!;
    expect(seen.publishReview).toEqual({ repo: 'fieldnote/site', number: 7, url: pr(7), openedAt: (after.publishReview as ServerReview).openedAt, checkedAt: expect.any(String), mergedAt: '2026-12-05T09:00:00.000Z', closedAt: '2026-12-05T09:00:00.000Z', checkError: null });
  });

  it('closed without merging moves pr_open to pr_closed with one bad-tone notification; still open only reschedules (PR-3)', async () => {
    const { biz } = await setup();
    const id = await entry(biz.id, 'pr_open');
    H.check = gh('open');
    expect(await checkEntryReview(id, { bid: biz.id })).toEqual({ status: 'pr_open', changed: false });
    const open = (await row(id)).publishReview as ServerReview;
    expect(open.checkedAt).toEqual(expect.any(String));
    expect(new Date(open.nextCheckAt!).getTime() - Date.now()).toBeGreaterThan(MIN);   // 2 min: the PR is 5 minutes old
    expect(await notes(biz.id)).toEqual([]);
    H.check = gh('closed');
    expect(await checkEntryReview(id, { bid: biz.id })).toEqual({ status: 'pr_closed', changed: true });
    const after = await row(id);
    expect(after.status).toBe('pr_closed');
    expect(after.publishReview).toMatchObject({ closedAt: '2026-12-05T09:00:00.000Z', mergedAt: null });
    expect(await notes(biz.id)).toEqual([{ msg: `Pull request closed without merging: “${after.title}”. Nothing was published.`, tone: 'bad', action: { label: 'Open', href: `/article/${id}` } }]);
    expect(await published(biz.id, id)).toBe(0);
    // Closed and still closed: no second notification.
    await checkEntryReview(id, { bid: biz.id });
    expect(await notes(biz.id)).toHaveLength(1);
  });

  it('a PR reopened on GitHub moves pr_closed back to pr_open quietly, and a merge from pr_closed publishes', async () => {
    const { biz } = await setup();
    const id = await entry(biz.id, 'pr_closed', { review: review({ closedAt: new Date(Date.now() - HOUR).toISOString() }) });
    H.check = gh('open');
    expect(await checkEntryReview(id, { bid: biz.id })).toEqual({ status: 'pr_open', changed: true });
    expect((await row(id)).publishReview).toMatchObject({ closedAt: null });
    expect(await notes(biz.id)).toEqual([]);
    const id2 = await entry(biz.id, 'pr_closed');
    H.check = gh('merged');
    expect((await checkEntryReview(id2, { bid: biz.id })).status).toBe('published');
    expect(await published(biz.id, id2)).toBe(1);
  });

  it('a check of the old pull request never lands on the new one that Publish again opened', async () => {
    const { biz } = await setup();
    const id = await entry(biz.id, 'pr_open');
    // While GitHub answers about #7, the entry moves on to #8 (closed, retried and reopened as a new PR).
    H.check = async () => { await db.update(E).set({ publishReview: review({ number: 8, url: pr(8) }), publishedUrl: pr(8) }).where(eq(E.id, id)); return gh('closed')(); };
    expect(await checkEntryReview(id, { bid: biz.id })).toEqual({ status: 'pr_open', changed: false });
    expect(await row(id)).toMatchObject({ status: 'pr_open', publishedUrl: pr(8), publishReview: expect.objectContaining({ number: 8, closedAt: null }) });
    expect(await notes(biz.id)).toEqual([]);
  });

  it('Reopen pull request: GitHub reopens it, then the entry is pr_open; a 422 is a plain message; editors only (PR-4)', async () => {
    const { biz } = await setup();
    const id = await entry(biz.id, 'pr_closed', { review: review({ closedAt: new Date().toISOString() }) });
    const seen: any[] = [];
    H.reopen = async ref => { seen.push(ref); return gh('open')(); };
    await expect(act('publish.reopen', { entryId: id }, viewer, biz.id)).rejects.toMatchObject({ status: 403 });
    expect(await act('publish.reopen', { entryId: id }, editor, biz.id)).toEqual({ status: 'pr_open' });
    expect(seen).toEqual([{ repo: 'fieldnote/site', number: 7 }]);
    const after = await row(id);
    expect(after.status).toBe('pr_open');
    expect(new Date((after.publishReview as ServerReview).nextCheckAt!).getTime() - Date.now()).toBeLessThanOrEqual(2 * MIN);
    await expect(act('publish.reopen', { entryId: id }, editor, biz.id)).rejects.toMatchObject({ code: 'not_pr_closed' });

    const id2 = await entry(biz.id, 'pr_closed');
    H.reopen = async () => { throw new PublishError(422, 'GitHub couldn’t reopen this pull request. Its branch may have been deleted. Use Publish again to open a new one.', 'api.github.com', 'config'); };
    await expect(act('publish.reopen', { entryId: id2 }, editor, biz.id)).rejects.toMatchObject({ status: 400, code: 'reopen_refused', userMessage: 'GitHub couldn’t reopen this pull request. Its branch may have been deleted. Use Publish again to open a new one.' });
    expect((await row(id2)).status).toBe('pr_closed');
  });

  it('Publish again from pr_closed starts a new attempt and forgets the closed PR (PR-4)', async () => {
    const { biz } = await setup();
    const id = await entry(biz.id, 'pr_closed');
    await expect(act('publish.retry', { entryId: id }, viewer, biz.id)).rejects.toMatchObject({ status: 403 });
    const r = await act('publish.retry', { entryId: id }, editor, biz.id) as { jobId: string };
    expect(await row(id)).toMatchObject({ status: 'publishing', publishReview: null, publishedUrl: null, publishError: null });
    expect(await getJob(r.jobId)).toMatchObject({ kind: 'publish.entry', ref: id, status: 'queued' });
    await db.delete(S.jobs).where(eq(S.jobs.id, r.jobId));
    // pr_open is not waiting for a retry.
    const open = await entry(biz.id, 'pr_open');
    await expect(act('publish.retry', { entryId: open }, editor, biz.id)).rejects.toMatchObject({ code: 'not_failed' });
  });

  it('Check now returns the new status, editors only, and refuses entries without a pull request', async () => {
    const { biz } = await setup();
    const id = await entry(biz.id, 'pr_open');
    H.check = gh('merged');
    await expect(act('publish.checkReview', { entryId: id }, viewer, biz.id)).rejects.toMatchObject({ status: 403 });
    expect(await act('publish.checkReview', { entryId: id }, editor, biz.id)).toEqual({ status: 'published', changed: true, checkError: null });
    await expect(act('publish.checkReview', { entryId: id }, editor, biz.id)).rejects.toMatchObject({ code: 'not_pr' });
    // Another business's entry is not found from this one.
    const other = await setup(); const theirs = await entry(other.biz.id, 'pr_open');
    await expect(act('publish.checkReview', { entryId: theirs }, editor, biz.id)).rejects.toMatchObject({ status: 404 });
    expect((await row(theirs)).status).toBe('pr_open');
  });

  it('pr_open is locked like published; pr_closed stays editable and movable (D7)', async () => {
    const { biz, conn } = await setup();
    const open = await entry(biz.id, 'pr_open'); const closed = await entry(biz.id, 'pr_closed');
    const free = await entry(biz.id, 'review');
    await db.update(E).set({ date: '2026-12-20' }).where(eq(E.id, open));
    const locked = /locked|waiting for a merge|can’t be moved/;
    await expect(act('calendar.move', { entryId: open, date: '2026-12-21' }, editor, biz.id)).rejects.toThrow(locked);
    await expect(act('calendar.update', { entryId: open, date: '2026-12-21' }, editor, biz.id)).rejects.toThrow(locked);
    await expect(act('calendar.update', { entryId: open, title: 'New title' }, editor, biz.id)).rejects.toThrow(locked);
    await expect(act('article.save', { entryId: open, patch: { body: [['p', 'Changed']] } }, editor, biz.id)).rejects.toThrow(locked);
    await expect(act('article.dest', { entryId: open, dest: conn.id }, editor, biz.id)).rejects.toThrow(locked);
    await expect(act('article.draft', { entryId: open }, editor, biz.id)).rejects.toThrow(locked);
    await expect(act('article.regenerateBodyImages', { entryId: open }, editor, biz.id)).rejects.toMatchObject({ code: 'article_locked' });
    await expect(act('article.regenerateImage', { entryId: open }, editor, biz.id)).rejects.toMatchObject({ code: 'article_locked' });
    // Dragging another entry onto its date never moves the pr_open entry (the swap skips locked rows).
    await act('calendar.move', { entryId: free, date: '2026-12-20' }, editor, biz.id);
    expect(String((await row(open)).date)).toBe('2026-12-20');
    expect(await row(open)).toMatchObject({ status: 'pr_open', title: expect.stringMatching(/^Billing tips/) });
    // pr_closed behaves like failed: it moves and its article can be edited.
    await act('calendar.move', { entryId: closed, date: '2026-12-22' }, editor, biz.id);
    expect(String((await row(closed)).date)).toBe('2026-12-22');
    await act('calendar.update', { entryId: closed, title: 'Retitled' }, editor, biz.id);
    expect((await row(closed)).title).toBe('Retitled');
    await act('article.dest', { entryId: closed, dest: conn.id }, editor, biz.id);
    expect((await row(closed)).dest).toBe(conn.id);
    await act('article.save', { entryId: closed, patch: { body: [['p', 'Edited after the PR closed']] } }, editor, biz.id);
    expect((await db.select().from(S.articles).where(eq(S.articles.entryId, closed)))[0].data.body).toEqual([['p', 'Edited after the PR closed']]);
  });

  it('failed checks never change the status: they record checkError, back off, and 401/403 flag the connection (PR-5)', async () => {
    const { biz, conn } = await setup();
    const report = vi.spyOn(failures, 'reportFailure');
    const cases: [PublishError, number, boolean][] = [
      [new PublishError(429, 'API rate limit exceeded', 'api.github.com'), 15 * MIN, false],
      [new PublishError(404, 'Not Found', 'api.github.com'), HOUR, false],
      [new PublishError(0, 'timed out', 'api.github.com', 'network'), 10 * MIN, false],
      [new PublishError(401, 'Bad credentials', 'api.github.com', 'auth-expired'), HOUR, true],
    ];
    for (const [error, wait, flags] of cases) {
      await db.update(S.connections).set({ status: 'ok', lastError: null }).where(eq(S.connections.id, conn.id));
      const id = await entry(biz.id, 'pr_open');
      H.check = async () => { throw error; };
      const before = Date.now();
      const r = await checkEntryReview(id, { bid: biz.id });
      expect([error.http, r.status, r.changed, typeof r.checkError]).toEqual([error.http, 'pr_open', false, 'string']); // "Check now" says the read failed (QA-1 D1)
      const after = await row(id); const rv = after.publishReview as ServerReview;
      expect([error.http, after.status, typeof rv.checkError, rv.checkedAt]).toEqual([error.http, 'pr_open', 'string', null]);
      expect(new Date(rv.nextCheckAt!).getTime()).toBeGreaterThanOrEqual(before + wait - 1000);
      const c = (await db.select().from(S.connections).where(eq(S.connections.id, conn.id)))[0];
      expect([error.http, c.status]).toEqual([error.http, flags ? 'error' : 'ok']);
    }
    expect(report.mock.calls.filter(c => (c[1] as any)?.operation === 'publishing.reviewCheck').map(c => (c[1] as any).degraded)).toEqual([true, true, true]); // rate limits are not reported
    expect(await notes(biz.id)).toEqual([]);
    // No GitHub connection on that repository: recorded, status unchanged, no request.
    await db.delete(S.connections).where(eq(S.connections.businessId, biz.id));
    const lone = await entry(biz.id, 'pr_closed');
    H.checks = []; H.check = gh('open');
    expect(await checkEntryReview(lone, { bid: biz.id })).toMatchObject({ status: 'pr_closed', changed: false });
    expect(H.checks).toEqual([]);
    expect(((await row(lone)).publishReview as ServerReview).checkError).toContain('Connect GitHub');
  });

  it('backfill classifies legacy published GitHub entries only from GitHub’s answer, silently (PR-9)', async () => {
    await clearMine();
    const { biz } = await setup();
    const now = new Date();
    const legacy = (k: number) => entry(biz.id, 'published', { review: null, publishedUrl: pr(k) });
    const open = await legacy(101), closed = await legacy(102), merged = await legacy(103), failing = await legacy(104);
    const notGithub = await entry(biz.id, 'published', { review: null, publishedUrl: 'https://fieldnote.app/blog/x' });
    const states: Record<number, () => Promise<any>> = { 101: gh('open', 101), 102: gh('closed', 102), 103: gh('merged', 103), 104: async () => { throw new PublishError(0, 'timed out', 'api.github.com', 'network'); } };
    H.check = ref => states[ref.number]();
    expect(await runReviewWatch(now)).toBe(4);
    const jobs = await db.select().from(S.jobs).where(and(eq(S.jobs.businessId, biz.id), eq(S.jobs.kind, 'publish.checkReview')));
    expect(jobs.map(j => j.ref).sort()).toEqual([open, closed, merged, failing].sort());
    expect(jobs.every(j => j.singletonKey === 'review:' + j.ref && (j.progress as any)?.quiet === true && j.maxAttempts === 1)).toBe(true);
    for (const j of jobs) await runJobNow(j.id);
    expect((await row(open)).status).toBe('pr_open');
    expect((await row(closed)).status).toBe('pr_closed');
    expect(await row(merged)).toMatchObject({ status: 'published', publishReview: expect.objectContaining({ mergedAt: '2026-12-05T09:00:00.000Z', backfilled: true }) });
    expect(await row(failing)).toMatchObject({ status: 'published', publishReview: expect.objectContaining({ checkError: expect.any(String), backfilled: true, mergedAt: null }) });
    expect(await row(notGithub)).toMatchObject({ status: 'published', publishReview: null });
    expect((await row(open)).publishReview).toMatchObject({ openedAt: '2026-12-01T10:00:00.000Z', backfilled: true });  // the PR's real age from GitHub
    expect(await notes(biz.id)).toEqual([]);
    for (const id of [open, closed, merged]) expect(await published(biz.id, id)).toBe(0);
    // A backfilled entry that is merged later is announced, but its publication was already counted: no second event.
    H.check = gh('merged', 101);
    expect((await checkEntryReview(open, { bid: biz.id })).status).toBe('published');
    expect((await notes(biz.id)).map(x => x.msg)).toEqual([`Published to ${biz.domain}`]);
    expect(await published(biz.id, open)).toBe(0);
    await db.delete(S.jobs).where(eq(S.jobs.businessId, biz.id));
  });

  it('the watcher leases due rows of active businesses only; a deleted business is never checked (PR-10)', async () => {
    await clearMine();
    const live = await setup(); const dead = await setup({ status: 'deleted' });
    const due = await entry(live.biz.id, 'pr_open');
    const later = await entry(live.biz.id, 'pr_open', { review: review({ nextCheckAt: new Date(Date.now() + HOUR).toISOString() }) });
    const theirs = await entry(dead.biz.id, 'pr_open'); const theirLegacy = await entry(dead.biz.id, 'published', { review: null, publishedUrl: pr(9) });
    const laterBefore = (await row(later)).publishReview;
    const deadBefore = await db.select().from(E).where(eq(E.businessId, dead.biz.id)).orderBy(E.id);
    const now = new Date();
    expect(await runReviewWatch(now)).toBe(1);
    const queued = await db.select().from(S.jobs).where(eq(S.jobs.kind, 'publish.checkReview'));
    expect(queued.map(j => j.ref)).toEqual([due]);
    // Leased: the next tick enqueues nothing more for it, even if the job never ran.
    expect(new Date(((await row(due)).publishReview as ServerReview).nextCheckAt!).getTime()).toBeGreaterThan(now.getTime() + 9 * MIN);
    expect(await runReviewWatch(new Date(now.getTime() + MIN))).toBe(0);
    expect(await db.select().from(E).where(eq(E.businessId, dead.biz.id)).orderBy(E.id)).toEqual(deadBefore);
    expect((await row(later)).publishReview).toEqual(laterBefore);       // not due yet: untouched
    // A job that reaches a deleted business is skipped by the queue before any GitHub call.
    H.checks = []; H.check = gh('merged');
    const [stray] = await db.insert(S.jobs).values({ kind: 'publish.checkReview', businessId: dead.biz.id, ref: theirs, payload: { entryId: theirs }, maxAttempts: 1 }).returning();
    await runJobNow(stray.id);
    expect(await getJob(stray.id)).toMatchObject({ status: 'done', result: { skipped: 'deleted' } });
    expect(H.checks).toEqual([]);
    expect((await row(theirs)).status).toBe('pr_open'); expect((await row(theirLegacy)).publishReview).toBeNull();
    // The job checks only its own business's entry.
    const [crossed] = await db.insert(S.jobs).values({ kind: 'publish.checkReview', businessId: live.biz.id, ref: theirs, payload: { entryId: theirs }, maxAttempts: 1 }).returning();
    await runJobNow(crossed.id);
    expect(H.checks).toEqual([]);
    await db.delete(S.jobs).where(inArray(S.jobs.businessId, [live.biz.id, dead.biz.id]));
  });
});
