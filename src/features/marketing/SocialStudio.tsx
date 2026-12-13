'use client';

import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { Logo } from './parts';
import { SOCIAL_POSTS } from './feature-demo-data';
import s from './SocialStudio.module.css';

const covers = [
  ['#12483b', '#fffae3', '#f7bd51', 'The Friday', 'reset.'],
  ['#fac45c', '#203937', '#ec6338', '15 minutes', 'every Friday.'],
  ['#bdd8ee', '#22334b', '#3454a8', 'One last', 'calendar check.'],
  ['#f9ead3', '#58222c', '#b93a28', 'Find your', 'missing hours.'],
  ['#fdab8b', '#522a38', '#fff0ce', 'Where did', 'the week go?'],
];

function Cover({ index }: { index: number }) {
  const [paper, ink, accent, first, second] = covers[index];
  const height = Math.round(1200 / SOCIAL_POSTS[index].ratio);
  return <svg data-art="" xmlns="http://www.w3.org/2000/svg" width="1200" height={height}
    viewBox={`0 0 1200 ${height}`} aria-hidden="true">
    <rect width="1200" height={height} fill={paper} />
    <g fill={ink}>
      <text x="65" y="90" fontFamily="Arial, sans-serif" fontSize="42" fontWeight="bold">Fieldnote</text>
      <g fontFamily="Georgia, serif" fontSize="100" letterSpacing="-4">
        <text x="60" y={height / 2 + 10}>{first}</text>
        <text x="60" y={height / 2 + 112} fontStyle="italic">{second}</text>
      </g>
      <path d={`M65 ${height - 62}h1070`} stroke={ink} strokeWidth="2" />
    </g>
    <g transform={`translate(914 ${height / 2})`}>
      {index === 0 && <>
        <circle r="203" fill={ink} />
        <path d="M0 0V-203A203 203 0 0 1 203 0Z" fill={accent} />
        {Array.from({ length: 60 }, (_, i) =>
          <path key={i} d={i % 5 ? 'M0 -174v9' : 'M0 -174v24'} stroke={paper} strokeWidth={i % 5 ? 3 : 7} transform={`rotate(${i * 6})`} />
        )}
        <path d="M0 -105V0H145" fill="none" stroke={paper} strokeWidth="15" strokeLinecap="round" />
      </>}
      {index === 1 && <>
        <circle cy="-50" r="145" fill={accent} />
        {Array.from({ length: 8 }, (_, i) =>
          <path key={i} d="M-216 18Q-116 -46 0 18T216 18" transform={`translate(0 ${i * 22})`} fill="none" stroke={ink} strokeWidth="11" />
        )}
      </>}
      {index === 2 && <g transform="rotate(8)">
        <rect x="-180" y="-180" width="360" height="360" fill="#fff" rx="25" />
        <path d="M-180 -110v-45q0 -25 25 -25h310q25 0 25 25v45z" fill={accent} />
        <text x="0" textAnchor="middle" y="-130" fill="white" fontFamily="Arial, sans-serif" fontSize="40">FRIDAY</text>
        <text x="0" textAnchor="middle" y="108" fill={ink} fontFamily="Georgia, serif" fontSize="225">15</text>
      </g>}
      {index === 3 && Array.from({ length: 12 }, (_, i) =>
        <ellipse key={i} rx="88" ry="222" fill="none" stroke={accent} strokeWidth="5" transform={`rotate(${15 * i})`} />
      )}
      {index === 4 && Array.from({ length: 14 }, (_, i) =>
        <ellipse key={i} cy="-111" rx="33" ry="106" fill={accent} transform={`rotate(${360 / 14 * i})`} />
      )}
    </g>
  </svg>;
}

function moveTab(event: KeyboardEvent<HTMLButtonElement>, current: number, total: number, choose: (index: number) => void, tabs: (HTMLButtonElement | null)[]) {
  if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
  event.preventDefault();
  const next = event.key === 'Home' ? 0 : event.key === 'End' ? total - 1 : (current + (event.key === 'ArrowRight' ? 1 : total - 1)) % total;
  choose(next); tabs[next]?.focus();
}

