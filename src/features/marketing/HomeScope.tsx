'use client';

import { useEffect, useRef, useState } from 'react';
import { BrandIcon } from '@/components/brand';
import { HeroHeadline } from './HeroHeadline';
import home from './Home.module.css';
import s from './HomeScope.module.css';

const assistants = [
  { name: 'ChatGPT', x: 29, y: 18, topic: 'Mentions', text: 'See which customer questions lead ChatGPT to recommend you.' },
  { name: 'Gemini', x: 70, y: 19, topic: 'Citations', text: 'Find out which pages Gemini cites when it answers your customers.' },
  { name: 'Claude', x: 84, y: 56, topic: 'Position', text: 'See where Claude places you alongside the alternatives.' },
  { name: 'Perplexity', x: 62, y: 84, topic: 'Sources', text: 'Follow the links Perplexity uses to support its answers.' },
  { name: 'Grok', x: 16, y: 52, topic: 'Questions', text: 'Track how Grok answers the questions you hear on sales calls.' },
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
    {[[87, -100], [208, -55], [-125, -34], [136, 91], [-92, 161]].map(([cx,cy]) =>
      <g key={cy} transform={`translate(${cx} ${cy})`} fill="var(--sig)"><circle r="9" opacity=".13" /><circle r="4.5" stroke="white" strokeWidth="1.4" /></g>)}
  </svg>;
}

export function HomeHero({ children }: { children: React.ReactNode }) {
  const root = useRef<HTMLDivElement>(null);
  const [current, select] = useState<number | null>(null);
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
  const playing = visible && current === null && !reduced;
  return <section className={home.hero} aria-labelledby="hero-t">
    <div className={home.wrap} ref={root}>
      <div className={home.lead}>
        <HeroHeadline playing={playing} />
        {children}
      </div>
      <HomeScope playing={playing} ready={ready} current={current} reduced={reduced} select={select} />
    </div>
  </section>;
}

type ScopeProps = {
  playing: boolean;
  ready: boolean;
  current: number | null;
  reduced: boolean;
  select: (index: number | null) => void;
};

function HomeScope({ playing, ready, current, reduced, select }: ScopeProps) {
  const assistant = current === null ? null : assistants[current];
  return <div className={s.scope} role="group" aria-label="AI visibility. Choose an assistant." aria-describedby="assistant-help" data-playing={playing}>
    <div className={s.dial}>
      <div className={s.glow} />
      <div className={s.sweep} />
      <ScopeFace />
      <div className={s.hub} aria-hidden="true" />
      {assistants.map((r,i) =>
        <button type="button" disabled={!ready} key={r.name} className={s.node} style={{ left: r.x+'%', top: r.y+'%' }} aria-label={r.name}
          aria-pressed={current === i} onClick={() => select(current === i ? null : i)}>
          <BrandIcon k={r.name} s={38} />
        </button>)}
      <div aria-live="polite" aria-atomic="true">
        {assistant && <div key={assistant.name} className={s.mention}>
          <strong><BrandIcon k={assistant.name} s={20} /> {assistant.name}
            <span>{assistant.topic}</span>
          </strong>
          <p>{assistant.text}</p>
        </div>}
      </div>
      <div id="assistant-help" className={assistant && !reduced ? s.caption : 'sr'}>
        {reduced ? 'Select an assistant to see what Radar checks.' :
          assistant ? 'Select ' + assistant.name + ' again to resume' : 'Select an assistant to pause the headline and radar.'}
      </div>
    </div>
  </div>;
}
