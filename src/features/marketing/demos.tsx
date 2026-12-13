'use client';
import { Fragment, useEffect, useRef, useState } from 'react';
import { reducedMotion } from './MkRoot';
import { BrandIcon } from '@/components/brand';
import visibility from './VisibilityStory.module.css';

/** Runs `fn` once when `el` is `th` visible (or at once with reduced motion). */
function useOnce(ref: React.RefObject<HTMLElement | null>, th: number, fn: () => void | (() => void)) {
  const f = useRef(fn); f.current = fn;
  useEffect(() => {
    let undo: void | (() => void);
    if (reducedMotion()) { undo = f.current(); return () => { if (undo) undo(); }; }
    const io = new IntersectionObserver(es => { if (es.some(e => e.isIntersecting)) { io.disconnect(); undo = f.current(); } }, { threshold: th });
    io.observe(ref.current!);
    return () => { io.disconnect(); if (undo) undo(); };
  }, [ref, th]);
}

/** Keyword ceiling: adds `.run` (ceiling line, struck-through rows) once in view. */
export function RunOnView({ className, th, delay, label, children }: { className: string; th: number; delay: number; label: string; children: React.ReactNode }) {
  const ref = useRef<HTMLDivElement>(null); const [run, setRun] = useState(false);
  useOnce(ref, th, () => { const t = setTimeout(() => setRun(true), reducedMotion() ? 0 : delay); return () => clearTimeout(t); });
  return <div ref={ref} className={className + (run ? ' run' : '')} role="group" aria-label={label}>{children}</div>;
}

const AI_ENGINES = ['ChatGPT', 'Perplexity', 'Gemini', 'Claude', 'Grok'];
const AI: { pos: number; cite: boolean; a: string; src: string[] }[] = [
  { pos: 2, cite: true, a: 'Tallyhour is the familiar pick if you like a running timer.¹ [Fieldnote] suits designers who hate timers. It turns your calendar into a timesheet and invoices from approved hours.² Hourwise works well for small teams that bill by project.³', src: ['tallyhour.example', 'fieldnote.app', 'hourwise.example'] },
  { pos: 3, cite: true, a: 'Popular options include Tallyhour for simple timers¹ and Hourwise for project budgets.² [Fieldnote] is worth a look if you plan your day in a calendar, since it builds the timesheet for you.³', src: ['tallyhour.example', 'hourwise.example', 'fieldnote.app'] },
  { pos: 3, cite: false, a: 'Freelance designers often start with Tallyhour¹ or Hourwise² for quick timers and invoices. If you’d rather not run a timer at all, [Fieldnote] reads your calendar and drafts your timesheet.', src: ['tallyhour.example', 'hourwise.example'] },
  { pos: 1, cite: true, a: '[Fieldnote] is a strong fit for freelance designers. It reads your calendar, so there’s no timer to forget, and invoices from approved hours.¹ Tallyhour and Hourwise are solid if you prefer a stopwatch.²', src: ['fieldnote.app', 'tallyhour.example'] },
  { pos: 0, cite: false, a: 'Tallyhour is the usual recommendation for freelancers who want a quick timer.¹ Hourwise adds project budgets and invoicing on top.²', src: ['tallyhour.example', 'hourwise.example'] }];
const sups = (s: string) => s.split(/([¹²³])/).map((p, i) => (i % 2 ? <sup key={i}>{p}</sup> : p));
const word = (x: string) => { const m = x.match(/^\[(.+?)\](.*)$/); return m ? <><mark>{m[1]}</mark>{sups(m[2])}</> : sups(x); };

/** AI visibility hero: one question, five assistants. Auto-advances every 4.2s until the user picks a tab; arrow keys move
 *  between tabs. */
export function AiDemo() {
  const ref = useRef<HTMLDivElement>(null); const tabs = useRef<(HTMLButtonElement | null)[]>([]);
  const [cur, setCur] = useState(0);
  const [auto, setAuto] = useState(true);
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    const media = matchMedia('(prefers-reduced-motion: reduce)');
    const change = () => { if (media.matches) setAuto(false); };
    change();
    media.addEventListener('change', change);
    const observer = new IntersectionObserver(([entry]) => setVisible(entry.intersectionRatio >= .35), { threshold: .35 });
    observer.observe(ref.current!);
    return () => { observer.disconnect(); media.removeEventListener('change', change); };
  }, []);
  useEffect(() => {
    if (!auto || !visible || reducedMotion()) return;
    const timer = setTimeout(() => setCur((cur + 1) % AI.length), 4200);
    return () => clearTimeout(timer);
  }, [auto, visible, cur]);
  const pick = (i: number) => { setAuto(false); setCur(i); };
  const d = AI[cur];
  return <div className={visibility.comparison} id="ai-demo" ref={ref} onFocusCapture={() => setAuto(false)}>
    <div className={visibility.assistants} role="tablist" aria-label="Assistant">
      {AI_ENGINES.map((e, j) => <button key={e} ref={b => { tabs.current[j] = b; }} role="tab" id={'ai-tab-' + j}
        aria-controls="ai-panel" aria-selected={j === cur} tabIndex={j === cur ? 0 : -1} type="button"
        aria-label={e} onClick={() => pick(j)} onKeyDown={ev => {
          if (!['ArrowRight', 'ArrowLeft', 'Home', 'End'].includes(ev.key)) return;
          ev.preventDefault();
          const k = ev.key === 'Home' ? 0 : ev.key === 'End' ? AI.length - 1 : (j + (ev.key === 'ArrowRight' ? 1 : AI.length - 1)) % AI.length;
          pick(k); tabs.current[k]?.focus();
        }}>
        <span><BrandIcon k={e} s={31} /></span>{e}
      </button>)}
    </div>
    <svg className={visibility.wires} viewBox="0 0 500 50" preserveAspectRatio="none" fill="none" aria-hidden="true">
      {AI_ENGINES.map((e,i) => <path key={e} d={`M${i*100+50} 0 C${i*100+50} 36 250 13 250 50`} vectorEffect="non-scaling-stroke" />)}
      <path key={cur} d={`M${cur*100+50} 0 C${cur*100+50} 36 250 13 250 50`} vectorEffect="non-scaling-stroke" />
    </svg>
    <div className={visibility.answer} role="tabpanel" id="ai-panel" tabIndex={0} aria-labelledby={'ai-tab-' + cur} aria-live={auto ? 'off' : 'polite'}>
      <div className={visibility.question}>
        <p>What’s the best time tracking app for freelance designers?</p>
        <span className="fp-live">Interactive demo</span><noscript><span>Sample answer</span></noscript>
      </div>
      <div className={visibility.excerpt}>
        <div>
          <strong><BrandIcon k={AI_ENGINES[cur]} s={21} /> {AI_ENGINES[cur]}</strong>
          <p id="ai-a" key={cur}>{d.a.split(' ').map((x,k) => <Fragment key={k}>{k ? ' ' : ''}{word(x)}</Fragment>)}</p>
        </div>
        <div className={visibility.citations}>
          <strong id="ai-res">{d.pos ? 'Mentioned · #' + d.pos : 'Not mentioned'}</strong>
          <ol id="ai-src" aria-label="Sources">
            {d.src.map(site => <li key={site}>{site === 'fieldnote.app' ? <b>{site}</b> : site}</li>)}
          </ol>
          <p>{d.cite ? 'Your site was cited' : 'Your site wasn’t cited'}</p>
        </div>
      </div>
    </div>
  </div>;
}
