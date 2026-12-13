'use client';

import { useRef, useState } from 'react';
import s from './Backlinks.module.css';

function Invoice() {
  return <svg className={s.invoice} viewBox="0 0 122 112" fill="none" aria-hidden="true">
    <g transform="rotate(10 60 55)">
      <rect x="40" y="11" width="73" height="95" rx="4" fill="#a0cdb6" />
      <path d="M52 24h45M52 33h36M52 44h43" stroke="#4a7864" strokeWidth="3" />
    </g>
    <g transform="rotate(-8 60 55)">
      <rect x="16" y="5" width="77" height="100" rx="5" fill="#fffdf2" />
      <rect x="26" y="16" width="26" height="5" rx="1" fill="#1b463a" />
      <rect x="26" y="27" width="38" height="2" rx="1" fill="#90a899" />
      <path d="M26 43h57M26 54h57M26 65h57M26 76h57" stroke="#abbcaf" strokeWidth="1.1" />
      <path d="M65 88h18" stroke="#1b463a" strokeWidth="4" />
    </g>
    <circle cx="95" cy="84" r="18" fill="#f8bd49" />
    <path d="M87 84l5 5 11-11" stroke="#1b463a" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" />
  </svg>;
}

export function LinkProof() {
  const [decision, decide] = useState<'Approved' | 'Declined' | null>(null);
  const approve = useRef<HTMLButtonElement>(null), undo = useRef<HTMLButtonElement>(null);
  function choose(value: typeof decision) {
    decide(value);
    requestAnimationFrame(() => (value ? undo : approve).current?.focus());
  }
  return <div className={s.proof} data-decision={decision} role="group" aria-label="Backlink proposal demo">
    <article className={s.paper}>
      <header>
        <b>Paper &amp; Pixel</b>
        <span>Partner article</span>
      </header>
      <h2>How to price your first design project</h2>
      <p>Once you’ve agreed on a price, send a clear invoice. <mark>A simple freelance invoice template</mark> saves you from chasing payments later.</p>
      <footer><span>Authority 48</span><span>Partner link</span><code>rel="sponsored"</code></footer>
    </article>
    <svg className={s.connector} viewBox="0 0 180 130" preserveAspectRatio="none" fill="none" aria-hidden="true">
      <path d="M7 114C87 114 52 16 168 16" stroke="currentColor" strokeWidth="2.4" strokeDasharray="5 6" strokeLinecap="round" />
      <circle cx="7" cy="114" r="6" fill="currentColor" />
      <path d="M156 6l14 10-14 10" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
    <div className={s.target}>
      <div className={s.site}>
        <header>fieldnote.app/invoice-template</header>
        <div>
          <div><b>Fieldnote</b><p>Freelance invoice template</p></div>
          <Invoice />
        </div>
      </div>
      <p className={s.fit}>Their readers are freelance designers pricing projects. Your template helps them bill the client.</p>
      <div className={s.actions}>
        <span role="status">{decision}</span>
        {decision ? <button type="button" ref={undo} onClick={() => choose(null)}>Undo</button> :
          <><button type="button" onClick={() => choose('Declined')}>Decline</button>
            <button type="button" ref={approve} onClick={() => choose('Approved')}>
              <svg width="15" height="15" viewBox="0 0 16 16" fill="none" aria-hidden="true">
                <path d="M2 8l4 4 8-8" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
              </svg>Approve
            </button></>}
      </div>
      <small>Interactive demo · No link will be placed.</small>
    </div>
  </div>;
}
