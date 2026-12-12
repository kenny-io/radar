import Link from 'next/link';
import { BLOG_POSTS, editorialDate, getPost, type BlogPostMeta, type BlogSlug } from '@/lib/marketing-posts';
import { MkRoot, Nav } from '../MkRoot';
import { Arrow, Closing, Footer, RadarMark } from '../parts';
import { TableOfContents } from './TableOfContents';
import { ArticleBody } from './ArticleBodies';
import { GuideCover } from './GuideCover';
import './blog.css';

type Guide = BlogPostMeta & { slug: BlogSlug };

function ReadingTime({ post }: { post: Guide }) {
  return <span className="bl-meta">
    <time dateTime={post.date}>{editorialDate(post.date)}</time>
    <span>{post.readTime} min read</span>
  </span>;
}

function GuideList({ posts }: { posts: readonly Guide[] }) {
  return <ol className="bl-l">
    {posts.map(post => <li key={post.slug}>
      <Link href={`/blog/${post.slug}`}>
        <GuideCover slug={post.slug} />
        <div className="bl-info">
          <span className="bl-category">{post.category}</span>
          <ReadingTime post={post} />
        </div>
        <h3>{post.title} <Arrow /></h3>
        <p>{post.dek}</p>
      </Link>
    </li>)}
  </ol>;
}

export function BlogIndex() {
  const [latest, ...rest] = BLOG_POSTS;
  return <MkRoot kind="fp">
    <a className="skip" href="#main">Skip to content</a>
    <Nav />
    <main id="main">
      <header className="bl-hero">
        <p className="bl-category">Radar Blog</p>
        <h1>Notes on <em>getting found.</em></h1>
        <p>Practical guides to search, AI visibility and the conversations where your next customers ask for help.</p>
      </header>
      <section className="bl-wrap" aria-label="Latest guides">
        <Link className="bl-f" href={`/blog/${latest.slug}`}>
          <GuideCover slug={latest.slug} />
          <div>
            <span className="bl-category">{latest.category}</span>
            <h2>{latest.title}</h2>
            <p>{latest.dek}</p>
            <ReadingTime post={latest} />
            <span className="bl-go">Read the guide <Arrow /></span>
          </div>
        </Link>
        <h2 className="bl-section">More guides</h2>
        <GuideList posts={rest} />
      </section>
      <Closing />
    </main>
    <Footer />
  </MkRoot>;
}

// Keep the full editorial title in one place while emphasizing each guide's subject.
const emphasis = {
  'does-chatgpt-recommend-you': 'ChatGPT',
  'rank-a-new-website': 'a new website',
  'reddit-without-getting-banned': 'Reddit',
  'page-two-refresh': 'on page two',
  'safe-backlinks-new-sites': 'Backlinks',
} satisfies Record<BlogSlug, string>;

function Title({ post }: { post: Guide }) {
  const subject = emphasis[post.slug];
  const offset = post.title.indexOf(subject);
  if (offset < 0) return <h1>{post.title}</h1>;
  return <h1>{post.title.slice(0, offset)}<em>{subject}</em>{post.title.slice(offset + subject.length)}</h1>;
}

export function BlogArticle({ post }: { post: Guide }) {
  const related = post.related.map(slug => getPost(slug)).filter((item): item is typeof BLOG_POSTS[number] => Boolean(item));
  return <MkRoot kind="fp">
    <a className="skip" href="#main">Skip to content</a>
    <Nav />
    <main id="main">
      <article className="bl-wrap">
        <header className="po-h">
          <div>
            <p className="bl-category"><Link href="/blog">Blog</Link> <span aria-hidden="true">/</span> {post.category}</p>
            <Title post={post} />
            <p>{post.dek}</p>
            <div className="bl-info">
              <span className="po-author"><RadarMark s={19} /> Radar team</span>
              <ReadingTime post={post} />
            </div>
          </div>
          <GuideCover slug={post.slug} />
        </header>
        <div className="po-g">
          <TableOfContents sections={post.toc} />
          <div className="po-b">
            <ArticleBody slug={post.slug} />
            <aside className="po-cta" aria-labelledby="feature-name">
              <p className="bl-category" id="feature-name">{post.cta.label}</p>
              <h2>{post.cta.headline}</h2>
              <p>{post.cta.description}</p>
              <Link className="bl-go" href={post.cta.href}>See how it works <Arrow /></Link>
            </aside>
          </div>
        </div>
      </article>
      <section className="bl-wrap" aria-labelledby="more-t">
        <div className="bl-section">
          <h2 id="more-t">Keep <em>reading.</em></h2>
          <Link className="bl-go" href="/blog">All posts <Arrow /></Link>
        </div>
        <GuideList posts={related} />
      </section>
      <Closing />
    </main>
    <Footer />
  </MkRoot>;
}
