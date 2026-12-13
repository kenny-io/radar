'use client';
// Client behavior for the marketing pages: a port of prototype/home.js (nav state, website fields, scroll reveals) and the
// shared parts of features/feature.js. Each effect cleans up on unmount.
import { createContext, useContext, useEffect, useRef, useState } from 'react';
import './public-fonts.css';
import s from './Home.module.css';
import { createField, type Field } from './field';
import { cleanSite, startHref, SITE_ERROR, SITE_NOTE } from './domain';
export { HomeNavigation as Nav } from './HomeNavigation';

type Kind = 'home' | 'fp';
interface Mk { kind: Kind; value: string; setValue: (v: string) => void; field: React.RefObject<Field | null>; setNogl: (v: boolean) => void }
const MkCtx = createContext<Mk | null>(null);
const useMk = () => useContext(MkCtx)!;
export const reducedMotion = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Page root. Owns the shared website-field value (every field mirrors the others, as in the prototype), the no-WebGL state
 *  (the prototype's html.nogl) and the .rv scroll reveals. */
export function MkRoot({ kind, children }: { kind: Kind; children: React.ReactNode }) {
  const ref = useRef<HTMLDivElement>(null); const field = useRef<Field | null>(null);
  const [value, setValue] = useState(''); const [nogl, setNogl] = useState(false);
  useEffect(() => {
    if (kind === 'home') try { localStorage.removeItem('radar.home.domain'); } catch { /* storage blocked */ }
    const io = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); } }), { rootMargin: '0px 0px -6% 0px', threshold: kind === 'home' ? .08 : .1 });
    ref.current!.querySelectorAll('.rv').forEach(el => io.observe(el));
    return () => io.disconnect();
  }, [kind]);
  return <MkCtx.Provider value={{ kind, value, setValue, field, setNogl }}>
    <div ref={ref} className={`mk ${kind}${nogl ? ' nogl' : ''}`}>
      <div id="top" className={s.page}>{children}</div>
    </div>
    <noscript><style>{'.mk .rv{opacity:1;transform:none}'}</style></noscript>
  </MkCtx.Provider>;
}

/** WebGL dot-field (prototype home-field.js). Typing in a website field labels the centre dot and sends a pulse ring. */
export function HeroField() {
  const { field, setNogl } = useMk(); const host = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const hero = document.getElementById('top'); let hh = hero?.offsetHeight || innerHeight;
    const measure = () => { hh = hero?.offsetHeight || innerHeight; field.current?.measure(); };
    const f = createField(host.current!, { paused: () => scrollY > hh + 40, onLost: () => setNogl(true) });
    field.current = f; if (!f) { setNogl(true); return; }
    addEventListener('resize', measure);
    return () => { removeEventListener('resize', measure); f.destroy(); field.current = null; };
  }, [field, setNogl]);
  return <div ref={host} />;
}

/** Website field → /start?domain={cleaned} (UPDATE-2026-10-25 §2). Never prefilled. Invalid input swaps the note for the hint and
 *  refocuses; the next keystroke restores the note. */
export function DomainForm({ id, light }: { id: string; light?: boolean }) {
  const { value, setValue, field } = useMk(); const input = useRef<HTMLInputElement>(null); const [err, setErr] = useState(false);
  return <>
    <form className={light ? 'dom lt' : 'dom'} noValidate onSubmit={e => {
      e.preventDefault(); const href = startHref(input.current!.value);
      if (!href) { setErr(true); input.current!.focus(); return; }
      window.location.assign(href);
    }}>
      <label className="sr" htmlFor={id}>Your website</label><span className="pre" aria-hidden="true">https://</span>
      <input ref={input} id={id} name="domain" type="text" inputMode="url" autoComplete="url" autoCapitalize="off" spellCheck={false} placeholder="yourcompany.com" value={value}
        aria-describedby={id + '-note'} aria-invalid={err} required
        onChange={e => { const v = e.target.value; setValue(v); field.current?.setName(cleanSite(v)); if (err) setErr(false); field.current?.kick(); }} />
      <button className={light ? 'mbtn mbtn-k' : 'mbtn mbtn-solid'} type="submit">Analyze website</button>
    </form>
    <p id={id + '-note'} className={err ? 'dom-note err' : 'dom-note'} aria-live="polite">{err ? SITE_ERROR : SITE_NOTE}</p>
  </>;
}
