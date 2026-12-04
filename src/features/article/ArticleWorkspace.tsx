'use client';
// Article workspace — port of ArticleWorkspace / GenStream / Block / SeoPanel (prototype/radar-article.jsx).
// Drafting streams from the `article.draft` job; every edit autosaves to the articles table.
// The article itself is not in the workspace: `useArticle` loads it when the screen opens and holds it (client/articles.ts).
import React, { Fragment, useEffect, useMemo, useRef, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useApp } from '@/client/app';
import { useArticle } from '@/client/articles';
import { bodyImagesLanded, draftLanded } from '@/client/articleSync';
import { Btn, Empty, EntryStatus, Field, Icon, ListEditor, Popover, Seg, Status, Tabs, downloadBlob } from '@/components/ui';
import { DL_ERROR, Visual, visualBlob } from '@/components/Visual';
import { PublishIntro } from '@/features/publishing/PublishIntro';
import { BlogConnect } from '@/features/publishing/BlogConnect';
import { FailedLine, KwMembership } from '@/features/calendar/ContentCalendar';
import { failedNow } from '@/features/shell/activity';
import { platLabel, tzShort } from '@/lib/constants';
import { PublishFailure } from '@/features/publishing/PublishFailure';
import { CheckNow, PrClosedBanner, PrOpenNotice, PrOpenStatus, prUrl, viewLabel } from '@/features/publishing/PullRequest';
import { addDays, fmtDW, fmtTime } from '@/lib/format';
import { parseBlocks } from './blocks';
import { REVIEW_LIST_URL, afterApprove, reviewList, reviewPos, safeBack } from './review';
import { ArticleLoadError, ArticleLoading } from './ArticleLoad';
import { articleSave, coverDirectionHint, type ArtPatch } from './autosave';
import { articleBodyImageAnchor, realCoverOf } from '@/lib/articleImages';
import { BodyImage, BodyImagesPanel } from './BodyImage';
import { RewriteBar, VideoEmbed, VideoPicker } from './RewriteBar';
import type { Article, Block as BlockT, CalendarEntry, ConnectionPublic, VideoRef, Workspace } from '@/lib/types';

/** The workspace keeps one editable field of an article, for the calendar's Undo of "Replace topic": its outline. */
const patchOutline = (id: string, outline: string[]) => (B: Workspace): Workspace => ({ ...B, articles: { ...B.articles, [id]: { ...(B.articles[id] || { generated: false, v: 0 }), outline } } });
const patchEntry = (id: string, patch: Partial<CalendarEntry>) => (B: Workspace): Workspace => ({ ...B, calendar: { ...B.calendar, entries: B.calendar.entries.map(x => (x.id === id ? { ...x, ...patch } : x)) } });

