'use client';

import { useEffect, useRef, useState } from 'react';
import { BrandIcon } from '@/components/brand';
import { HeroHeadline } from './HeroHeadline';
import home from './Home.module.css';
import s from './HomeScope.module.css';

const assistants = [
  { name: 'ChatGPT', x: 23, y: 23, topic: 'Mentions', text: 'See which customer questions lead ChatGPT to recommend you.' },
  { name: 'Gemini', x: 51, y: 12, topic: 'Citations', text: 'Find out which pages Gemini cites when it answers your customers.' },
  { name: 'Claude', x: 82, y: 57, topic: 'Position', text: 'See where Claude places you alongside the alternatives.' },
  { name: 'Perplexity', x: 65, y: 82, topic: 'Sources', text: 'Follow the links Perplexity uses to support its answers.' },
  { name: 'Grok', x: 16, y: 53, topic: 'Questions', text: 'Track how Grok answers the questions you hear on sales calls.' },
];

function ScopeFace() {
  return <svg className={s.face} viewBox="-300 -300 600 600" fill="none" aria-hidden="true">
    <defs><linearGradient id="gemini-color" x1="0" y1="1" x2=".75" y2="0"><stop stopColor="#f4543c" /><stop offset=".25" stopColor="#fcba20" /><stop offset=".46" stopColor="#37b777" /><stop offset=".69" stopColor="#4285f4" /><stop offset="1" stopColor="#7775fa" /></linearGradient></defs>
    <g stroke="var(--sig)">
      <path strokeDasharray="2 5" d="M-285 0H285M0-285V285M-195-195 195 195M-195 195 195-195" opacity=".2" />
      {[74, 121, 170, 218, 268].map((r,i) => <circle key={r} r={r} opacity={.33 - i*.05} />)}
      <circle r="195" strokeDasharray="1 7" opacity=".35" />
      <circle r="245" strokeWidth="6" strokeDasharray="1 7.55" opacity=".24" />
      <circle r="243" strokeWidth="10" strokeDasharray="1.4 49.5" opacity=".32" />
    </g>
    {[[122, -121], [214, -42], [-125, -178], [-116, -34], [148, 84], [-30, 118], [-104, 192], [-30,-168]].map(([cx,cy]) =>
      <g key={cy} transform={`translate(${cx} ${cy})`} fill="var(--sig)"><circle r="9" opacity=".13" /><circle r="4.5" stroke="white" strokeWidth="1.4" /></g>)}
  </svg>;
}

function Schedule() {
  return <div className={s.metric}>
    <span>AI visibility checks</span>
    <strong>Weekly</strong>
    <svg className={s.chart} viewBox="0 0 170 55" fill="none" aria-hidden="true">
      <path d="M0 28H170" stroke="var(--line)" strokeDasharray="3 4" />
      <path d="M2 28H25L34 21 41 36 53 10 65 45 79 3 95 52 108 13 119 39 129 20 137 28H166" stroke="var(--sig)" strokeWidth="2.7" strokeLinejoin="round" strokeLinecap="round" />
    </svg>
  </div>;
}

export function HomeHero({ children }: { children: React.ReactNode }) {
  const root = useRef<HTMLDivElement>(null);
  const [paused, setPaused] = useState(false);
  const [ready, setReady] = useState(false);
  const [visible, setVisible] = useState(false);
  const [reduced, setReduced] = useState(true);
  useEffect(() => {
    setReady(true);
    const mq = matchMedia('(prefers-reduced-motion: reduce)');
    let onScreen = false;
    const update = () => {
      setReduced(mq.matches);
      setVisible(!document.hidden && onScreen);
    };
    const observer = new IntersectionObserver(([entry]) => {
      onScreen = entry.isIntersecting;
      update();
    });
    observer.observe(root.current!);
    mq.addEventListener('change', update);
    document.addEventListener('visibilitychange', update);
    return () => {
      observer.disconnect();
      mq.removeEventListener('change', update);
      document.removeEventListener('visibilitychange', update);
    };
  }, []);
  const playing = visible && !paused && !reduced;
  return <section className={home.hero} aria-labelledby="hero-t">
    <div className={home.wrap} ref={root}>
      <div className={home.lead}>
        <HeroHeadline playing={playing} />
        {children}
      </div>
      <HomeScope playing={playing} ready={ready} paused={paused} reduced={reduced} setPaused={setPaused} />
    </div>
  </section>;
}

type ScopeProps = {
  playing: boolean;
  ready: boolean;
  paused: boolean;
  reduced: boolean;
  setPaused: (paused: boolean) => void;
};

function HomeScope({ playing, ready, paused, reduced, setPaused }: ScopeProps) {
  const [current, setCurrent] = useState(0);
  useEffect(() => {
    if (!playing) return;
    const timer = setInterval(() => setCurrent(i => (i + 1) % assistants.length), 5200);
    return () => clearInterval(timer);
  }, [playing]);

  const { name, text, topic } = assistants[current];
  return <div className={s.scope} role="group" aria-label="AI visibility. Choose an assistant." data-playing={playing}>
    <div className={s.dial}>
      <div className={s.glow} />
      <div className={s.sweep} />
      <ScopeFace />
      <div className={s.hub} aria-hidden="true" />
      {assistants.map((r,i) =>
        <button type="button" disabled={!ready} key={r.name} className={s.node} style={{ left: r.x+'%', top: r.y+'%' }} aria-label={r.name}
          aria-pressed={current === i} onClick={() => { setCurrent(i); setPaused(true); }}>
          <BrandIcon k={r.name} s={38} />
        </button>)}
      <Schedule />
      <div className={s.mention} aria-live={paused || reduced ? 'polite' : 'off'}>
        <div key={name}>
          <strong><BrandIcon k={name} s={20} /> {name}
            <span>{topic}</span>
          </strong>
          <p>{text}</p>
        </div>
      </div>
      <div className={s.caption}>
        {!reduced && <button type="button" aria-label={paused ? 'Play headline and radar' : 'Pause headline and radar'} onClick={() => setPaused(!paused)}>
          <svg width="13" height="13" viewBox="0 0 14 14" fill="currentColor" aria-hidden="true"><path d={paused ? 'M3 1.5v11L12 7Z' : 'M3 2h3v10H3zm5 0h3v10H8z'} /></svg>
        </button>}
        Explore the assistants
      </div>
    </div>
  </div>;
}
