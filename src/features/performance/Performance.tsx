'use client';
// Performance (Search + AI Visibility) — port of prototype/radar-performance.jsx.
// Data: gsc.search / suggestions.list / visibility.list read actions; writes go through server actions and jobs.
import { BrandIcon } from '@/components/brand';
import { isGscReconnectNeeded } from '@/lib/gsc';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useApp } from '@/client/app';
import { Btn, Icon, PageHead, Section, Seg, Sheet, Skel, Status } from '@/components/ui';
import { GscConnect } from '@/features/gsc/GscConnect';
import { CopyPrompt } from '@/components/CopyPrompt';
import { AI_ENGINES } from '@/lib/constants';
import { fmtD, fmtDW, fmtN } from '@/lib/format';
import { buildSuggestionPrompt, type SuggestionPromptSelection } from '@/lib/suggestionPrompt';
import type { AiPrompt, AiResult, Workspace } from '@/lib/types';
import { answerSentence, byAssistant, countOf, headlineOf, headlineText, ownCite, questionVerdict, resultOf, shareOf, sourcesOf, totalsOf, type ResultKind } from './visibilityView';

type MK = 'clicks' | 'impr' | 'ctr' | 'pos';
interface Pt { d: string; clicks: number; impr: number; ctr: number; pos: number }
interface Tot { clicks: number; impr: number; ctr: number; pos: number }
interface QRow { q: string; clicks: number; impr: number; ctr: number; pos: number }
interface PRow { path: string; url: string; title: string; clicks: number; impr: number; ctr: number; pos: number }
interface SearchData { cur: Tot; prev: Tot | null; series: Pt[]; queries: QRow[]; pages: PRow[]; kw: Record<string, QRow | null>; property: string }
interface Diff { title: [string, string] | null; meta: [string, string] | null; blocks: ['add' | 'edit', string, string][] }
interface Sugg { id: string; prio: 'High' | 'Medium' | 'Low'; title: string; why: string; impact: string; page: string; url?: string; kind: string; state: 'open' | 'calendar' | 'dismissed'; diff: Diff }
interface Vis { prompts: AiPrompt[]; results: AiResult[]; lastCollected: string | null }

const METRICS: { k: MK; l: string; f: (v: number) => string }[] = [{ k: 'clicks', l: 'Clicks', f: v => fmtN(Math.round(v)) }, { k: 'impr', l: 'Impressions', f: v => fmtN(Math.round(v)) }, { k: 'ctr', l: 'CTR', f: v => (v * 100).toFixed(1) + '%' }, { k: 'pos', l: 'Avg. position', f: v => v.toFixed(1) }];

function LineChart({ data, k, fmt, height = 240 }: { data: Pt[]; k: MK; fmt: (v: number) => string; height?: number }) {
  const wrap = useRef<HTMLDivElement>(null); const [w, setW] = useState(800); const [hov, setHov] = useState<number | null>(null);
  useEffect(() => { const ro = new ResizeObserver(([e]) => setW(e.contentRect.width)); ro.observe(wrap.current!); return () => ro.disconnect(); }, []);
  const vals = data.map(d => d[k]); const inv = k === 'pos'; let mn = Math.min(...vals), mx = Math.max(...vals); const pad = (mx - mn) * .15 || 1; mn -= pad; mx += pad;
  const H = height, L = 0, R = w, T = 12, Bm = H - 26; const n1 = Math.max(1, data.length - 1);
  const x = (i: number) => L + i / n1 * (R - L); const y = (v: number) => inv ? T + (v - mn) / (mx - mn) * (Bm - T) : Bm - (v - mn) / (mx - mn) * (Bm - T);
  const d = data.map((p, i) => (i ? 'L' : 'M') + x(i).toFixed(1) + ' ' + y(p[k]).toFixed(1)).join(' ');
  const [drawn, setDrawn] = useState(false); useEffect(() => { setDrawn(false); const t = setTimeout(() => setDrawn(true), 30); return () => clearTimeout(t); }, [k, data.length]);
  const ticks = [...new Set([0, Math.floor(data.length / 2), data.length - 1])];
  return <div ref={wrap} style={{ position: 'relative', width: '100%', minWidth: 0, overflow: 'hidden' }} onMouseLeave={() => setHov(null)} onMouseMove={e => { const r = wrap.current!.getBoundingClientRect(); const i = Math.round((e.clientX - r.left) / r.width * (data.length - 1)); setHov(Math.max(0, Math.min(data.length - 1, i))); }}>
    <svg width={w} height={H} style={{ display: 'block', overflow: 'visible' }}>
      {[0, .5, 1].map(t => <line key={t} x1={0} x2={w} y1={T + t * (Bm - T)} y2={T + t * (Bm - T)} stroke="var(--line2)" />)}
      <path d={d + ` L${x(data.length - 1)} ${Bm} L0 ${Bm}Z`} fill="oklch(0.66 0.19 42 / .07)" style={{ opacity: drawn ? 1 : 0, transition: 'opacity .8s .4s' }} />
      <path d={d} fill="none" stroke="var(--signal)" strokeWidth="1.8" strokeLinejoin="round" pathLength="1" strokeDasharray="1" strokeDashoffset={drawn ? 0 : 1} style={{ transition: 'stroke-dashoffset 1.2s var(--ease)' }} />
      {ticks.map(i => <text key={i} x={x(i)} y={H - 6} fontSize="11" fill="var(--mute)" textAnchor={i === 0 ? 'start' : i === data.length - 1 ? 'end' : 'middle'} fontFamily="var(--mono)">{fmtD(data[i].d)}</text>)}
      {hov != null && <g><line x1={x(hov)} x2={x(hov)} y1={T} y2={Bm} stroke="var(--ink)" strokeWidth="1" opacity=".25" /><circle cx={x(hov)} cy={y(data[hov][k])} r="4.5" fill="var(--surface)" stroke="var(--signal)" strokeWidth="2" /></g>}
    </svg>
    {hov != null && <div style={{ position: 'absolute', left: Math.min(Math.max(x(hov) - 60, 0), w - 130), top: -6, background: 'var(--night)', color: '#fff', borderRadius: 8, padding: '5px 10px', fontSize: 12, pointerEvents: 'none', whiteSpace: 'nowrap' }}><span style={{ opacity: .7 }}>{fmtD(data[hov].d)}</span> · <span className="num">{fmt(data[hov][k])}</span></div>}
  </div>;
}

