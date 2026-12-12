'use client';

import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import s from './HeroHeadline.module.css';

const words = ['brand', 'product', 'expert', 'tool', 'CRM', 'company', 'creator', 'agency', 'coach', 'app', 'service', 'store'];

export function HeroHeadline({ playing }: { playing: boolean }) {
  const [step, setStep] = useState(0);
  const line = useRef<HTMLSpanElement>(null);
  const previousLeft = useRef(0);

  useEffect(() => {
    if (!playing) return;
    const timer = window.setInterval(() => {
      previousLeft.current = line.current!.getBoundingClientRect().left;
      setStep(current => current + 1);
    }, 2600);
    return () => window.clearInterval(timer);
  }, [playing]);

  // Only a centered line changes its starting position when the word changes.
  useLayoutEffect(() => {
    if (!step) return;
    const element = line.current!;
    const dx = previousLeft.current - element.getBoundingClientRect().left;
    if (!dx) return;
    const slide = element.animate(
      [{ transform: `translateX(${dx}px)` }, { transform: 'none' }],
      { duration: 350, easing: 'cubic-bezier(.2,.8,.2,1)' },
    );
    return () => slide.cancel();
  }, [step]);

  const word = words[step % words.length];
  return (
    <h1 id="hero-t" className={s.heading} aria-label="Be the brand, product, or expert AI recommends.">
      <span className={s.line} ref={line}>Be the <span key={word} data-word={word} className={step ? s.enter : undefined}>{word}</span></span>
      <br /> <em>AI recommends.</em>
    </h1>
  );
}
