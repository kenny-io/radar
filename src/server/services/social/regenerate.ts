// One regeneration updates the pack's editable platform versions together. Provider work happens outside row locks;
// the final transaction checks its reservation, source, accounts, publications and content before changing any post.
import { imageStyle } from '@/lib/imageStyle';
import { createHash, randomUUID } from 'node:crypto';
import { and, eq, inArray } from 'drizzle-orm';
import { db, schema } from '../../db';
import { RadarError, notFound } from '../../errors';
import { getBiz, type BizRow } from '../../workspace';
import { businessDeleted } from '../../deletion/state';
import type { JobRow } from '../../jobs/queue';
import { socialOn } from '../../flags';
import { socialImagePrompt } from '@/lib/socialImagePrompt';
import { IMG_SIZES } from '@/lib/constants';
import { expiresBefore, canPost, packSid } from '@/lib/socialPublish';
import type { ImageStyle, Platform, Profile, Pub, SocialAccount, SocialPost } from '@/lib/types';
import { acctPublic } from './publish/accounts';
import { pubOf } from './publish/pubs';
import { generatePhotoRaw, MODEL_STYLES, type ImageSource } from '../images';
import { packAspect, refuseCustom, renderPostImage, renderStyle, writePost, type StoredPack } from './generate';

import { connectedPlatforms, regenerationPlan, normalizeRegenerationPlatforms, REGENERATION_PLATFORMS as PLATFORMS, type RegenerationKind, type RegenerationPlan, type RegenerationSkip } from '@/lib/socialRegeneration';
export { connectedPlatforms, regenerationPlan } from '@/lib/socialRegeneration';
export interface RegenerationPayload { packId: string; requestId: string; kind: RegenerationKind; prompt?: string; useDefaultPrompt?: boolean; style?: ImageStyle; localIllustration?: boolean; platforms?: Platform[]; plan: RegenerationPlan; contentHash: string; accountsHash: string }
export interface RegenerationResult { packId: string; kind: RegenerationKind; updated: Platform[]; skipped: RegenerationSkip[]; style?: ImageStyle }
export const REGENERATION_DEADLINE_MS = 9 * 60_000; // Shorter than the queue's timeout: a timed-out promise can never commit later.
type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];
const ACTIVE = ['queued', 'running'] as const;
const changed = () => new RadarError('This pack changed while Radar was regenerating it. Your previous content is kept. Try again.', 409, 'regeneration_changed');
const canonical = (v: any): any => Array.isArray(v) ? v.map(canonical) : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().filter(k => v[k] !== undefined).map(k => [k, canonical(v[k])])) : v;
// PostgreSQL jsonb reorders keys. Compare semantic snapshots, never JavaScript insertion order.
const hash = (v: unknown) => createHash('sha256').update(JSON.stringify(canonical(v))).digest('hex');

/** Copy-tracking is harmless; every field that changes copy/media/publishing intent invalidates a late result. */
export function regenerationContentHash(pack: StoredPack): string {
  return hash({ source: pack.source, headline: pack.headline, grounding: pack.grounding, style: pack.style, custom: pack.custom, voice: pack.voice,
    posts: Object.fromEntries(PLATFORMS.map(k => {
      const p = pack.posts[k]; if (!p) return [k, null];
      const { copiedAt: _copied, pub: _pub, ...content } = p;
      return [k, content];
    })) });
}
function accountsHash(accounts: SocialAccount[], enabled: boolean, now = Date.now()) {
  return hash(enabled ? accounts.filter(a => !a.expired && !a.verificationHold && !expiresBefore(a, now)).map(a => [a.id, a.ch]).sort() : []);
}
async function context(q: Tx, biz: BizRow, pack: StoredPack) {
  const rows = await q.select().from(schema.socialAccounts).where(eq(schema.socialAccounts.businessId, biz.id)).for('update');
  const accounts = rows.map(acctPublic);
  const enabled = await socialOn(biz);
  const keys = PLATFORMS.filter(canPost).map(k => packSid(pack.id, k));
  const publications = await q.select().from(schema.socialPubs).where(and(eq(schema.socialPubs.businessId, biz.id), inArray(schema.socialPubs.sid, keys))).for('update');
  const pubs: Partial<Record<Platform, Pub>> = {};
  for (const row of publications) pubs[row.platform] = pubOf(row, accounts);
  return { accountsHash: accountsHash(accounts, enabled), connected: enabled ? connectedPlatforms(accounts) : [], pubs };
}
/** The parent FOR UPDATE also serializes new publication FK inserts with the final content commit. */
async function lockedBusiness(tx: Tx, bid: string): Promise<BizRow> {
  const [biz] = await tx.select().from(schema.businesses).where(eq(schema.businesses.id, bid)).for('update');
  if (!biz) throw notFound('Business');
  if (biz.status === 'deleted') throw businessDeleted();
  return biz;
}
async function lockedPack(tx: Tx, bid: string, id: string): Promise<StoredPack> {
  const [r] = await tx.select().from(schema.socialPacks).where(and(eq(schema.socialPacks.businessId, bid), eq(schema.socialPacks.id, id))).for('update');
  if (!r) throw notFound('Pack');
  return { ...(r.data as StoredPack), id: r.id };
}
const save = (tx: Tx, bid: string, pack: StoredPack) => tx.update(schema.socialPacks).set({ data: pack }).where(and(eq(schema.socialPacks.businessId, bid), eq(schema.socialPacks.id, pack.id)));

