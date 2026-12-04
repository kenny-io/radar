// GitHub merge tracking on the connector: one GET per check, a PATCH to reopen, and GitHub failures mapped the way the
// publisher maps them (401 → auth-expired, rate-limited 403 → 429, org restrictions → a plain sentence).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PublishError } from '../http';
import type { ConnCtx } from '../types';
import { nextjs, pullRef } from './nextjs';
import { reviewCadenceMs, newReview, clientReview } from '../reviewState';

type Call = { method: string; url: string; init: RequestInit };
let calls: Call[] = [];
let answer: (call: Call) => Response;
const reply = (status: number, body: any = {}) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
const C: ConnCtx = { type: 'nextjs', fields: { repo: 'someone/else', path: 'content' }, creds: { access_token: 'gho_tok' }, target: null, targetId: null, bid: 'b1', domain: 'fieldnote.app', businessName: 'Fieldnote' };
const REF = { repo: 'fieldnote/site', number: 7 };
const PR = { number: 7, html_url: 'https://github.com/fieldnote/site/pull/7', created_at: '2026-12-01T10:00:00Z' };
async function err(p: Promise<unknown>): Promise<PublishError> { try { await p; } catch (e) { return e as PublishError; } throw new Error('expected a rejection'); }

beforeEach(() => {
  calls = [];
  vi.stubGlobal('fetch', vi.fn(async (url: any, init: any = {}) => { const call = { method: String(init.method || 'GET'), url: String(url), init }; calls.push(call); return answer(call); }));
});
afterEach(() => { vi.unstubAllGlobals(); });

describe('nextjs.checkReview', () => {
  it('reads the recorded repository with one request, never the connection’s editable repo field', async () => {
    answer = () => reply(200, { ...PR, state: 'open', merged: false, merged_at: null, closed_at: null });
    expect(await nextjs.checkReview!(C, REF)).toEqual({ state: 'open', url: PR.html_url, openedAt: PR.created_at, mergedAt: null, closedAt: null });
    expect(calls.map(c => [c.method, c.url])).toEqual([['GET', 'https://api.github.com/repos/fieldnote/site/pulls/7']]);
    expect((calls[0].init.headers as Record<string, string>).authorization).toBe('Bearer gho_tok');
  });
  it('a merged PR (GitHub reports state "closed", merged true) is merged; closed without merging is closed', async () => {
    answer = () => reply(200, { ...PR, state: 'closed', merged: true, merged_at: '2026-12-02T09:00:00Z', closed_at: '2026-12-02T09:00:00Z' });
    expect(await nextjs.checkReview!(C, REF)).toMatchObject({ state: 'merged', mergedAt: '2026-12-02T09:00:00Z' });
    answer = () => reply(200, { ...PR, state: 'closed', merged: false, merged_at: null, closed_at: '2026-12-03T09:00:00Z' });
    expect(await nextjs.checkReview!(C, REF)).toMatchObject({ state: 'closed', mergedAt: null, closedAt: '2026-12-03T09:00:00Z' });
  });
  it('maps 401, 404, 429 and a rate-limited 403 like the publisher', async () => {
    answer = () => reply(401, { message: 'Bad credentials' });
    expect(await err(nextjs.checkReview!(C, REF))).toMatchObject({ http: 401, kind: 'auth-expired' });
    answer = () => reply(404, { message: 'Not Found' });
    expect(await err(nextjs.checkReview!(C, REF))).toMatchObject({ http: 404 });
    answer = () => reply(429, { message: 'secondary rate limit' });
    expect((await err(nextjs.checkReview!(C, REF))).http).toBe(429);
    answer = () => reply(403, { message: 'API rate limit exceeded for user' });
    expect((await err(nextjs.checkReview!(C, REF))).http).toBe(429);
    answer = () => reply(403, { message: 'Although you appear to have the correct authorization credentials, the `thallylabs` organization has enabled OAuth App access restrictions' });
    const restricted = await err(nextjs.checkReview!(C, REF));
    expect([restricted.http, restricted.kind]).toEqual([403, 'config']);
    expect(restricted.detail).toContain('thallylabs');
  });
  it('refuses a malformed reference without a request', async () => {
    expect((await err(nextjs.checkReview!(C, { repo: '../x', number: 1 }))).http).toBe(404);
    expect((await err(nextjs.checkReview!(C, { repo: 'a/b', number: 0 }))).http).toBe(404);
    expect(calls).toEqual([]);
  });
});

