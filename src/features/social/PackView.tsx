'use client';
// Pack view — port of PackView (prototype/radar-social.jsx). With social publishing off: copy and download only. With it on
// (B.social.publishing): the post panel (PublishBox), Schedule all, and edits locked while a post is about to send.
// Custom packs (the user wrote them, design.md §3): no AI controls, a text budget under every editor and the PostMedia slot.
import { PlatName, PlatLogo } from '@/components/brand';
import React, { useEffect, useRef, useState } from 'react';
import { routeToUrl, useApp } from '@/client/app';
import { AutoText, Btn, Field, Icon, LogoTile, PageHead, Tabs, copyText, downloadBlob, sleep } from '@/components/ui';
import { DL_ERROR, Visual, visualBlob } from '@/components/Visual';
import { packKeys, libraryParams, type LibraryQuery } from './library';
import { PublishBox, postImageCount } from './channels/PublishBox';
import { LOCKED_TITLE, MediaPreview, PostMedia } from './PostMedia';
import { TextBudget, budgetDescribedBy } from './TextBudget';
import { socialImagePrompt, socialPostSummary } from '@/lib/socialImagePrompt';
import { connectedPlatforms, regenerationPlan } from '@/lib/socialRegeneration';
import { isCustomPack } from '@/lib/customPost';
import { CarouselPreview, ExplainerMedia } from './ExplainerMedia';
import { ScheduleAll } from './channels/ScheduleAll';
import { useNowMs } from './channels/useSocial';
import { charCount, isLocked, mediaGenerationPending } from '@/lib/socialPublish';
import { IMG_SIZES, STYLES, plat } from '@/lib/constants';
import { ago, fmtD } from '@/lib/format';
import type { ImageStyle, Platform, SocialPack, SocialPost, Workspace } from '@/lib/types';

