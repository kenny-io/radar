'use client';

import { useEffect, useRef } from 'react';
import { usePathname } from 'next/navigation';
import Image from 'next/image';
import Link from 'next/link';
import { Arrow } from './mark';
import { FEATURE_GROUPS } from './home-links';
import s from './Home.module.css';

function MainLinks({ path }: { path: string }) {
  return <>
    <a href="/#how">How it works</a>
    <a href="/#pricing">Pricing</a>
    <Link href="/blog" aria-current={path === '/blog' ? 'page' : undefined}>Blog</Link>
  </>;
}

export function HomeNavigation() {
  const path = usePathname();
  const header = useRef<HTMLElement>(null);

  useEffect(() => {
    const el = header.current!;
    const close = (event: Event) => {
      for (const menu of el.querySelectorAll('details[open]')) {
        if (event.target instanceof Element && menu.contains(event.target) && (event.type !== 'click' || !event.target.closest('a'))) continue;
        menu.removeAttribute('open');
      }
    };
    const surface = () => el.toggleAttribute('data-scrolled', window.scrollY > 8);
    surface();
    window.addEventListener('scroll', surface, { passive: true });
    document.addEventListener('click', close);
    document.addEventListener('focusin', close);
    return () => {
      window.removeEventListener('scroll', surface);
      document.removeEventListener('click', close);
      document.removeEventListener('focusin', close);
    };
  }, []);

  return <header className={s.header} ref={header} onKeyDown={event => {
    if (event.key !== 'Escape') return;
    const menu = header.current?.querySelector<HTMLDetailsElement>('details[open]');
    if (menu) {
      menu.open = false;
      menu.querySelector('summary')?.focus();
    }
  }}>
    <div className={s.wrap}>
      <a className={s.brand} href={path === '/' ? '#top' : '/'} aria-label="Radar home">
        <Image src="/brand/radar-mark.svg" width={30} height={30} alt="" loading="eager" />Radar
      </a>
      <nav className={s.desktop} aria-label="Primary">
        <details className={s.products}>
          <summary>Product<svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="m3 6 5 5 5-5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" /></svg></summary>
          <div className={s.panel}>
            {FEATURE_GROUPS.map(group => <div key={group.id}>
              <a href={'/#' + group.id}>{group.name}</a>
              {group.features.map(item => <Link key={item.href} href={item.href} aria-current={path === item.href ? 'page' : undefined}>{item.name}</Link>)}
            </div>)}
            <a href="/#features">Explore all features <Arrow /></a>
          </div>
        </details>
        <MainLinks path={path} />
      </nav>
      <div className={s.account}>
        <a href="/signin">Sign in</a>
        <a className={s.primary} href="/signup">Get started</a>
        <details className={s.mobile}>
          <summary aria-label="Navigation menu"><span /><span /></summary>
          <nav className={s.panel} aria-label="Mobile">
            <a href="/#features">Features</a>
            <MainLinks path={path} />
            <a href="/#faq">FAQ</a>
            <a href="/#begin">Analyze website</a>
            <a href="/signin">Sign in</a>
          </nav>
        </details>
      </div>
    </div>
  </header>;
}