type Report = 'search' | 'ai';
const REPORTS: Report[] = ['search', 'ai'];
const REPORT: Record<Report, { l: string; d: string }> = {
  search: { l: 'Search', d: 'Clicks, rankings and the pages to improve on Google.' },
  ai: { l: 'AI Visibility', d: `Whether ${AI_ENGINES.slice(0, -1).join(', ')} and ${AI_ENGINES[AI_ENGINES.length - 1]} recommend you.` },
};
/** What scrolls the page: the nearest ancestor that scrolls, else the window (the workspace shell scrolls the document). */
function scrollerOf(el: HTMLElement | null): HTMLElement | Window {
  for (let p = el?.parentElement; p && p !== document.body && p !== document.documentElement; p = p.parentElement) {
    const o = getComputedStyle(p).overflowY;
    if ((o === 'auto' || o === 'scroll' || o === 'overlay') && p.scrollHeight > p.clientHeight) return p;
  }
  return window;
}

export function Performance() {
  const app = useApp();
  // The address says which report is in view (emails link to /performance?tab=ai), so the report is read from it: a
  // link, a reload and the sidebar's Performance item all land on the report the address names.
  const tab: Report = app.route.params?.tab === 'ai' ? 'ai' : 'search';
  const page = useRef<HTMLDivElement>(null); const tabs = useRef<Record<Report, HTMLButtonElement | null>>({ search: null, ai: null });
  if (!app.B) return null;
  const domain = app.B.profile.domain; const business = app.B.profile.business.name || domain;
  // The report in view is part of the address (emails link to /performance?tab=ai). Only the query changes, so the
  // History API is enough: no request to the server and no scrolling.
  const select = (v: Report) => { if (v !== tab) app.go('performance', v === 'ai' ? { tab: 'ai' } : undefined, { replace: true, scroll: false }); };
  const onKey = (e: React.KeyboardEvent) => {
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    const i = REPORTS.indexOf(tab); const n = REPORTS.length;
    const to = e.key === 'ArrowRight' ? REPORTS[(i + 1) % n] : e.key === 'ArrowLeft' ? REPORTS[(i + n - 1) % n] : e.key === 'Home' ? REPORTS[0] : e.key === 'End' ? REPORTS[n - 1] : null;
    if (!to) return;
    e.preventDefault(); select(to); tabs.current[to]?.focus();
  };
  // The row at the end of a report: show the other one from its top. The button that was pressed leaves with its
  // report, so focus goes to the tab that is now selected.
  const next = (v: Report) => {
    select(v);
    tabs.current[v]?.focus({ preventScroll: true });
    scrollerOf(page.current).scrollTo({ top: 0, behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  };
  const other: Report = tab === 'search' ? 'ai' : 'search';
  return <div className="page" ref={page}>
    <PageHead title="Performance" sub={`See how people find ${domain} on Google and in AI answers.`} />
    <div className="perf-switch" role="tablist" aria-label="Performance reports" onKeyDown={onKey}>
      {REPORTS.map(v => {
        const on = tab === v; const id = 'perf-tab-' + v;
        return <button key={v} ref={el => { tabs.current[v] = el; }} type="button" role="tab" id={id} className="perf-switch-tab" data-report={v} aria-selected={on} aria-controls="perf-panel" aria-labelledby={id + '-l'} aria-describedby={id + '-d'} tabIndex={on ? 0 : -1} onClick={() => select(v)}>
          <span className="perf-switch-marks" aria-hidden="true">{v === 'search' ? <BrandIcon k="gsc" s={20} /> : AI_ENGINES.map(en => <BrandIcon key={en} k={en} s={18} />)}</span>
          <span className="perf-switch-title" id={id + '-l'}>{REPORT[v].l}</span>
          <span className="perf-switch-desc" id={id + '-d'}>{REPORT[v].d}</span>
          {on ? <span className="perf-switch-state" data-state="on"><i className="dot" />Showing now</span> : <span className="perf-switch-state" data-state="go">View {REPORT[v].l}<Icon n="arrow" s={14} w={1.9} /></span>}
        </button>;
      })}
    </div>
    <div key={tab} id="perf-panel" role="tabpanel" aria-labelledby={'perf-tab-' + tab} className="enter">
      {tab === 'search' ? <SearchTab /> : <AiTab />}
      <button type="button" className="perf-next" data-next={other} onClick={() => next(other)}>
        <span className="perf-next-text">{tab === 'search' ? `Next: see whether AI assistants recommend ${business}.` : `Next: see how people find ${domain} on Google.`}</span>{' '}
        <span className="perf-next-go">View {REPORT[other].l}<Icon n="arrow" s={15} w={1.9} /></span>
      </button>
    </div>
  </div>;
}

const SyncSkel = () => <><Skel h={240} style={{ borderRadius: 14 }} /><Skel h={18} w="60%" /><Skel h={18} w="40%" /></>;

function SearchTab() {
  const app = useApp(); const B = app.B!; const { toast } = app; const g = B.gsc;
  const [range, setRange] = useState<7 | 28 | 90>(28); const [m, setM] = useState<MK>('clicks'); const [diff, setDiff] = useState<Sugg | null>(null); const [tbl, setTbl] = useState<'keywords' | 'queries' | 'pages'>('keywords'); const [done, setDone] = useState<Record<string, string>>({});
  const [data, setData] = useState<SearchData | null | undefined>(undefined);
  const [suggs, setSuggs] = useState<Sugg[] | null>(null);
  const [resuming, setResuming] = useState(false);
  const live = g.status === 'connected' || g.status === 'error';
  const sjob = app.jobFor('suggestions.generate', B.id);
  useEffect(() => {
    if (!live) return; let off = false;
    app.act<SearchData | null>('gsc.search', { days: range }, { silent: true }).then(d => { if (!off) setData(d); }).catch(() => { if (!off) setData(null); });
    return () => { off = true; };
  }, [live, range, g.lastSyncedThrough, g.property]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!live) return; let off = false;
    app.act<Sugg[]>('suggestions.list', {}, { silent: true }).then(s => { if (!off) setSuggs(s || []); }).catch(() => { if (!off) setSuggs([]); });
    return () => { off = true; };
  }, [live, g.lastSyncedThrough, B.counts.highSuggestions, sjob?.status]); // eslint-disable-line react-hooks/exhaustive-deps

  if (g.status === 'none' || g.status === 'skipped') return <section className="search-intro insight-panel">
    <div className="search-intro-copy">
      <h2>Find your next search opportunity</h2>
      <p className="sub">Connect {B.profile.domain} to see the searches that lead to your site. Radar uses that data to suggest pages worth updating.</p>
      <GscConnect bid={B.id} domain={B.profile.domain} compact onConnected={() => toast('Connected. Syncing in the background.', { tone: 'ok' })} />
      <span className="row xs sub"><Icon n="lock" s={14} /> Read-only access to search data</span>
    </div>
    <div className="search-art" aria-hidden="true">
      <div className="search-plot">
        <div className="row small"><BrandIcon k="gsc" s={20} />Search Console</div>
        <svg viewBox="0 0 252 106" fill="none">
          <defs><linearGradient id="search-fade" x2="0" y2="1"><stop stopColor="var(--signal)" stopOpacity=".27" /><stop offset="1" stopColor="var(--signal)" stopOpacity="0" /></linearGradient></defs>
          <path stroke="var(--line)" strokeDasharray="3 4" d="M0 18H252M0 52H252M0 86H252"/>
          <path d="M0 80 19 77 35 82 51 65 68 70 80 53 97 60 112 49 130 62 148 36 162 45 180 25 197 40 212 26 228 30 252 9V106H0Z" fill="url(#search-fade)"/>
          <path d="M0 80 19 77 35 82 51 65 68 70 80 53 97 60 112 49 130 62 148 36 162 45 180 25 197 40 212 26 228 30 252 9" stroke="var(--signal)" strokeWidth="2.5" strokeLinejoin="round"/>
          <circle cx="180" cy="25" r="11" fill="var(--signal)" opacity=".2"/><circle cx="180" cy="25" r="5" fill="var(--signal)" stroke="var(--surface)" strokeWidth="2"/>
        </svg>
      </div>
      <div className="search-float row"><Icon n="search" s={16}/><span className="trunc">{B.profile.domain}</span></div>
    </div>
  </section>;
  if (g.status === 'syncing') {
    const j = app.jobFor('gsc.backfill', B.id); const pct = Math.max(g.progress || 0, j && (j.status === 'running' || j.status === 'queued') ? (j.progress?.pct || 0) : 0);
    return <div className="col" style={{ gap: 18 }}><Status tone="signal" pulse>Syncing Search Console · {Math.round(pct)}%</Status><p className="sub small">Importing 16 months of data. This page fills in automatically.</p><SyncSkel /></div>;
  }
  const resume = async () => { setResuming(true); try { await app.act('gsc.resume', {}); } catch { /* toasted */ } finally { setResuming(false); } };
  const errRow = g.status === 'error' && !isGscReconnectNeeded(g) && <div className="row" style={{ gap: 14, marginBottom: 22, flexWrap: 'wrap' }}><Status tone="bad">Sync paused</Status><span className="small sub grow">Showing data through {fmtD(g.lastSyncedThrough)}. Google returned a temporary error.</span><Btn size="sm" icon="refresh" loading={resuming} onClick={resume}>Resume</Btn></div>;
  if (data === undefined) return <div>{errRow}<div className="col" style={{ gap: 18 }}><SyncSkel /></div></div>;
  if (data === null) return <div>{errRow}{g.status !== 'error' && <p className="sub">Search Console has no data for this property yet.</p>}</div>;
  const agg = data.cur; const pagg = data.prev;
  const mf = METRICS.find(x => x.k === m)!;
  const handled = (s: Sugg) => done[s.id] || (s.state === 'calendar' ? 'In calendar' : s.state === 'dismissed' ? 'Dismissed' : null);
  return <div>
    {errRow}
    <div className="row" style={{ marginBottom: 20, flexWrap: 'wrap', gap: 14 }}><Seg value={range} onChange={setRange} options={[{ v: 7, l: '7 days' }, { v: 28, l: '28 days' }, { v: 90, l: '90 days' }]} /><span className="grow" /><span className="xs sub">Measured · <span className="mono">{g.property}</span></span></div>
    <div className="perf-metrics">
      {METRICS.map(x => {
        const on = m === x.k; const dv = pagg && (x.k === 'pos' ? pagg.pos - agg.pos : pagg[x.k] ? (agg[x.k] - pagg[x.k]) / pagg[x.k] * 100 : null);
        return <button key={x.k} onClick={() => setM(x.k)} aria-pressed={on} className="col insight-panel">
          <span className="xs" style={{ color: on ? 'var(--ink)' : 'var(--mute)', fontWeight: on ? 500 : 400 }}>{x.l}</span>
          <span className="row" style={{ gap: 8, alignItems: 'baseline' }}><span className="num" style={{ fontSize: 24, fontWeight: 600, letterSpacing: '-0.03em', color: on ? 'var(--ink)' : 'var(--ink2)' }}>{x.f(agg[x.k])}</span>{dv != null && <span className="xs num" style={{ color: dv >= 0 ? 'var(--ok)' : 'var(--bad)' }}>{dv >= 0 ? '+' : ''}{x.k === 'pos' ? dv.toFixed(1) : Math.round(dv) + '%'}</span>}</span>
        </button>;
      })}
    </div>
    {data.series.length > 0 && <LineChart data={data.series} k={m} fmt={mf.f} />}
    {suggs === null ? <Section title="What to improve" sub="Ranked by expected impact"><div className="col" style={{ gap: 12 }}><Skel h={18} w="60%" /><Skel h={18} w="40%" /></div></Section>
      : suggs.length > 0 && <Section title="What to improve" sub="Ranked by expected impact">
        <div>{suggs.map((s, i) => { const h = handled(s); return <div key={s.id} className="row perf-sg" style={{ padding: '18px 0', borderTop: i ? '1px solid var(--line2)' : 0, gap: 18, alignItems: 'flex-start', flexWrap: 'wrap', opacity: h ? .5 : 1 }}>
          <span style={{ width: 84, flex: 'none', paddingTop: 2 }}><Status tone={s.prio === 'High' ? 'signal' : s.prio === 'Medium' ? 'ink' : 'mute'}>{s.prio}</Status></span>
          <span className="col grow" style={{ gap: 4, minWidth: 240 }}><span style={{ fontWeight: 500 }}>{s.title}</span><span className="small sub" style={{ maxWidth: 620 }}>{s.why}</span><span className="xs" style={{ color: 'var(--ink2)', marginTop: 2 }}>{s.impact}</span></span>
          {h && <Status tone="ok">{h}</Status>}<Btn size="sm" onClick={() => setDiff(s)}>Review changes</Btn>
        </div>; })}</div>
      </Section>}
    <Section title={<Seg value={tbl} onChange={setTbl} options={[{ v: 'keywords', l: 'Your keywords' }, { v: 'queries', l: 'Queries' }, { v: 'pages', l: 'Pages' }]} />} action={tbl === 'keywords' && <Btn kind="link" className="small" iconR="chevR" onClick={() => app.go('profile')}>Edit keywords</Btn>}>
      {tbl === 'keywords' ? <TargetKw B={B} kw={data.kw} /> : <div style={{ overflowX: 'auto' }}><table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 14, minWidth: 520 }}>
        <thead><tr className="xs sub" style={{ textAlign: 'left' }}><th style={{ fontWeight: 400, padding: '8px 0' }}>{tbl === 'queries' ? 'Query' : 'Page'}</th>{['Clicks', 'Impressions', tbl === 'queries' ? 'CTR' : null, 'Position'].filter(Boolean).map(h => <th key={h} style={{ fontWeight: 400, textAlign: 'right', padding: '8px 0 8px 16px' }}>{h}</th>)}</tr></thead>
        <tbody>{(tbl === 'queries' ? data.queries : data.pages).map((r: any, i) => <tr key={i} style={{ borderTop: '1px solid var(--line2)' }}><td style={{ padding: '12px 0' }}>{tbl === 'queries' ? r.q : <span className="col"><span>{r.title}</span><span className="mono sub">{r.path}</span></span>}</td><td className="num" style={{ textAlign: 'right', paddingLeft: 16 }}>{fmtN(r.clicks)}</td><td className="num sub" style={{ textAlign: 'right', paddingLeft: 16 }}>{fmtN(r.impr)}</td>{tbl === 'queries' && <td className="num sub" style={{ textAlign: 'right', paddingLeft: 16 }}>{(r.ctr * 100).toFixed(1)}%</td>}<td className="num" style={{ textAlign: 'right', paddingLeft: 16, color: r.pos > 10 && r.pos < 20 ? 'var(--signal-ink)' : 'inherit' }}>{r.pos.toFixed(1)}</td></tr>)}</tbody>
      </table></div>}
      <p className="xs sub" style={{ marginTop: 10 }}>Positions between 10 and 20 are highlighted — page two, where a refresh usually pays off most.</p>
    </Section>
    <RefreshSheet key={diff?.id} s={diff} onClose={() => setDiff(null)} onDone={(id, label) => { setDone(d => ({ ...d, [id]: label })); setDiff(null); }} />
  </div>;
}