type RegenerationIntent = Pick<RegenerationPayload, 'kind' | 'prompt' | 'useDefaultPrompt' | 'style' | 'localIllustration' | 'platforms'>;
export const sameRegenerationIntent = (a: RegenerationIntent, b: RegenerationIntent) => a.kind === b.kind && a.prompt === b.prompt && !!a.useDefaultPrompt === !!b.useDefaultPrompt && a.style === b.style && !!a.localIllustration === !!b.localIllustration && JSON.stringify(normalizeRegenerationPlatforms(a.platforms)) === JSON.stringify(normalizeRegenerationPlatforms(b.platforms));

/** Reserve and enqueue in the same transaction. Missing/terminal jobs never strand an old reservation. */
export async function startPackRegeneration(biz: BizRow, input: { packId: string; kind: RegenerationKind; prompt?: string; useDefaultPrompt?: boolean; style?: ImageStyle; localIllustration?: boolean; platforms?: Platform[] }) {
  input = { ...input, ...(input.platforms !== undefined ? { platforms: normalizeRegenerationPlatforms(input.platforms) } : {}) };
  return db.transaction(async tx => {
    const currentBiz = await lockedBusiness(tx, biz.id);
    const pack = await lockedPack(tx, biz.id, input.packId); refuseCustom(pack);
    const existing = await tx.select().from(schema.jobs).where(and(eq(schema.jobs.businessId, biz.id), eq(schema.jobs.kind, 'social.regeneratePack'), eq(schema.jobs.ref, pack.id), inArray(schema.jobs.status, [...ACTIVE]))).limit(1);
    if (existing[0]) {
      if (!sameRegenerationIntent(existing[0].payload, input)) throw new RadarError('Finish regenerating this pack before starting another regeneration.', 409, 'regeneration_busy');
      return { jobId: existing[0].id, targets: existing[0].payload.plan.targets as Platform[], skipped: existing[0].payload.plan.skipped as RegenerationSkip[] };
    }
    const state = await context(tx, currentBiz, pack);
    const plan = regenerationPlan(pack, state.connected, state.pubs, input.kind, Date.now(), input.platforms);
    if (!plan.targets.length) throw new RadarError(input.kind === 'image' ? 'There are no editable image versions in this pack. Published posts and explainers are kept.' : 'There are no editable text versions in this pack. Published or locked posts are kept.', 409, 'no_regeneration_targets');
    const jobId = randomUUID(), requestId = randomUUID();
    const payload: RegenerationPayload = { ...input, requestId, plan, contentHash: regenerationContentHash(pack), accountsHash: state.accountsHash };
    await tx.insert(schema.jobs).values({ id: jobId, businessId: biz.id, kind: 'social.regeneratePack', ref: pack.id, payload, maxAttempts: 1, singletonKey: `social-regenerate:${biz.id}:${pack.id}`, progress: { kind: input.kind, done: 0, total: plan.targets.length, platforms: plan.targets, skipped: plan.skipped } });
    await save(tx, biz.id, { ...pack, regeneration: { requestId, jobId, kind: input.kind, startedAt: new Date().toISOString() } });
    return { jobId, targets: plan.targets, skipped: plan.skipped };
  });
}

