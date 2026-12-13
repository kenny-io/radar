import type { ByokStatus } from '@/lib/types';
import type { Account } from './access';
import { byokAvailable, readByok } from './byokKeys';

/** The only credential metadata sent to the signed-in account holder. A broken envelope still needs a disconnect
 * or a replacement. The trial PaymentIntent (if any) is resolved under the billing lock before saving. */
export function byokStatus(a: Account | null): ByokStatus {
  const connected = a?.byokMode === 'connected';
  let elevenlabs = false;
  if (connected) {
    try { elevenlabs = !!readByok(a.userId, a.byokKeysEnc).elevenlabs; } catch { /* still let the owner repair it */ }
  }
  const blocked = a?.comp ? 'comp' : a?.status === 'incomplete' ? 'pending'
    : a && !['none', 'canceled', 'incomplete_expired'].includes(a.status) ? 'subscription' : null;
  return { available: byokAvailable(), connected, elevenlabs, blocked };
}

/** Keep existing responses unchanged for installations without enrollment or billing. Never hide a connected key. */
export function byokProps(a: Account | null, enforced: boolean): { byok?: ByokStatus } {
  return a?.byokMode === 'connected' || (enforced && byokAvailable()) ? { byok: byokStatus(a) } : {};
}