function TargetKw({ B, kw }: { B: Workspace; kw: Record<string, QRow | null> }) {
  const kl = [...(B.profile.keywords?.list || [])].sort((a, b) => (Number(b.priority) - Number(a.priority)) || ((b.vol || 0) - (a.vol || 0)));
  if (!kl.length) return <p className="small sub" style={{ padding: '12px 0' }}>No target keywords yet. Add them in Business Profile.</p>;
  return <div style={{ overflowX: 'auto' }}><table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 14, minWidth: 520 }}>
    <thead><tr className="xs sub" style={{ textAlign: 'left' }}><th style={{ fontWeight: 400, padding: '8px 0' }}>Keyword</th>{['Est. searches', 'Clicks', 'Position'].map(h => <th key={h} style={{ fontWeight: 400, textAlign: 'right', padding: '8px 0 8px 16px' }}>{h}</th>)}</tr></thead>
    <tbody>{kl.map(k => { const m = k.kw in kw ? kw[k.kw] : B.measured[k.kw]; return <tr key={k.kw} style={{ borderTop: '1px solid var(--line2)' }}><td style={{ padding: '12px 0' }}><span className="row" style={{ gap: 8 }}>{k.priority && <i className="dot" style={{ background: 'var(--signal)' }} title="Priority" />}<span style={{ fontWeight: k.priority ? 600 : 400 }}>{k.kw}</span></span></td><td className="num sub" style={{ textAlign: 'right', paddingLeft: 16 }}>{k.vol != null ? '~' + fmtN(k.vol) : '—'}</td><td className="num" style={{ textAlign: 'right', paddingLeft: 16 }}>{m ? fmtN(m.clicks) : <span className="sub">—</span>}</td><td className="num" style={{ textAlign: 'right', paddingLeft: 16, color: m ? (m.pos > 10 && m.pos < 20 ? 'var(--signal-ink)' : 'inherit') : 'var(--mute)' }}>{m ? m.pos.toFixed(1) : 'Not ranking'}</td></tr>; })}</tbody>
  </table></div>;
}

