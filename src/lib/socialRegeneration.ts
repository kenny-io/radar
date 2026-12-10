import { chOf, expiresBefore, isLocked, mediaGenerationPending } from './socialPublish';
import type { Platform, Pub, SocialAccount, SocialPack } from './types';
export type RegenerationKind = 'text' | 'image';
export interface RegenerationSkip { platform: Platform; reason: 'posted' | 'locked' | 'media' | 'media_required' | 'written_by_you' }
export interface RegenerationPlan { targets: Platform[]; skipped: RegenerationSkip[] }
export const REGENERATION_PLATFORMS: Platform[] = ['linkedin', 'x', 'facebook', 'reddit', 'quora', 'instagram', 'tiktok', 'youtube'];
export const normalizeRegenerationPlatforms = (platforms?: Platform[]): Platform[] | undefined => platforms === undefined ? undefined : REGENERATION_PLATFORMS.filter(k => platforms.includes(k));
const MEDIA = new Set<Platform>(['instagram', 'tiktok', 'youtube']);
export const connectedPlatforms = (accounts: SocialAccount[], now = Date.now()): Platform[] => [...new Set(accounts.filter(a => !a.expired && !a.verificationHold && !expiresBefore(a, now)).map(a => chOf(a.ch).plat))];
/** Existing manually used platforms remain supported; new connected variants are unscheduled drafts. */
export function regenerationPlan(pack: SocialPack, connected: Platform[], pubs: Partial<Record<Platform, Pub>>, kind: RegenerationKind, now = Date.now(), platforms?: Platform[]): RegenerationPlan {
  const out: RegenerationPlan = { targets: [], skipped: [] };
  for (const k of REGENERATION_PLATFORMS.filter(k => (platforms === undefined || platforms.includes(k)) && (!!pack.posts[k] || connected.includes(k)))) {
    const p = pack.posts[k], pub = pubs[k] || p?.pub;
    let reason: RegenerationSkip['reason'] | undefined;
    if (p?.author === 'user') reason = 'written_by_you';
    else if (pub?.status === 'posted') reason = 'posted';
    else if (isLocked(pub, now)) reason = 'locked';
    else if (kind === 'image' && (p?.video || p?.slides?.length || p?.generatedMedia || p?.mediaRecommendation || p?.mediaGeneration && p.mediaGeneration.status !== 'cancelled' || p && mediaGenerationPending(p))) reason = 'media';
    else if (kind === 'image' && (k === 'youtube' || !p && MEDIA.has(k))) reason = 'media_required';
    if (reason) out.skipped.push({ platform: k, reason }); else out.targets.push(k);
  }
  return out;
}
