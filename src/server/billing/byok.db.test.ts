import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { eq } from 'drizzle-orm';

const H = vi.hoisted(() => { process.env.RADAR_DEV_STUBS = '1'; return { jar: new Map<string, string>() }; });
vi.mock('next/headers', async () => (await import('@/server/testing/jar')).headersMock(() => H.jar));

import { GET, POST, DELETE } from '@/app/api/billing/byok/route';
import { GET as OVERVIEW } from '@/app/api/billing/overview/route';
import { db, schema } from '../db';
import { env } from '../env';
import { Fixtures, clearLimits, type TUser } from '../testing/fixtures';
import { account, billing, card, eventsOf, randomIp } from '../testing/billing';
import { BIZ_COOKIE, getMe } from '../auth/users';
import { gateBusiness } from '../access';
import { defineJob, enqueue, getJob, runJobNow } from '../jobs/queue';
import { stubReset, stubState } from './stub';
import { accessSummary, bizAccess, ownAccess } from './access';
import { entryAfterAuth, onboardingGuard, trialGuard } from './guard';
import { getBusinessByok } from './byokKeys';
import { setProviderNameForTests } from './config';

const F = new Fixtures();
const openrouter = 'sk-or-v1-' + 'd'.repeat(64), second = 'sk-or-v1-' + 'f'.repeat(64);
const elevenlabs = 'sk_' + 'a'.repeat(48);
const url = env.appUrl + '/api/billing/byok';
const request = (method: 'POST' | 'DELETE', input?: unknown, origin = env.appUrl) => new Request(url, {
  method, body: input === undefined ? undefined : JSON.stringify(input),
  headers: { origin, 'content-type': 'application/json', 'x-forwarded-for': randomIp('10.92') },
});
const save = (data: unknown = { openrouter }) => POST(request('POST', data));
const remove = () => DELETE(request('DELETE'));
const as = async (user: TUser) => { H.jar.clear(); await F.signIn(user, H.jar); return user; };
const byok = { available: true, connected: true, elevenlabs: false, blocked: null };

