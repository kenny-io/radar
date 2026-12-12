'use client';

import { useRef, useState } from 'react';
import { Arrow, RadarMark } from './mark';
import { SITE_ERROR, startHref } from './domain';
import s from './Home.module.css';

export function HomeCheck() {
  const dialog = useRef<HTMLDialogElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const [error, setError] = useState(false);

  function submit(event: React.FormEvent) {
    event.preventDefault();
    const href = startHref(input.current!.value);
    if (!href) {
      setError(true);
      input.current?.focus();
      return;
    }
    window.location.assign(href);
  }

  return <>
    <a className={s.primary} href="#begin" aria-haspopup="dialog" onClick={e => {
      if (e.ctrlKey || e.metaKey || e.shiftKey || e.altKey || !dialog.current?.showModal) return;
      e.preventDefault();
      dialog.current.showModal();
      input.current?.focus();
    }}>Analyze my site <Arrow /></a>
    <dialog ref={dialog} aria-labelledby="check-title" className={s.check}
      onClick={e => { if (e.target === dialog.current) dialog.current.close(); }}
      onClose={() => setError(false)}>
      <div>
        <button type="button" aria-label="Close" onClick={() => dialog.current?.close()}>
          <svg width="17" height="17" viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" aria-hidden="true"><path d="m4 4 10 10M14 4 4 14" /></svg>
        </button>
        <RadarMark s={29} />
        <h2 id="check-title">Analyze your website</h2>
        <p>Radar reads your site and builds a business profile you can review before you sign up.</p>
        <form noValidate onSubmit={submit}>
          <label htmlFor="site-check">Your website</label>
          <input ref={input} id="site-check" placeholder="yourcompany.com" required autoCapitalize="off" autoComplete="url" inputMode="url"
            maxLength={2048} spellCheck={false} onChange={() => setError(false)} aria-describedby="check-status" aria-invalid={error} />
          <p role="alert" id="check-status">{error && SITE_ERROR}</p>
          <button type="submit" className={s.primary}>Analyze website <Arrow /></button>
        </form>
      </div>
    </dialog>
  </>;
}
