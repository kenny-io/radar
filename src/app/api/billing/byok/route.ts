import { requireUser } from '@/server/access';
import { setCurrentBusiness } from '@/server/auth/users';
import { clientIp } from '@/server/abuse/ip';
import { enforce, HOUR } from '@/server/abuse/rateLimit';
import { accountOf } from '@/server/billing/access';
import { disconnectByok, saveByok } from '@/server/billing/byok';
import { byokStatus } from '@/server/billing/byokStatus';
import { assertAuthOrigin, authBody } from '@/server/auth/requests';
import { RadarError } from '@/server/errors';
import { handle, json } from '@/server/http/handle';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const read = handle(async () => json(byokStatus(await accountOf((await requireUser()).id))));
const save = handle(async (req: Request) => {
  const { id } = await requireUser();
  assertAuthOrigin(req);
  const error = () => new RadarError('Too many attempts. Try again in an hour.', 429, 'rate_limited');
  await enforce([
    { key: `byok:user:${id}`, limit: 20, windowSec: HOUR, error },
    { key: `byok:ip:${clientIp(req)}`, limit: 60, windowSec: HOUR, error },
  ]);
  if (!/^application\/json(?:;|$)/i.test(req.headers.get('content-type') || ''))
    throw new RadarError('Check the API key fields and try again.', 400, 'invalid');
  // authBody bounds the stream and discards parse errors that might echo part of a key.
  const { open, next, byok } = await saveByok(id, await authBody(req));
  if (open) await setCurrentBusiness(open);
  return json({ ok: true, byok, next });
});
const remove = handle(async (req: Request) => {
  const { id } = await requireUser();
  assertAuthOrigin(req);
  return json({ ok: true, byok: await disconnectByok(id), next: '/start-trial' });
});

function noStore(response: Response) {
  response.headers.set('cache-control', 'private, no-store');
  return response;
}
export const GET = () => read().then(noStore);
export const POST = (req: Request) => save(req).then(noStore);
export const DELETE = (req: Request) => remove(req).then(noStore);