export function SocialStudio() {
  const root = useRef<HTMLDivElement>(null), tabs = useRef<(HTMLButtonElement | null)[]>([]);
  const [current, setCurrent] = useState(0), [auto, setAuto] = useState(true), [visible, setVisible] = useState(false), [motion, setMotion] = useState(false), [status, setStatus] = useState('');
  const generation = useRef(0), post = SOCIAL_POSTS[current];
  useEffect(() => {
    const media = matchMedia('(prefers-reduced-motion: reduce)'); const change = () => setMotion(media.matches); change(); media.addEventListener('change', change);
    const observer = new IntersectionObserver(entries => setVisible(entries[0].isIntersecting && entries[0].intersectionRatio >= .35), { threshold: .35 }); observer.observe(root.current!);
    return () => { observer.disconnect(); media.removeEventListener('change', change); };
  }, []);
  useEffect(() => { if (!auto || !visible || motion) return; const timer = setTimeout(() => { generation.current++; setCurrent(i => (i + 1) % SOCIAL_POSTS.length); setStatus(''); }, 3800); return () => clearTimeout(timer); }, [auto, visible, motion, current]);
  const stop = () => setAuto(false);
  const choose = (i: number) => { stop(); generation.current++; setCurrent(i); setStatus(''); };
  const copy = async () => {
    stop(); const version = generation.current;
    try { if (!navigator.clipboard) throw new Error('Clipboard unavailable'); await navigator.clipboard.writeText(post.text); if (version === generation.current) setStatus('Copied'); }
    catch { if (version === generation.current) setStatus('Copy unavailable. Select the post text and copy it manually.'); }
  };
  const download = async () => {
    stop();
    const version = generation.current;
    try {
      await document.fonts.ready;
      const canvas = document.createElement('canvas'); canvas.width = 1200; canvas.height = Math.round(1200 / post.ratio);
      const ctx = canvas.getContext('2d'); if (!ctx) throw new Error('Canvas unavailable');
      const artwork = root.current?.querySelector('#sx-panel svg[data-art]');
      if (!artwork) throw new Error('Artwork unavailable');
      const image = new Image();
      image.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(new XMLSerializer().serializeToString(artwork));
      await image.decode();
      ctx.drawImage(image, 0, 0);
      const blob = await new Promise<Blob>((resolve, reject) => canvas.toBlob(value => value ? resolve(value) : reject(new Error('Cannot create image')), 'image/png'));
      if (version !== generation.current) return;
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `fieldnote-${post.name.toLowerCase()}-demo.png`;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      setStatus('Image downloaded.');
    } catch { if (version === generation.current) setStatus('Image download unavailable in this browser.'); }
  };
  return <div ref={root} className={s.studio} id="sx" role="group" aria-label="Social post demo"
    onFocusCapture={stop} onClickCapture={stop} onKeyDownCapture={stop} onPointerEnter={stop}>
    <div className={s.tabs} role="tablist" aria-label="Platform">
      {SOCIAL_POSTS.map((item, i) => <button key={item.name} type="button" role="tab"
        ref={node => { tabs.current[i] = node; }} id={`sx-tab-${i}`} aria-selected={current === i}
        aria-controls="sx-panel" tabIndex={current === i ? 0 : -1} onClick={() => choose(i)}
        onKeyDown={event => moveTab(event, current, SOCIAL_POSTS.length, choose, tabs.current)}
        aria-label={item.name}><Logo k={item.name.toLowerCase()} s={18} /><span>{item.name}</span></button>)}
    </div>
    <div className={s.gallery}>
      {[-1, 1].map(direction => {
        const index = (current + direction + SOCIAL_POSTS.length) % SOCIAL_POSTS.length;
        return <button key={direction} className={s.neighbor} type="button" tabIndex={-1}
          aria-label={`Preview ${SOCIAL_POSTS[index].name}`} onClick={() => choose(index)}>
          <Cover index={index} />
        </button>;
      })}
      <div className={s.card} id="sx-panel" role="tabpanel" aria-labelledby={`sx-tab-${current}`} tabIndex={0}>
        <div className={s.preview} role="img" aria-label={`Fieldnote · ${covers[current][3]} ${covers[current][4]}`}>
          <Cover index={current} />
        </div>
        <div className={s.byline}><Logo k={post.name.toLowerCase()} s={18} />Fieldnote <span>{post.name} demo</span></div>
        <p className={s.caption} key={current} aria-live={auto ? 'off' : 'polite'}>{post.text}</p>
        <div className={s.actions}>
          <span>{post.limit ? `${post.text.length} / ${post.limit.toLocaleString('en-US')}` : `Copy and paste for ${post.name}`}</span>
          <div>{post.limit ? <>
            <button type="button" onClick={() => setStatus('Demo only. No post was sent.')}>Post now</button>
            <button type="button" onClick={() => setStatus('Demo only. No post was scheduled.')}>Schedule</button>
          </> : <>
            <button type="button" onClick={copy}>Copy text</button>
            <button type="button" onClick={download}>Download image</button>
          </>}</div>
        </div>
      </div>
    </div>
    <p className={s.note} role="status">{status || 'No accounts connected. Nothing will be posted.'}</p>
  </div>;
}
