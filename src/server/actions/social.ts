// Actions for Social Marketing (01-screens §7, 02-system §8): generate, edit and track copies of packs stored in the library.
// Posting to connected X / LinkedIn accounts lives in ./socialPublish (behind RADAR_SOCIAL_PUBLISHING); here it only adds
// the edit lock near a post's send time and the image meta the posting checks use.
import { autoImageStyle, imageStyle } from '@/lib/imageStyle';
import { z } from 'zod';
import { VIDEO_STYLE_IDS, legacyVideoStyle } from '@/lib/videoStyles';
import { and, eq, ne } from 'drizzle-orm';
import { action, manualGeneration, type ActionMap, type ActCtx } from './define';
import { db, schema } from '../db';
import { enqueue } from '../jobs/queue';
import { RadarError, notFound } from '../errors';
import { getPack, refuseCustom, renderPostImage, updatePack, writePost, type StoredPack } from '../services/social/generate';
import { regenerationContentHash, startPackRegeneration } from '../services/social/regenerate';
import { suggestIdeas } from '../services/social/ideas';
import { DAYS } from '../services/social/auto';
import type { ImageStyle, Platform, Profile, SocialPost } from '@/lib/types';
import { normalizeRegenerationPlatforms } from '@/lib/socialRegeneration';
import { defaultPostName } from '@/lib/customPost';
import { bizToday } from '../workspace';
import { removeImage } from '../services/social/publish/upload';
import { COPY, canPost, mediaGenerationPending, packSid } from '@/lib/socialPublish';
import { socialOn } from '../flags';
import { lockedError, pubState } from '../services/social/publish/guards';
import { randomToken } from '../crypto';
import { accountRows } from '../services/social/publish/accounts';
import { assertVideoEditable, VIDEO_PLATFORMS } from '../services/social/publish/video';

const PlatformZ = z.enum(['linkedin', 'x', 'facebook', 'reddit', 'quora', 'instagram', 'tiktok', 'youtube']);
const ImageStyleZ = z.enum(['branded', 'illustration', 'photography', 'infographic']);
const PackStyleZ = z.enum(['branded', 'illustration', 'photography', 'infographic', 'custom']);
const URL_RE = /^https?:\/\/\S+\.\S+/;
const profileOf = (biz: any): Profile => ({ ...(biz.profile as Profile), domain: biz.domain });

async function packOr404(bid: string, id: string) { const p = await getPack(bid, id); if (!p) throw notFound('Pack'); return p; }
const postOr404 = (p: StoredPack, k: Platform) => { const q = p.posts[k]; if (!q) throw notFound('Post'); return q; };
/** Social channels: a post that sends within 5 minutes (COPY.lockedEdit, 409) or has already been posted (COPY.alreadyPosted,
 *  409) can't be changed, so the pack never shows text that differs from what went out. No-op with the flag off. */
async function editable(ctx: { biz: any }, packId: string, k: Platform) {
  if (!canPost(k)) return;
  const s = await pubState(ctx.biz, packSid(packId, k));
  if (s?.pub.status === 'posted') throw new RadarError(COPY.alreadyPosted, 409, 'posted');
  if (s?.locked) throw lockedError();
}
const setPost = (bid: string, id: string, k: Platform, patch: Record<string, any>) =>
  updatePack(bid, id, p => ({ ...p, posts: { ...p.posts, [k]: { ...postOr404(p, k), ...patch, ...(k === 'tiktok' && ('text' in patch || 'imageUrl' in patch) && postOr404(p, k).publishOptions?.tiktok ? { publishOptions: { ...postOr404(p, k).publishOptions, tiktok: { ...postOr404(p, k).publishOptions!.tiktok, consent: false } } } : {}) } } })).catch(e => { if (e?.notFound) throw notFound('Pack'); throw e; });

