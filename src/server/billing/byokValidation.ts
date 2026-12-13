import { z } from 'zod';
import { env } from '../env';
import { RadarError } from '../errors';

// Never send a credential intended for one provider to the other. Never expose Zod issue arrays for secrets.
const change = z.strictObject({
  openrouter: z.string().trim().regex(/^sk-or-v1-[a-zA-Z0-9_-]{16,256}$/).optional(),
  elevenlabs: z.string().trim().regex(/^(?:sk_[a-zA-Z0-9_-]{16,256}|[a-fA-F0-9]{32,128})$/).nullable().optional(),
});
type Change = z.infer<typeof change>;

const invalid = (voice: boolean) => voice
  ? new RadarError('Check your ElevenLabs key. Enable User read access for verification and Text to Speech for narration.', 400, 'byok_elevenlabs_invalid')
  : new RadarError('Enter a valid OpenRouter API key. Use a regular key with credits for model requests.', 400, 'byok_openrouter_invalid');

export function parseChange(input: unknown): Change {
  const result = change.safeParse(input);
  if (!result.success) throw invalid(result.error.issues[0]?.path[0] === 'elevenlabs');
  if (result.data.openrouter === undefined && result.data.elevenlabs === undefined)
    throw new RadarError('Enter a new key to save a change.', 400, 'byok_no_change');
  return result.data;
}

/** Non-generating identity checks. Fixed origins, no caching, no redirects, no upstream error details. */
async function check(provider: 'OpenRouter' | 'ElevenLabs', key: string) {
  const voice = provider === 'ElevenLabs';
  const temporary = () => new RadarError(`Radar couldn’t verify your ${provider} key right now. Try again in a minute.`, 503, 'byok_verification_failed');
  let result: Response;
  try {
    result = await fetch(voice ? 'https://api.elevenlabs.io/v1/user/subscription' : 'https://openrouter.ai/api/v1/key', {
      headers: voice ? { 'xi-api-key': key } : { authorization: `Bearer ${key}` },
      redirect: 'error', cache: 'no-store', signal: AbortSignal.timeout(8000),
    });
  } catch { throw temporary(); }
  if (!result.ok) {
    await result.body?.cancel().catch(() => {});
    if ([400, 401, 402, 403, 422].includes(result.status)) throw invalid(voice);
    throw temporary();
  }
  const body = await result.json().catch(() => null);
  if (voice) {
    if (typeof body?.tier !== 'string') throw temporary();
    return;
  }
  const data = body?.data;
  if (typeof data?.label !== 'string') throw temporary();
  if (data.is_management_key || data.is_provisioning_key || data.disabled || data.expires_at && Date.parse(data.expires_at) <= Date.now()) throw invalid(false);
  if (typeof data.limit_remaining === 'number' && data.limit_remaining <= 0)
    throw new RadarError('Your OpenRouter key has reached its spending limit. Raise the limit or use another key.', 400, 'byok_limit');
}

/** Unchanged credentials are neither returned nor sent back to a provider when editing the other key. */
export async function verifyChange(input: Change) {
  if (env.devStubs && !env.isProd) return;
  if (input.openrouter) await check('OpenRouter', input.openrouter);
  if (input.elevenlabs) await check('ElevenLabs', input.elevenlabs);
}