export function ArticleWorkspace() {
  const app = useApp(); const { route, go, toast } = app; const B = app.B!;
  const id = String(route.params || ''); const e = B.calendar.entries.find(x => x.id === id);
  const [tab, setTab] = useState<'brief' | 'seo' | 'image' | 'sources'>('brief'); const [imgBusy, setImgBusy] = useState(false);
  const [pubIntro, setPubIntro] = useState(false); const [conn, setConn] = useState<null | string | { type: string; id?: string | null }>(null); const [menu, setMenu] = useState(false); const menuRef = useRef<HTMLDivElement>(null); const proseRef = useRef<HTMLDivElement>(null);
  const [vids, setVids] = useState<VideoRef[] | null>(null); const [vidBusy, setVidBusy] = useState(false); const [starting, setStarting] = useState(false);
  const [bodyStarting, setBodyStarting] = useState(false);
  const [imageError, setImageError] = useState('');
  // "Use a picture from your site": the address being typed and what the server said about the last one tried.
  const [siteUrl, setSiteUrl] = useState(''); const [siteError, setSiteError] = useState('');
  const art = useArticle(e ? id : null); const A: Article | null = e ? art.article : null;
  // Review loop (RL-1, RL-2): where Back returns to (`?back=`, only the app's own calendar or dashboard), and this
  // article's place among those awaiting review. Order and status come from the calendar entries, never the article.
  const router = useRouter(); const sp = useSearchParams(); const backUrl = safeBack(sp?.get('back'));
  const reviewIds = useMemo(() => reviewList(B.calendar.entries), [B.calendar.entries]); const pos = reviewPos(reviewIds, id);
  const here = useRef({ id, on: true }); here.current.id = id;
  useEffect(() => { here.current.on = true; return () => { here.current.on = false; }; }, []);

  // Draft job (Draft now, Rewrite from brief, the D-1 cron): stream progress; keep the stream up until the workspace has the result.
  const job = app.jobFor('article.draft', id);
  const running = !!job && (job.status === 'queued' || job.status === 'running');
  const catching = draftLanded(job, A);
  useEffect(() => { if (catching) { art.reload(); app.refresh(); } }, [catching]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (running || job?.status === 'done' || job?.status === 'failed') setStarting(false); }, [job?.status]); // eslint-disable-line react-hooks/exhaustive-deps
  const prog = (job?.progress || {}) as { blocks?: BlockT[]; partial?: string };
  const streamBlocks = useMemo(() => [...(prog.blocks || []), ...parseBlocks(prog.partial || '')], [prog.blocks, prog.partial]);
  const genActive = running || catching || starting;
  const gen = genActive && (!!A?.generated || streamBlocks.length > 0) ? streamBlocks : null;
  const bodyJob = app.jobFor('article.bodyImages', id);
  const bodyRunning = !!bodyJob && ['queued', 'running'].includes(bodyJob.status);
  const bodyCatching = bodyImagesLanded(bodyJob, A);
  const bodyBusy = bodyStarting || bodyRunning || bodyCatching;
  useEffect(() => { if (bodyCatching) art.reload(); }, [bodyCatching]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (bodyJob) setBodyStarting(false); }, [bodyJob?.id, bodyJob?.status]);
  useEffect(() => { setBodyStarting(false); }, [id]);

  useEffect(() => { setVids(null); setImageError(''); setSiteUrl(''); setSiteError(''); }, [id]);
  useEffect(() => {
    if (tab !== 'image' || !A || vids) return;
    if (A.videoMeta?.length) { setVids(A.videoMeta.slice(0, 3)); return; }
    setVidBusy(true);
    // The suggestions (and their credit lines) are stored on the article: fetch it again so an embedded video can render.
    app.act<{ videos: VideoRef[] }>('article.videos', { entryId: id }, { silent: true }).then(r => { setVids(r.videos); art.reload(); }).catch(() => setVids([])).finally(() => setVidBusy(false));
  }, [tab, id, !A, A?.videoMeta?.length]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!e) return <div className="page"><Empty title="Article not found" body="It may have been removed when the calendar was regenerated."><Btn onClick={() => go('calendar')}>Back to calendar</Btn></Empty></div>;
  const back = () => { router.push(backUrl); window.scrollTo(0, 0); };
  if (!A) return art.status === 'error' ? <ArticleLoadError title={e.title} error={art.error} onRetry={art.reload} onBack={back} /> : <ArticleLoading title={e.title} onBack={back} />;

  /** Optimistic local merge + autosave (debounced for text, immediate otherwise). A failed immediate save reverts to the server's copy. */
  const setA = (p: ArtPatch, later = true) => {
    const cur = { ...A, ...p, img: { ...A.img, ...(p.img || {}) } };
    art.patch(a => ({ ...a, ...p, img: { ...a.img, ...(p.img || {}) } }));
    const opt = p.brief ? patchOutline(id, cur.brief.outline) : undefined;
    // Only what this edit changed is sent; an image edit sends only its own field (see articleSave).
    const { key, patch } = articleSave(id, cur, p);
    if (later) app.actLater(key, 'article.save', { entryId: id, patch }, { optimistic: opt, done: art.saved });
    else app.act('article.save', { entryId: id, patch }, { optimistic: opt }).then(art.saved, art.reload);
  };
  const st = e.status; const brand = B.profile.brand; const blog = B.blog; const conns = blog.conns;
  const defConn = conns.find(c => c.id === blog.defaultId) || conns[0] || null;
  const destConn = conns.find(c => c.id === e.dest) || defConn;
  const draftNow = async () => { setStarting(true); try { await app.flushLater(); await app.act('article.draft', { entryId: id }, { optimistic: ['approved', 'proposed'].includes(st) ? patchEntry(id, { status: 'drafting' }) : undefined }); } catch { setStarting(false); } };
  const openReview = (rid: string) => go('article', { id: rid, back: backUrl });
  /** After an approval in the review loop: the next article waiting, or back to the review list after the last one.
   *  Pending saves need no flush here: they are queued app-wide and `useArticle` sends them before it loads the next article. */
  const advance = (next: string | null) => {
    if (!here.current.on || here.current.id !== id) return; // the reviewer has already gone somewhere else
    if (next) { openReview(next); return; }
    router.push(REVIEW_LIST_URL); window.scrollTo(0, 0);
    toast('That was the last one. No articles are waiting for review.', { tone: 'ok' });
  };
  /** What follows this approval, decided when it is asked for: only an article in review is part of the loop. */
  const loopNext = () => (st === 'review' ? { next: afterApprove(reviewIds, id) } : null);
  const approve = () => { if (!conns.length) { setPubIntro(true); return; } schedule(); };
  const schedule = (c?: ConnectionPublic | null) => {
    const to = c || destConn; const loop = loopNext();
    app.act('article.approve', { entryId: id }, { optimistic: patchEntry(id, { status: 'scheduled' }) }).then(() => { toast(`Scheduled to ${platLabel(to?.type)} for ${fmtDW(e.date)} at ${fmtTime(blog.time)} ${tzShort(blog.tz)}`, { tone: 'ok' }); if (loop) advance(loop.next); }).catch(() => {});
  };
  const publishNow = (retry = false) => { setMenu(false); app.act(retry ? 'publish.retry' : 'publish.now', { entryId: id }, { optimistic: patchEntry(id, { status: 'publishing' }) }).catch(() => {}); };
  const heroUrl = A.img.url && A.img.urlKey === `${A.img.style}:${A.img.seed}` ? A.img.url : null;
  // The cover on screen is a real picture from the business's own site (found by Radar, or chosen here by a person).
  const real = heroUrl ? realCoverOf(A.img) : null;
  // Where the picture came from. Only an https address becomes a link; anything else is shown as text.
  const realSource = real ? real.page || real.src : '';
  // The cover on screen is the brand template because a model style could not be generated (the server sets and clears the mark).
  // A real picture is never a placeholder, so the two notices never show together.
  const placeholder = heroUrl && !real ? A.img.placeholder || null : null;
  const removedSrc = new Set(A.sources.map((s, i) => (s.removed ? i : -1)).filter(i => i >= 0));
  const flagged = (bi: number) => A.claims.filter(c => c.block === bi && removedSrc.has(c.source)).map(c => c.text);
  const statusLine = st === 'scheduled' ? <Status tone={blog.paused ? 'warn' : 'ok'}>{blog.paused ? 'Paused · ' : 'Publishes '}{fmtDW(e.date)} · {fmtTime(blog.time)} {tzShort(blog.tz)}</Status> : st === 'publishing' ? <Status tone="signal" pulse>Publishing…</Status> : st === 'pr_open' ? <PrOpenStatus e={e} /> : <EntryStatus s={st} />;
  const rewrite = async (m: string, selection: string, before: string, after: string) => (await app.act<{ text: string }>('article.rewrite', { entryId: id, mode: m, selection, before, after })).text;
  const embedded = (A.videoMeta || []).filter(v => A.videos.includes(v.id));
  const bodyImages = A.bodyImages || [];
  // An open site pull request is locked like a published post (D7); a closed one is editable like a failed publish.
  const mediaLocked = ['scheduled', 'publishing', 'pr_open', 'published'].includes(st);
  const canEdit = !mediaLocked && !genActive && !bodyBusy && B.role !== 'Viewer';
  const generateCover = async (custom = false) => {
    setImgBusy(true); setImageError('');
    try { await app.flushLater(); await app.act('article.regenerateImage', { entryId: id, ...(custom ? { prompt: A.img.prompt.trim() } : {}) }); art.reload(); toast('Cover image generated'); }
    catch (error: any) { setImageError(error?.code === 'image_unavailable' ? error.message : 'Radar couldn’t generate this image. Your previous cover is kept. Try again.'); }
    finally { setImgBusy(false); }
  };
  /** A page or picture address on the business's own site becomes the cover. The server decides what is allowed and
   *  says why not; its message is shown under the field (`silent`: not as a toast as well). Not a React hook. */
  const useSitePicture = async () => {
    const url = siteUrl.trim(); if (!url || !canEdit || imgBusy) return;
    setImgBusy(true); setSiteError(''); setImageError('');
    // The fetch can take a while: what it says belongs under this article's field, not the next one's in the review loop.
    const still = () => here.current.on && here.current.id === id;
    try { await app.flushLater(); await app.act('article.useSitePicture', { entryId: id, url }, { silent: true }); art.reload(); if (still()) setSiteUrl(''); toast('Cover set to the picture from your site'); }
    catch (error: any) { if (still()) setSiteError(error?.message || 'Radar couldn’t use that picture. Your cover is unchanged. Try again.'); }
    finally { setImgBusy(false); }
  };
  // RL-5: this article's newest draft run failed (live job, or the workspace's record of it after a reload).
  const draftFail = !mediaLocked && !genActive ? failedNow(job, B.failed?.drafts?.[id]) : null;
  const bodyError = bodyJob?.status === 'failed' && (!A.bodyImagesGeneratedAt || new Date(bodyJob.createdAt).getTime() > new Date(A.bodyImagesGeneratedAt).getTime());
  const generateBodyImages = async () => {
    setBodyStarting(true);
    try { await app.flushLater(); await app.act('article.regenerateBodyImages', { entryId: id }); }
    catch { setBodyStarting(false); /* app.act displays the failure */ }
  };

  return <div className="art-wrap" style={{ margin: '-44px clamp(-56px,-4vw,-20px) 0' }}>
    <div className="row art-bar" style={{ position: 'sticky', top: 0, zIndex: 20, padding: '12px clamp(16px,3vw,32px)', background: 'color-mix(in oklch,var(--paper) 88%,transparent)', backdropFilter: 'blur(14px)', borderBottom: '1px solid var(--line)', gap: 14, flexWrap: 'wrap' }}>
      <Btn kind="ghost" size="sm" icon="back" onClick={back}>{backUrl.startsWith('/dashboard') ? 'Dashboard' : 'Calendar'}</Btn>
      <span className="grow row" style={{ gap: 14, minWidth: 'min(220px,40vw)' }}><span className="trunc hide-sm" style={{ fontWeight: 500, minWidth: 0 }}>{e.title}</span><span style={st === 'pr_open' ? { flex: '0 1 auto', minWidth: 0, display: 'inline-flex' } : { flex: 'none' }}>{statusLine}</span></span>
      {conns.length > 1 && !['published', 'publishing', 'pr_open'].includes(st) && <select className="input hide-sm" aria-label="Publish to" style={{ width: 'auto', height: 34, fontSize: 13, paddingLeft: 12 }} value={e.dest || blog.defaultId || ''} onChange={ev => { const v = ev.target.value; app.act('article.dest', { entryId: id, dest: v }, { optimistic: patchEntry(id, { dest: v }) }).catch(() => {}); }}>{conns.map(c => <option key={c.id} value={c.id}>To {platLabel(c.type)}{c.id === blog.defaultId ? ' (default)' : ''}</option>)}</select>}
      {pos && <nav className="art-pager" aria-label="Articles awaiting review">
        <Btn kind="ghost" size="sm" icon="chevL" disabled={!pos.prev} onClick={() => pos.prev && openReview(pos.prev)} aria-label="Previous article awaiting review" />
        <span className="art-pager-n num">{pos.index + 1} of {pos.total}<span className="sr"> awaiting review</span></span>
        <Btn kind="ghost" size="sm" icon="chevR" disabled={!pos.next} onClick={() => pos.next && openReview(pos.next)} aria-label="Next article awaiting review" />
      </nav>}
      {A.generated && !gen && ['review', 'draft', 'approved'].includes(st) && <Btn kind="primary" icon="check" disabled={bodyBusy} onClick={approve}>{pos && pos.total > 1 ? 'Approve and next' : 'Approve article'}</Btn>}
      {st === 'scheduled' && <div style={{ position: 'relative' }} ref={menuRef}><Btn kind="secondary" iconR="chevD" onClick={() => setMenu(!menu)}>Queued</Btn><Popover anchor={menuRef} open={menu} onClose={() => setMenu(false)} align="right"><button className="pop-i" onClick={() => publishNow()}><Icon n="send" s={16} />Publish now</button><button className="pop-i" onClick={() => { setMenu(false); app.act('article.unschedule', { entryId: id }, { optimistic: patchEntry(id, { status: 'review' }) }).catch(() => {}); toast('Unscheduled. The draft is kept.'); }}><Icon n="undo" s={16} />Unschedule</button></Popover></div>}
      {st === 'published' && <Btn kind="secondary" iconR="ext" onClick={() => window.open((e.publishReview ? prUrl(e) : e.publishedUrl) || `https://${B.profile.domain}`, '_blank', 'noopener')}>{viewLabel(e)}</Btn>}
      {st === 'pr_open' && B.role !== 'Viewer' && <CheckNow key={id} entryId={id} e={e} />}
      {st === 'pr_open' && prUrl(e) && <Btn kind="secondary" iconR="ext" onClick={() => window.open(prUrl(e)!, '_blank', 'noopener')}>View pull request</Btn>}
    </div>
    {draftFail && <FailedLine flush label="Draft failed" what={`drafting “${e.title}”`} onRetry={B.role !== 'Viewer' ? draftNow : undefined}>Radar couldn’t draft “{e.title}”.{A.generated ? ' The draft you have is kept.' : ''}</FailedLine>}
    {st === 'failed' && <PublishFailure entryId={id} onRetry={B.role !== 'Viewer' ? () => publishNow(true) : undefined} />}
    {st === 'pr_open' && <PrOpenNotice e={e} />}
    {st === 'pr_closed' && <PrClosedBanner key={id} entryId={id} e={e} onPublishAgain={B.role !== 'Viewer' ? () => publishNow(true) : undefined} />}
    <div className="art-grid" style={{ display: 'grid', gridTemplateColumns: 'minmax(0,1fr) 360px', minHeight: 'calc(100vh - 62px)' }}>
      <style>{`@media(max-width:1100px){.art-grid{grid-template-columns:minmax(0,1fr)!important}.art-side{border-left:0!important;border-top:1px solid var(--line)}}@media(max-width:900px){.art-wrap{margin-top:-28px!important}.art-bar{top:61px!important;gap:10px!important}}@media(max-width:640px){.art-wrap{margin-left:-16px!important;margin-right:-16px!important}.art-h1{font-size:30px!important}.art-side{padding:20px 20px 60px!important}}`}</style>
      <div className="art-main" style={{ padding: '48px clamp(20px,5vw,72px) 120px' }}>
        <article style={{ maxWidth: 700, margin: '0 auto' }}>
          {!A.generated && !gen ? <div className="col enter" style={{ gap: 22, paddingTop: 24 }}>
            <span className="eyebrow">{e.mode === 'refresh' ? 'Refresh · ' + e.url : e.type} · {fmtDW(e.date)}</span>
            <h1 className="h-display art-h1" style={{ fontSize: 40 }}>{e.title}</h1>
            <p className="sub" style={{ fontSize: 17, maxWidth: 560 }}>{st === 'drafting' || genActive ? 'Radar is drafting this now. It’ll appear here in a moment.' : `Radar drafts this on ${fmtDW(addDays(e.date, -1))} — about ${A.brief.words.toLocaleString()} words in your brand voice, with sources and an image. Adjust the brief anytime before then.`}</p>
            <div className="row">{st === 'drafting' || genActive ? <Status tone="signal" pulse>Drafting…</Status> : <><Btn kind="secondary" size="lg" onClick={() => setTab('brief')}>Edit brief</Btn><Btn kind="ghost" size="lg" icon="doc" onClick={draftNow}>Draft now</Btn></>}</div>
          </div>
            : <div className="prose" ref={proseRef}>
              <div style={{ marginBottom: 28 }}><Visual style={A.img.style} brand={brand} headline={e.title} seed={A.img.seed} name={B.profile.business.name} busy={imgBusy || !!gen} url={heroUrl} /></div>
              <h1 className="h-display art-h1" style={{ fontSize: 40, marginBottom: 20 }} contentEditable={canEdit} suppressContentEditableWarning onBlur={ev => { const t = ev.currentTarget.innerText.replace(/\s+/g, ' ').trim(); if (t && t !== e.title) app.act('calendar.update', { entryId: id, title: t }, { optimistic: patchEntry(id, { title: t }) }).catch(() => {}); }}>{e.title}</h1>
              {gen ? <GenStream blocks={gen} /> : A.body.map((b, i) => {
                const vidAt = A.body.findIndex((x, j) => j > 0 && x[0] === 'h2'); const vs = i === vidAt - 1 ? embedded : [];
                return <Fragment key={id + i}><Block b={b} edit={canEdit} flags={flagged(i)} onChange={v => { const body = A.body.map((x, j) => (j === i ? [x[0], v] as BlockT : x)); if (JSON.stringify(body[i]) !== JSON.stringify(A.body[i])) setA({ body }, false); }} />{bodyImages.filter(image => articleBodyImageAnchor(A.body, image) === i).map(image => <BodyImage key={image.id} image={image} />)}{vs.map(v => <VideoEmbed key={v.id} v={v} edit={canEdit} onRemove={() => setA({ videos: A.videos.filter(x => x !== v.id) }, false)} />)}</Fragment>;
              })}
              <RewriteBar root={proseRef} enabled={canEdit && A.generated} onRewrite={rewrite} />
            </div>}
        </article>
      </div>
      <aside className="art-side" style={{ borderLeft: '1px solid var(--line)', padding: '24px 24px 60px', background: 'var(--surface)' }}>
        <Tabs value={tab} onChange={setTab} items={[{ v: 'brief', l: 'Brief' }, { v: 'seo', l: 'SEO' }, { v: 'image', l: 'Media' }, { v: 'sources', l: 'Sources' }]} style={{ marginBottom: 22, gap: 20 }} />
        {tab === 'brief' && <div className="col" style={{ gap: 20 }}>
          <Field label="Primary keyword" hint={<KwMembership app={app} kw={e.kw} />}><input className="input" value={e.kw} readOnly /></Field>
          <Field label="Angle"><textarea className="input" rows={3} value={A.brief.angle} onChange={ev => setA({ brief: { ...A.brief, angle: ev.target.value } })} /></Field>
          <Field label="Outline" hint={A.generated ? 'Changing the outline won’t rewrite your draft.' : null}><ListEditor items={A.brief.outline} onChange={v => setA({ brief: { ...A.brief, outline: v } })} placeholder="Add section" /></Field>
          <Field label="Length"><Seg value={A.brief.words} onChange={v => setA({ brief: { ...A.brief, words: v } }, false)} options={[{ v: 900 as const, l: 'Short' }, { v: 1400 as const, l: 'Standard' }, { v: 2200 as const, l: 'Long' }]} /></Field>
          {A.generated && <><Btn icon="refresh" loading={genActive} disabled={bodyBusy || mediaLocked} onClick={draftNow}>Rewrite from brief</Btn><span className="xs sub">Or select any text in the draft to rewrite just that part.</span></>}
        </div>}
        {tab === 'seo' && <SeoPanel A={A} set={(k, v) => setA({ seo: { ...A.seo, [k]: v } })} domain={B.profile.domain} />}
        {tab === 'image' && <div className="col" style={{ gap: 18 }}>
          <h3 style={{ fontSize: 15, fontWeight: 600, margin: 0 }}>Cover image</h3>
          <Visual style={A.img.style} brand={brand} headline={e.title} seed={A.img.seed} name={B.profile.business.name} radius={10} busy={imgBusy} url={heroUrl} />
          {real && <div className="col" style={{ gap: 8, minWidth: 0 }}>
            {/* As with the placeholder notice below, the button sits outside the live region. */}
            <div role="status" className="col" style={{ gap: 6, minWidth: 0 }}>
              <Status tone="ok">Picture from your site</Status>
              <span className="xs" style={{ overflowWrap: 'anywhere' }}>{real.by === 'radar' ? `Radar found this picture${real.subject ? ' of ' + real.subject : ''} on your site and used it as the cover.` : 'This cover is a picture from your site.'} Source: {realSource.startsWith('https://') ? <a href={realSource} target="_blank" rel="noopener noreferrer">{realSource.replace(/^https?:\/\/(www\.)?/, '')}</a> : realSource}.{mediaLocked ? '' : B.role === 'Viewer' ? ' An owner or editor can change it.' : ' If it isn’t yours to publish, use a generated cover instead.'}</span>
            </div>
            {!mediaLocked && B.role !== 'Viewer' && <Btn size="sm" icon="wand" loading={imgBusy} disabled={!canEdit || imgBusy} onClick={() => generateCover()}>Use a generated cover instead</Btn>}
          </div>}
          {placeholder && <div className="col" style={{ gap: 8, minWidth: 0 }}>
            {/* The button sits outside the live region, so its loading state is not read out as a change to the notice. */}
            <div role="status" className="col" style={{ gap: 6, minWidth: 0 }}>
              <Status tone="warn">Placeholder</Status>
              <span className="xs">This cover is a placeholder. {placeholder.reason === 'unavailable' ? 'Image generation is unavailable right now, so Radar used a title card.' : 'Radar couldn’t generate the image, so it used a title card.'}{mediaLocked ? '' : B.role === 'Viewer' ? ' An owner or editor can regenerate it.' : ' Regenerate to try again.'}</span>
            </div>
            {!mediaLocked && B.role !== 'Viewer' && <Btn size="sm" icon="refresh" loading={imgBusy} disabled={!canEdit || imgBusy} onClick={() => generateCover()}>Regenerate</Btn>}
          </div>}
          <Field label="Style" hint={real ? 'Used for body images, and for the cover if you switch to a generated one.' : null}><select className="input" value={A.img.style} disabled={!canEdit || imgBusy} onChange={async ev => { const style = ev.target.value; setImgBusy(true); setImageError(''); try { await app.flushLater(); await app.act('article.save', { entryId: id, patch: { img: { style } } }); /* A real picture is not rendered again for a new style: the server moves urlKey with it, and so does this copy, so the picture stays on screen until the reload lands. */ art.patch(a => ({ ...a, img: { ...a.img, style: style as Article['img']['style'], ...(realCoverOf(a.img) && a.img.urlKey === `${a.img.style}:${a.img.seed}` ? { urlKey: `${style}:${a.img.seed}` } : {}) } })); art.reload(); } catch (error: any) { setImageError(error?.message || 'Radar couldn’t generate this image. Try again.'); } finally { setImgBusy(false); } }}>{[['branded', 'Branded graphic'], ['illustration', 'Illustration'], ['photography', 'Photography'], ['infographic', 'Infographic']].map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></Field>
          <Field label="Describe your image" hint={coverDirectionHint(A.generated, !!real)}><textarea className="input" rows={3} maxLength={1000} value={A.img.prompt} disabled={!canEdit || imgBusy} onChange={ev => setA({ img: { prompt: ev.target.value } })} /></Field>
          <Field label="Alt text" hint="Describes the image for screen readers and search."><input className="input" value={A.img.alt} disabled={!canEdit || imgBusy} onChange={ev => setA({ img: { alt: ev.target.value } })} /></Field>
          {/* While the cover is a real picture, "Use a generated cover instead" (in the notice above) is the one way back to generation. */}
          <div className="row" style={{ flexWrap: 'wrap', gap: 8 }}>{!real && <><Btn icon="image" loading={imgBusy} disabled={!canEdit || !A.img.prompt.trim() || A.img.prompt.trim().length > 1000} onClick={() => generateCover(true)}>Generate from prompt</Btn><Btn kind="ghost" icon="refresh" disabled={!canEdit || imgBusy} onClick={() => generateCover()}>Regenerate</Btn></>}<Btn kind="ghost" icon="download" onClick={async () => { const b = await visualBlob(heroUrl, { style: A.img.style, brand, headline: e.title, seed: A.img.seed, name: B.profile.business.name }, 1200, 628, app.bid); if (b) downloadBlob(b, (A.seo.slug || 'image') + '.png'); else toast(DL_ERROR, { tone: 'bad' }); }}>Download</Btn></div>
          {imageError && <span className="xs" role="status" style={{ color: 'var(--bad)' }}>{imageError}</span>}
          <Field label="Use a picture from your site" hint={`Paste the address of a page or a picture on ${B.profile.domain}. Radar crops it to fit and keeps a copy. Only use pictures you have the right to publish.`}>
            <input className="input" type="url" inputMode="url" maxLength={2000} placeholder={`https://${B.profile.domain}/…`} value={siteUrl} disabled={!canEdit || imgBusy}
              onChange={ev => { setSiteUrl(ev.target.value); setSiteError(''); }} onKeyDown={ev => { if (ev.key === 'Enter') { ev.preventDefault(); useSitePicture(); } }} />
          </Field>
          <div className="row" style={{ flexWrap: 'wrap', gap: 8 }}><Btn icon="globe" loading={imgBusy && !!siteUrl.trim()} disabled={!canEdit || imgBusy || !siteUrl.trim()} onClick={useSitePicture}>Use this picture</Btn></div>
          {siteError && <span className="xs" role="status" style={{ color: 'var(--bad)' }}>{siteError}</span>}
          <span className="xs sub">Uses {B.profile.business.name}’s colors <i style={{ display: 'inline-block', width: 9, height: 9, borderRadius: 2, background: brand.primary, verticalAlign: -1 }} /> <i style={{ display: 'inline-block', width: 9, height: 9, borderRadius: 2, background: brand.secondary, verticalAlign: -1 }} /> from your Business Profile.</span>
          {A.generated && <BodyImagesPanel images={bodyImages} busy={bodyBusy} disabled={imgBusy || genActive || mediaLocked || B.role === 'Viewer'} completed={Number(bodyJob?.progress?.completed || 0)} total={Number(bodyJob?.progress?.total || 0)} error={!!bodyError} issue={!bodyImages.length && !bodyError ? A.bodyImagesIssue?.reason ?? null : null} onGenerate={generateBodyImages} />}
          <VideoPicker vids={vids || []} loading={vidBusy} on={A.videos} onToggle={(v, has) => { setA({ videos: has ? A.videos.filter(x => x !== v.id) : [...A.videos, v.id] }, false); toast(has ? 'Video removed' : 'Video embedded after the first section'); }} />
        </div>}
        {tab === 'sources' && <div className="col">{A.sources.map((s, i) => <div key={i} className="row" style={{ padding: '14px 0', borderTop: i ? '1px solid var(--line2)' : 0, gap: 10, alignItems: 'flex-start' }}>
          <div className="col grow" style={{ gap: 3, minWidth: 0, opacity: s.removed ? .45 : 1 }}><span className="small" style={{ fontWeight: 500, textDecoration: s.removed ? 'line-through' : 'none' }}>{s.title}</span><span className="mono sub trunc">{s.url.replace(/^https?:\/\/(www\.)?/, '')}</span><span className="xs sub">Used for: {s.use}</span></div>
          {canEdit && <Btn kind="ghost" size="sm" icon={s.removed ? 'undo' : 'x'} aria-label={s.removed ? 'Restore source' : 'Remove source'} title={s.removed ? 'Restore source' : 'Remove source'} onClick={() => { art.patch(a => ({ ...a, sources: a.sources.map((x, j) => (j === i ? { ...x, removed: !s.removed } : x)) })); app.act('article.source', { entryId: id, index: i, removed: !s.removed }).then(art.saved, art.reload); }} />}
        </div>)}<p className="xs sub" style={{ marginTop: 14 }}>Radar cites sources inline and never invents statistics. Remove any source and its claims are flagged in the draft.</p></div>}
      </aside>
    </div>
    <PublishIntro existing={conns.map(c => c.type)} open={pubIntro} onClose={() => setPubIntro(false)} onPick={t => { setPubIntro(false); setConn(t); }} onSkip={() => { setPubIntro(false); const loop = loopNext(); app.act('article.approve', { entryId: id, withoutPublishing: true }, { optimistic: patchEntry(id, { status: 'approved' }) }).then(() => { toast('Approved. Copy the article whenever you’re ready.'); if (loop) advance(loop.next); }).catch(() => {}); }} />
    <BlogConnect type={conn} onClose={() => setConn(null)} onSaved={c => { setConn(null); if (st === 'failed') publishNow(true); else schedule(c); }} />
  </div>;
}