export function PackView({ pack, library = { q: '' } }: { pack: SocialPack; library?: LibraryQuery }) {
  const app = useApp(); const B = app.B!; const { go, toast } = app; const brand = B.profile.brand;
  const pubOn = !!B.social.publishing; const now = useNowMs();
  const rp = pubOn ? (app.route.params?.plat as Platform | undefined) : undefined;
  const keys = packKeys(pack); const [cur, setCur] = useState<Platform>(rp && keys.includes(rp) ? rp : keys[0]);
  const [busy, setBusy] = useState<Record<string, boolean>>({});
  const [requestedScope, setRequestedScope] = useState<{ packId: string; platforms?: Platform[] } | null>(null);
  const [pendingStyle, setPendingStyle] = useState<{ packId: string; style: ImageStyle } | null>(null);
  const [requestedJob, setRequestedJob] = useState<{ id: string; kind: 'text' | 'image'; packId: string } | null>(null);
  const [regenJob, setRegenJob] = useState<any>(null);
  const [regenNotice, setRegenNotice] = useState<string | null>(null);
  const finishedJob = useRef<string | null>(null);
  const scope = useRef({ bid: app.bid, packId: pack.id }); scope.current = { bid: app.bid, packId: pack.id };
  const jobId = requestedJob?.packId === pack.id ? requestedJob.id : pack.regeneration?.jobId;
  const jobKind = requestedJob?.packId === pack.id ? requestedJob.kind : pack.regeneration?.kind;
  const job = regenJob?.id === jobId ? regenJob : jobId ? app.jobs[jobId] : null;
  const packBusy = !!jobId && (!job || job.status === 'queued' || job.status === 'running');
  const loadingPlatforms = requestedScope?.packId === pack.id ? requestedScope.platforms : job?.progress?.platforms?.length === 1 ? job.progress.platforms as Platform[] : undefined;
  const loadingCurrent = loadingPlatforms?.length === 1 && loadingPlatforms.includes(cur);
  const loadingAll = loadingPlatforms === undefined;
  const connected = pubOn ? connectedPlatforms(B.social.accounts || [], now) : [];
  const plans = { text: regenerationPlan(pack, connected, {}, 'text', now), image: regenerationPlan(pack, connected, {}, 'image', now) };
  useEffect(() => {
    if (!jobId) return;
    const bid = app.bid, packId = pack.id; let off = false; let timer: ReturnType<typeof setInterval> | undefined;
    const poll = async () => {
      if (off || scope.current.bid !== bid || scope.current.packId !== packId) return;
      try { const result = await app.act('job.get', { id: jobId }, { silent: true }); if (!off && scope.current.bid === bid && scope.current.packId === packId) { setRegenJob(result || { id: jobId, status: 'failed', error: 'That regeneration is no longer running. Your previous content is kept. Try again.' }); if (!result || result.status === 'failed' || result.status === 'done' && result.result) { if (timer) clearInterval(timer); off = true; } } } catch { /* Preserve visible progress; the next poll retries. */ }
    };
    timer = setInterval(poll, 1200); poll();
    return () => { off = true; clearInterval(timer); };
  }, [jobId, app.bid, pack.id]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!job || !jobId || finishedJob.current === jobId || !['done', 'failed'].includes(job.status)) return;
    if (job.status === 'done' && !job.result) return;
    finishedJob.current = jobId;
    if (job.status === 'failed') setRegenNotice(job.error || 'Radar couldn’t regenerate this content. Your previous content is kept. Try again.');
    else {
      const updated = job.result.updated as Platform[] | undefined;
      const skipped = job.result.skipped as { platform: Platform; reason: string }[] | undefined;
      const note = updated?.length ? `Updated ${updated.map(k => plat(k).l).join(', ')}.${skipped?.length ? ` Kept ${skipped.map(x => plat(x.platform).l).join(', ')} unchanged because those versions are published, locked or use explainer media.` : ''}` : 'No versions were changed. Try again.';
      if (job.result.kind === 'image' && job.result.style) setPendingStyle(choice => choice?.packId === pack.id && choice.style === job.result.style ? null : choice);
      if (job.result.kind === 'image' && updated?.length) {
        const clearUpdated = (values: Partial<Record<Platform, string>>) => { const next = { ...values }; for (const k of updated) delete next[k]; return next; };
        setDirections(clearUpdated); setImageErrors(clearUpdated);
      }
      setRegenNotice(note); toast(note, { tone: updated?.length ? 'ok' : 'warn' });
    }
    app.refresh();
  }, [job, jobId]); // eslint-disable-line react-hooks/exhaustive-deps
  const [directions, setDirections] = useState<Partial<Record<Platform, string>>>({});
  const [imageErrors, setImageErrors] = useState<Partial<Record<Platform, string>>>({});
  const [uploading, setUploading] = useState<Partial<Record<Platform, boolean>>>({});
  const custom = isCustomPack(pack);
  useEffect(() => { setDirections({}); setImageErrors({}); setRegenNotice(null); setRegenJob(null); setPendingStyle(null); setRequestedScope(null); }, [pack.id]);
  useEffect(() => { if (rp && keys.includes(rp)) setCur(rp); }, [rp]); // eslint-disable-line react-hooks/exhaustive-deps
  const [, tick] = useState(0); useEffect(() => { const iv = setInterval(() => tick(x => x + 1), 30000); return () => clearInterval(iv); }, []);
  const p = pack.posts && pack.posts[cur];
  const headline = (pack as any).headline || pack.source.label;
  const patchPost = (k: Platform, patch: Partial<SocialPost>) => (b: Workspace): Workspace => ({ ...b, social: { ...b.social, packs: b.social.packs.map(x => {
    if (x.id !== pack.id) return x;
    const old = x.posts[k]!; const changedCaption = k === 'tiktok' && patch.text !== undefined && patch.text !== old.text;
    const publishOptions = changedCaption && old.publishOptions?.tiktok ? { ...old.publishOptions, tiktok: { ...old.publishOptions.tiktok, consent: false } } : old.publishOptions;
    return { ...x, posts: { ...x.posts, [k]: { ...old, ...patch, publishOptions } } };
  }) } });
  const regen = async (what: 'text' | 'image', prompt?: string, platforms?: Platform[]) => {
    if (packBusy || busy.text || busy.image) return;
    const bid = app.bid, packId = pack.id;
    const selectedStyle = what === 'image' && pendingStyle?.packId === packId ? pendingStyle.style : undefined;
    setRequestedScope({ packId, platforms }); setBusy(b => ({ ...b, [what]: true })); setRegenNotice(null);
    try {
      await app.flushLater();
      if (scope.current.bid !== bid || scope.current.packId !== packId) return;
      // An untouched suggested prompt is derived afresh by the server, never saved as a stale custom direction.
      const customPrompt = prompt !== undefined && prompt.trim() !== suggestedDirection.trim() ? prompt.trim() : undefined;
      const result = await app.act<{ jobId: string }>('social.regeneratePack', { packId, kind: what, ...(platforms !== undefined ? { platforms } : {}), ...(selectedStyle !== undefined ? { style: selectedStyle } : {}), ...(customPrompt ? { prompt: customPrompt } : prompt !== undefined ? { useDefaultPrompt: true } : {}) });
      if (scope.current.bid === bid && scope.current.packId === packId) { setRequestedJob({ id: result.jobId, kind: what, packId }); setRegenJob(null); }
    } catch (error: any) { if (scope.current.bid === bid && scope.current.packId === packId) setRegenNotice(error?.message || 'Radar couldn’t start regeneration. Your previous content is kept. Try again.'); }
    finally { if (scope.current.bid === bid && scope.current.packId === packId) setBusy(b => ({ ...b, [what]: false })); }
  };
  const fname = (k: string) => `${pack.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 40)}-${k}`;
  const dlOne = async (k: Platform) => {
    const q = pack.posts[k]!;
    if (q.video || q.slides?.length) {
      const files = q.video ? [{ url: q.video.url, name: fname(k) + (q.video.meta.type === 'video/webm' ? '.webm' : '.mp4') }] : q.slides!.map((slide, i) => ({ url: slide.url, name: fname(k) + `-slide-${String(i + 1).padStart(2, '0')}.jpg` }));
      try { for (const file of files) { const r = await fetch(`/api/b/${app.bid}/media?url=${encodeURIComponent(file.url)}`, { credentials: 'same-origin' }); if (!r.ok) throw new Error(); downloadBlob(await r.blob(), file.name); if (files.length > 1) await sleep(150); } return true; }
      catch { toast('Radar couldn’t download the media. Try again.', { tone: 'bad' }); return false; }
    }
    if (custom) {
      // The user's own image, as stored (imageMeta is hidden with publishing off, so the type comes from the response).
      if (!q.imageUrl) return false;
      try { const r = await fetch(`/api/b/${app.bid}/media?url=${encodeURIComponent(q.imageUrl)}`, { credentials: 'same-origin' }); if (!r.ok) throw new Error(); const blob = await r.blob(); downloadBlob(blob, fname(k) + (({ 'image/png': '.png', 'image/webp': '.webp' } as Record<string, string>)[blob.type] || '.jpg')); return true; }
      catch { toast('Radar couldn’t download the media. Try again.', { tone: 'bad' }); return false; }
    }
    if (q.mediaGeneration && !q.imageUrl) { toast('Generate the explainer before downloading it.'); return false; }
    const [w, h] = IMG_SIZES[k]; const blob = await visualBlob(q.imageUrl, { style: q.style === 'custom' ? 'illustration' : q.style, brand, headline, seed: q.seed, name: B.profile.business.name }, w, h, app.bid); if (blob) downloadBlob(blob, fname(k) + '.png'); else toast(DL_ERROR, { tone: 'bad' }); return !!blob;
  };
  const dlAll = async () => { const txt = keys.map(k => `— ${plat(k).l} —\n\n${pack.posts[k]!.text}\n`).join('\n'); downloadBlob(new Blob([txt], { type: 'text/plain' }), fname('copy') + '.txt'); let got = 0; for (const k of keys) { await sleep(250); if ((!custom || pack.posts[k]!.video || pack.posts[k]!.imageUrl) && await dlOne(k)) got++; } if (got) toast(`Downloaded copy and ${got} ${custom ? 'file' : 'visual'}${got > 1 ? 's' : ''}. Nothing was posted.`); else if (custom) toast('Downloaded copy. Nothing was posted.'); };
  const len = p ? (pubOn ? charCount('x', p.text) : p.text.length) : 0;
  const locked = B.role === 'Viewer' || (pubOn && !!p && isLocked(p.pub, now));
  const imageContext = { headline: String(headline || pack.name), texts: p ? [p.text] : [], grounding: (pack as SocialPack & { grounding?: { brief?: string } }).grounding?.brief };
  const suggestedDirection = socialImagePrompt(imageContext, { maxLength: 900 });
  const imageSummary = socialPostSummary(imageContext);
  const direction = directions[cur] ?? (p?.imagePrompt?.trim() ? p.imagePrompt : pack.custom?.trim() || suggestedDirection);
  const explainerTarget = ['instagram', 'tiktok', 'youtube'].includes(cur);
  const generating = !!p && mediaGenerationPending(p);
  const imageDisabled = packBusy || locked || p?.pub?.status === 'posted' || busy.image || generating;
  const mediaOff = !p ? undefined : pubOn && isLocked(p.pub, now) ? LOCKED_TITLE : p.pub?.status === 'posted' ? 'This post is already posted.' : undefined;
  const hasMedia = !!p && !!(p.video || (custom ? p.imageUrl : true));
  return <div className="page">
    <a className="btn btn-ghost btn-sm" href={routeToUrl('social', libraryParams(library))} onClick={event => { if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return; event.preventDefault(); go('social', libraryParams(library)); }} style={{ marginLeft: -10, marginBottom: 18 }}><Icon n="back" s={16} />Content library</a>
    <PageHead title={pack.name} sub={custom ? <span>Written by you · {fmtD(pack.created)}</span> : <span>From {pack.source.kind === 'suggest' ? 'a Radar suggestion' : pack.source.kind === 'idea' ? 'an idea' : pack.source.kind === 'url' ? 'an article URL' : 'a Radar article'} · {fmtD(pack.created)}{pack.auto ? ' · Prepared by Radar' : ''}</span>}>
      {pubOn && <ScheduleAll pack={pack} disabled={B.role === 'Viewer' || Object.values(uploading).some(Boolean)} />}<Btn icon="download" onClick={dlAll}>Download all</Btn>
    </PageHead>
    <Tabs value={cur} onChange={setCur} items={keys.map(k => ({ v: k, l: <PlatName k={k} l={plat(k).l} /> }))} style={{ marginBottom: 30 }} />
    {p && <div className="pack-grid" style={{ display: 'grid', gridTemplateColumns: 'minmax(0,1.5fr) minmax(240px,1fr)', gap: 40, alignItems: 'start' }}>
      <style>{`@media(max-width:1100px){.pack-grid{grid-template-columns:1fr!important}}`}</style>
      <div className="card" style={{ padding: 18, borderRadius: 20, display: 'grid' }}>
        {keys.filter(k => k === cur).map(k => { const q = pack.posts[k]!; const on = k === cur; return <div key={k} style={{ gridArea: '1/1' }}>
          <div className="row" style={{ marginBottom: 12, gap: 10 }}><LogoTile brand={brand} s={36} /><span className="col grow"><span className="small" style={{ fontWeight: 600 }}>{B.profile.business.name}</span><span className="xs sub row" style={{ gap: 6 }}><PlatLogo k={k} s={12} />{plat(k).l} preview</span></span></div>
          <AutoText className="input-bare" tabIndex={on ? 0 : -1} value={q.text} readOnly={B.role === 'Viewer' || (pubOn && (isLocked(q.pub, now) || q.pub?.status === 'posted'))} onChange={e => { const text = e.target.value; app.actLater(`social.text:${pack.id}:${k}`, 'social.text', { packId: pack.id, platform: k, text }, { optimistic: patchPost(k, { text }) }); }} style={{ display: 'block', lineHeight: 1.55, fontSize: 15, opacity: on && busy.text ? .4 : 1, transition: 'opacity .3s' }} aria-label={plat(k).l + ' post text'} aria-describedby={custom ? budgetDescribedBy(`budget-${pack.id}-${k}`) : undefined} />
          {custom && <TextBudget k={k} text={q.text} video={!!q.video} id={`budget-${pack.id}-${k}`} />}
          <div style={{ marginTop: 12 }}>{custom ? <MediaPreview k={k} post={q} busy={on && !!uploading[k]} active={on} /> : q.video ? <video controls={on} preload="metadata" src={q.video.url} style={{ width: '100%', maxHeight: 600, borderRadius: 12, background: '#111' }} aria-label={plat(k).l + ' video preview'} /> : q.slides?.length ? <CarouselPreview slides={q.slides} /> : (k === 'youtube' || (q.mediaGeneration && !q.imageUrl)) ? <div role="status" className="col sub" style={{ minHeight: 280, justifyContent: 'center', alignItems: 'center', padding: 24, textAlign: 'center' }}><span>Your explainer preview will appear here.</span><span className="xs">{mediaGenerationPending(q) ? 'Radar is creating the video or explanatory slides for this post.' : 'Generate an explainer from the post’s source and marketing context.'}</span></div> : <Visual style={q.style === 'custom' ? 'illustration' : q.style} brand={brand} headline={headline} seed={q.seed} ratio={plat(k).ratio} name={B.profile.business.name} radius={12} busy={on && (busy.image || packBusy && jobKind === 'image')} url={q.imageUrl} />}</div>
        </div>; })}
      </div>
      <div className={'col' + (pubOn ? ' pack-side' : '')} style={{ gap: 26, position: 'sticky', top: 24 }}>
        {custom ? <PostMedia key={`media:${pack.id}:${cur}`} pack={pack} k={cur} post={p} disabled={mediaOff} uploading={!!uploading[cur]} onBusy={b => { const k = cur; setUploading(x => ({ ...x, [k]: b })); }} />
          : <ExplainerMedia key={`explainer:${pack.id}:${cur}`} packId={pack.id} platform={cur} post={p} disabled={packBusy || locked || p.pub?.status === 'posted'} />}
        {pubOn ? <PublishBox key={cur} pack={pack} k={cur} post={p} nImg={postImageCount(p)} mediaBusy={packBusy || generating || !!uploading[cur]} onCopy={() => { copyText(p.text); app.act('social.copied', { packId: pack.id, platform: cur }, { optimistic: patchPost(cur, { copiedAt: Date.now() }) }).catch(() => {}); toast(`Copied. Paste it into ${plat(cur).l} to publish.`); }} onDownload={() => dlOne(cur)} />
        : <div className="col" style={{ gap: 10 }}>
          <Btn kind="primary" size="lg" className="btn-block" icon="copy" onClick={() => { copyText(p.text); app.act('social.copied', { packId: pack.id, platform: cur }, { optimistic: patchPost(cur, { copiedAt: Date.now() }) }).catch(() => {}); toast(`Copied. Paste it into ${plat(cur).l} to publish.`); }}>Copy text</Btn>
          {hasMedia && <Btn size="lg" className="btn-block" icon="download" onClick={() => dlOne(cur)}>{custom ? p.video ? 'Download video' : 'Download image' : 'Download visual'}</Btn>}
          <span className="xs sub" style={{ textAlign: 'center' }}>{p.copiedAt ? `Copied ${ago(p.copiedAt)} · not tracked as published` : 'Copying or downloading doesn’t publish anything.'}</span>
        </div>}
        {!custom && <div className="col" style={{ borderTop: '1px solid var(--line2)' }}>
          <p className="xs sub" style={{ paddingTop: 14 }}>Choose this platform or all editable versions to regenerate. Published and locked versions are kept. Image regeneration also keeps explainers.</p>
          {packBusy && <p className="small" role="status" style={{ paddingTop: 10 }}>Regenerating {jobKind === 'text' ? 'text' : 'images'} · {job?.progress?.platforms?.map((k: Platform) => plat(k).l).join(', ') || 'selected versions'} · {job?.progress?.done || 0}/{job?.progress?.total || plans[jobKind || 'text'].targets.length}</p>}
          {regenNotice && <p className="small" role="status" style={{ paddingTop: 10 }}>{regenNotice}</p>}
          <div className="row" style={{ padding: '14px 0', gap: 8, flexWrap: 'wrap', borderBottom: '1px solid var(--line2)' }}><span className="grow small" style={{ minWidth: 100 }}>Text{cur === 'x' && <span className="num" style={{ marginLeft: 8, color: len > 280 ? 'var(--bad)' : 'var(--mute)' }}>{len}/280</span>}</span><Btn size="sm" kind="ghost" disabled={B.role === 'Viewer' || packBusy || !!busy.text || !!busy.image || !plans.text.targets.includes(cur)} loading={!!loadingCurrent && !!(busy.text || packBusy && jobKind === 'text')} aria-label={`Regenerate text for ${plat(cur).l}`} onClick={() => regen('text', undefined, [cur])}>Regenerate {plat(cur).l}</Btn><Btn size="sm" kind="ghost" icon="refresh" loading={loadingAll && !!(busy.text || packBusy && jobKind === 'text')} disabled={B.role === 'Viewer' || packBusy || busy.text || busy.image || !plans.text.targets.length} aria-label="Regenerate text for all platforms" onClick={() => regen('text')}>Regenerate all</Btn></div>
          {!explainerTarget && <div className="row" style={{ padding: '14px 0', gap: 8, flexWrap: 'wrap', borderBottom: '1px solid var(--line2)' }}><span className="grow small" style={{ minWidth: 100 }}>Image · {(STYLES.find(s => s.k === p.style) || STYLES[1]).l}</span><Btn size="sm" kind="ghost" disabled={B.role === 'Viewer' || packBusy || !!busy.text || !!busy.image || !plans.image.targets.includes(cur)} loading={!!loadingCurrent && !!(busy.image || packBusy && jobKind === 'image')} aria-label={`Regenerate images for ${plat(cur).l}`} onClick={() => regen('image', undefined, [cur])}>Regenerate {plat(cur).l}</Btn><Btn size="sm" kind="ghost" icon="refresh" loading={loadingAll && !!(busy.image || packBusy && jobKind === 'image')} disabled={B.role === 'Viewer' || packBusy || busy.text || busy.image || !plans.image.targets.length} aria-label="Regenerate images for all platforms" onClick={() => regen('image')}>Regenerate all</Btn></div>}
          {!explainerTarget && <div className="col" style={{ padding: '14px 0', gap: 8 }}><div className="row"><span className="grow small">Next image style</span><select className="input" style={{ width: 170, height: 34, fontSize: 13 }} value={pendingStyle?.packId === pack.id ? pendingStyle.style : p.style} disabled={imageDisabled} aria-label="Image style" onChange={e => setPendingStyle({ packId: pack.id, style: e.target.value as ImageStyle })}>{STYLES.filter(s => s.k !== 'custom').map(s => <option key={s.k} value={s.k}>{s.l}</option>)}</select></div><p className="xs sub">Applies to the versions you choose when you click Regenerate or Generate images.</p></div>}
        </div>}
        {!custom && !explainerTarget && <div className="col" style={{ gap: 12 }}>
          <Field label="Describe your image" hint="Edit this suggested prompt, then choose this platform or all platforms. This platform uses its current post; all platforms use pack context. Generated scenes may differ from real subjects.">
            <textarea className="input" rows={5} maxLength={1000} value={direction} disabled={imageDisabled} placeholder="Describe the subject, scene and details you want" onChange={e => setDirections(x => ({ ...x, [cur]: e.target.value }))} />
          </Field>
          {p?.imagePrompt && <p className="xs sub">Current post context: {imageSummary}</p>}
          <div className="row" style={{ flexWrap: 'wrap', gap: 8 }}><Btn icon="image" disabled={B.role === 'Viewer' || packBusy || !!busy.text || !!busy.image || !plans.image.targets.includes(cur) || !direction.trim() || direction.trim().length > 1000 && direction.trim() !== suggestedDirection.trim()} loading={!!loadingCurrent && !!(busy.image || packBusy && jobKind === 'image')} aria-label={`Generate image for ${plat(cur).l}`} onClick={() => regen('image', direction, [cur])}>Generate image for {plat(cur).l}</Btn><Btn icon="image" loading={loadingAll && !!(busy.image || packBusy && jobKind === 'image')} disabled={B.role === 'Viewer' || packBusy || busy.text || busy.image || !plans.image.targets.length || !direction.trim() || direction.trim().length > 1000 && direction.trim() !== suggestedDirection.trim()} onClick={() => regen('image', direction)}>Generate images for all platforms</Btn></div>
          {imageErrors[cur] && <span className="xs" role="status" style={{ color: 'var(--bad)' }}>{imageErrors[cur]}</span>}
        </div>}
        {!custom && cur === 'reddit' && <p className="xs sub">Includes a disclosure line. Check each community’s self-promotion rules before posting.</p>}
      </div>
    </div>}
  </div>;
}