describe.skipIf(!process.env.DATABASE_URL)('free plan with owner credentials (database)', () => {
  beforeEach(() => {
    vi.stubEnv('RADAR_BILLING', 'on');
    vi.stubEnv('RADAR_BYOK', 'on');
    stubReset();
  });
  afterEach(() => {
    vi.unstubAllEnvs(); vi.unstubAllGlobals(); vi.restoreAllMocks();
    env.devStubs = true; setProviderNameForTests(null); H.jar.clear();
  });
  afterAll(async () => {
    await clearLimits('10.92.');
    for (const id of F.users) await clearLimits(id);
    await F.cleanup();
  });

  it('supports direct setup before any business analysis, without card activity or a fake paid status', async () => {
    const u = await as(await F.user());
    expect((await entryAfterAuth(u, '/start-trial?plan=free')).next).toBe('/start-trial?plan=free');
    expect((await entryAfterAuth(u, '/start-trial?plan=free&url=x')).next).toBe('/onboarding');
    expect(await trialGuard()).toMatchObject({ props: { state: { byok: { ...byok, connected: false } } } });
    expect(await (await save()).json()).toEqual({ ok: true, next: '/onboarding', byok });
    expect(await onboardingGuard()).toMatchObject({ props: { byok, saveCommits: true } });
    expect(await account(u.id)).toMatchObject({ status: 'none', comp: false, everSubscribed: false, stripeCustomerId: null, stripeSubscriptionId: null });
    expect((await billing.state()).j).toMatchObject({ access: true, status: 'none', mode: 'none', byok });
    expect(await (await OVERVIEW()).json()).toMatchObject({ byok, canManage: false });
    expect(stubState().calls).toEqual([]);
    const draft = await F.biz(u, { status: 'onboarding' });
    expect(await getBusinessByok(draft.id)).toEqual({ openrouter });
    expect((await billing.start('pm_stub_succeed_9886')).j.code).toBe('already_active');
  });

  it('commits the saved profile once, starts normal automation, and keeps secrets out of responses and jobs', async () => {
    const u = await as(await F.user());
    const draft = await F.biz(u, { status: 'onboarding', onboarding: { savedAt: new Date().toISOString(), tz: 'America/New_York' } });
    const first = await save({ openrouter, elevenlabs });
    expect(await first.json()).toEqual({ ok: true, next: '/dashboard?saved=profile', byok: { ...byok, elevenlabs: true } });
    expect(H.jar.get(BIZ_COOKIE)).toBe(draft.id);
    expect((await save({ openrouter: second })).status).toBe(200);
    expect(await eventsOf(u.id, 'business.onboarded')).toHaveLength(1);
    const [active] = await db.select().from(schema.businesses).where(eq(schema.businesses.id, draft.id));
    expect(active).toMatchObject({ status: 'active', timezone: 'America/New_York' });
    const jobs = await db.select().from(schema.jobs).where(eq(schema.jobs.businessId, draft.id));
    expect(jobs.length).toBeGreaterThan(0);
    expect(await getBusinessByok(draft.id)).toEqual({ openrouter: second, elevenlabs });
    const encrypted = (await account(u.id)).byokKeysEnc!;
    expect(encrypted).toMatch(/^v1\./);
    const output = JSON.stringify([await (await GET()).json(), await (await OVERVIEW()).json(), await getMe(u), (await billing.state()).j, jobs, active]);
    for (const secret of [openrouter, elevenlabs, second, encrypted]) expect(output).not.toContain(secret);
    expect((await save({ elevenlabs: null })).status).toBe(200);
    expect(await getBusinessByok(draft.id)).toEqual({ openrouter: second });
  });

  it('shares owner access and current credentials across team and queued work, isolated from other accounts', async () => {
    const owner = await as(await F.user()), member = await F.user();
    const one = await F.biz(owner), two = await F.biz(owner), other = await F.biz(member);
    await F.member(one.id, member, 'Admin');
    expect((await save()).status).toBe(200);
    expect(await bizAccess(two)).toBe(true);
    expect(await getBusinessByok(two.id)).toEqual({ openrouter });
    expect(await accessSummary(member.id)).toMatchObject({ own: false, accessible: [one.id] });
    expect((await gateBusiness(member, one.id)).id).toBe(one.id);
    await as(member);
    expect(await (await GET()).json()).toEqual({ ...byok, connected: false });
    expect((await save({ openrouter: second, userId: owner.id })).status).toBe(400);
    expect((await save({ openrouter: second })).status).toBe(200);
    expect(await getBusinessByok(other.id)).toEqual({ openrouter: second });
    expect(await getBusinessByok(one.id)).toEqual({ openrouter });
    expect((await remove()).status).toBe(200);
    expect(await getBusinessByok(one.id)).toEqual({ openrouter });
    const called = vi.fn();
    const kind = 'test.byok';
    defineJob({ kind, run: async ctx => { called(await getBusinessByok(ctx.businessId!)); } });
    const job = () => enqueue(kind, {}, { businessId: one.id });
    const queued = await job();
    await as(owner);
    expect((await save({ openrouter: second })).status).toBe(200);
    await runJobNow(queued);
    expect(called).toHaveBeenCalledWith({ openrouter: second });
    const blocked = await job();
    expect((await remove()).status).toBe(200);
    expect(await account(owner.id)).toMatchObject({ byokMode: 'disconnected', byokKeysEnc: null });
    await expect(getBusinessByok(two.id)).rejects.toMatchObject({ code: 'byok_unavailable' });
    expect(await bizAccess(one)).toBe(false);
    expect((await accessSummary(member.id)).accessible).toEqual([]);
    await runJobNow(blocked);
    expect((await getJob(blocked))?.result).toEqual({ skipped: 'no_access' });
    expect(called).toHaveBeenCalledTimes(1);
    expect((await save()).status).toBe(200);
    expect(await bizAccess(one)).toBe(true);
  });

  it('rejects unauthenticated, guest, cross-site and malformed input without echoing key material', async () => {
    for (const response of [await GET(), await save(), await remove()]) {
      expect(response.status).toBe(401);
      expect(response.headers.get('cache-control')).toBe('private, no-store');
    }
    await as(await F.user({ guest: true }));
    expect((await save()).status).toBe(401);
    const u = await as(await F.user());
    expect((await POST(request('POST', { openrouter }, 'https://unrelated.test'))).status).toBe(403);
    expect((await DELETE(request('DELETE', undefined, 'https://unrelated.test'))).status).toBe(403);
    for (const response of [await save({ [openrouter]: openrouter }), await save({ elevenlabs }), await save({ openrouter: openrouter.repeat(80) })]) {
      expect(response.status).toBe(400);
      expect(await response.text()).not.toContain(openrouter);
    }
    expect((await save({ openrouter: openrouter.repeat(120) })).status).toBe(413);
    expect(await account(u.id)).toBeUndefined();
  });

  it('limits validation requests without preventing emergency key removal', async () => {
    const u = await as(await F.user());
    expect((await save()).status).toBe(200);
    for (let i = 1; i < 20; i++) expect((await save({ openrouter: 'malformed' })).status).toBe(400);
    expect((await save({ openrouter: second })).status).toBe(429);
    expect((await remove()).status).toBe(200);
    expect((await account(u.id)).byokKeysEnc).toBeNull();
  });

  it('preserves the prior credentials on a rejected rotation and blocks stale replacements after disconnect', async () => {
    const u = await as(await F.user()), b = await F.biz(u);
    expect((await save()).status).toBe(200);
    setProviderNameForTests('stub');
    env.devStubs = false;
    const call = vi.fn().mockResolvedValueOnce(new Response(second, { status: 401 }));
    vi.stubGlobal('fetch', call);
    const failed = await save({ openrouter: second });
    expect(failed.status).toBe(400);
    expect(await failed.text()).not.toContain(second);
    expect(await getBusinessByok(b.id)).toEqual({ openrouter });
    call.mockImplementationOnce(async () => {
      expect((await remove()).status).toBe(200);
      return Response.json({ data: { label: 'label' } });
    });
    expect((await save({ openrouter: second })).status).toBe(409);
    await expect(getBusinessByok(b.id)).rejects.toMatchObject({ code: 'byok_unavailable' });
  });

  it('does not change live, pending, complimentary or delinquent subscriptions and allows canceled owners', async () => {
    for (const status of ['active', 'trialing', 'past_due', 'unpaid', 'paused', 'incomplete', 'none'] as const) {
      const u = await as(await F.user());
      await F.account(u.id, { status, comp: status === 'none' });
      const before = await account(u.id);
      expect((await save()).status).toBe(409);
      expect(await account(u.id)).toEqual(before);
    }
    const u = await as(await F.user());
    await F.account(u.id, { status: 'canceled', everSubscribed: true });
    const b = await F.biz(u);
    expect((await save()).status).toBe(200);
    expect(await ownAccess(u)).toBe(true);
    expect(await getBusinessByok(b.id)).toEqual({ openrouter });
    expect(await account(u.id)).toMatchObject({ status: 'canceled', everSubscribed: true });
    expect(stubState().calls).toEqual([]);
  });

  it('retires an abandoned card confirmation and restores managed AI only upon explicit subsequent payment', async () => {
    const u = await as(await F.user()), b = await F.biz(u);
    const first = await billing.start(await card(9800, 9850));
    expect(first.status).toBe(200);
    expect((await save()).status).toBe(200);
    expect(stubState().pis.get(first.j.paymentIntentId)?.status).toBe('canceled');
    expect(stubState().subs.size).toBe(0);
    expect((await remove()).status).toBe(200);
    const paid = await billing.start(await card(9850, 9900));
    expect(paid.status).toBe(200);
    await expect(getBusinessByok(b.id)).rejects.toMatchObject({ code: 'byok_unavailable' });
    const id = paid.j.paymentIntentId;
    expect((await billing.confirmIntent(id)).status).toBe(200);
    expect((await save()).status).toBe(409);
    expect((await billing.confirm({ paymentIntentId: id })).status).toBe(200);
    expect((await account(u.id)).byokMode).toBeNull();
    expect(await getBusinessByok(b.id)).toBeNull();
  });

  it('blocks new enrollment when paused while preserving existing keys and removal', async () => {
    const u = await as(await F.user());
    const b = await F.biz(u), deleted = await F.biz(u, { status: 'deleted' });
    expect((await save()).status).toBe(200);
    vi.stubEnv('RADAR_BYOK', 'off');
    expect(await getBusinessByok(b.id)).toEqual({ openrouter });
    await expect(getBusinessByok(deleted.id)).rejects.toMatchObject({ code: 'business_deleted' });
    expect((await remove()).status).toBe(200);
    expect((await save()).status).toBe(403);
    await expect(getBusinessByok(b.id)).rejects.toMatchObject({ code: 'byok_unavailable' });
  });
});
