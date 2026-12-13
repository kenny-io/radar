import { and, eq } from 'drizzle-orm';
import { schema } from '../db';
import { RadarError } from '../errors';
import { accountOf, type Account } from './access';
import { lockAccount, needProvider, nullIfMissing, withBillingLock } from './account';
import { readByok, sealByok } from './byokKeys';
import { byokStatus } from './byokStatus';
import { parseChange, verifyChange } from './byokValidation';
import { commitDraft, draftOf } from './draft';

const A = schema.billingAccounts;
const pending = () => new RadarError('A payment is still pending. Check your billing status and try again after it settles.', 409, 'byok_payment_pending');

function assertEligible(a: Account | null) {
  const status = byokStatus(a);
  if (!status.available && !status.connected) throw new RadarError('Free plan signup isn’t available right now.', 403, 'byok_disabled');
  if (status.blocked === 'pending') throw pending();
  if (status.blocked === 'subscription') throw new RadarError('Your subscription is still open. Manage billing in Stripe and switch once it ends.', 409, 'byok_subscription');
  if (status.blocked === 'comp') throw new RadarError('Your account already includes Radar AI at no charge.', 409, 'byok_comp');
}

/** A previous card-check tab must not be able to charge a new free account. Never cancel a subscription, a
 * succeeded payment, or one whose result is unknown. Declined or abandoned checks can be retired safely. */
async function retireUnconfirmedCheck(a: Account) {
  if (a.everSubscribed || !a.trialPaymentIntentId) return;
  const provider = await needProvider();
  try {
    const pi = await provider.getPaymentIntent(a.trialPaymentIntentId).catch(nullIfMissing);
    if (!pi || pi.status === 'canceled') return;
    if (!a.stripeCustomerId || pi.customer !== a.stripeCustomerId || pi.metadata.radar_user_id !== a.userId ||
      pi.metadata.purpose !== 'trial_check' || !['requires_payment_method', 'requires_confirmation', 'requires_action'].includes(pi.status))
      throw pending();
    await provider.cancelPaymentIntent(pi.id, `radar:picancel:${pi.id}`);
  } catch { throw pending(); }
}

export async function saveByok(uid: string, input: unknown) {
  const before = await accountOf(uid);
  assertEligible(before);
  const change = parseChange(input);
  if (before?.byokMode !== 'connected' && !change.openrouter)
    throw new RadarError('Enter your OpenRouter API key to start the free plan.', 400, 'byok_openrouter_invalid');
  await verifyChange(change); // No database lock or connection held during key validation.
  return withBillingLock(uid, async (tx, later) => {
    const a = await lockAccount(tx, uid);
    assertEligible(a);
    if (a.byokKeysEnc !== (before?.byokKeysEnc ?? null) || a.byokMode !== (before?.byokMode ?? null))
      throw new RadarError('Your AI keys changed in another tab. Refresh and try again.', 409, 'byok_conflict');
    const current = a.byokMode === 'connected' ? readByok(uid, a.byokKeysEnc) : null;
    const openrouter = change.openrouter ?? current?.openrouter;
    if (!openrouter) throw new RadarError('Enter your OpenRouter API key.', 400, 'byok_openrouter_invalid');
    const elevenlabs = change.elevenlabs === undefined ? current?.elevenlabs : change.elevenlabs;
    const byokKeysEnc = sealByok(uid, { openrouter, ...(elevenlabs ? { elevenlabs } : {}) });
    if (!current) await retireUnconfirmedCheck(a);
    await tx.update(A).set({ byokMode: 'connected', byokKeysEnc, updatedAt: new Date() }).where(eq(A.userId, uid));
    const draft = await draftOf(uid, tx);
    const committed = !current && draft?.onboarding?.savedAt ? await commitDraft(draft.id, tx, later) : null;
    const B = schema.businesses;
    const [active] = await tx.select({ id: B.id }).from(B).where(and(eq(B.ownerId, uid), eq(B.status, 'active'))).orderBy(B.createdAt).limit(1);
    const next = committed ? '/dashboard?saved=profile' : draft || !active ? '/onboarding' : '/dashboard';
    const byok = byokStatus({ ...a, byokMode: 'connected', byokKeysEnc });
    return { next, byok, open: committed || (!current && active?.id) || null };
  });
}

/** Key removal always works, even during an enrollment pause or if decryption has failed. */
export async function disconnectByok(uid: string) {
  return withBillingLock(uid, async tx => {
    const a = await lockAccount(tx, uid);
    if (a.byokMode !== 'connected') throw new RadarError('There is no AI key connected to your account.', 409, 'byok_not_connected');
    await tx.update(A).set({ byokMode: 'disconnected', byokKeysEnc: null, updatedAt: new Date() }).where(eq(A.userId, uid));
    return byokStatus({ ...a, byokMode: 'disconnected', byokKeysEnc: null });
  });
}
