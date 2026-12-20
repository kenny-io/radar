import { and, eq, inArray, sql } from 'drizzle-orm';
import { db, schema } from '@/server/db';
import { env } from '@/server/env';
import { RadarError } from '@/server/errors';
import { PermanentJobError } from '@/server/jobs/queue';
import { autopilotHandoffEmail } from '../legacyContent';
import { sendMail } from '../mail';
import { fridayPerformance } from './searchHighlight';
import { canRun } from './guard';
import { authorized, isFriday } from './policy';
import { todayIn } from '@/lib/format';
import { openBusinessUrl } from '@/server/billing/guard';
import { getBiz } from '@/server/workspace';
import type { JobCtx } from '@/server/jobs/queue';

export interface Handoff { key: string; title: string; reason: string; href: string; text?: string; sourceUrl?: string; sourceLabel?: string }
export interface HandoffPayload { activationId: string; ownerId: string; name: string; items: Handoff[];
  /** Both absent on older jobs. Only this week's summary can be delivered. */
  day?: string; weekly?: boolean }
export interface HandoffRun { date: string; ready: boolean; items: Handoff[]; clear?: string[] }
/** Business-specific links survive the owner having a different workspace open. */
export const businessHref = (bid: string, path: string) => `${env.appUrl}${openBusinessUrl(bid, path)}`;

/** A notification and its dedupe mark commit together. The Friday summary counts the entire current
 *  snapshot independently of which actions have already appeared in Activity or been read. */
export async function enqueueHandoff(bid: string, activationId: string, run: HandoffRun): Promise<number> {
  if (!(await canRun(bid, activationId))) return 0;
  return db.transaction(async tx => {
    const [b] = await tx.select().from(schema.businesses).where(eq(schema.businesses.id, bid)).for('update');
    if (!b || !authorized(b, activationId)) return 0;
    const prefix = `autopilot-notice:${bid}:${b.ownerId}:${activationId}:`;
    const items = run.items.filter((item, i) => run.items.findIndex(x => x.key === item.key) === i);
    // A checked, resolved standing problem may be announced again if it returns.
    const cleared = (run.clear || []).filter(k => !items.some(i => i.key === k));
    if (cleared.length) await tx.delete(schema.cronMarks).where(inArray(schema.cronMarks.key, cleared.map(k => prefix + k)));
    if (!items.length) return 0;

    const marks = await tx.insert(schema.cronMarks).values(items.map(i => ({ key: prefix + i.key })))
      .onConflictDoNothing().returning({ key: schema.cronMarks.key });
    const fresh = new Set(marks.map(m => m.key.slice(prefix.length)));
    if (fresh.size) await tx.insert(schema.notifications).values(items.filter(i => fresh.has(i.key)).map(item => ({
      businessId: bid, userId: b.ownerId,
      payload: { msg: `${item.title} — ${item.reason}`, tone: 'signal', action: { label: 'Review', href: item.href } },
    })));

    if (!run.ready || !isFriday(run.date) || todayIn(b.timezone) !== run.date) return fresh.size;
    // Reuse the existing day claim across activations and rolling worker upgrades.
    const day = await tx.insert(schema.cronMarks).values({ key: `autopilot-day:${bid}:${run.date}` }).onConflictDoNothing().returning({ key: schema.cronMarks.key });
    if (!day.length) return fresh.size;
    const key = `autopilot-mail:${bid}:${run.date}`;
    const payload: HandoffPayload = { activationId, ownerId: b.ownerId, name: b.profile?.business?.name || b.domain, items, day: run.date, weekly: true };
    await tx.insert(schema.jobs).values({ kind: 'autopilot.handoff', businessId: bid, ref: key, singletonKey: key, maxAttempts: 4, payload });
    return fresh.size;
  });
}

export async function deliverHandoff(ctx: JobCtx<HandoffPayload>) {
  const bid = ctx.businessId!; const p = ctx.payload;
  if (p.weekly !== true || !p.day) return { skipped: 'legacy_handoff' };
  if (!p.items?.length) return { skipped: 'no_actions' };
  if (!(await canRun(bid, p.activationId))) return { skipped: 'autopilot_off' };
  const b = await getBiz(bid);
  if (b.ownerId !== p.ownerId) return { skipped: 'owner_changed' };
  const [owner] = await db.select({ email: schema.users.email, guest: schema.users.guest, verified: schema.users.emailVerifiedAt }).from(schema.users).where(eq(schema.users.id, b.ownerId));
  if (!owner || owner.guest) return { skipped: 'no_owner' };
  if (!owner.verified) return { skipped: 'unverified_owner' };
  if (!isFriday(p.day) || todayIn(b.timezone) !== p.day) return { skipped: 'outside_friday' };
  const email = autopilotHandoffEmail({ appUrl: env.appUrl, businessName: p.name, items: p.items, day: p.day,
    performance: await fridayPerformance(bid, p.day),
    dashboardUrl: businessHref(bid, '/dashboard?activity=1'), manageUrl: businessHref(bid, '/settings?section=autopilot') });
  try {
    await sendMail(owner.email, email.subject, email.text, undefined, { idempotencyKey: `autopilot-handoff:${ctx.job.id}` });
    return { count: p.items.length };
  } catch (e) {
    const recipientChanged = e instanceof RadarError && e.code === 'mail_recipient_changed';
    const retryExpired = e instanceof RadarError && e.code === 'mail_retry_expired';
    const message = retryExpired ? 'The owner email retry window expired. Contact support before retrying delivery.' : recipientChanged ? 'The owner email was held because the account email address changed. Contact support before retrying delivery.' : ctx.attempt >= ctx.job.maxAttempts ? 'The owner email could not be delivered after retrying. Run Autopilot again this Friday to retry delivery.' : 'The owner email could not be delivered. Radar will retry automatically.';
    await db.update(schema.businesses).set({ autopilot: sql`${schema.businesses.autopilot} || ${JSON.stringify({ lastError: message })}::jsonb` }).where(and(eq(schema.businesses.id, bid), sql`${schema.businesses.autopilot}->>'activationId' = ${p.activationId}`));
    if (recipientChanged || retryExpired) throw new PermanentJobError(message);
    throw e;
  }
}
