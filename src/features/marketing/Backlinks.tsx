import Link from 'next/link';
import { FeatureForm } from './FeatureParts';
import { MkRoot, Nav } from './MkRoot';
import { Arrow, Closing, Footer } from './parts';
import { LinkProof } from './LinkProof';
import s from './Backlinks.module.css';

export function Backlinks() {
  return <MkRoot kind="fp">
    <a className="skip" href="#main">Skip to content</a>
    <Nav />
    <main id="main" className="feature-page">
      <section className={s.intro} aria-labelledby="hero-t">
        <h1 id="hero-t">Backlinks that <em>belong.</em></h1>
        <p>Meet partners who write for your audience. Review the exact sentence and the page it links to before you say yes.</p>
        <LinkProof />
        <div className="fp-lead"><FeatureForm /></div>
      </section>
      <section className={s.rules} aria-labelledby="how-t">
        <div className={s.heading}>
          <h2 id="how-t">Your network, <em>your rules.</em></h2>
          <p>Choose topics and a monthly limit of 2, 4 or 8 proposals. Joining is free, and you can leave anytime.</p>
          <a href="/signup">Start 3-day trial <Arrow /></a>
        </div>
        <div className={s.terms}>
          <h3>Who can propose a link?</h3>
          <p>Radar checks for relevant sites in your language when you join and weekly after that. Competitors are excluded. Each partner can send one proposal in each direction every 60 days.</p>
          <h3>Who decides where it goes?</h3>
          <p>Editors choose where a link helps their readers. Both sides approve. You can allow requests to link from your own articles or set auto-approval for matches with authority of 30+, 50+ or 70+.</p>
          <h3>What happens after publication?</h3>
          <p>Radar checks live links weekly and tells both sides when a link disappears. Request removal anytime. The partner has seven days to take it down.</p>
        </div>
      </section>
      <section className={s.detail} aria-labelledby="shot-t">
        <h2 id="shot-t">A clear <em>disclosure.</em></h2>
        <figure>
          <a href="/marketing/shots/c-backlinks.webp" className={s.zoom} aria-label="View the full-size product screenshot">
            <img src="/marketing/shots/c-backlinks.webp" width="1990" height="580" loading="lazy" decoding="async" alt="A proposal in Radar showing the host, linked text, destination and approval controls." />
          </a>
          <figcaption>Backlinks demo · Review the wording, then approve or decline with an optional note.</figcaption>
        </figure>
        <div>
          <p><code>rel="sponsored"</code> is the default and applies when either partner has Qualify on. Only when both switch it off does the link use <code>rel="nofollow"</code>.</p>
          <p>Readers see “(Partner link)” next to the linked text when the host publishes through Radar. Otherwise, the host discloses the relationship on their partner page.</p>
        </div>
      </section>
      <section className="pg-sec" id="faq" aria-labelledby="faq-t">
        <div className="wrap faq-grid">
          <div className="faq-side rv"><h2 className="pg-t" id="faq-t">Backlink <em>questions.</em></h2><p className="pg-l">More answers on the <Link href="/#faq">Radar home page</Link>.</p></div>
          <div className="faq">
            <details><summary>Is the network free?</summary><p>Yes. Joining is free. Leave anytime and request removal of any link.</p></details>
            <details><summary>Are the links safe?</summary><p>Every link is approved by both sides, disclosed, and marked rel="sponsored" by default. There are no exact-match anchor schemes, and every live link is re-checked weekly.</p></details>
            <details><summary>Who will I be matched with?</summary><p>Businesses that share your language and aren’t competitors. How many matches you get depends on how many businesses are in the network.</p></details>
            <details><summary>How many proposals will I get?</summary><p>Up to 2, 4 or 8 new proposals a month, whichever you choose.</p></details>
            <details><summary>What happens if I leave?</summary><p>Leaving stops new proposals. Existing links stay until you request removal.</p></details>
            <details><summary>Do I have to link out to others?</summary><p>No. Partners can request a link from your articles only if you allow it, and you approve each one.</p></details>
          </div>
        </div>
      </section>
      <nav className={s.related} aria-label="Related reading">
        <Link href="/blog/safe-backlinks-new-sites">Backlinks for new sites <Arrow /></Link>
        <Link href="/features/organic-search">Organic search <Arrow /></Link>
        <Link href="/features/ai-visibility">AI visibility <Arrow /></Link>
      </nav>
      <Closing />
    </main>
    <Footer />
  </MkRoot>;
}