/** Reserve a request before rendering; update only its image fields after storage succeeds. */
async function changeImage(ctx: ActCtx, i: { packId: string; platform: Platform; prompt?: string; style?: ImageStyle }) {
  const mediaEditable = () => VIDEO_PLATFORMS.includes(i.platform as typeof VIDEO_PLATFORMS[number]) ? assertVideoEditable(ctx.biz, i.packId, i.platform as typeof VIDEO_PLATFORMS[number]) : editable(ctx, i.packId, i.platform);
  await mediaEditable();
  refuseCustom(await packOr404(ctx.bid, i.packId));
  const request = randomToken(16);
  const reserved = await updatePack(ctx.bid, i.packId, async p => {
    refuseCustom(p);
    await mediaEditable();
    const q = postOr404(p, i.platform);
    if (mediaGenerationPending(q)) throw new RadarError('Finish or cancel explainer generation before replacing the image.', 409, 'media_pending');
    return { ...p, posts: { ...p.posts, [i.platform]: { ...q, imageRequest: request, ...(i.prompt !== undefined ? { imagePrompt: i.prompt } : {}) } } };
  }).catch(e => { if (e?.notFound) throw notFound('Pack'); throw e; });
  const contextHash = regenerationContentHash(reserved);
  const q = postOr404(reserved, i.platform); const seed = (q.seed || 1) + 11; const style = imageStyle(i.style ?? q.style);
  let result;
  try { result = await manualGeneration(renderPostImage(ctx.bid, profileOf(ctx.biz), i.platform, { style, seed, imagePrompt: q.imagePrompt, text: q.text }, reserved.headline || reserved.source.label, reserved.custom, (i.style ?? q.style) === 'branded' && !q.imagePrompt ? 'template' : undefined, { texts: Object.values(reserved.posts).map(post => post!.text), grounding: reserved.grounding?.brief }), i.style ? 'social.style' : 'social.regenImage', ctx.bid, i.packId); }
  catch (e: any) { console.error('[social] render failed', e?.message); if (e instanceof RadarError) throw e; throw new RadarError('Radar couldn’t generate this image. Your previous image is kept. Try again.', 502, 'image_failed'); }
  await updatePack(ctx.bid, i.packId, async p => {
    await mediaEditable();
    const cur = postOr404(p, i.platform);
    if (regenerationContentHash(p) !== contextHash || cur.text !== q.text || cur.imageRequest !== request || cur.mediaRevision !== q.mediaRevision || mediaGenerationPending(cur) || cur.seed !== q.seed || cur.style !== q.style || cur.imageUrl !== q.imageUrl || cur.imagePrompt !== q.imagePrompt) throw new RadarError('The image changed while Radar was generating it. Try again.', 409, 'image_changed');
    return { ...p, posts: { ...p.posts, [i.platform]: { ...cur, seed, style, imageUrl: result.url, photo: result.photo, imageMeta: result.meta, compressed: false, video: null, slides: null, mediaGeneration: null, mediaRecommendation: null, generatedMedia: undefined, mediaRevision: (cur.mediaRevision || 0) + 1, ...(i.platform === 'tiktok' && cur.publishOptions?.tiktok ? { publishOptions: { ...cur.publishOptions, tiktok: { ...cur.publishOptions.tiktok, consent: false } } } : {}) } } };
  }).catch(e => { if (e?.notFound) throw notFound('Pack'); throw e; });
  return { seed, imageUrl: result.url };
}

/** Custom post name: control characters stripped, whitespace collapsed, trimmed; blank → from the first written text. */
const cleanName = (name: string | undefined, texts: string[]) =>
  (name || '').replace(/\p{Cc}/gu, ' ').replace(/\s+/g, ' ').trim() || defaultPostName(texts.find(t => t.trim()) || '');
/** YouTube title from the name: no angle brackets, at most 100 characters. */
const youtubeTitle = (name: string) => {
  let out = ''; for (const ch of name.replace(/[<>]/g, '').trim()) { if (out.length + ch.length > 100) break; out += ch; }   // preflight counts UTF-16 units
  return out.trim();
};