function RefreshSheet({ s, onClose, onDone }: { s: Sugg | null; onClose: () => void; onDone: (id: string, label: string) => void }) {
  const app = useApp(); const { toast } = app; const [busy, setBusy] = useState(false);
  if (!s) return null; const df = s.diff;
  const business = { name: app.B!.profile.business.name, domain: app.B!.profile.domain };
  const prompt = (selection: SuggestionPromptSelection) => buildSuggestionPrompt(s, business, selection);
  const canEdit = app.B!.role !== 'Viewer' && s.state === 'open';
  const seoRow = (l: string, v: [string, string] | null, selection: 'title' | 'meta') => v ? <div className="col" style={{ gap: 8, overflowWrap: 'anywhere' }}><span className="label">{l}</span><div className="col" style={{ gap: 6 }}><span className="small" style={{ color: 'var(--mute)', textDecoration: 'line-through', textDecorationColor: 'var(--faint)' }}>{v[0]}</span><span className="small" style={{ background: 'var(--signal-wash)', padding: '6px 9px', borderRadius: 8 }}>{v[1]}</span></div><CopyPrompt prompt={prompt(selection)} label={`Copy prompt for ${l} on ${s.page}`} /></div> : null;
  const accept = async () => {
    setBusy(true);
    try { const r = await app.act<{ entryId: string; date: string }>('suggestions.accept', { id: s.id }); toast('Added to your calendar for review on ' + fmtDW(r.date), { tone: 'ok' }); onDone(s.id, 'In calendar'); }
    catch { /* toasted */ } finally { setBusy(false); }
  };
  const dismiss = () => { app.act('suggestions.dismiss', { id: s.id }).catch(() => {}); onDone(s.id, 'Dismissed'); };
  return <Sheet open onClose={onClose} width={560} eyebrow={'Suggested changes · ' + s.page} title={s.title} footer={canEdit ? <><Btn kind="ghost" onClick={dismiss} disabled={busy}>Dismiss</Btn><span className="grow" /><Btn kind="primary" icon="check" loading={busy} onClick={accept}>Add to calendar for review</Btn></> : <Btn kind="ghost" onClick={onClose}>Close</Btn>}>
    <div className="col" style={{ gap: 26 }}>
      <p className="small sub">{s.why}</p>
      <div className="col" style={{ gap: 10 }}><p className="small sub">Copy a prompt and paste it into your coding agent to implement these changes.</p><CopyPrompt prompt={prompt('all')} label={`Copy all suggested changes for ${s.page}`} all /></div>
      {seoRow('SEO title', df.title, 'title')}{seoRow('Meta description', df.meta, 'meta')}
      {df.blocks.length > 0 && <div className="col" style={{ gap: 2 }}><span className="label" style={{ marginBottom: 6 }}>Content changes</span>{df.blocks.map(([k, h, d], i) => <div key={i} className="row" style={{ padding: '12px 0', borderTop: '1px solid var(--line2)', alignItems: 'flex-start', gap: 12 }}><span className="mono" style={{ width: 40, flex: 'none', color: k === 'add' ? 'var(--ok)' : 'var(--signal-ink)', paddingTop: 2 }}>{k === 'add' ? '+ add' : '~ edit'}</span><div className="col" style={{ gap: 8, minWidth: 0, flex: 1, overflowWrap: 'anywhere' }}><div className="col"><span className="small" style={{ fontWeight: 500 }}>{h}</span><span className="small sub">{d}</span></div><CopyPrompt prompt={prompt({ block: i })} label={`Copy prompt for content change ${i + 1}: ${h} on ${s.page}`} /></div></div>)}</div>}
      <p className="xs sub">Copying a prompt does not change your site or add this suggestion to your calendar.</p>
    </div>
  </Sheet>;
}

