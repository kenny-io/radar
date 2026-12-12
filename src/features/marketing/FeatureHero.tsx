import Link from 'next/link';
import { DomainForm } from './MkRoot';

interface FeatureHeroProps {
  feature: string;
  title: React.ReactNode;
  description: string;
  children: React.ReactNode;
}

export function FeatureHero({ feature, title, description, children }: FeatureHeroProps) {
  return (
    <section className="fp-hero" aria-labelledby="hero-t">
      <div className="wrap">
        <div className="fp-lead">
          <p className="crumb">
            <Link href="/#features">Features</Link>
            <svg aria-hidden="true" width="14" height="14" viewBox="0 0 14 14" fill="none">
              <path d="m5 3 4 4-4 4" stroke="currentColor" strokeWidth="1.35" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
            <b>{feature}</b>
          </p>
          <h1 className="fp-h1" id="hero-t">{title}</h1>
          <p className="fp-sub">{description}</p>
          <DomainForm light id="dom-hero" />
          <noscript>
            <p className="fp-noscript">Enable JavaScript for website analysis, or <a href="/signup">start your 3-day trial</a>.</p>
          </noscript>
        </div>
        <div className="fp-stage">
          <div className="fp-window">
            <div className="fp-titlebar">
              <span aria-hidden="true" />Radar
              <small>Interactive demo</small>
            </div>
            {children}
          </div>
        </div>
      </div>
    </section>
  );
}
