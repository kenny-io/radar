import Link from 'next/link';
import { BrandIcon } from '@/components/brand';
import { getPost } from '@/lib/marketing-posts';
import { RadarMark } from './mark';
import { HOME_FEATURES } from './home-links';
import s from './HomeFeatures.module.css';

function Assistants() {
  return (
    <div className={s.ranking}>
      <div className={s.sheet}>
        <strong>Weekly checks</strong>
        {['ChatGPT', 'Claude', 'Gemini', 'Perplexity', 'Grok'].map(name =>
          <div key={name}><BrandIcon k={name} s={16} />{name}</div>
        )}
      </div>
    </div>
  );
}

function Clicks() {
  const line = 'M0 90 C24 88 26 61 52 73 S82 95 106 70 S138 21 162 49 S194 76 220 50 S248 54 272 33 S304 2 327 26 S356 42 380 18 S416 30 452 5';
  return (
    <div className={s.performance}>
      <div className={s.sheet}>
        <div className={s.chartLabel}><BrandIcon k="google" s={17} />Search clicks <small>Last 28 days</small></div>
        <svg viewBox="0 0 452 104" preserveAspectRatio="none" focusable="false">
          <defs>
            <linearGradient id="clicks-fill" x1="0" x2="0" y1="0" y2="1">
              <stop stopColor="var(--sig)" stopOpacity=".34" />
              <stop offset="1" stopColor="var(--sig)" stopOpacity=".01" />
            </linearGradient>
          </defs>
          <path d="M0 22H452M0 54H452M0 86H452" stroke="var(--line)" strokeDasharray="3 4" />
          <path d={line + ' V104H0Z'} fill="url(#clicks-fill)" />
          <path d={line} fill="none" stroke="var(--sig)" strokeWidth="2" vectorEffect="non-scaling-stroke" />
          <path className={s.trace} d={line} fill="none" stroke="var(--sig-ink)" strokeWidth="2.5" pathLength="1" vectorEffect="non-scaling-stroke" />
          <path d="M314 17v85" stroke="var(--sig)" strokeDasharray="3 3" />
          <circle cx="314" cy="17" r="5.5" fill="var(--sig)" stroke="var(--surface)" strokeWidth="2" />
        </svg>
      </div>
    </div>
  );
}

function Threads() {
  return (
    <div className={s.threads}>
      <div className={s.sheet}>
        <strong><BrandIcon k="reddit" s={16} />Reddit</strong>
        Personal replies
      </div>
      <div className={s.sheet}>
        <strong><BrandIcon k="x" s={15} />X</strong>
        Personal and company replies
      </div>
    </div>
  );
}

function Post() {
  return (
    <div className={s.post}>
      <div className={s.sheet}>
        <div className={s.postText}>
          <strong><BrandIcon k="linkedin" s={19} />LinkedIn</strong>
          Edit the caption and visual before you share a post.
        </div>
        <div className={s.photo} />
      </div>
    </div>
  );
}

function Search() {
  const article = getPost('rank-a-new-website');
  return (
    <div className={s.search}>
      <div className={s.sheet}>
        <div><RadarMark s={17} />Radar Blog</div>
        <small>{article?.category}</small>
        <strong>{article?.title}</strong>
      </div>
    </div>
  );
}

function Match() {
  return (
    <div className={s.match}>
      <div className={s.sheet}><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7"><path d="M5 3h14v18H5zM8 8h8M8 12h8M8 16h5" /></svg>Partner article</div>
      <svg width="66" height="52" viewBox="0 0 66 52" fill="none" strokeLinecap="round" strokeLinejoin="round">
        <path d="M3 0v12q0 14 14 14h32q14 0 14 14v12" stroke="var(--mute)" strokeDasharray="2 4" strokeWidth="1.4" />
        <circle cx="33" cy="26" r="14" fill="var(--sig-wash)" />
        <path d="m32 22 2-2a4 4 0 0 1 6 6l-2 2m-4 2-2 2a4 4 0 0 1-6-6l2-2m2 7 7-7" stroke="currentColor" strokeWidth="1.7" />
      </svg>
      <div className={s.sheet}><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7"><circle cx="12" cy="12" r="9" /><ellipse cx="12" cy="12" rx="4" ry="9" /><path d="M3 12h18" /></svg>Your site</div>
    </div>
  );
}

const features = {
  '/features/ai-visibility': [Assistants, 'See which AI assistants mention your product.'],
  '/features/performance': [Clicks, 'Find pages worth updating with Search Console data.'],
  '/features/daily-brief': [Threads, 'Meet people already asking for what you build.'],
  '/features/social-marketing': [Post, 'Turn one article into posts in your own voice.'],
  '/features/organic-search': [Search, 'Plan articles around real search queries.'],
  '/features/backlinks': [Match, 'Review disclosed links with relevant partners.'],
} as const;

export function HomeFeatures() {
  return (
    <section id="features" className={s.features} aria-labelledby="features-title">
      <h2 id="features-title">More ways to <em>get found.</em></h2>
      <div className={s.grid}>
        {HOME_FEATURES.map(({ name, href }) => {
          const [Graphic, line] = features[href];
          return (
            <Link className={s.feature} href={href} key={href}>
              <div className={s.miniature} aria-hidden="true"><Graphic /></div>
              <h3>{name}
                <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M3.5 12.5 12 4M4.5 4H12v7.5" />
                </svg>
              </h3>
              <p>{line}</p>
            </Link>
          );
        })}
      </div>
    </section>
  );
}