export function assertRegenerationCurrent(pack: StoredPack, payload: RegenerationPayload, state: { accountsHash: string; connected: Platform[]; pubs: Partial<Record<Platform, Pub>> }, deadline: number, now = Date.now()) {
  if (now >= deadline) throw new RadarError('Regeneration took too long. Your previous content is kept. Try again.', 408, 'regeneration_timeout');
  refuseCustom(pack);
  if (pack.regeneration?.requestId !== payload.requestId || regenerationContentHash(pack) !== payload.contentHash || state.accountsHash !== payload.accountsHash || hash(regenerationPlan(pack, state.connected, state.pubs, payload.kind, now, payload.platforms)) !== hash(payload.plan)) throw changed();
}

/** The outputs are private until ALL writing/rendering succeeds and the caller performs its checked atomic commit. */
export async function regeneratePackContent(bid: string, profile: Profile, pack: StoredPack, payload: RegenerationPayload, progress: (done: number) => Promise<void>, checkDeadline: () => void): Promise<Partial<Record<Platform, SocialPost>>> {
  const output: Partial<Record<Platform, SocialPost>> = {};
  const headline = pack.headline || pack.source.label;
  const g = { headline, brief: pack.grounding?.brief || `Idea from the user: ${pack.source.label}`, link: pack.grounding?.link ?? null };
  const imageGroups = new Map<string, { targets: Platform[]; source?: ImageSource; post: SocialPost }>();
  for (const k of payload.plan.targets) {
    checkDeadline();
    const old = pack.posts[k];
    const post: SocialPost = old ? { ...old } : { text: '', style: imageStyle(pack.style), seed: 1, v: 0, copiedAt: null, imageUrl: null };
    if (payload.kind === 'text' || !old) {
      post.v = (old?.v || 0) + 1;
      post.text = await writePost(bid, profile, k, { kind: pack.source.kind, label: pack.source.label, g, voice: pack.voice, v: post.v + post.seed, previous: old?.text });
      checkDeadline();
      if (k === 'tiktok' && post.publishOptions?.tiktok) post.publishOptions = { ...post.publishOptions, tiktok: { ...post.publishOptions.tiktok, consent: false } };
    }
    if (payload.kind === 'image') {
      const requested = payload.style ?? old?.style ?? pack.style;
      post.style = imageStyle(requested);
      post.seed = (old?.seed || 1) + 11;
      if (payload.prompt !== undefined) post.imagePrompt = payload.prompt;
      // Old clients and queued jobs selected a free local render. Explicit prompts still require a model.
      const local = (requested === 'branded' || !!payload.localIllustration) && !post.imagePrompt && !payload.useDefaultPrompt;
      const key = JSON.stringify([post.style, post.imagePrompt || pack.custom || '', local]);
      let group = imageGroups.get(key);
      if (!group) { group = { targets: [], post, source: local ? 'template' : undefined }; imageGroups.set(key, group); }
      group.targets.push(k);
    }
    output[k] = post;
    if (payload.kind === 'text') await progress(Object.keys(output).length);
  }
  const imageContext = { texts: Object.entries({ ...pack.posts, ...output }).filter(([k]) => payload.platforms === undefined || payload.platforms.includes(k as Platform)).map(([, post]) => post!.text), grounding: pack.grounding?.brief };
  let done = 0;
  for (const group of imageGroups.values()) {
    checkDeadline();
    const style = renderStyle(group.post.style);
    if (group.source !== 'template' && (payload.useDefaultPrompt || group.post.imagePrompt || MODEL_STYLES.includes(style))) {
      const aspect = packAspect(group.targets), sizes = new Set(group.targets.map(k => IMG_SIZES[k].join('x')));
      group.source = { raw: await generatePhotoRaw({ bid, kind: 'social', style, brand: profile.brand, headline, name: profile.business.name, seed: group.post.seed, prompt: socialImagePrompt({ headline, ...imageContext, direction: group.post.imagePrompt || pack.custom }), w: 1200, h: Math.round(1200 / aspect), cropSafe: sizes.size > 1, modelRequired: true }) };
      checkDeadline();
    }
    for (const k of group.targets) {
      checkDeadline();
      const post = output[k]!;
      const rendered = await renderPostImage(bid, profile, k, post, headline, pack.custom, group.source, { strict: group.source !== 'template', ...imageContext });
      checkDeadline();
      Object.assign(post, { imageUrl: rendered.url, photo: (group.source && group.source !== 'template') || rendered.photo, imageMeta: rendered.meta, compressed: false, imageRequest: payload.requestId, mediaRevision: (post.mediaRevision || 0) + 1 });
      if (k === 'tiktok' && post.publishOptions?.tiktok) post.publishOptions = { ...post.publishOptions, tiktok: { ...post.publishOptions.tiktok, consent: false } };
      await progress(++done);
    }
  }
  return output;
}

