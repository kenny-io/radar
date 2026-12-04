// The publisher after a connector answered (D4, PR-1, PR-6): a publish that returns a pull request leaves the entry
// `pr_open` with the review recorded, writes no `article.published` and no "Published to …"; a platform that publishes
// directly is `published` exactly as before.
import { beforeEach, describe, expect, it, vi } from 'vitest';
const H = vi.hoisted(() => ({ row: null as any, conn: null as any, writes: [] as any[], connector: null as any, notify: vi.fn(), track: vi.fn() }));
vi.mock('@/server/observability/failures', async importOriginal => ({ ...await importOriginal<typeof import('@/server/observability/failures')>(), reportFailure: vi.fn(async () => {}) }));
vi.mock('@/server/db', async () => {
  const schema = await import('@/server/db/schema');
  const reader = (table: any) => {
    const rows = () => table === schema.calendarEntries ? [H.row] : table === schema.articles ? [{ data: { body: [['p', 'Content']], img: { url: 'https://images.test/hero.png' } } }] : table === schema.connections ? [H.conn] : [];
    const q: any = { where: () => q, limit: async () => rows(), orderBy: async () => rows(), then: (resolve: any) => Promise.resolve(rows()).then(resolve) };
    return q;
  };
  const db: any = {
    select: () => ({ from: reader }),
    update: (table: any) => ({ set: (value: any) => { if (table === schema.calendarEntries) H.writes.push(value); return { where: async () => [] }; } }),
    transaction: (fn: any) => fn(db),
  };
  return { db, schema };
});
vi.mock('@/server/workspace', () => ({ getBiz: async () => business, bump: vi.fn(async () => {}), entryFromRow: (row: any) => row, blogOf: () => ({}), connPublic: vi.fn(), laterV: () => new Date() }));
vi.mock('@/server/deletion/state', () => ({ isBusinessDeleted: async () => false }));
vi.mock('@/server/notify', () => ({ notify: H.notify }));
vi.mock('@/server/events', () => ({ trackSoon: H.track }));
vi.mock('../autopilot/guard', () => ({ canRun: vi.fn(async () => true) }));
vi.mock('../drafting/guard', () => ({ lockArticle: async () => H.row, assertNoArticleWork: vi.fn() }));
vi.mock('./connectors', () => ({ connectorFor: () => H.connector }));
vi.mock('node:fs', () => ({ default: { existsSync: () => false } }));

import { publishEntry } from './publisher';
const business: any = { id: 'business-1', domain: 'fieldnote.app', blog: {}, profile: { business: { name: 'Fieldnote' }, brand: { primary: '#111111', secondary: '#eeeeee' } } };
const PR = 'https://github.com/fieldnote/site/pull/12';
const last = () => H.writes.at(-1);

beforeEach(() => {
  H.writes = []; H.notify.mockReset(); H.track.mockReset();
  H.row = { id: 'e-1', businessId: 'business-1', status: 'scheduled', title: 'Billing tips', kw: 'billing', date: '2026-12-05', mode: 'new', dest: null, publishRemote: null };
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

describe('publisher outcome', () => {
  it('a GitHub pull request leaves the entry pr_open with the review, and announces the PR, not a publication', async () => {
    H.conn = { id: 'conn-gh', type: 'nextjs', status: 'ok', fields: { repo: 'fieldnote/site', path: 'content' }, credentialsEnc: null, secretEnc: null };
    H.connector = { createDraft: async () => ({ id: 'radar/billing-tips' }), publish: async () => ({ url: PR, review: { repo: 'fieldnote/site', number: 12 } }) };
    const before = Date.now();
    expect(await publishEntry('e-1', { attempt: 1, maxAttempts: 4 })).toEqual({ status: 'pr_open', url: PR });
    expect(last()).toMatchObject({ status: 'pr_open', publishedUrl: PR, publishError: null, publishRemote: null,
      publishReview: { connId: 'conn-gh', repo: 'fieldnote/site', number: 12, url: PR, checkedAt: null, mergedAt: null, closedAt: null, checkError: null } });
    const r = last().publishReview;
    expect(new Date(r.nextCheckAt).getTime() - new Date(r.openedAt).getTime()).toBe(2 * 60e3);
    expect(new Date(r.openedAt).getTime()).toBeGreaterThanOrEqual(before);
    expect(H.track.mock.calls.map(c => c[0])).toEqual(['article.pr_opened']);
    expect(H.notify).toHaveBeenCalledTimes(1);
    expect(H.notify).toHaveBeenCalledWith('business-1', 'Pull request opened on fieldnote/site. Merge it to publish.', { tone: 'signal', action: { label: 'Open', href: '/article/e-1' } });
    expect(H.writes.some(w => w.status === 'published')).toBe(false);
  });

  it('a platform that publishes directly is published, with the event and "Published to …", as before', async () => {
    H.conn = { id: 'conn-wp', type: 'wordpress', status: 'ok', fields: { url: 'https://fieldnote.app' }, credentialsEnc: null, secretEnc: null };
    H.connector = { createDraft: async () => ({ id: '55' }), publish: async () => ({ url: 'https://fieldnote.app/billing-tips/' }) };
    expect(await publishEntry('e-1', { attempt: 1, maxAttempts: 4 })).toEqual({ status: 'published', url: 'https://fieldnote.app/billing-tips/' });
    expect(last()).toMatchObject({ status: 'published', publishedUrl: 'https://fieldnote.app/billing-tips/', publishReview: null });
    expect(H.track.mock.calls.map(c => c[0])).toEqual(['article.published']);
    expect(H.notify).toHaveBeenCalledWith('business-1', 'Published to fieldnote.app', { tone: 'ok' });
  });
});
