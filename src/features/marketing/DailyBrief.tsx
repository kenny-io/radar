import { FeatureForm } from './FeatureParts';
import { MkRoot, Nav } from './MkRoot';
import { Arrow, Closing, Footer, Logo } from './parts';
import { MorningIssue } from './MorningIssue';
import s from './DailyBrief.module.css';

function Sunrise() {
  return <svg className={s.sun} viewBox="0 0 420 144" fill="none" aria-hidden="true">
    <defs>
      <linearGradient id="dawn" x2="0" y2="1"><stop stopColor="#ffbd58" /><stop offset="1" stopColor="#ff6723" /></linearGradient>
    </defs>
    <g stroke="#ed6018" strokeWidth="1.2" strokeLinecap="round">
      {Array.from({ length: 41 }, (_, i) =>
        <path key={i} transform={`rotate(${i * 4.5 - 90} 210 128)`} d={`M210 40V${i % 2 ? 26 : 11}`} />)}
    </g>
    <path d="M132 128a78 78 0 0 1 156 0" fill="url(#dawn)" />
    <g stroke="#fff" strokeWidth="3">
      <path d="M120 121h180M120 113h180M120 106h180M120 99h180M120 93h180M120 87h180" />
    </g>
    <path d="M0 128h420M52 135h316M114 142h192" stroke="#ed6018" />
  </svg>;
}

export function DailyBrief() {
  return <MkRoot kind="fp">
    <a className="skip" href="#main">Skip to content</a>
    <Nav />
    <main id="main" className="feature-page">
      <section className={s.issue} aria-labelledby="hero-t">
        <header className={s.lead}>
          <div>
            <h1 id="hero-t">Your <em>Daily Brief.</em></h1>
            <p>Wake up to conversations worth joining, with a reply in your voice for each one.</p>
          </div>
          <Sunrise />
        </header>
        <MorningIssue />
      </section>
      <section className={s.start} aria-labelledby="start-t">
        <div>
          <h2 id="start-t">Ready by <em>6 AM.</em></h2>
          <p>Or whenever you like, in your time zone.</p>
        </div>
        <div className="fp-lead"><FeatureForm /></div>
      </section>
      <section className={s.read} aria-labelledby="shot-t">
        <div className={s.kicker}>
          <h2 id="shot-t">A short list, <em>handed to you.</em></h2>
          <div className={s.platforms} aria-hidden="true">
            {['reddit', 'x', 'linkedin', 'hn', 'quora'].map(k => <Logo key={k} k={k} s={26} />)}
          </div>
        </div>
        <p>Overnight, Radar checks public threads on Reddit, X, LinkedIn and Hacker News. Add Quora in settings. Your Business Profile and recent activity help narrow the list to at most two replies per platform, per account.</p>
        <figure>
          <a href="/marketing/shots/c-brief-open.webp" className={s.zoom} aria-label="View the full-size product screenshot">
            <img src="/marketing/shots/c-brief-open.webp" width="2560" height="1150" loading="lazy" decoding="async" alt="Radar Daily Brief with a selected Reddit thread and its draft reply." />
          </a>
          <figcaption>Daily Brief demo · Move through your queue with ↑ and ↓, copy with C or skip with S.</figcaption>
        </figure>
        <dl>
          <dt>Personal or company?</dt><dd>Switch voices on X and LinkedIn. Reddit and Hacker News stay personal. Radar can also draft original feed posts for X and LinkedIn, with optional visuals.</dd>
          <dt>Worth a mention?</dt><dd>For recommendation requests, a personal reply can name your product with a disclosure. Choose Just help to leave it out. Reddit drafts never include links.</dd>
          <dt>Ready to post?</dt><dd>Review the facts, edit directly or ask for a shorter rewrite. You post replies yourself. Skipped threads drop off tomorrow, and Scan again finds new conversations anytime.</dd>
        </dl>
        <a href="/signup">Start 3-day trial <Arrow /></a>
      </section>
      <section className="pg-sec" id="faq" aria-labelledby="faq-t">
        <div className="wrap faq-grid">
          <div className="faq-side rv"><h2 className="pg-t" id="faq-t">Daily Brief <em>questions.</em></h2><p className="pg-l">More answers on the <a href="/#faq">Radar home page</a>.</p></div>
          <div className="faq">
            <details><summary>Will Radar post replies for me?</summary><p>No. Replies are drafted for you to copy and post yourself. Where enabled in your workspace, connected X and LinkedIn accounts can publish your own feed posts after you choose Post now or Schedule.</p></details>
            <details><summary>Could this get me banned on Reddit?</summary><p>Radar is built to avoid it. Replies help first, Reddit drafts never include links, and any mention of your product comes with a disclosure. Each community has its own rules, so read them before you post.</p></details>
            <details><summary>How does Radar choose threads?</summary><p>By fit with the audience in your Business Profile, and by how recently people replied. Older threads are marked as expired, since replies that late rarely get seen.</p></details>
            <details><summary>Can my company account reply too?</summary><p>Yes, on X and LinkedIn. Company replies use “we”, lead with something useful and name the product plainly when it answers the question.</p></details>
            <details><summary>What if a draft doesn’t sound like me?</summary><p>Edit it directly, or use Rewrite. Radar drafts from the voice in your Business Profile, so updating it improves every brief after.</p></details>
            <details><summary>Which platforms are included?</summary><p>Reddit, X, LinkedIn, Hacker News and Quora. Choose any of them in brief settings.</p></details>
          </div>
        </div>
      </section>
      <nav className={s.next} aria-label="More from Radar">
        <h2>Further <em>reading.</em></h2>
        <a href="/blog/reddit-without-getting-banned">How to market on Reddit without getting banned <Arrow /></a>
        <a href="/features/social-marketing">Social marketing <Arrow /></a>
        <a href="/features/ai-visibility">AI visibility <Arrow /></a>
      </nav>
      <Closing />
    </main>
    <Footer />
  </MkRoot>;
}