export const regenerationClaimMatches = (job: Pick<JobRow, 'lockedBy' | 'attempts'>, claim: Pick<JobRow, 'lockedBy' | 'attempts'>) => job.lockedBy === claim.lockedBy && job.attempts === claim.attempts;
export function assertRegenerationClaim(job: Pick<JobRow, 'status' | 'lockedBy' | 'attempts'> | undefined, claim: Pick<JobRow, 'status' | 'lockedBy' | 'attempts'>) {
  if (!job || !ACTIVE.includes(job.status as typeof ACTIVE[number]) || job.status !== claim.status || !regenerationClaimMatches(job, claim)) throw changed();
}

export async function runPackRegeneration(bid: string, payload: RegenerationPayload, jobId: string, progress: (done: number) => Promise<void>, claim: Pick<JobRow, 'status' | 'lockedBy' | 'attempts'>): Promise<RegenerationResult> {
  const deadline = Date.now() + REGENERATION_DEADLINE_MS;
  const checkDeadline = () => { if (Date.now() >= deadline) throw new RadarError('Regeneration took too long. Your previous content is kept. Try again.', 408, 'regeneration_timeout'); };
  try {
    const biz = await getBiz(bid);
    if (biz.status === 'deleted') throw businessDeleted();
    const original = await db.transaction(async tx => {
      const currentBiz = await lockedBusiness(tx, bid);
      const pack = await lockedPack(tx, bid, payload.packId);
      const state = await context(tx, currentBiz, pack);
      assertRegenerationCurrent(pack, payload, state, deadline);
      return pack;
    });
    const profile = { ...(biz.profile as Profile), domain: biz.domain };
    const replacements = await regeneratePackContent(bid, profile, original, payload, progress, checkDeadline);
    await db.transaction(async tx => {
      const currentBiz = await lockedBusiness(tx, bid);
      const current = await lockedPack(tx, bid, payload.packId);
      const state = await context(tx, currentBiz, current);
      const [job] = await tx.select().from(schema.jobs).where(and(eq(schema.jobs.id, jobId), eq(schema.jobs.businessId, bid))).for('update');
      assertRegenerationClaim(job, claim);
      assertRegenerationCurrent(current, payload, state, deadline);
      await save(tx, bid, { ...current, regeneration: undefined, posts: { ...current.posts, ...Object.fromEntries(Object.entries(replacements).map(([k, post]) => [k, { ...post, copiedAt: current.posts[k as Platform]?.copiedAt ?? null }])) }, order: [...new Set([...(current.order || []), ...payload.plan.targets])] });
    });
    return { packId: payload.packId, kind: payload.kind, updated: payload.plan.targets, skipped: payload.plan.skipped, ...(payload.style !== undefined ? { style: imageStyle(payload.style) } : {}) };
  } catch (error) {
    await db.transaction(async tx => {
      await lockedBusiness(tx, bid);
      const current = await lockedPack(tx, bid, payload.packId);
      const [job] = await tx.select().from(schema.jobs).where(and(eq(schema.jobs.id, jobId), eq(schema.jobs.businessId, bid))).for('update');
      if (job && !regenerationClaimMatches(job, claim)) return; // An old recovered worker cannot erase the new worker's reservation.
      if (current.regeneration?.requestId === payload.requestId) await save(tx, bid, { ...current, regeneration: undefined });
    }).catch(() => {});
    if (error instanceof RadarError) throw error;
    throw new RadarError('Radar couldn’t regenerate every platform. Your previous content is kept. Try again.', 502, 'regeneration_failed');
  }
}