/* ── AI Visibility ── */
const citeL = (u: string) => u.replace(/^https?:\/\/(www\.)?/i, '').replace(/\/$/, '');
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
function highlight(text: string, names: string[]) {
  const ns = names.filter(n => n && n.length > 1);
  if (!ns.length) return text;
  const re = new RegExp(`(${ns.map(esc).join('|')})`, 'gi');
  return text.split(re).map((t, i) => (i % 2 ? <mark key={i} className="mark-hl" style={{ background: undefined, color: 'inherit' }}>{t}</mark> : t));
}

/** The mark beside a result's words: check, cross, dashed ring (no answer yet) or a pulsing dot (checking). Decorative. */
function Glyph({ kind }: { kind: ResultKind }) {
  return <span className="ai-glyph" data-kind={kind} aria-hidden="true">{kind === 'mentioned' ? <Icon n="check" s={14} w={2.2} /> : kind === 'missed' ? <Icon n="x" s={13} w={2} /> : kind === 'checking' ? <i className="dot pulse" /> : <i className="ai-ring" />}</span>;
}
const Meter = ({ pct, own }: { pct: number; own?: boolean }) => <span className="ai-meter" data-own={own ? 'true' : undefined} aria-hidden="true"><i style={{ width: pct + '%' }} /></span>;
const Dash = () => <><span aria-hidden="true">—</span><span className="sr">No answers yet</span></>;