export const actions: ActionMap = {
  /** Custom posts (custom-post-scheduling §4): the user's own text per platform, stored verbatim. No job, no AI, not flag-gated,
   *  no reminder email. Over-limit text is saved; preflight blocks it at schedule, post now and send. */
  'social.createCustom': action({
    input: z.object({
      name: z.string().max(120).optional(),
      posts: z.array(z.object({ platform: PlatformZ, text: z.string().max(20000) }).strict()).min(1).max(8),
    }).strict(),
    run: async (ctx, i) => {
      const platforms = i.posts.map(p => p.platform);
      if (new Set(platforms).size !== platforms.length) throw new RadarError('Pick each platform once.', 400, 'duplicate_platform');
      if (!i.posts.some(p => p.text.trim())) throw new RadarError('Write something to post.', 400, 'empty');
      const name = cleanName(i.name, i.posts.map(p => p.text));
      const posts: Partial<Record<Platform, SocialPost>> = {};
      for (const { platform: k, text } of i.posts) posts[k] = {
        author: 'user', text, style: 'illustration', seed: 0, imageUrl: null, imageMeta: null, copiedAt: null, v: 0,
        ...(k === 'youtube' ? { publishOptions: { title: youtubeTitle(name) }, publishOptionsRevision: 0 } : {}),
      };
      const id = 'c' + Date.now().toString(36) + randomToken(4);
      const pack: StoredPack = { id, name, source: { kind: 'custom', label: name, ref: null }, created: bizToday(ctx.biz), style: 'illustration', custom: '', voice: '', auto: false, order: platforms, posts };
      await db.insert(schema.socialPacks).values({ id, businessId: ctx.bid, data: pack });
      return { packId: id };
    },
  }),

  /** Custom posts: remove the user's image from one platform (custom packs only; same lock and posted checks as the upload). */
  'social.imageRemove': action({
    input: z.object({ packId: z.string().max(64), platform: PlatformZ }).strict(),
    run: (ctx, i) => removeImage(ctx.biz, i.packId, i.platform),
  }),

  /** Start a pack: job social.generate (ref = client token) → progress { done }, result { packId }. */
  'social.generate': action({
    input: z.object({
      token: z.string().min(6).max(64),
      source: z.object({ kind: z.enum(['idea', 'url', 'article', 'suggest']), label: z.string().max(2000), ref: z.string().max(200).nullish() }),
      platforms: z.array(PlatformZ).max(8), style: PackStyleZ, custom: z.string().max(600).optional(), voice: z.string().max(600).optional(),
      media: z.array(z.object({ platform: z.enum(['instagram', 'tiktok', 'youtube']), format: z.enum(['recommended', 'video', 'carousel']), videoStyle: z.enum(VIDEO_STYLE_IDS).optional() })).max(3).optional(),
      idea: z.object({ metric: z.string().max(400).optional(), why: z.string().max(400).optional(), tie: z.string().max(400).nullish(), page: z.string().max(400).nullish(), q: z.string().max(400).optional() }).nullish(),
    }),
    run: async (ctx, i) => {
      const label = i.source.label.trim(); const k = i.source.kind;
      // Same validation (and copy) as the flow.
      if (k === 'suggest' && !label) throw new RadarError('Pick an idea to continue.');
      if (k === 'idea' && label.length < 8) throw new RadarError('Describe the idea in a few words.');
      if (k === 'url' && !URL_RE.test(label)) throw new RadarError('Paste a full URL, starting with https://');
      let ref: string | null = null;
      if (k === 'article') {
        const e = i.source.ref ? (await db.select().from(schema.calendarEntries).where(and(eq(schema.calendarEntries.businessId, ctx.bid), eq(schema.calendarEntries.id, i.source.ref), ne(schema.calendarEntries.status, 'proposed'))).limit(1))[0] : null;
        if (!e) throw new RadarError('Choose an article.');
        ref = e.id;
      }
      const platforms = [...new Set(i.platforms)];
      if (!platforms.length) throw new RadarError('Pick at least one platform.');
      const defaultVideoStyle = legacyVideoStyle(ctx.biz.socialAuto?.videoStyle);
      const media = platforms.filter((platform): platform is 'instagram' | 'tiktok' | 'youtube' => ['instagram', 'tiktok', 'youtube'].includes(platform)).map(platform => { const choice = i.media?.find(choice => choice.platform === platform); return { platform, format: choice?.format || (platform === 'instagram' ? 'recommended' as const : 'video' as const), videoStyle: choice?.videoStyle || defaultVideoStyle }; });
      if (new Set((i.media || []).map(x => x.platform)).size !== (i.media || []).length || (i.media || []).some(x => !platforms.includes(x.platform)) || media.some(x => !platforms.includes(x.platform) || (x.format === 'carousel' && x.platform !== 'instagram'))) throw new RadarError('Choose one supported media format per selected platform.');
      if (media.length) await (await import('../services/social/media/config')).requireMedia(ctx.bid);
      if (i.style === 'custom' && !(i.custom || '').trim()) throw new RadarError('Describe the look you want.');
      const label2 = k === 'article' ? (await db.select({ t: schema.calendarEntries.title }).from(schema.calendarEntries).where(eq(schema.calendarEntries.id, ref!)).limit(1))[0].t : label;
      const jobId = await enqueue('social.generate', { source: { kind: k, label: label2, ref }, platforms, ...(i.style === 'branded' ? { style: 'illustration', localIllustration: true } : { style: i.style }), custom: i.custom?.trim() || '', voice: i.voice?.trim() || '', idea: k === 'suggest' ? i.idea || null : null, ...(media.length ? { media } : {}) }, { businessId: ctx.bid, ref: i.token, maxAttempts: 2, ...(media.length ? { singletonKey: `social.generate:${ctx.bid}:${i.token}` } : {}) });
      return { jobId };
    },
  }),

  /** Suggest ideas (02-system §8.3). Ranked, substantiated; footer state from `gsc`. */
  'social.ideas': action({
    read: true, role: 'Editor', input: z.object({ fresh: z.boolean().optional() }),
    run: async (ctx, i) => {
      const r = await suggestIdeas(ctx.bid, { fresh: i.fresh });
      return { gsc: r.gsc, ideas: r.ideas.map(x => ({ t: x.t, metric: x.metric, why: x.why, tie: x.tie, page: x.page, q: x.q })) };
    },
  }),

  /** Autosave edited post text. */
  'social.text': action({
    input: z.object({ packId: z.string().max(64), platform: PlatformZ, text: z.string().max(20000) }),
    run: async (ctx, i) => { await editable(ctx, i.packId, i.platform); await setPost(ctx.bid, i.packId, i.platform, { text: i.text }); return null; },
  }),

  /** Copy text: tracked as copied only — "not tracked as published". Viewers can copy too. */
  'social.copied': action({
    role: 'Viewer', input: z.object({ packId: z.string().max(64), platform: PlatformZ }),
    run: async (ctx, i) => { const at = Date.now(); await setPost(ctx.bid, i.packId, i.platform, { copiedAt: at }); return { copiedAt: at }; },
  }),

  /** Regenerate all editable pack/connected-platform variants together, never publishing or rescheduling. */
  'social.regeneratePack': action({
    role: 'Editor',
    input: z.object({ packId: z.string().min(1).max(64), kind: z.enum(['text', 'image']), platforms: z.array(PlatformZ).min(1).max(8).transform(v => normalizeRegenerationPlatforms(v)!).optional(), style: ImageStyleZ.optional(), useDefaultPrompt: z.boolean().optional(), prompt: z.string().trim().min(1, 'Describe the image you want.').max(1000).optional() }).strict(),
    run: async (ctx, input) => {
      if (input.kind === 'text' && (input.prompt !== undefined || input.useDefaultPrompt || input.style !== undefined)) throw new RadarError('Image settings apply only to image regeneration.');
      return startPackRegeneration(ctx.biz, input.style === 'branded' ? { ...input, style: 'illustration', localIllustration: true } : input);
    },
  }),

  /** Regenerate text → v + 1 (the writing model runs outside the row lock). */
  'social.regenText': action({
    input: z.object({ packId: z.string().max(64), platform: PlatformZ }),
    run: async (ctx, i) => {
      await editable(ctx, i.packId, i.platform);
      const p = await packOr404(ctx.bid, i.packId); refuseCustom(p); const q = postOr404(p, i.platform); const v = (q.v || 0) + 1;
      const g = { headline: p.headline || p.source.label, brief: p.grounding?.brief || `Idea from the user: ${p.source.label}`, link: p.grounding?.link ?? null };
      const text = await manualGeneration(writePost(ctx.bid, profileOf(ctx.biz), i.platform, { kind: p.source.kind, label: p.source.label, g, voice: p.voice, v: v + (q.seed || 0), previous: q.text }), 'social.regenText', ctx.bid, i.packId);
      await updatePack(ctx.bid, i.packId, async current => {
        await editable(ctx, i.packId, i.platform);
        const latest = postOr404(current, i.platform);
        if (latest.text !== q.text || latest.v !== q.v) throw new RadarError('The text changed while Radar was regenerating it. Your newer content is kept. Try again.', 409, 'text_changed');
        const publishOptions = i.platform === 'tiktok' && latest.publishOptions?.tiktok ? { ...latest.publishOptions, tiktok: { ...latest.publishOptions.tiktok, consent: false } } : latest.publishOptions;
        return { ...current, posts: { ...current.posts, [i.platform]: { ...latest, text, v, publishOptions } } };
      });
      return { text, v };
    },
  }),

  /** Regenerate the selected platform, reusing its saved custom direction unless one is supplied. */
  'social.regenImage': action({
    input: z.object({ packId: z.string().max(64), platform: PlatformZ, prompt: z.string().trim().min(1, 'Describe the image you want.').max(1000).optional() }),
    run: changeImage,
  }),

  /** Render the new style before replacing the previous complete image. */
  'social.style': action({
    input: z.object({ packId: z.string().max(64), platform: PlatformZ, style: ImageStyleZ }),
    run: changeImage,
  }),

  /** Presentation default only; saving it never grants automatic posting permission. */
  'social.videoStyleDefault': action({
    role: 'Editor', input: z.object({ videoStyle: z.enum(VIDEO_STYLE_IDS) }).strict(),
    run: async (ctx, { videoStyle }) => db.transaction(async tx => {
      const [b] = await tx.select().from(schema.businesses).where(eq(schema.businesses.id, ctx.bid)).for('update');
      if (!b) throw notFound('Business');
      const saved = { ...(b.socialAuto || {}), videoStyle };
      await tx.update(schema.businesses).set({ socialAuto: saved }).where(eq(schema.businesses.id, ctx.bid));
      return { videoStyle };
    }),
  }),

  /** Automatic generation settings (AutoModal). */
  'social.auto': action({
    role: 'Editor',
    input: z.object({ auto: z.object({ on: z.boolean(), freq: z.enum(['daily', 'custom']), days: z.array(z.enum(DAYS as [string, ...string[]])).max(7), platforms: z.array(PlatformZ).max(8), style: ImageStyleZ, localIllustration: z.boolean().optional(), time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/), post: z.enum(['library', 'schedule']).optional(), generateMedia: z.boolean().optional() }) }),
    run: async (ctx, { auto }) => {
      if (auto.on && !auto.platforms.length) throw new RadarError('Pick at least one platform.');
      if (auto.on && auto.freq === 'custom' && !auto.days.length) throw new RadarError('Pick at least one day.');
      // When a pack is ready → Schedule posts needs a live account; with publishing off it is always Save to library.
      const publishing = await socialOn(ctx.biz);
      const post = !publishing ? (auto.post ? 'library' as const : undefined) : auto.post;
      if (publishing && auto.on && post === 'schedule' && !(await accountRows(ctx.bid)).some(r => !r.expired)) throw new RadarError(COPY.noAccountForAuto, 400, 'no_account');
      const a = { ...auto, ...autoImageStyle(auto), ...(post ? { post } : {}), days: DAYS.filter(d => auto.days.includes(d)), platforms: (['linkedin', 'x', 'facebook', 'reddit', 'quora', 'instagram', 'tiktok', 'youtube'] as Platform[]).filter(k => auto.platforms.includes(k)) };
      return db.transaction(async tx => {
        const [b] = await tx.select().from(schema.businesses).where(eq(schema.businesses.id, ctx.bid)).for('update');
        const preserved = (await import('@/lib/youtubeAutomation')).youtubeDefaultsState(b?.socialAuto);
        const saved = { ...a, ...preserved, videoStyle: legacyVideoStyle(b?.socialAuto?.videoStyle) };
        await tx.update(schema.businesses).set({ socialAuto: saved }).where(eq(schema.businesses.id, ctx.bid));
        return saved;
      });
    },
  }),
};
