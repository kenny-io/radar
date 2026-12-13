'use client';

import { useEffect, useRef, useState } from 'react';
import s from './LegalPage.module.css';

export function Contents({ headings }: { headings: { label: string; id: string }[] }) {
  const [current, setCurrent] = useState('');
  const menu = useRef<HTMLDetailsElement>(null);

  useEffect(() => {
    const sections = headings.map(({ id }) => document.getElementById(id)!);
    let frame = 0;
    function measure() {
      frame = 0;
      const atEnd = window.scrollY + window.innerHeight >= document.documentElement.scrollHeight - 2;
      const section = atEnd ? sections.at(-1) : sections.filter(el => el.getBoundingClientRect().top <= 145).at(-1);
      setCurrent(section?.id ?? '');
    }
    function schedule() { if (!frame) frame = requestAnimationFrame(measure); }
    measure();
    window.addEventListener('scroll', schedule, { passive: true });
    window.addEventListener('resize', schedule);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('scroll', schedule);
      window.removeEventListener('resize', schedule);
    };
  }, [headings]);

  const links = <ol>{headings.map(({ label, id }) =>
    <li key={id}><a href={'#' + id} aria-current={current === id ? 'location' : undefined}
      onClick={() => { if (menu.current) menu.current.open = false; }}>{label}</a></li>)}</ol>;
  return <nav className={s.contents} aria-label="On this page">
    <div><p>On this page</p>{links}</div>
    <details ref={menu}><summary>On this page</summary>{links}</details>
  </nav>;
}
