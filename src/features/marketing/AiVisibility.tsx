import Link from 'next/link';
import { FeatureForm, FurtherReading } from './FeatureParts';
import { MkRoot, Nav } from './MkRoot';
import { AiDemo } from './demos';
import { Arrow, Closing, Footer, RadarMark } from './parts';
import s from './VisibilityStory.module.css';

export function AiVisibility() {
  return <MkRoot kind="fp">
    <a href="#main" className="skip">Skip to content</a>
    <Nav />
    <main id="main" className="feature-page">
      <section className={s.opening} aria-labelledby="hero-t">
        <div className="wrap">
          <div className={s.intro}>
            <Link href="/#features"><RadarMark s={21} /> AI visibility</Link>
            <h1 id="hero-t">Does AI <em>recommend you?</em></h1>
            <p>See who gets recommended when buyers ask for advice. Compare the answers, your position and the sites each assistant cites.</p>
          </div>
          <AiDemo />
          <div className={'fp-lead ' + s.start}><FeatureForm /></div>
        </div>
      </section>

      <section className={s.report} aria-labelledby="shot-t">
        <div>
          <h2 id="shot-t">One row for every <em>buyer question.</em></h2>
          <p>Every week, Radar asks ChatGPT, Perplexity, Gemini, Claude and Grok the questions your customers ask, with web search on.</p>
          <p>Start with 3–8 questions based on your target keywords. Add your own or use <b>Collect now</b> to check an answer on demand.</p>
          <a className="mbtn mbtn-k" href="/signup">Start 3-day trial <Arrow /></a>
        </div>
        <figure>
          <img src="/marketing/shots/c-ai.webp" width="2036" height="1080" alt="AI Visibility example with questions down the left and each assistant’s ranking across the row. Fieldnote appears in 6 of 14 collected answers." loading="lazy" />
          <figcaption>AI Visibility demo · Compare your position across five assistants.</figcaption>
        </figure>
      </section>
      <section className={s.gap} aria-labelledby="how-t">
        <div>
          <p className={s.eyebrow}>Reading the results</p>
          <dl>
            <div><dt>Mentioned · #2</dt><dd>Your name was second in the answer. Open it to see the full response and sources.</dd></div>
            <div><dt>Not mentioned</dt><dd>The assistant answered the question and left you out.</dd></div>
            <div><dt>Not collected</dt><dd>There’s no answer yet. Radar only counts completed answers in your total.</dd></div>
          </dl>
        </div>
        <div>
          <h2 id="how-t">Missing from <em>the list?</em></h2>
          <p>Look at the pages the assistant cited. If your site leaves a question unanswered, add it to your calendar. Radar drafts an article for you to review.</p>
          <Link href="/features/organic-search">See how articles get written <Arrow /></Link>
        </div>
      </section>
    <section className="pg-sec" id="faq" aria-labelledby="faq-t">
    <div className="wrap faq-grid"><div className="faq-side rv"><h2 className="pg-t" id="faq-t">AI visibility <em>questions.</em></h2><p className="pg-l">More answers on the <Link href="/#faq">Radar home page</Link>.</p></div><div className="faq"><details><summary>Which assistants does Radar check?</summary><p>ChatGPT, Perplexity, Gemini, Claude and Grok, each with web search on.</p></details><details><summary>How often?</summary><p>Once a week. Collect now runs a check on demand.</p></details><details><summary>Can I add my own questions?</summary><p>Yes. Radar writes 3–8 from your target keywords, and you can add any question of 6 characters or more.</p></details><details><summary>What does “Not collected” mean?</summary><p>There’s no response yet. It isn’t counted as zero, so your numbers only reflect answers Radar actually received.</p></details><details><summary>Can Radar guarantee I get mentioned?</summary><p>No. No one controls what an AI assistant says. Radar shows where you stand and turns each gap into an article that answers the question directly.</p></details><details><summary>How do I get mentioned more often?</summary><p>When you’re left out, add the question to your Content Calendar. Articles that answer a question directly tend to be cited.</p></details></div></div></section>
      <FurtherReading guide="does-chatgpt-recommend-you" links={[
        ['/features/organic-search', 'Write an article for a missing answer'],
        ['/features/backlinks', 'Earn links from relevant articles'],
      ]} />
    <Closing headline={<>Get into the <em>answer.</em></>} /></main>
    
    <Footer />
  </MkRoot>;
}