describe('nextjs.reopenReview', () => {
  it('PATCHes the pull request open and returns its state', async () => {
    answer = () => reply(200, { ...PR, state: 'open', merged: false, merged_at: null, closed_at: null });
    expect(await nextjs.reopenReview!(C, REF)).toMatchObject({ state: 'open' });
    expect(calls[0].method).toBe('PATCH');
    expect(calls[0].url).toBe('https://api.github.com/repos/fieldnote/site/pulls/7');
    expect(JSON.parse(String(calls[0].init.body))).toEqual({ state: 'open' });
  });
  it('a 422 becomes a plain sentence that points at Publish again', async () => {
    answer = () => reply(422, { message: 'Validation Failed', errors: [{ message: 'state cannot be changed. The radar/x branch has been deleted.' }] });
    const e = await err(nextjs.reopenReview!(C, REF));
    expect([e.http, e.kind]).toEqual([422, 'config']);
    expect(e.detail).toBe('GitHub couldn’t reopen this pull request. Its branch may have been deleted. Use Publish again to open a new one.');
  });
});

describe('pull request references and cadence', () => {
  it('pullRef reads owner/repo and number from a pull URL only', () => {
    expect(pullRef('https://github.com/thallylabs/thally-website/pull/123')).toEqual({ repo: 'thallylabs/thally-website', number: 123 });
    expect(pullRef('https://github.com/kenny-io/LivedHQ/pull/9/files')).toEqual({ repo: 'kenny-io/LivedHQ', number: 9 });
    for (const u of ['https://github.com/a/b/issues/1', 'https://example.com/a/b/pull/1', 'https://github.com/../b/pull/1', 'https://github.com/a/b/pull/0', '', null]) expect(pullRef(u)).toBeNull();
  });
  it('checks a new PR every 2 minutes, slowing with age; a closed one hourly for a week, then twice a day', () => {
    const now = new Date('2026-12-05T12:00:00Z'); const ago = (ms: number) => new Date(now.getTime() - ms).toISOString();
    const M = 60e3, H = 60 * M, D = 24 * H;
    const open = (age: number) => reviewCadenceMs('open', { openedAt: ago(age), closedAt: null }, now);
    expect([open(5 * M), open(3 * H), open(2 * D), open(10 * D), open(40 * D)]).toEqual([2 * M, 10 * M, 30 * M, 2 * H, 12 * H]);
    expect(reviewCadenceMs('open', { openedAt: null, closedAt: null }, now)).toBe(2 * M);
    expect(reviewCadenceMs('closed', { openedAt: ago(40 * D), closedAt: ago(2 * D) }, now)).toBe(H);
    expect(reviewCadenceMs('closed', { openedAt: ago(40 * D), closedAt: ago(8 * D) }, now)).toBe(12 * H);
  });
  it('the client sees the review without the connection, the schedule or the backfill flag', () => {
    const r = { ...newReview('conn-1', REF, PR.html_url, new Date('2026-12-05T12:00:00Z')), backfilled: true };
    expect(r.nextCheckAt).toBe('2026-12-05T12:02:00.000Z');
    expect(clientReview(r, 'x')).toEqual({ repo: 'fieldnote/site', number: 7, url: PR.html_url, openedAt: '2026-12-05T12:00:00.000Z', checkedAt: null, mergedAt: null, closedAt: null, checkError: null });
    expect(clientReview(null, 'x')).toBeNull();
    expect(clientReview({ backfilled: true, unreadable: true }, 'x')).toBeNull();
  });
});
