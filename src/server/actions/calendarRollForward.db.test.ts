// Content Calendar current month (calendar-current-month CM-8/CM-9/CM-10) on real Postgres: "Move to <Month>" moves only
// this business's overdue unpublished rows onto free cadence slots, generate never starts in the past, and Approve all
// leaves past proposed topics alone. Every date comes from the business's own "today", so the test holds on any day.
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
vi.hoisted(() => { process.env.RADAR_DEV_STUBS = '1'; process.env.RADAR_BILLING = 'off'; });
import { and, eq } from 'drizzle-orm';
import { db, schema as S } from '../db';
import { ACTIONS } from '.';
import { requireRole } from '../access';
import { Fixtures } from '../testing/fixtures';
import { bizToday, getBiz } from '../workspace';
import { addDays } from '@/lib/format';
import type { CalendarSettings, User } from '@/lib/types';

const ON = !!process.env.DATABASE_URL;
const F = new Fixtures();
const E = S.calendarEntries;
let owner: User, editor: User, viewer: User, bid = '', foreign = '', today = '', tomorrow = '';
async function act(name: string, input: unknown, user: User = owner, b = bid) {
  const a = ACTIONS[name]; const role = await requireRole(b, user.id, a.role || (a.read ? 'Viewer' : 'Editor'));
  return a.run({ user, bid: b, role, biz: await getBiz(b) }, a.input ? a.input.parse(input) : input);
}
const settings = (o: Partial<CalendarSettings> = {}): CalendarSettings => ({ market: 'United States', language: 'English (US)', start: tomorrow, cadence: 'daily', perWeek: 3, ...o });
let n = 0;
async function entry(date: string, status: string, b = bid) {
  const id = `e_${F.tag}_${++n}`;
  await db.insert(E).values({ id, businessId: b, title: `Topic ${n}`, kw: `kw ${F.tag} ${n}`, type: 'Guide', date, status });
  await db.insert(S.articles).values({ entryId: id, businessId: b, data: { entryId: id, generated: status !== 'proposed', body: [], marker: id } });
  return id;
}
const rows = async (b = bid) => Object.fromEntries((await db.select().from(E).where(eq(E.businessId, b))).map(r => [r.id, { date: String(r.date), status: r.status, act: r.autopilotActivationId }]));

