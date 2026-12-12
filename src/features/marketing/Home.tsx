import Image from 'next/image';
import Link from 'next/link';
import { HomeFeatures } from './HomeFeatures';
import { HomeCheck } from './HomeCheck';
import { HomeHero } from './HomeScope';
import { PLATFORMS } from '@/lib/constants';
import { PRICING } from '@/lib/seo';
import { Arrow, Check, Footer, Logo } from './parts';
import { MkRoot, DomainForm } from './MkRoot';
import { HOME_FAQS } from './home-faq';
import { HomeNavigation } from './HomeNavigation';
import { ObservatoryTour } from './ObservatoryTour';
import s from './Home.module.css';

function Platforms() {
  return <section className={s.platforms} id="stack" aria-labelledby="integrations-t">
    <div className={s.wrap}>
      <div className={s.platformText}>
        <p className={s.label}>Publishing</p>
        <h2 id="integrations-t" className={s.heading}>Write it here.<br /><em>Publish it there.</em></h2>
        <p className={s.body}>Connect your blog once. Review each article before it goes live, or turn on daily autopilot when you’re ready.</p>
        <Link href="/features/organic-search">Explore publishing <Arrow /></Link>
      </div>
      <div className={s.network}>
        <ul>{PLATFORMS.map(({ k, l }) => <li key={k} data-logo={k}>
          {k === 'webhook' ? <span aria-hidden="true">{'{ }'}</span> : <Logo k={k} s={32} />}{l}
        </li>)}</ul>
      </div>
    </div>
  </section>;
}

function Pricing() {
  return <section id="pricing" className={s.pricing} aria-labelledby="pricing-t">
    <div className={s.wrap}>
      <div>
        <p className={s.label}>Pricing</p>
        <h2 id="pricing-t" className={s.heading}>One plan. <br /><em>Every feature.</em></h2>
        <p className={s.body}>One subscription covers all the businesses you own. Invite your whole team.</p>
        <ul>{['Weekly AI checks and search performance', 'Daily Brief and social drafts', 'Content calendar and blog publishing', 'Optional backlinks network'].map(text => <li key={text}><Check />{text}</li>)}</ul>
      </div>
      <div className={s.rate}>
        <div className={s.pass}>
          <span><Image src="/brand/radar-mark-white.svg" width={23} height={23} alt="" /> Radar</span>
          <p><b>${PRICING.monthly}</b> / month</p>
        </div>
        <dl>
          <dt>Today</dt><dd>Pay ${PRICING.confirmation} to confirm your card and start your trial. It counts toward your first month.</dd>
          <dt>After {PRICING.trialDays} days</dt><dd>Your first invoice is ${PRICING.firstInvoice} after the credit, then ${PRICING.monthly} a month. Cancel before the trial ends to avoid the monthly charge.</dd>
        </dl>
        <a href="/signup" className={s.primary}>Start {PRICING.trialDays}-day trial <Arrow /></a>
      </div>
    </div>
  </section>;
}

function Questions() {
  return <section className={s.questions} id="faq" aria-labelledby="faq-t">
    <div className={s.wrap}>
      <div>
        <p className={s.label}>FAQ</p>
        <h2 className={s.heading} id="faq-t">Common <br /><em>questions.</em></h2>
      </div>
      <div>
        {HOME_FAQS.map(({ question, answer }) => <details key={question}>
          <summary>{question}</summary>
          <p>{answer}</p>
        </details>)}
      </div>
    </div>
  </section>;
}

export function Home() {
  return <MkRoot kind="home">
    <div id="top" className={s.page}>
      <a href="#main" className="skip">Skip to content</a>
      <HomeNavigation />
      <main id="main">
        <HomeHero>
          <p>Radar checks five AI assistants every week. See who mentions you, find conversations to join and publish answers to your customers’ questions.</p>
          <div className={s.actions}>
            <HomeCheck />
            <a className={s.secondary} href="#how">See how it works <Arrow /></a>
          </div>
          <small>Review your business profile before you sign up</small>
        </HomeHero>
        <ObservatoryTour />
        <HomeFeatures />
        <Platforms />
        <Pricing />
        <Questions />
        <section id="begin" className={s.closing} aria-labelledby="end-t">
          <div className={s.wrap}>
            <span className={s.closingIcon} aria-hidden="true" />
            <h2 id="end-t" className={s.heading}>Put yourself <em>on the radar.</em></h2>
            <DomainForm id="dom-fin" light
              note={`${PRICING.trialDays}-day trial, then $${PRICING.monthly}/month. We credit your $${PRICING.confirmation} payment toward the first month.`} />
            <noscript>
              <p>Enable JavaScript to analyze your website, or <a href="#how">see how Radar works</a>.</p>
            </noscript>
          </div>
        </section>
      </main>
      <Footer bot />
    </div>
  </MkRoot>;
}