/** Streaming text with a signal caret. Reveals new text smoothly between progress updates. */
function GenStream({ blocks }: { blocks: BlockT[] }) {
  const flat = blocks.map(b => (Array.isArray(b[1]) ? b[1].join(' • ') : b[1]));
  const total = flat.reduce((s, t) => s + t.length, 0);
  const [shown, setShown] = useState(0);
  useEffect(() => {
    let raf = 0; const tick = () => { setShown(s => { if (s >= total) return s; return Math.min(total, s + Math.max(2, Math.ceil((total - s) / 18))); }); raf = requestAnimationFrame(tick); };
    raf = requestAnimationFrame(tick); return () => cancelAnimationFrame(raf);
  }, [total]);
  let left = shown; const out: React.ReactNode[] = [];
  for (let i = 0; i < blocks.length; i++) {
    if (left <= 0 && i > 0) break;
    const full = flat[i]; const t = full.slice(0, Math.max(0, left)); left -= full.length;
    const last = left <= 0 || i === blocks.length - 1; const cls = last ? 'caret' : '';
    out.push(blocks[i][0] === 'h2' ? <h2 key={i} className={cls}>{t}</h2> : blocks[i][0] === 'h3' ? <h3 key={i} className={cls}>{t}</h3> : <p key={i} className={cls}>{t}</p>);
    if (last) break;
  }
  if (!blocks.length) out.push(<p key="c" className="caret" />);
  return <>{out}</>;
}

