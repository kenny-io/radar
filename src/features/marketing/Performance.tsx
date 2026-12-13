import Link from 'next/link';
import { GoogleMark } from '@/components/brand';
import { FeatureForm, FurtherReading } from './FeatureParts';
import { MkRoot, Nav } from './MkRoot';
import { Closing, Footer, Arrow } from './parts';
import { SearchTrend, SearchDecisions } from './SearchTrend';
import s from './PerformanceStory.module.css';

export function Performance() {
  return <MkRoot kind="fp">
    <a className="skip" href="#main">Skip to content</a>
    <Nav />
    <main id="main" className="feature-page">
      <SearchTrend>
        <div className="fp-lead">
          <Link href="/#features" className={s.kicker}><GoogleMark s={20} /> Search performance</Link>
          <h1 id="hero-t">Turn impressions <em>into clicks.</em></h1>
          <p>See what brings people to your site. Radar uses Google Search Console to find pages that could earn more clicks and suggests what to change.</p>
          <FeatureForm />
        </div>
      </SearchTrend>
      <section className="wrap" aria-labelledby="how-t">
        <SearchDecisions />
      </section>
      <section className={s.report} aria-labelledby="shot-t">
        <div>
          <h2 id="shot-t">Your data, <em>your call.</em></h2>
          <a href="/signup" className="mbtn mbtn-k">Start 3-day trial <Arrow /></a>
        </div>
        <div>
          <details open>
            <summary>Connect Google Search Console</summary>
            <p>Choose your property and Radar imports up to 16 months of history. Access is read-only. Disconnect in Settings at any time.</p>
          </details>
          <details>
            <summary>Compare search results over time</summary>
            <p>Compare the last 7, 28 or 90 days with the previous period. Explore queries, pages and keywords. Search Console data is marked Measured. A ~ marks an estimate.</p>
          </details>
          <details>
            <summary>Review the suggested changes</summary>
            <p>Radar ranks suggestions by expected impact. Compare titles, descriptions and proposed edits before adding a refresh to your calendar. Rankings can change and results aren’t guaranteed.</p>
          </details>
          <details>
            <summary>Publish on your terms</summary>
            <p>Approved updates go to the existing post on supported platforms. GitHub opens a pull request and signed webhooks receive the existing URL.</p>
            <Link href="/features/organic-search">Explore publishing <Arrow /></Link>
          </details>
        </div>
        <details className={s.capture}>
          <summary>View the full Performance dashboard</summary>
          <img src="/marketing/shots/p-perf.webp" width="2000" height="1255" loading="lazy" alt="Performance in Radar with clicks, impressions, CTR and average position for the last 28 days, followed by suggested updates." />
          <p>Performance demo · See which pages to update first.</p>
        </details>
      </section>
      <section className="pg-sec" id="faq" aria-labelledby="faq-t"><div className="wrap faq-grid"><div className="faq-side rv"><h2 className="pg-t" id="faq-t">Performance <em>questions.</em></h2><p className="pg-l">More answers on the <a href="/#faq">Radar home page</a>.</p></div><div className="faq"><details><summary>Do I need Google Search Console?</summary><p>For Performance, yes. It’s free from Google. The rest of Radar works without it, using keyword estimates instead.</p></details><details><summary>What access does Radar need?</summary><p>Read-only. Radar never changes your Search Console settings.</p></details><details><summary>How soon will I see data?</summary><p>Radar imports 16 months of history in the background, and the page fills in as it syncs.</p></details><details><summary>What’s a refresh?</summary><p>An update to a page that already ranks: a better title, a clearer meta description, or a missing section. It goes through the same review as a new article.</p></details><details><summary>Is AI visibility included?</summary><p>Yes. It has its own AI Visibility page and is part of the same plan.</p></details><details><summary>My site is new and has little data. Is it still useful?</summary><p>It grows with you. Early on, Radar leans on keyword estimates. As impressions arrive, suggestions get sharper.</p></details></div></div></section>
      <FurtherReading guide="page-two-refresh" links={[
        ['/features/organic-search', 'Plan your next article'],
        ['/features/ai-visibility', 'Check your visibility in AI answers'],
      ]} />
<Closing headline={<>Get more from <em>search.</em></>} />
</main>
<Footer /></MkRoot>;
}
