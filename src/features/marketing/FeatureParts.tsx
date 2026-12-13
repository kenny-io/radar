import Link from 'next/link';
import { getPost, type BlogSlug, type FeaturePath } from '@/lib/marketing-posts';
import { GuideCover } from './blog/GuideCover';
import { Arrow } from './mark';
import { DomainForm } from './MkRoot';

export function FeatureForm() {
  return <>
    <DomainForm light id="dom-hero" />
    <noscript>
      <p className="fp-noscript">Enable JavaScript for website analysis, or <a href="/signup">start your 3-day trial</a>.</p>
    </noscript>
  </>;
}

export function FurtherReading({ guide, links }: { guide: BlogSlug; links: [FeaturePath, string][] }) {
  const post = getPost(guide)!;
  return <nav className="fp-reading" aria-label="Related reading">
    <Link href={'/blog/' + guide}>
      <GuideCover slug={guide} />
      <div>
        <span>Radar guide · {post.readTime} min read</span>
        <h2>{post.title}</h2>
      </div>
    </Link>
    <div>
      {links.map(([href, text]) =>
        <Link key={href} href={href}>{text}<Arrow /></Link>)}
    </div>
  </nav>;
}
