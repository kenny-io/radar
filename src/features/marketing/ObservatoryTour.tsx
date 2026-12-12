'use client';

import { Fragment, useEffect, useState } from 'react';
import { BrandIcon } from '@/components/brand';
import { FEATURE_GROUPS } from './home-links';
import { Arrow, RadarMark } from './mark';
import s from './ObservatoryTour.module.css';

type Step = typeof FEATURE_GROUPS[number]['id'];

const icons: Record<Step, React.ReactNode> = {
  check: <><circle cx="10" cy="10" r="6.8" /><path d="m15 15 5.6 5.6M7.2 10l2 2 3.7-4" /></>,
  join: <><path d="M3 4.5h14V15H9l-5.9 4V4.5ZM8 9.8h4M20.8 9.5v11L17 18h-5" /></>,
  publish: <><path d="m14.5 5.5 4 4m-10.2 10-5 1.2 1.2-5L17 3.2a1.5 1.5 0 0 1 2.1 0l1.7 1.7a1.5 1.5 0 0 1 0 2.1L8.3 19.5ZM14 20h7" /></>,
};

const assistants = [
  {
    name: 'ChatGPT',
    question: 'Does ChatGPT recommend you?',
    detail: 'Radar sends your buyers’ questions to ChatGPT with web search on. Read the full answer with your product name highlighted wherever it appears.',
  },
  {
    name: 'Claude',
    question: 'Where does Claude place you?',
    detail: 'When Claude recommends several products, Radar shows your position in the list. Compare how your product appears across different questions.',
  },
  {
    name: 'Gemini',
    question: 'Which sites does Gemini cite?',
    detail: 'Open the sources behind a Gemini answer. Radar marks your own domain so you can tell when Gemini cites a page you published.',
  },
  {
    name: 'Perplexity',
    question: 'What makes a page worth citing?',
    detail: 'Follow the links in a Perplexity answer. Look for details other pages cover that your site could explain better, then add the topic to your calendar.',
  },
  {
    name: 'Grok',
    question: 'Which questions leave you out?',
    detail: 'Check which Grok answers mention you and which ones skip you. Add a question you’ve heard on a sales call and run a fresh check whenever you like.',
  },
];

function Visibility() {
  return (
    <div className={s.visibility} role="group" aria-label="Explore AI assistants">
      <div className={s.frequency}>
        <strong>{assistants.length}</strong>
        <div>
          <b>AI assistants</b>
          <p>Checked every week</p>
        </div>
      </div>
      {assistants.map(({ name, question, detail }, index) => (
        <Fragment key={name}>
          <label className={s.assistant} title={name}>
            <input type="radio" name="tour-assistant" value={name} aria-controls={'guide-' + name} defaultChecked={index === 0} />
            <BrandIcon k={name} s={19} />
            <span>{name}</span>
            <Arrow />
          </label>
          <div className={s.answer} id={'guide-' + name}>
            <strong><BrandIcon k={name} s={22} />{name}</strong>
            <h3>{question}</h3>
            <p>{detail}</p>
          </div>
        </Fragment>
      ))}
      <div className={s.next}>
        <a href="/features/ai-visibility">Explore AI visibility</a>
        <a href="#join">Find conversations <Arrow /></a>
      </div>
    </div>
  );
}

function Conversation() {
  return (
    <div className={s.conversation}>
      <div className={s.thread}>
        <div className={s.source} role="img" aria-label="Reddit, X, LinkedIn, Hacker News and Quora">
          {['reddit', 'x', 'linkedin', 'hn', 'quora'].map(key => <BrandIcon key={key} k={key} s={22} />)}
        </div>
        <h3>Find a question you can answer.</h3>
        <p>Each morning, your Daily Brief brings you relevant threads and drafts a reply in your voice. Read the original conversation before you jump in.</p>
      </div>
      <div className={s.response}>
        <details open>
          <summary>
            <svg width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" aria-hidden="true">
              <path d="M8 3 2 9l6 6v-4q7 0 10 6 0-10-10-10Z" />
            </svg>
            When to mention your product
          </summary>
          <p>If someone asks for a recommendation, explain how your product helps and disclose your connection. Choose <b>Just help</b> to leave your product out.</p>
        </details>
        <small>You review and post each reply yourself.</small>
        <div className={s.next}><a href="#publish">Plan an article <Arrow /></a></div>
      </div>
    </div>
  );
}

function Article() {
  return (
    <div className={s.article}>
      <div className={s.cover} />
      <div className={s.draft}>
        <small>Review before publishing</small>
        <h3>Give the answer a home on your site.</h3>
        <ol>
          <li>Pick a topic from your calendar.</li>
          <li>Review the draft, sources and images.</li>
          <li>Approve it for your next publishing date.</li>
        </ol>
        <a className={s.review} href="/features/organic-search">Explore article publishing <Arrow /></a>
      </div>
    </div>
  );
}

export function ObservatoryTour() {
  // Fragment selectors also show the correct step before hydration and without JavaScript.
  const [active, setActive] = useState<Step>();
  useEffect(() => {
    function syncStep() {
      const step = FEATURE_GROUPS.find(group => location.hash === '#' + group.id);
      setActive(step?.id ?? 'check');
    }
    syncStep();
    window.addEventListener('hashchange', syncStep);
    return () => window.removeEventListener('hashchange', syncStep);
  }, []);

  return (
    <section className={s.tour} id="how" aria-labelledby="tour-heading" data-active={active}>
      {FEATURE_GROUPS.map(({ id }) => <span key={id} id={id} className={s.anchor} />)}
      <h2 id="tour-heading">One question, <em>three moves.</em></h2>
      <nav className={s.steps} aria-label="How Radar works">
        {FEATURE_GROUPS.map(({ id, name }) =>
          <a key={id} href={'#' + id} aria-current={active === id ? 'step' : undefined} aria-controls={'tour-' + id}
            onClick={event => {
              if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
              event.preventDefault();
              // Keep focus and scroll position when switching steps in place.
              history.replaceState(history.state, '', '#' + id);
              setActive(id);
            }}>
            <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              {icons[id]}
            </svg>
            {name}
          </a>
        )}
      </nav>
      <div className={s.stage}>
        <div className={s.workspace}>
          <div className={s.header}>
            <RadarMark s={24} />
            <strong>Radar</strong>
            <span data-step="check">AI visibility</span>
            <span data-step="join">Daily Brief</span>
            <span data-step="publish">Content calendar</span>
          </div>
          <div className={s.panels} aria-live="polite">
            <div data-step="check" id="tour-check"><Visibility /></div>
            <div data-step="join" id="tour-join"><Conversation /></div>
            <div data-step="publish" id="tour-publish"><Article /></div>
          </div>
        </div>
      </div>
    </section>
  );
}
