'use client';
import { DayHeading } from './DayHeading';
import { BrandIcon } from '@/components/brand';
import { isGscReconnectNeeded } from '@/lib/gsc';
import React, { useEffect, useState } from 'react';
import { routeToUrl, useApp, type AppCtx } from '@/client/app';
import { Btn, EntryStatus, Icon, Metric, Section, Skel, Spark, Status } from '@/components/ui';
import { PackThumb } from '@/features/social/PackThumb';
import { WeekStrip } from '@/features/social/channels/WeekStrip';
import { socialIssues } from '@/features/social/channels/logic';
import { openSocial, useNowMs } from '@/features/social/channels/useSocial';
import { socialItems } from '@/lib/socialPublish';
import { fmtD, fmtDW, fmtN } from '@/lib/format';
import { FirstWeek } from './FirstWeek';
import type { Workspace } from '@/lib/types';

interface Suggestion { id: string; prio: string; title: string; why: string; impact: string; page: string; kind: string; state: string }
interface Issue { id: string; tone: 'bad' | 'warn' | 'signal'; label: string; head: string; body: string; btn: React.ReactNode; btnSmall: React.ReactNode }
interface Summary { cur: { clicks: number; impr: number; ctr: number; pos: number }; prev: { clicks: number; impr: number; ctr: number; pos: number } | null; series: { d: string; clicks: number }[] }

export function Dashboard() {
  const app = useApp(); const { B, go } = app;
  const top = useTopSuggestion(app); const now = useNowMs();
  if (!B) return null;
  // A Viewer can't retry or dismiss a failed first run, so they only see it while something is still working.
  if (B.firstRun && (B.role !== 'Viewer' || B.firstRun.items.some(i => i.status === 'queued' || i.status === 'running'))) return <FirstWeek />;
  const pubOn = !!B.social.publishing;
  const cal = B.calendar.entries; const packs = B.social.packs;
  const first = (app.user.name || '').split(' ')[0];
  if (!cal.length && !packs.length) return <DashEmpty first={first} />;
  const review = cal.filter(e => e.status === 'review');
  const upcoming = cal.filter(e => e.date >= B.today && ['approved', 'scheduled', 'draft', 'proposed'].includes(e.status)).slice(0, 5);
  const issues = dashIssues(app, B, top, now);
  let head: React.ReactNode, act: React.ReactNode;
  if (review.length) { head = `${review.length} article${review.length > 1 ? 's are' : ' is'} ready for your review.`; act = <Btn kind="primary" size="lg" iconR="arrow" onClick={() => go('article', { id: review[0].id, back: '/dashboard' })}>Review “{review[0].title.length > 34 ? review[0].title.slice(0, 32) + '…' : review[0].title}”</Btn>; }
  else if (issues.some(i => i.tone !== 'signal')) { const i0 = issues.find(i => i.tone !== 'signal')!; head = i0.head; act = i0.btn; }
  else if (!cal.length) { head = 'Plan the next 30 days of articles.'; act = <Btn kind="primary" size="lg" icon="calendar" onClick={() => go('calendar')}>Generate your content calendar</Btn>; }
  else {
    const pr = cal.filter(e => e.status === 'proposed').length; const sg = issues.find(i => i.tone === 'signal');
    if (!pr && sg) { head = sg.head; act = sg.btn; } else head = pr ? `${pr} proposed ${pr === 1 ? 'topic is' : 'topics are'} waiting for approval.` : 'You’re set for the week.';
    act = act || (pr ? <Btn kind="primary" size="lg" iconR="arrow" onClick={() => go('calendar')}>Review topics</Btn> : <Btn kind="secondary" size="lg" icon="social" onClick={() => go('social', { generate: true })}>Create social posts</Btn>);
  }
  const reviewQueue = <Section title="Awaiting review" style={{ minWidth: 0 }}>
    {review.length ? <div>{review.map(e =>
      <button key={e.id} className="list-row tap dash-jump" type="button" onClick={() => go('article', { id: e.id, back: '/dashboard' })}>
        <span className="dash-glyph"><Icon n="doc" s={17} /></span>
        <span className="col grow"><span className="dash-topic">{e.title}</span><span className="xs sub">Publishes {fmtDW(e.date)}</span></span>
        <Icon n="chevR" s={16} style={{ color: 'var(--mute)' }} />
      </button>
    )}</div> : <p className="sub small" style={{ padding: '12px 0' }}>No drafts waiting. Generated articles appear here before they publish.</p>}
  </Section>;
  return <div className="page dash-home">
    <DayHeading first={first} today={B.today} />
    <div className="dash-priority enter">
      <div>
        <span className="dash-caption">Up next</span>
        <h2>{head}</h2>
      </div>
      {act}
    </div>
    <PerfSummary />
    {issues.length > 0 && <Section title="Needs attention"><div>{issues.map(i => <div key={i.id} className="list-row" style={{ flexWrap: 'wrap' }}><Status tone={i.tone} pulse={i.tone === 'bad'}>{i.label}</Status><span className="grow small sub" style={{ minWidth: 200 }}>{i.body}</span>{i.btnSmall}</div>)}</div></Section>}
    {pubOn ? <>
      <Section title="This week" action={<Btn kind="link" size="sm" iconR="chevR" onClick={() => go('calendar')}>Calendar</Btn>}>
        <WeekStrip />
        {socialItems(B, now).some(i => i.status === 'scheduled') && <p className="xs sub" style={{ marginTop: 10 }}>Drag a scheduled post to another day to reschedule it.</p>}
      </Section>
      {reviewQueue}
    </> : <div className="dash-queues">
      <Section title="Upcoming articles" style={{ minWidth: 0 }} action={<Btn kind="link" size="sm" iconR="chevR" onClick={() => go('calendar')}>Calendar</Btn>}>
        {upcoming.length ? <div>{upcoming.map(e => <button key={e.id} className="list-row tap dash-jump" type="button" onClick={() => go('calendar', { open: e.id })}>
          <time className="dash-glyph dash-day" dateTime={e.date}>{fmtD(e.date, { month: 'short' })}<b>{fmtD(e.date, { day: 'numeric' })}</b></time>
          <span className="grow dash-topic">{e.title}</span><EntryStatus s={e.status} /></button>)}</div> : <p className="sub small" style={{ padding: '12px 0' }}>Nothing scheduled. <a href="#" onClick={e => { e.preventDefault(); go('calendar'); }}>Open the calendar</a></p>}
      </Section>
      {reviewQueue}
    </div>}
    <Section title="Recent social packs" action={<Btn kind="link" size="sm" iconR="chevR" onClick={() => go('social')}>All packs</Btn>}>
      {packs.length ? <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill,minmax(220px,1fr))', gap: 16 }}>{packs.slice(0, 4).map(p => <PackThumb key={p.id} p={p} brand={B.profile.brand} href={routeToUrl('social', { pack: p.id })} onOpen={() => go('social', { pack: p.id })} />)}</div>
        : <div className="row dash-no-packs"><p className="sub small">No packs yet. Turn an idea or article into posts for every platform.</p><Btn icon="social" onClick={() => go('social', { generate: true })}>Create social posts</Btn></div>}
    </Section>
  </div>;
}

