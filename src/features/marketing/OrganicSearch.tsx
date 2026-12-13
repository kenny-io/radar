import Link from 'next/link';
import { FeatureForm, FurtherReading } from './FeatureParts';
import { MkRoot, Nav } from './MkRoot';
import { EditorialCalendar, KeywordDemo } from './KeywordDemo';
import s from './OrganicSearch.module.css';
import { Arrow, Closing, Footer, Logo } from './parts';

export function OrganicSearch() {
  return <MkRoot kind="fp">
    <a className="skip" href="#main">Skip to content</a>
    <Nav />
    <main id="main" className="feature-page">
      <section aria-labelledby="hero-t" className={s.intro}>
        <div className={'fp-lead ' + s.masthead}>
          <div>
            <p className="crumb"><Link href="/#features">Features</Link> / <b>Organic search</b></p>
            <h1 id="hero-t">A month of articles, <em>planned.</em></h1>
          </div>
          <div>
            <p>Reach people searching on Google. Radar plans 30 topics your site can compete for, drafts each article and publishes on your schedule.</p>
            <FeatureForm />
          </div>
        </div>
        <EditorialCalendar />
      </section>

      <section className={s.research} aria-labelledby="why-t">
        <div>
          <p className={s.label}>Keyword research</p>
          <h2 id="why-t">Which searches <em>are in reach?</em></h2>
          <p>Radar reads your Business Profile, target keywords and published articles. Connect Search Console to bring in your real queries, too.</p>
          <p>For a new site, “time tracking software” might be a stretch. A specific question about tracking billable hours gives you a place to start.</p>
          <p>Move the difficulty ceiling to see which keywords make the cut.</p>
        </div>
        <div className="fp-window"><KeywordDemo /></div>
      </section>

      <section className={s.publication} aria-labelledby="how-t">
        <div className={s.spread}>
          <div>
            <p className={s.label}>Editorial calendar</p>
            <h2 id="how-t">Decide what <em>goes live.</em></h2>
            <p>See why Radar chose each topic. Approve the whole month or move individual articles between days. Radar drafts each article the day before its publishing date.</p>
            <p>Every draft waits for your approval by default. Turn on Daily autopilot to publish automatically after you confirm your schedule.</p>
            <a className={s.link} href="/signup">Start 3-day trial <Arrow /></a>
          </div>
          <figure>
            <img src="/marketing/shots/c-calendar.webp" width="1990" height="1620" loading="lazy" decoding="async" alt="A month of article topics in Radar, with a publishing schedule and an Approve all option." />
            <figcaption>Content Calendar demo · Review-first publishing</figcaption>
          </figure>
        </div>
        <div className={s.spread}>
          <div>
            <p className={s.label}>Content refreshes</p>
            <h2 id="perf-t">Give page two <em>another look.</em></h2>
            <p>Radar checks for pages in positions 8–20 with high impressions or few clicks. Each opportunity comes back to your calendar as a refresh.</p>
            <p>Measured results come from Search Console. A tilde (~) marks estimates. Rankings take time and can’t be guaranteed.</p>
            <Link className={s.link} href="/features/performance">Explore Performance <Arrow /></Link>
          </div>
          <figure>
            <img src="/marketing/shots/p-perf.webp" width="2000" height="1255" loading="lazy" decoding="async" alt="Radar Performance with Search Console trends and suggestions ranked by impact." />
            <figcaption>Performance demo · What to improve next</figcaption>
          </figure>
        </div>
      </section>

      <section className={s.draft} aria-labelledby="spec-t">
        <div>
          <p className={s.label}>Article editor</p>
          <h2 id="spec-t">From first draft <em>to your blog.</em></h2>
          <p>Review your article in Radar, then publish it directly to one of 10 connected platforms.</p>
          <div className={s.marks} aria-hidden="true">{['wordpress', 'ghost', 'shopify', 'webflow', 'github'].map(name => <Logo key={name} k={name} s={25} />)}</div>
        </div>
        <div className={s.details}>
          <details open><summary>Brief and format</summary><p>Choose the angle, outline and length. Short is around 900 words, Standard 1,400 and Long 2,200. Write a how-to, guide, comparison, listicle, explainer or template.</p></details>
          <details><summary>Sources and editing</summary><p>Follow inline citations. Remove a source and Radar flags the claims that relied on it. Shorten, simplify or expand a selection, or rewrite the whole article from its brief.</p></details>
          <details><summary>Images and video</summary><p>Each draft includes a hero image in your brand colors with alt text and three embeddable YouTube suggestions credited to their creators.</p></details>
          <details><summary>Search preview</summary><p>Review the URL slug, title of up to 60 characters and meta description of up to 155 characters together in a search result preview.</p></details>
          <details><summary>Publishing destinations</summary><p>Connect Framer, Ghost, GitHub, Notion, Shopify, Webflow, Wix, WordPress or WordPress.com, or use a webhook. Refreshes update existing posts. GitHub opens a pull request and webhooks receive the original URL.</p></details>
        </div>
      </section>
    <section className="pg-sec" id="faq" aria-labelledby="faq-t">
    <div className="wrap faq-grid"><div className="faq-side rv"><h2 className="pg-t" id="faq-t">Organic search <em>questions.</em></h2><p className="pg-l">More answers on the <Link href="/#faq">Radar home page</Link>.</p></div><div className="faq"><details><summary>My domain is new. Will this work?</summary><p>Radar is built for that. It sets a difficulty ceiling for your domain and aims articles at keywords your site can realistically win. Ranking still takes time.</p></details><details><summary>Will anything publish without me seeing it?</summary><p>Not by default. Each article waits for your approval. Daily autopilot is optional and needs an explicit acknowledgment.</p></details><details><summary>What happens to pages that already rank?</summary><p>Pages at positions 8–20 with high impressions or low click-through come back as Refresh entries. Nothing changes on your site until you approve the refreshed article and it publishes.</p></details><details><summary>Can I change the topics?</summary><p>Yes. Replace topic offers 3 alternatives, you can drag topics between days, and Regenerate replaces only unapproved topics.</p></details><details><summary>How often does Radar publish?</summary><p>Daily, weekdays, or a custom schedule of 1–7 articles a week, at a time and timezone you choose.</p></details><details><summary>Do I need Google Search Console?</summary><p>No, but it helps. Radar uses your real queries to find opportunities and refreshes. Access is read-only, and Radar imports 16 months of history.</p></details></div></div></section>
      <FurtherReading guide="rank-a-new-website" links={[
        ['/features/ai-visibility', 'See if AI cites your articles'],
        ['/features/backlinks', 'Find relevant backlink partners'],
      ]} />
    <Closing /></main>
    
    <Footer />
  </MkRoot>;
}
