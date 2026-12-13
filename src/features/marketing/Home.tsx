import Image from 'next/image';
import Link from 'next/link';
import { HomeFeatures } from './HomeFeatures';
import { HomeCheck } from './HomeCheck';
import { HomeHero } from './HomeScope';
import { PLATFORMS } from '@/lib/constants';
import { PRICING } from '@/lib/seo';
import { Arrow, Check, Closing, Footer, Logo } from './parts';
import { MkRoot } from './MkRoot';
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

function Pricing({ free }: { free: boolean }) {
  return <section id="pricing" className={s.pricing} aria-labelledby="pricing-t">
    <div className={s.wrap}>
      <div className={s.planIntro}>
        <p className={s.label}>Pricing</p>
        <h2 id="pricing-t" className={s.heading}>Every feature. <em>{free ? 'Your choice of AI.' : 'AI included.'}</em></h2>
        <p className={s.body}>{free ? 'Both plans cover' : 'One plan covers'} all the businesses you own, your team and every automation.</p>
      </div>
      {free && <div className={s.rate}>
        <div className={s.pass + ' ' + s.freePass}>
          <span><Image src="/brand/radar-mark.svg" width={23} height={23} alt="" /> Radar Free</span>
          <p><b>$0</b> / month</p>
        </div>
        <dl>
          <dt>Bring your own key</dt><dd>Connect an OpenRouter API key for writing, research, images and AI visibility. Add ElevenLabs for narrated videos.</dd>
          <dt>No card or trial</dt><dd>You pay your providers directly for AI usage, including scheduled work.</dd>
        </dl>
        <a href="/signup?next=%2Fstart-trial%3Fplan%3Dfree" className={s.primary}>Start free with your key <Arrow /></a>
      </div>}
      <div className={s.rate}>
        <div className={s.pass}>
          <span><Image src="/brand/radar-mark-white.svg" width={23} height={23} alt="" /> Radar with AI included</span>
          <p><b>${PRICING.monthly}</b> / month</p>
        </div>
        <dl>
          <dt>Today</dt><dd>Pay ${PRICING.confirmation} to confirm your card and start your trial. It counts toward your first month.</dd>
          <dt>After {PRICING.trialDays} days</dt><dd>Your first invoice is ${PRICING.firstInvoice} after the credit, then ${PRICING.monthly} a month. Cancel before the trial ends to avoid the monthly charge.</dd>
        </dl>
        <a href="/signup" className={s.primary}>Start {PRICING.trialDays}-day trial <Arrow /></a>
      </div>
      <ul>{['Weekly AI checks and search performance', 'Daily Brief and social drafts', 'Content calendar and blog publishing', 'Autopilot and the backlinks network'].map(text => <li key={text}><Check />{text}</li>)}</ul>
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

export function Home({ free = true }: { free?: boolean }) {
  return <MkRoot kind="home">
    <a href="#main" className="skip">Skip to content</a>
    <HomeNavigation />
    <main id="main">
      <HomeHero>
        <p>Radar helps founders and early products reach their first customers through organic search and AI recommendations, without a marketing team or ad budget.</p>
        <div className={s.actions}>
          <HomeCheck />
          <a className={s.secondary} href="#how">See how it works <Arrow /></a>
        </div>
      </HomeHero>
      <ObservatoryTour />
      <HomeFeatures />
      <Platforms />
      <Pricing free={free} />
      <Questions />
      <Closing />
    </main>
    <Footer bot />
  </MkRoot>;
}