/** Inline flags for claims whose source was removed (subtle signal-wash; DIVERGENCES #6). */
function withFlags(text: string, flags: string[]): React.ReactNode {
  const fs = flags.filter(f => f && text.includes(f)); if (!fs.length) return text;
  const parts: React.ReactNode[] = []; let rest = text; let k = 0;
  while (rest) {
    let at = -1; let hit = '';
    for (const f of fs) { const i = rest.indexOf(f); if (i >= 0 && (at < 0 || i < at)) { at = i; hit = f; } }
    if (at < 0) { parts.push(rest); break; }
    if (at > 0) parts.push(rest.slice(0, at));
    parts.push(<mark key={k++} title="Its source was removed" style={{ background: 'var(--signal-wash)', boxShadow: 'inset 0 -1.5px 0 var(--signal)', color: 'inherit', borderRadius: 3, padding: '0 1px' }}>{hit}</mark>);
    rest = rest.slice(at + hit.length);
  }
  return parts;
}

function Block({ b, edit, onChange, flags }: { b: BlockT; edit: boolean; onChange: (v: any) => void; flags: string[] }) {
  const [t, c] = b; const sig = JSON.stringify(c).length + ':' + flags.length + ':' + (Array.isArray(c) ? c.join('|') : c).slice(0, 40);
  const p = { contentEditable: edit, suppressContentEditableWarning: true, onBlur: (e: React.FocusEvent<HTMLElement>) => onChange(t === 'ul' ? Array.from(e.currentTarget.querySelectorAll('li')).map(l => (l as HTMLElement).innerText) : e.currentTarget.innerText), style: { borderRadius: 4, transition: 'background .2s' } };
  if (t === 'h2') return <h2 key={sig} {...p}>{c as string}</h2>; if (t === 'h3') return <h3 key={sig} {...p}>{c as string}</h3>;
  if (t === 'ul') return <ul key={sig} {...p}>{(c as string[]).map((x, i) => <li key={i}>{withFlags(x, flags)}</li>)}</ul>;
  return <p key={sig} {...p}>{withFlags(c as string, flags)}</p>;
}

