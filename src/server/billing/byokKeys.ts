// Business AI always follows the owner's account, including team requests and jobs without an actor.
// This module is shared by web and worker. It must not import the payment provider or depend on an enrollment flag.
import { eq } from 'drizzle-orm';
import { db, schema } from '../db';
import { decrypt, encrypt } from '../crypto';
import { businessDeleted } from '../deletion/state';
import { env } from '../env';
import { notFound, RadarError } from '../errors';

export interface ByokKeys { openrouter: string; elevenlabs?: string }

/** Controls new enrollment only. Existing accounts always route through their own credentials. */
export function byokAvailable(): boolean {
  const flag = process.env.RADAR_BYOK?.trim().toLowerCase();
  return flag === 'on' || (!flag && !env.isProd);
}

// Bind the encrypted payload to its account. A copied ciphertext cannot spend another owner's balance.
export const sealByok = (ownerId: string, keys: ByokKeys) => encrypt({ ownerId, ...keys });
const unavailable = () => new RadarError('Ask the account owner to reconnect their AI key in Settings → Billing.', 409, 'byok_unavailable');

export function readByok(ownerId: string, encrypted: string | null): ByokKeys {
  try {
    const keys = decrypt<ByokKeys & { ownerId: string }>(encrypted);
    if (keys?.ownerId === ownerId && typeof keys.openrouter === 'string' && keys.openrouter.trim()
      && (keys.elevenlabs === undefined || typeof keys.elevenlabs === 'string' && keys.elevenlabs.trim())) {
      return { openrouter: keys.openrouter, ...(keys.elevenlabs ? { elevenlabs: keys.elevenlabs } : {}) };
    }
  } catch { /* Never propagate decryption errors or their input to an alert. */ }
  throw unavailable();
}

/** Null means managed. A missing business, failed lookup, disconnection or broken envelope never means managed. */
export async function getBusinessByok(businessId: string): Promise<ByokKeys | null> {
  const B = schema.businesses, A = schema.billingAccounts;
  const [row] = await db.select({ status: B.status, ownerId: B.ownerId, mode: A.byokMode, encrypted: A.byokKeysEnc })
    .from(B).leftJoin(A, eq(A.userId, B.ownerId)).where(eq(B.id, businessId)).limit(1);
  if (!row) throw notFound('Business');
  if (row.status === 'deleted') throw businessDeleted();
  if (row.mode === null && row.encrypted === null) return null;
  if (row.mode !== 'connected') throw unavailable();
  return readByok(row.ownerId, row.encrypted);
}