function AiTab() {
  const app = useApp(); const B = app.B!; const { toast } = app;
  const [vis, setVis] = useState<Vis | null>(null); const [open, setOpen] = useState<string | null>(null); const [np, setNp] = useState(''); const [adding, setAdding] = useState(false);
  const [pending, setPending] = useState<Record<string, string>>({}); // resultId → jobId
  const load = useCallback(() => app.act<Vis>('visibility.list', {}, { silent: true }).then(v => { setVis(v); return v; }).catch(() => null), []); // eslint-disable-line react-hooks/exhaustive-deps
  // A collection run bumps the revision once, when it ends: its progress (cells done) is what fills the grid in meanwhile.
  const run = app.jobFor('visibility.run', B.id);
  useEffect(() => { load(); }, [B.rev, run?.id, run?.status, run?.progress?.done, load]);
  // Finish "Collect now": refetch when the job is done, then toast.
  useEffect(() => {
    for (const [rid, jid] of Object.entries(pending)) {
      const j = app.jobs[jid] || B.jobs.find(x => x.id === jid);
      if (!j || (j.status !== 'done' && j.status !== 'failed')) continue;
      setPending(p => { const n = { ...p }; delete n[rid]; return n; });
      load().then(v => {
        const r = v?.results.find(x => x.id === rid);
        if (j.status === 'done' && r && r.status !== 'not-collected') toast('Response collected');
        else toast('Radar couldn’t collect a response. Try again later.', { tone: 'bad' });
      });
    }
  }, [app.jobs, B.jobs, pending, load, toast]);
  if (!vis) return <div className="ai-report" aria-busy="true">
    <span className="sr" role="status">Loading AI Visibility</span>
    <div className="insight-panel ai-verdict" aria-hidden="true">
      <div className="ai-skel"><Skel h={32} w="82%" /><Skel h={14} w="96%" /><Skel h={14} w="64%" /><Skel h={40} /><Skel h={40} /></div>
      <div className="ai-by ai-skel">{AI_ENGINES.map(en => <Skel key={en} h={18} />)}</div>
    </div>
    <div className="ai-questions" aria-hidden="true">
      <Skel h={22} w={220} />
      <div className="aiq-list">{['62%', '46%'].map(w => <div key={w} className="aiq ai-skel"><Skel h={18} w={w} /><div className="aiq-results">{AI_ENGINES.map(en => <Skel key={en} h={58} style={{ borderRadius: 12 }} />)}</div></div>)}</div>
    </div>
  </div>;
  const domain = B.profile.domain; const bizName = B.profile.business.name; const business = bizName || domain;
  const rows: AiResult[] = vis.results.map(r => { const j = pending[r.id] ? app.jobs[pending[r.id]] : app.jobFor('visibility.collect', r.id); return { ...r, collecting: !!r.collecting || !!pending[r.id] || (!!j && (j.status === 'queued' || j.status === 'running')) }; });
  const prompts = vis.prompts.filter(p => rows.some(r => r.promptId === p.id)); const cur = rows.find(r => r.id === open);
  const collect = async (id: string) => {
    setPending(p => ({ ...p, [id]: 'pending' }));
    try { const r = await app.act<{ jobId: string }>('visibility.collect', { id }); setPending(p => ({ ...p, [id]: r.jobId })); }
    catch { setPending(p => { const n = { ...p }; delete n[id]; return n; }); }
  };
  const add = async (e: React.FormEvent) => {
    e.preventDefault(); if (np.trim().length < 6) return;
    setAdding(true);
    try { const r = await app.act<Vis>('visibility.addPrompt', { prompt: np.trim() }); setVis(r); setNp(''); toast('Question added. Radar is collecting its first answers now.'); }
    catch { /* toasted */ } finally { setAdding(false); }
  };
  if (!prompts.length && !vis.prompts.length) return <section className="insight-panel ai-intro">
    <div className="ai-engines">{AI_ENGINES.map(en => <span key={en} title={en} role="img" aria-label={en}><BrandIcon k={en} s={26} /></span>)}</div>
    <h2>Would AI recommend {business}?</h2>
    <p className="sub">Enter a question someone might ask when looking for a product like yours. Radar will check the answers from {AI_ENGINES.length} assistants for mentions and links to your site.</p>
    <form className="ai-first-question" onSubmit={add}>
      <input aria-label="Question to track" placeholder="What would someone search for?" required minLength={6} value={np} onChange={e => setNp(e.target.value)} />
      <Btn icon="plus" kind="primary" type="submit" disabled={np.trim().length < 6} loading={adding}>Track question</Btn>
    </form>
    <p className="xs sub" role="status">{np.length > 0 && np.trim().length < 6 ? 'Enter at least six characters.' : 'Radar checks your questions every week.'}</p>
  </section>;
  const t = totalsOf(rows, domain); const tallies = byAssistant(rows, AI_ENGINES); const sources = sourcesOf(rows, domain);
  const srcMax = sources ? Math.max(sources.own, ...sources.others.map(s => s.answers)) : 0;
  return <div className="ai-report">
    <section className="insight-panel ai-verdict" aria-labelledby="ai-verdict-h">
      <div className="ai-verdict-main">
        <h2 id="ai-verdict-h" className="ai-verdict-h" data-headline={headlineOf(t)}>{headlineText(t, business)}</h2>
        <p className="ai-verdict-how">Every week Radar asks {AI_ENGINES.length} AI assistants the {countOf(prompts.length, 'question')} below, then reads each answer for {business} and for links to {domain}.</p>
        <dl className="ai-facts">
          <div data-fact="mentioned"><dt>Answers that mention you</dt><dd className="num">{t.collected ? `${t.mentioned} of ${t.collected}` : <Dash />}</dd></div>
          <div data-fact="linked"><dt>Answers that link to your site</dt><dd className="num">{t.collected ? `${t.linked} of ${t.collected}` : <Dash />}</dd></div>
          {t.uncollected > 0 && <div data-fact="uncollected"><dt>Answers not collected yet</dt><dd className="num">{t.uncollected}</dd></div>}
        </dl>
        <p className="xs sub ai-checked">{vis.lastCollected ? 'Last checked ' + fmtD(vis.lastCollected) : 'Awaiting first answers'}</p>
        {t.collected > t.mentioned && <div className="ai-tip"><p className="small">Assistants tend to cite pages that answer the question directly.</p><Btn size="sm" onClick={() => app.go('calendar')}>Open content calendar</Btn></div>}
      </div>
      <div className="ai-by">
        <h3 className="label">By assistant</h3>
        <ul>{tallies.map(a => <li key={a.engine} data-assistant={a.engine}>
          <span className="ai-by-name"><BrandIcon k={a.engine} s={16} /><span>{a.engine}</span></span>
          <Meter pct={shareOf(a.mentioned, a.collected)} />
          <span className="ai-by-n num">{a.collected ? `${a.mentioned} of ${a.collected}` : 'No answers yet'}</span>
        </li>)}</ul>
      </div>
    </section>
    <section className="ai-questions" aria-labelledby="ai-questions-h">
      <div className="ai-sec-head">
        <div className="ai-sec-title"><h2 id="ai-questions-h" className="h2">Questions Radar asks</h2><span className="small sub">{countOf(prompts.length, 'question')} · {AI_ENGINES.length} assistants</span></div>
        <form className="vis-add" onSubmit={add}><input className="input" aria-label="Add a question your customers ask" placeholder="Add a question your customers ask" value={np} onChange={e => setNp(e.target.value)} /><Btn size="sm" icon="plus" type="submit" disabled={np.trim().length < 6} loading={adding}>Track question</Btn></form>
      </div>
      <div className="ai-key">
        <ul aria-label="What the results mean"><li><Glyph kind="mentioned" />Mentioned you</li><li><Glyph kind="missed" />Didn’t mention you</li><li><Glyph kind="waiting" />No answer yet</li></ul>
        <p>Select a result to read the full answer.</p>
      </div>
      <ul className="aiq-list">{prompts.map(pr => {
        const mine = rows.filter(r => r.promptId === pr.id); const v = questionVerdict(mine);
        return <li key={pr.id} className="aiq" data-question={pr.id}>
          <div className="aiq-head"><h3 className="aiq-q">{pr.prompt}</h3><span className="aiq-verdict" data-mentioned={v.mentioned > 0 ? 'yes' : 'no'}>{v.text}</span></div>
          <div className="aiq-results">{AI_ENGINES.map(en => {
            const r = mine.find(x => x.engine === en); if (!r) return <span key={en} className="aiq-gap" aria-hidden="true" />;
            const res = resultOf(r);
            return <button key={en} type="button" className="aiq-result" data-engine={en} data-result={res.kind} aria-label={res.label} onClick={() => setOpen(r.id)}>
              <span className="aiq-engine"><BrandIcon k={en} s={16} /><span>{en}</span></span>
              <span className="aiq-words"><Glyph kind={res.kind} /><span>{res.words}</span></span>
            </button>;
          })}</div>
        </li>;
      })}</ul>
    </section>
    {sources && <section className="ai-sources" aria-labelledby="ai-sources-h">
      <div className="ai-sec-title"><h2 id="ai-sources-h" className="h2">Where the answers come from</h2><p className="small sub">Sites the assistants linked to in these answers.</p></div>
      <ul className="ai-sites">
        <li className="ai-site" data-own="true"><span className="ai-site-host"><span className="ai-own-tag">Your site</span>{' '}<span>{domain}</span></span><Meter own pct={shareOf(sources.own, srcMax)} /><span className="ai-site-n num">{sources.own ? countOf(sources.own, 'answer') : 'Not linked yet'}</span></li>
        {sources.others.map(s => <li key={s.host} className="ai-site" data-host={s.host}><span className="ai-site-host"><span>{s.host}</span></span><Meter pct={shareOf(s.answers, srcMax)} /><span className="ai-site-n num">{countOf(s.answers, 'answer')}</span></li>)}
      </ul>
    </section>}
    <Sheet open={!!cur} onClose={() => setOpen(null)} width={540} focus label={cur ? cur.engine + ' answer' : undefined} eyebrow={cur && (cur.engine + ' · ' + (cur.date ? 'checked ' + fmtD(cur.date) : 'no answer yet'))} title={cur && cur.prompt}>
      {cur && (cur.status === 'not-collected' ? <div className="col" style={{ gap: 14 }}><p className="sub">Radar hasn’t collected {cur.engine}’s answer to this question yet, so there is nothing to check. That is different from not being mentioned.</p><div className="row"><Btn kind="primary" icon="refresh" loading={cur.collecting} onClick={() => collect(cur.id)}>Collect now</Btn></div></div>
        : <div className="col" style={{ gap: 24 }}>
          <p className="ai-answer-result" data-result={cur.status === 'mentioned' ? 'mentioned' : 'missed'}><Glyph kind={cur.status === 'mentioned' ? 'mentioned' : 'missed'} /><span>{answerSentence(cur, business)}</span></p>
          <div className="col" style={{ gap: 8 }}><span className="label">What {cur.engine} answered</span><p style={{ fontSize: 16, lineHeight: 1.65, whiteSpace: 'pre-line', overflowWrap: 'anywhere' }}>{highlight(cur.resp || '', [bizName, domain])}</p></div>
          <div className="col" style={{ gap: 6 }}><span className="label">Sources {cur.engine} linked to</span>{cur.cites.length ? cur.cites.map((c, i) => { const own = ownCite(c, domain); return <span key={i} className="ai-cite" data-own={own ? 'true' : undefined}><i className="dot" style={{ background: own ? 'var(--ok)' : 'var(--line)' }} /><span className="mono">{citeL(c)}</span>{own && <>{' '}<span className="ai-own-tag">Your site</span></>}</span>; }) : <span className="small sub">No sources linked in this answer.</span>}</div>
          {cur.status === 'not-mentioned' && <p className="small" style={{ color: 'var(--ink2)' }}>Articles that answer this question directly tend to be cited. <a href="#" onClick={e => { e.preventDefault(); app.go('calendar'); }}>Add a topic to your calendar</a></p>}
        </div>)}
    </Sheet>
  </div>;
}
