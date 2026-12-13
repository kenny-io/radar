import Link from 'next/link';
import { FeatureForm, FurtherReading } from './FeatureParts';
import { MkRoot, Nav } from './MkRoot';
import { Closing, Footer } from './parts';
import { SocialStudio } from './SocialStudio';
import s from './SocialStudio.module.css';

export function SocialMarketing() {
  return <MkRoot kind="fp">
    <a className="skip" href="#main">Skip to content</a><Nav />
    <main id="main" className="feature-page">
      <section className={s.intro} aria-labelledby="hero-t">
        <div className={'fp-lead ' + s.head}>
          <p className="crumb"><Link href="/#features">Features</Link> / <b>Social marketing</b></p>
          <h1 id="hero-t">One article. <em>Five social posts.</em></h1>
          <p>See how Radar turns a guide to tracking billable hours into a different caption and visual for each platform.</p>
        </div>
        <SocialStudio />
        <div className={'fp-lead ' + s.form}>
          <h2>Try it with <em>your site.</em></h2>
          <FeatureForm />
        </div>
      </section>
      <section className={s.workflow} aria-labelledby="how-t">
        <header>
          <h2 id="how-t">Make every post <em>your own.</em></h2>
          <p>Start with an idea, paste a link or pick an article Radar wrote for you. If you need inspiration, Radar ranks suggestions by their potential search impact.</p>
        </header>
        <figure>
          <img src="/marketing/shots/p-social.webp" width="2000" height="1444" loading="lazy" decoding="async"
            alt="A LinkedIn draft in Radar with editable text, a custom visual and a panel to post now or schedule." />
          <figcaption>Social marketing demo · Edit a post before it goes live</figcaption>
        </figure>
        <div className={s.notes}>
          <div>
            <h3>Set the art direction.</h3>
            <p>Radar draws on your logo, colors and voice from your Business Profile. Pick photography, illustration, a branded graphic, an infographic or describe your own style.</p>
            <p>Images fit each feed. LinkedIn, Facebook and Quora get 1.91:1, X gets 16:9 and Reddit gets 4:3.</p>
          </div>
          <div>
            <h3>Review the details.</h3>
            <p>Edit every word and visual. Reddit drafts lead with advice and disclose your connection to the product.</p>
            <p>Before publishing, Radar checks for up to 280 characters and four images on X, or 3,000 characters and nine images on LinkedIn.</p>
          </div>
        </div>
      </section>
      <section className={s.delivery} aria-labelledby="spec-t">
        <div>
          <h2 id="spec-t">Ready to <em>share?</em></h2>
          <a className="mbtn mbtn-k" href="/signup">Start 3-day trial</a>
        </div>
        <div>
          <h3>Save the whole pack</h3>
          <p>Download all five captions as text, plus one image per platform. For Facebook, Reddit and Quora, copy the post and share it yourself.</p>
          <h3>Schedule LinkedIn and X</h3>
          <p>Publishing is rolling out to an opt-in group. Connect an account to post now or schedule up to two weeks ahead, in 30-minute steps in your time zone. Schedule both channels together or stagger them on the same day.</p>
        </div>
      </section>
<section className="pg-sec" id="faq" aria-labelledby="faq-t"><div className="wrap faq-grid"><div className="faq-side rv"><h2 className="pg-t" id="faq-t">Social marketing <em>questions.</em></h2><p className="pg-l">More answers on the <a href="/#faq">Radar home page</a>.</p></div><div className="faq"><details><summary>Does Radar post to social media for me?</summary><p>For X and LinkedIn, once you connect them. Posting and scheduling is rolling out to an opt-in group first. Facebook, Reddit and Quora are copy and paste.</p></details><details><summary>Can I edit posts before they go out?</summary><p>Yes. Every post and visual is editable. Edits to a scheduled post are included until it sends.</p></details><details><summary>Can it turn my blog posts into social posts?</summary><p>Yes. Paste an article URL, or pick any article Radar wrote for you.</p></details><details><summary>Which image styles are there?</summary><p>Photography, illustration, branded graphic and infographic, or describe your own direction.</p></details><details><summary>Can Radar create packs automatically?</summary><p>Yes, if you turn it on. Choose daily or Monday, Wednesday and Friday, and a time. Save to library keeps new packs for review. Where publishing is enabled, Schedule posts queues supported channels for the next day without another approval.</p></details><details><summary>Can I post as my company page?</summary><p>Yes. Connect a LinkedIn page alongside your profile and choose which one each post goes out as.</p></details></div></div></section>
      <FurtherReading guide="reddit-without-getting-banned" links={[
        ['/features/daily-brief', 'Find conversations worth joining'],
        ['/features/organic-search', 'Turn search queries into articles'],
      ]} />
<Closing />
</main>
<Footer /></MkRoot>;
}