function SeoPanel({ A, set, domain }: { A: Article; set: (k: 'title' | 'meta' | 'slug', v: string) => void; domain: string }) {
  const s = A.seo;
  const Count = ({ n, max }: { n: number; max: number }) => <span className="xs num" style={{ color: n > max ? 'var(--bad)' : 'var(--mute)' }}>{n}/{max}</span>;
  return <div className="col" style={{ gap: 20 }}>
    <div className="col" style={{ gap: 2, padding: '14px 16px', borderRadius: 12, background: 'var(--paper)', boxShadow: 'inset 0 0 0 1px var(--line)' }}><span className="xs sub trunc">{domain} › blog › {s.slug}</span><span style={{ color: 'var(--serp)', fontSize: 17, lineHeight: 1.3 }}>{s.title || 'Untitled'}</span><span className="small sub" style={{ display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>{s.meta || 'Add a meta description.'}</span><span className="xs sub" style={{ marginTop: 6 }}>Search result preview</span></div>
    <Field label="SEO title" mark={<Count n={s.title.length} max={60} />}><input className="input" value={s.title} onChange={e => set('title', e.target.value)} /></Field>
    <Field label="Meta description" mark={<Count n={s.meta.length} max={155} />}><textarea className="input" rows={3} value={s.meta} onChange={e => set('meta', e.target.value)} /></Field>
    <Field label="URL slug"><input className="input mono" style={{ fontSize: 13 }} value={s.slug} onChange={e => set('slug', e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, '-'))} /></Field>
  </div>;
}