/** Top open High suggestion (Performance → What to improve), loaded only when the workspace says there are some. */
function useTopSuggestion(app: AppCtx): { top: Suggestion | null; highs: Suggestion[] } | null {
  const n = app.B?.counts.highSuggestions || 0; const rev = app.B?.rev; const bid = app.bid;
  const [s, setS] = useState<{ top: Suggestion | null; highs: Suggestion[] } | null>(null);
  useEffect(() => {
    if (!n || !bid) { setS(null); return; }
    let live = true;
    app.act<Suggestion[]>('suggestions.list', {}, { silent: true })
      .then(list => { if (!live) return; const highs = (list || []).filter(x => x.state === 'open' && x.prio === 'High'); setS({ top: highs[0] || null, highs }); })
      .catch(() => { if (live) setS(null); });
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [n, bid, rev]);
  return s;
}

const NUM_WORD = ['No', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten'];
const numWord = (n: number) => NUM_WORD[n] || String(n);
/** "Refresh “Scope creep: a field guide”" → "Scope creep"; otherwise the page path. */
function subjectOf(s: Suggestion) { const m = s.title.match(/“([^”]+)”/); return m ? m[1].split(/[:—–]/)[0].trim() : s.page; }
/** "Est. +80–140 clicks / month" → "80–140" (null when the impact isn't a click estimate). */
function clicksOf(impact: string) { const m = impact.match(/\+?\s*([\d,]+(?:\s*[–-]\s*[\d,]+)?)\s*clicks/i); return m ? m[1].replace(/\s*-\s*/, '–') : null; }

/** The "{n} high-priority suggestions" issue, phrased like the prototype from the user's real top suggestion. */
function suggestionIssue(app: AppCtx, n: number, sg: { top: Suggestion | null; highs: Suggestion[] } | null): Issue | null {
  if (!n || !sg || !sg.top) return null;
  const t = sg.top; const go = app.go;
  const same = sg.highs.filter(h => h.kind === t.kind).length || 1;
  const pages = same === 1 ? 'One page' : numWord(same) + ' pages';
  const head = t.kind === 'refresh' ? `${pages} ${same === 1 ? 'is' : 'are'} close to page one.`
    : t.kind === 'meta' ? `${pages} could earn more clicks from the same rankings.`
    : `${numWord(n)} high-priority ${n === 1 ? 'improvement is' : 'improvements are'} ready.`;
  const verb = t.kind === 'refresh' ? 'Refreshing' : t.kind === 'meta' ? 'Rewriting the title on' : t.kind === 'links' ? 'Adding links to' : 'Improving';
  const c = clicksOf(t.impact || '');
  const subj = t.kind === 'refresh' ? `“${subjectOf(t)}”` : t.page;
  const body = c ? `${verb} ${subj} could add ${c} clicks a month.` : `${t.title}.`;
  return { id: 'sug', tone: 'signal', label: `${n} high-priority suggestion${n === 1 ? '' : 's'}`, head, body, btn: <Btn kind="primary" size="lg" iconR="arrow" onClick={() => go('performance')}>See suggestions</Btn>, btnSmall: <Btn size="sm" onClick={() => go('performance')}>Review</Btn> };
}

export function dashIssues(app: AppCtx, B: Workspace, sg: { top: Suggestion | null; highs: Suggestion[] } | null, now: number): Issue[] {
  const { go, act } = app; const out: Issue[] = [];
  const resumeGsc = () => act('gsc.resume', {}, { optimistic: b => ({ ...b, gsc: { ...b.gsc, status: 'syncing', error: null } }) }).catch(() => {});
  if (B.gsc.status === 'error' && !isGscReconnectNeeded(B.gsc)) out.push({ id: 'gsc', tone: 'bad', label: 'Search Console sync paused', head: 'Search Console stopped syncing.', body: 'Google returned a temporary error.' + (B.gsc.lastSyncedThrough ? ` Data up to ${fmtD(B.gsc.lastSyncedThrough)} is safe.` : ''), btn: <Btn kind="primary" size="lg" icon="refresh" onClick={resumeGsc}>Resume sync</Btn>, btnSmall: <Btn size="sm" icon="refresh" onClick={resumeGsc}>Resume</Btn> });
  const failed = B.calendar.entries.find(e => e.status === 'failed');
  if (failed) {
    out.push({ id: 'pub', tone: 'bad', label: 'Publishing failed', head: 'Radar is unable to publish this post.', body: `“${failed.title}” Your article is saved.`, btn: <Btn kind="primary" size="lg" onClick={() => go('article', failed.id)}>View article</Btn>, btnSmall: <Btn size="sm" onClick={() => go('article', failed.id)}>View article</Btn> });
  }
  // GitHub sites: a site pull request closed without merging (nothing went live), after a hard failure so that stays the headline.
  const closed = B.calendar.entries.find(e => e.status === 'pr_closed');
  if (closed) {
    const open = () => go('article', closed.id);
    out.push({ id: 'pr-closed', tone: 'bad', label: 'Pull request closed', head: 'A pull request was closed without merging.', body: `“${closed.title}” was not published. Reopen the pull request or publish again.`, btn: <Btn kind="primary" size="lg" onClick={open}>View article</Btn>, btnSmall: <Btn size="sm" onClick={open}>View article</Btn> });
  }
  // Social channels (publishing on): a post that didn't go out, and accounts that need reconnecting.
  if (B.social.publishing) for (const x of socialIssues(B, now)) {
    const fn = x.open ? () => openSocial(go, x.open!) : () => go('settings', { social: true });
    out.push({ id: x.id, tone: x.tone, label: x.label, head: x.head, body: x.body, btn: <Btn kind="primary" size="lg" onClick={fn}>{x.open ? 'Fix and retry' : 'Reconnect'}</Btn>, btnSmall: <Btn size="sm" onClick={fn}>{x.open ? 'Fix' : 'Reconnect'}</Btn> });
  }
  const resumePub = () => act('blog.pause', { paused: false }, { optimistic: b => ({ ...b, blog: { ...b.blog, paused: false } }) }).catch(() => {});
  if (B.blog.paused) out.push({ id: 'pause', tone: 'warn', label: 'Publishing paused', head: 'Publishing is paused.', body: 'Scheduled articles will wait until you resume.', btn: <Btn kind="primary" size="lg" icon="play" onClick={resumePub}>Resume publishing</Btn>, btnSmall: <Btn size="sm" icon="play" onClick={resumePub}>Resume</Btn> });
  // Pull requests waiting to be merged on GitHub: signal tone, so review work and proposed topics keep the headline. It comes
  // before the suggestions issue because merging is what makes these posts go live.
  const waiting = B.calendar.entries.filter(e => e.status === 'pr_open');
  if (waiting.length) {
    const n = waiting.length; const open = () => go('article', waiting[0].id);
    const say = n === 1 ? '1 article is waiting for you to merge the pull request on GitHub.' : `${n} articles are waiting for you to merge the pull requests on GitHub.`;
    out.push({ id: 'pr-open', tone: 'signal', label: 'Waiting for merge', head: say, body: say, btn: <Btn kind="primary" size="lg" iconR="arrow" onClick={open}>View article</Btn>, btnSmall: <Btn size="sm" onClick={open}>View article</Btn> });
  }
  const s = suggestionIssue(app, B.counts.highSuggestions, sg);
  if (s) out.push(s);
  return out;
}

export function PerfSummary() {
  const app = useApp(); const { B, go } = app;
  const g = B!.gsc;
  const connected = g.status === 'connected' || g.status === 'error';
  const [sum, setSum] = useState<Summary | null | undefined>(undefined); // undefined = loading
  useEffect(() => {
    if (!connected) return;
    let live = true;
    app.act<Summary | null>('gsc.summary', { days: 28 }, { silent: true }).then(r => { if (live) setSum(r ?? null); }).catch(() => { if (live) setSum(null); });
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [connected, app.bid, g.lastSyncedThrough]);
  if (g.status === 'none' || g.status === 'skipped') return <div className="card row" style={{ padding: '18px 22px', gap: 16, flexWrap: 'wrap' }}><span className="col" style={{ flex: '1 1 260px', minWidth: 0 }}><span className="h3">See how you perform in search</span><span className="small sub">Connect Search Console so topics and suggestions use your real data.</span></span><button className="btn btn-secondary" onClick={() => go('settings', { gsc: true })}><BrandIcon k="gsc" s={16} /><span>Connect Search Console</span></button></div>;
  if (g.status === 'syncing') return <div className="card col" style={{ padding: '18px 22px', gap: 12 }}><div className="row"><Status tone="signal" pulse>Syncing Search Console</Status><span className="grow" /><span className="mono sub num">{Math.round(g.progress || 0)}%</span></div><div style={{ height: 2, background: 'var(--line2)', borderRadius: 2, overflow: 'hidden' }}><div style={{ height: '100%', width: (g.progress || 0) + '%', background: 'var(--ink)', transition: 'width .6s var(--ease)' }} /></div><span className="xs sub">Importing 16 months of queries and pages. Keep working — Radar will update recommendations when it’s done.</span></div>;
  const loading = sum === undefined;
  const c = sum?.cur.clicks, pc = sum?.prev?.clicks;
  const d = sum && pc ? Math.round(((c! - pc) / pc) * 100) : null;
  const v = (x: React.ReactNode) => (loading ? <Skel w={64} h={26} style={{ marginTop: 4 }} /> : sum ? x : '—');
  return <a href={routeToUrl('performance')} className="card tap dash-report" onClick={e => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault(); go('performance');
  }}>
    <div className="row" style={{ marginBottom: 14 }}><span className="label grow">Search · last 28 days</span></div>
    <div className="row" style={{ gap: '28px 44px', flexWrap: 'wrap', alignItems: 'flex-end' }}>
      <Metric l="Clicks" v={v(fmtN(c))} d={d} /><Metric l="Impressions" v={v(fmtN(sum?.cur.impr))} /><Metric l="Avg. position" v={v(sum && sum.cur.impr ? sum.cur.pos.toFixed(1) : '—')} />
      <span className="grow" style={{ minWidth: 160 }}>{sum && <Spark data={sum.series.map(x => x.clicks)} w={260} h={40} fill="oklch(0.66 0.19 42 / .08)" color="var(--signal)" />}</span>
    </div>
  </a>;
}

function DashEmpty({ first }: { first: string }) {
  const { go, B } = useApp();
  if (!B) return null;
  const business = B.profile.business.name || B.profile.domain;
  const open = B.counts.briefOpen;
  const connect = B.gsc.status === 'none' || B.gsc.status === 'skipped';
  return <div className="page dash-home">
    <DayHeading first={first} today={B.today} />
    <p className="dash-guide">How would you like to get the word out about {business}?</p>
    <div className="dash-options enter">
      <button className="dash-option" type="button" onClick={() => go('calendar', { setup: true })}>
        <CalendarArt today={B.today} />
        <span className="dash-choice">Plan your content <Icon n="arrow" s={18} /></span>
        <span className="dash-hint">Get 30 days of article ideas based on what people search for.</span>
      </button>
      <button className="dash-option" type="button" onClick={() => go('social', { generate: true })}>
        <SocialArt />
        <span className="dash-choice">Create social posts <Icon n="arrow" s={18} /></span>
        <span className="dash-hint">Turn an idea or article into posts for LinkedIn, X and more, in your own voice.</span>
      </button>
    </div>
    <Section title="Explore your workspace">
      <div className="dash-links">
        <button type="button" onClick={() => go('brief')}>
          <span className="dash-glyph"><Icon n="brief" s={19} /></span>
          <span className="grow">Daily Brief<span className="dash-hint">{open ? `${open} conversation${open === 1 ? '' : 's'} to review` : 'Find conversations about the problems you solve.'}</span></span>
          <Icon n="chevR" s={16} />
        </button>
        <button type="button" onClick={() => go('profile')}>
          <span className="dash-glyph"><Icon n="profile" s={19} /></span>
          <span className="grow">Business Profile<span className="dash-hint">Review the audience, keywords and voice Radar uses for {business}.</span></span>
          <Icon n="chevR" s={16} />
        </button>
        {connect && <button type="button" onClick={() => go('settings', { gsc: true })}>
          <span className="dash-glyph"><BrandIcon k="google" s={18} /></span>
          <span className="grow">Connect Search Console<span className="dash-hint">See which searches bring people to your website.</span></span>
          <Icon n="chevR" s={16} />
        </button>}
      </div>
    </Section>
    {!connect && <PerfSummary />}
  </div>;
}

/** A decorative desk calendar for the workspace month. Dates are independent of scheduled posts. */
function CalendarArt({ today }: { today: string }) {
  const start = new Date(today.slice(0, 7) + '-01T12:00');
  const day = Number(today.slice(8, 10));
  const offset = (start.getDay() + 6) % 7;
  const days = new Date(start.getFullYear(), start.getMonth() + 1, 0).getDate();
  return <span aria-hidden="true" className="dash-art dash-plan">
    <span className="dash-calendar">
      <span className="dash-bind">{Array.from({ length: 8 }, (_, i) => <i key={i} />)}</span>
      <span className="dash-month">{fmtD(today, { month: 'long' })}</span>
      <span className="dash-days">
        {'MTWTFSS'.split('').map((d, i) => <b key={i}>{d}</b>)}
        {Array.from({ length: offset + days }, (_, i) => {
          const d = i - offset + 1;
          return <span key={i} className={d === day ? 'is-today' : ''}>{d > 0 && d}</span>;
        })}
      </span>
    </span>
    <span className="dash-draft"><Icon n="doc" s={21} /><i /><i /><i /><i /></span>
  </span>;
}

function SocialArt() {
  return <span aria-hidden="true" className="dash-art dash-social">
    {['x', 'facebook', 'linkedin'].map(k => <span key={k} className={'dash-post dash-' + k}>
      <BrandIcon k={k} s={20} />
      <i /><i />
      <span className="dash-photo" />
      <span className="dash-react">
        <svg width="13" height="12" viewBox="0 0 24 24"><path fill="#f67947" d="M12 22 3 13C-4 6 5-3 12 5 19-3 28 6 21 13Z" /></svg>
        <Icon n="send" s={12} />
      </span>
    </span>)}
  </span>;
}