describe.skipIf(!ON)('content calendar: current month (database)', () => {
  beforeAll(async () => {
    owner = await F.user({ name: 'Cal owner' }) as unknown as User; editor = await F.user({ name: 'Cal editor' }) as unknown as User; viewer = await F.user({ name: 'Cal viewer' }) as unknown as User;
    bid = (await F.biz(owner as any)).id; foreign = (await F.biz(viewer as any)).id;
    await F.member(bid, editor as any, 'Editor'); await F.member(bid, viewer as any, 'Viewer');
    for (const b of [bid, foreign]) await db.update(S.businesses).set({ timezone: 'America/New_York' }).where(eq(S.businesses.id, b));
    today = bizToday(await getBiz(bid)); tomorrow = addDays(today, 1);
  });
  beforeEach(async () => {
    for (const b of [bid, foreign]) { await db.delete(E).where(eq(E.businessId, b)); await db.delete(S.jobs).where(eq(S.jobs.businessId, b)); }
    await db.update(S.businesses).set({ calendarSettings: settings() }).where(eq(S.businesses.id, bid));
  });
  afterAll(async () => {
    for (const b of [bid, foreign]) if (b) await db.delete(S.jobs).where(eq(S.jobs.businessId, b));
    await F.cleanup();
  });

  it('moves overdue unpublished rows, oldest first, onto free daily slots from tomorrow; nothing else changes', async () => {
    const d = (k: number) => addDays(today, k);
    const overdue = { proposed: await entry(d(-40), 'proposed'), approved: await entry(d(-30), 'approved'), draft: await entry(d(-20), 'draft'), review: await entry(d(-10), 'review'), prClosed: await entry(d(-2), 'pr_closed'), failed: await entry(d(-1), 'failed') };
    const locked = { drafting: await entry(d(-15), 'drafting'), scheduled: await entry(d(-14), 'scheduled'), publishing: await entry(d(-13), 'publishing'), published: await entry(d(-12), 'published'), prOpen: await entry(d(-11), 'pr_open') };
    // Occupied from tomorrow on: day +1 (proposed), +3 (published), +4 (scheduled). Today's own entry isn't overdue.
    const future = { a: await entry(d(1), 'proposed'), b: await entry(d(3), 'published'), c: await entry(d(4), 'scheduled'), today: await entry(today, 'proposed') };
    await db.update(E).set({ autopilotActivationId: 'act-1' }).where(eq(E.id, overdue.proposed));
    const theirs = { old: await entry(d(-5), 'proposed', foreign), approved: await entry(d(-6), 'approved', foreign) };
    const before = await rows(); const theirsBefore = await rows(foreign);

    const r = await act('calendar.rollForward', {}, editor) as { moves: { id: string; from: string; to: string }[] };
    expect(r.moves).toEqual([
      { id: overdue.proposed, from: d(-40), to: d(2) }, { id: overdue.approved, from: d(-30), to: d(5) }, { id: overdue.draft, from: d(-20), to: d(6) },
      { id: overdue.review, from: d(-10), to: d(7) }, { id: overdue.prClosed, from: d(-2), to: d(8) }, { id: overdue.failed, from: d(-1), to: d(9) },
    ]);
    const after = await rows();
    for (const m of r.moves) expect(after[m.id]).toEqual({ ...before[m.id], date: m.to }); // status and activation unchanged
    for (const id of [...Object.values(locked), ...Object.values(future)]) expect(after[id]).toEqual(before[id]);
    expect(await rows(foreign)).toEqual(theirsBefore); expect(theirsBefore[theirs.old].date).toBe(d(-5));
    // No two entries share a date from tomorrow on, and the articles are untouched.
    const ahead = Object.values(after).map(x => x.date).filter(x => x >= tomorrow);
    expect(new Set(ahead).size).toBe(ahead.length);
    const arts = await db.select().from(S.articles).where(eq(S.articles.businessId, bid));
    for (const a of arts) expect(a.data.marker).toBe(a.entryId);

    // Run again: nothing is overdue now, so nothing moves.
    expect(await act('calendar.rollForward', {})).toEqual({ moves: [] });
    expect(await rows()).toEqual(after);
  });

  it('follows the saved cadence (weekdays) and skips occupied dates', async () => {
    await db.update(S.businesses).set({ calendarSettings: settings({ cadence: 'weekdays' }) }).where(eq(S.businesses.id, bid));
    const ids = [await entry(addDays(today, -3), 'approved'), await entry(addDays(today, -2), 'proposed'), await entry(addDays(today, -1), 'review')];
    const r = await act('calendar.rollForward', {}) as { moves: { id: string; to: string }[] };
    expect(r.moves.map(m => m.id)).toEqual(ids);
    for (const m of r.moves) { const w = new Date(m.to + 'T12:00').getDay(); expect(w).not.toBe(0); expect(w).not.toBe(6); expect(m.to >= tomorrow).toBe(true); }
  });

  it('refuses a Viewer and changes nothing', async () => {
    const id = await entry(addDays(today, -2), 'proposed'); const before = await rows();
    await expect(act('calendar.rollForward', {}, viewer)).rejects.toMatchObject({ status: 403 });
    expect(await rows()).toEqual(before); expect(before[id].date).toBe(addDays(today, -2));
  });

  it('is a no-op with nothing overdue', async () => {
    await entry(today, 'proposed'); await entry(addDays(today, 2), 'approved'); await entry(addDays(today, -3), 'published'); await entry(addDays(today, -4), 'drafting');
    const before = await rows();
    expect(await act('calendar.rollForward', {})).toEqual({ moves: [] });
    expect(await rows()).toEqual(before);
  });

  it('generate clamps a past start to tomorrow before saving and enqueueing, and keeps a later start', async () => {
    await act('calendar.generate', { settings: settings({ start: addDays(today, -45), cadence: 'weekdays' }), keep: true });
    expect((await getBiz(bid)).calendarSettings).toMatchObject({ start: tomorrow, cadence: 'weekdays' });
    let [job] = await db.select().from(S.jobs).where(and(eq(S.jobs.businessId, bid), eq(S.jobs.kind, 'calendar.generate')));
    expect(job.payload).toMatchObject({ settings: { start: tomorrow, cadence: 'weekdays' }, keep: true });
    await act('calendar.generate', { settings: settings({ start: today }) });
    expect((await getBiz(bid)).calendarSettings).toMatchObject({ start: tomorrow });

    await db.delete(S.jobs).where(eq(S.jobs.businessId, bid)); // the singleton would hand back the first job
    const later = addDays(today, 10);
    await act('calendar.generate', { settings: settings({ start: later }) });
    expect((await getBiz(bid)).calendarSettings).toMatchObject({ start: later });
    [job] = await db.select().from(S.jobs).where(and(eq(S.jobs.businessId, bid), eq(S.jobs.kind, 'calendar.generate')));
    expect(job.payload.settings.start).toBe(later);
  });

  it('approveAll approves only proposed topics dated today or later', async () => {
    const past = await entry(addDays(today, -1), 'proposed'); const now = await entry(today, 'proposed'); const next = await entry(addDays(today, 3), 'proposed');
    const other = await entry(addDays(today, 2), 'proposed', foreign);
    expect(await act('calendar.approveAll', {})).toEqual({ count: 2 });
    const after = await rows();
    expect(after[past].status).toBe('proposed'); expect(after[now].status).toBe('approved'); expect(after[next].status).toBe('approved');
    expect((await rows(foreign))[other].status).toBe('proposed');
  });
});
