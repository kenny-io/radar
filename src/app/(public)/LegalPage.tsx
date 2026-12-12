import Link from 'next/link';
import { Children, cloneElement, isValidElement } from 'react';
import { MkRoot, Nav } from '@/features/marketing/MkRoot';
import { Footer } from '@/features/marketing/parts';
import { Contents } from './Contents';
import styles from './LegalPage.module.css';

const documents = [
  { title: 'Privacy Policy', label: 'Privacy', href: '/privacy', first: 'Privacy ', accent: 'Policy', icon: 'M12 3 4 6v5q0 6 8 10 8-4 8-10V6zM8.5 12l2.5 2.5 5-5.5' },
  { title: 'Terms of Service', label: 'Terms', href: '/terms', first: 'Terms of ', accent: 'Service', icon: 'M6 3h8l5 5v13H5V3zM14 3v6h5M9 13h6m-6 4h4' },
  { title: 'RadarBot', label: 'RadarBot', href: '/bot', first: 'Radar', accent: 'Bot', icon: 'M12 12l7-7M20.7 10A9 9 0 1 1 14 3.3M16.8 12a4.8 4.8 0 1 1-4.8-4.8' },
] as const;

type DocumentTitle = typeof documents[number]['title'];

export function LegalPage({ title, updated, children }: { title: DocumentTitle; updated: string; children: React.ReactNode }) {
  const doc = documents.find(item => item.title === title)!;
  const headings: { label: string; id: string }[] = [];
  const body = Children.map(children, child => {
    if (!isValidElement<{ children: string; id?: string }>(child) || child.type !== 'h2') return child;
    const label = child.props.children;
    const id = child.props.id ?? label.toLowerCase().replace(/[^a-z0-9]+/g, '-');
    headings.push({ label, id });
    return cloneElement(child, { id });
  });
  return <MkRoot kind="fp">
    <a className="skip" href="#main">Skip to content</a>
    <Nav />
    <main className={styles.document} id="main">
      <header className={styles.intro}>
        <div className={styles.width}>
          <nav className={styles.tabs} aria-label="Policies and crawler">
            {documents.map(item => <Link key={item.href} href={item.href} aria-current={item === doc ? 'page' : undefined}>{item.label}</Link>)}
          </nav>
          <h1>{doc.first}<em>{doc.accent}</em></h1>
          <p>Last updated {updated}</p>
          <div className={styles.seal} aria-hidden="true">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.45" strokeLinecap="round" strokeLinejoin="round"><path d={doc.icon} /></svg>
          </div>
        </div>
      </header>
      <div className={styles.reading}>
        <Contents headings={headings} />
        <article className={styles.body} aria-label={title}>
          {body}
          <a className={styles.back} href="#top">Back to top <span aria-hidden="true">↑</span></a>
        </article>
      </div>
    </main>
    <Footer />
  </MkRoot>;
}

export function contactEmail() {
  return 'support@thally.io';
}

export function Contact({ legal = false }: { legal?: boolean }) {
  const email = legal ? 'team@thally.io' : contactEmail();
  return <a href={`mailto:${email}`}>{email}</a>;
}

export function Operator() {
  return <p>Radar is a product of Fairspleet LLC. Our mailing address is 348 Business Bay, Dubai, UAE.</p>;
}
