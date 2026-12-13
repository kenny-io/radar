'use client';

import { useRef, useState } from 'react';
import { performancePath, performanceSeries } from './feature-demo-data';
import { Arrow } from './mark';
import s from './PerformanceStory.module.css';

const series = performanceSeries();
const total = (data: number[]) => data.reduce((sum, n) => sum + n, 0);
const number = new Intl.NumberFormat('en-US');
const clicks = series[0].map(Math.round);
const impressions = series[1].map(Math.round);
const positions = series[3];
const metrics = [
  { label: 'Clicks', value: number.format(total(clicks)), delta: '+38%', data: clicks },
  { label: 'Impressions', value: (total(impressions) / 1000).toFixed(1) + 'k', delta: '+22%', data: impressions },
  { label: 'CTR', value: (total(clicks) / total(impressions) * 100).toFixed(1) + '%', delta: '+0.4 pts', data: clicks.map((v,i) => 100 * v / impressions[i]) },
  { label: 'Avg. position', value: (total(positions) / positions.length).toFixed(1), delta: '−2.1', data: positions },
].map((item, i) => ({ ...item, path: performancePath(item.data, i === 3) }));

function date(day: number) {
  return day < 26 ? 'Oct ' + (6 + day) : 'Nov ' + (day - 25);
}

export function SearchTrend({ children }: { children: React.ReactNode }) {
  const tabs = useRef<(HTMLButtonElement | null)[]>([]);
  const [metric, setMetric] = useState(0);
  const [day, setDay] = useState(17);
  const { label, data, path } = metrics[metric];
  const value = metric < 2 ? number.format(data[day]) : data[day].toFixed(1) + (metric === 2 ? '%' : '');
  const high = Math.max(...data), low = Math.min(...data);
  const fraction = (data[day] - low) / (high - low || 1);
  const y = (metric === 3 ? fraction : 1 - fraction) * 80 + 8;
  return <section className={s.trend} id="pm" aria-labelledby="hero-t">
    <div className={'wrap ' + s.opening}>
      {children}
      <div className={s.results}>
        <p><strong>Last 28 days</strong><span className="fp-live">Interactive demo</span><noscript>Click trend · Demo</noscript></p>
        <div className={s.metrics} role="tablist" aria-label="Search metric" aria-orientation="vertical">
          {metrics.map((item, i) =>
            <button key={item.label} ref={el => { tabs.current[i] = el; }} type="button" role="tab"
              aria-selected={metric === i} id={'pm-tab-' + i} aria-controls="pm-panel" tabIndex={metric === i ? 0 : -1}
              onClick={() => setMetric(i)} onKeyDown={e => {
                const next = ['ArrowRight', 'ArrowDown'].includes(e.key) ? i + 1 : ['ArrowLeft', 'ArrowUp'].includes(e.key) ? i - 1 :
                  e.key === 'Home' ? 0 : e.key === 'End' ? metrics.length - 1 : null;
                if (next === null) return;
                e.preventDefault();
                const index = (next + metrics.length) % metrics.length;
                setMetric(index);
                tabs.current[index]?.focus();
              }}>
              <span>{item.label}</span>
              <svg viewBox="0 0 520 150" preserveAspectRatio="none" aria-hidden="true">
                <path d={item.path} stroke="currentColor" strokeWidth="1.5" fill="none" vectorEffect="non-scaling-stroke" />
              </svg>
              <b>{item.value}</b>
              <em>{item.delta}</em>
            </button>
          )}
        </div>
      </div>
    </div>
    <div className={s.panel} id="pm-panel" role="tabpanel" aria-labelledby={'pm-tab-' + metric}>
      <span className="sr" aria-live="polite">{label} trend. {metric === 3 && 'Lower position values appear higher on the chart.'}</span>
      <div className={s.graph}>
        <svg viewBox="0 0 520 150" preserveAspectRatio="none" aria-hidden="true">
          <defs>
            <linearGradient id="trend-fill" x2="0" y2="1">
              <stop stopColor="#ff8c36" stopOpacity=".44" /><stop offset="1" stopColor="#ffb974" stopOpacity=".04" />
            </linearGradient>
          </defs>
          <path d={path + ' L520 150 H0 Z'} fill="url(#trend-fill)" />
          <path d={path} key={metric} className="ln" fill="none" stroke="var(--sig)" strokeWidth="2.75" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
        </svg>
        <div aria-hidden="true" className={s.guide} style={{left: day / 27 * 100 + '%', top: y + '%'}}>
          <span style={{left: `clamp(calc(100px - ${day / 27 * 100}vw), 0px, calc(${(27 - day) / 27 * 100}vw - 100px))`}}>{date(day)} <b>{label} · {value}</b></span>
        </div>
        <input type="range" aria-label={'Inspect daily ' + label.toLowerCase()} aria-valuetext={date(day) + ', ' + value}
          min={0} max={27} value={day} onChange={e => setDay(e.target.valueAsNumber)}
          onPointerMove={e => {
            if (e.pointerType !== 'mouse') return;
            const bounds = e.currentTarget.getBoundingClientRect();
            setDay(Math.max(0, Math.min(27, Math.round(27 * (e.clientX - bounds.left) / bounds.width))));
          }} />
      </div>
      <div className={s.axis} aria-hidden="true">{[0, 7, 14, 21, 27].map(d => <span key={d}>{date(d)}</span>)}</div>
    </div>
  </section>;
}

const opportunities = [
  {query: 'Freelance invoice template', evidence: '9,200 impressions · Position 11.4', title: 'Refresh the page', detail: 'Searchers can already see this page. Make the file formats obvious in the title and add a section on payment terms.', before: 'Invoice Template | Fieldnote', after: 'Free Freelance Invoice Template for Word, PDF and Google Docs'},
  {query: 'How to estimate design projects', evidence: 'Impressions with no dedicated article', title: 'Write a new article', detail: 'People find the site for this question, but none of its pages answer it directly. Start with a worked estimate for a typical design project.', before: '', after: 'How to Estimate a Design Project, With a Sample Budget'},
];

export function SearchDecisions() {
  const [selected, choose] = useState(0);
  const suggestion = opportunities[selected];
  return <div className={s.decisions}>
    <div>
      <h2 id="how-t">What should you <em>update first?</em></h2>
      <p>Radar flags searches with lots of impressions and few clicks, especially in positions 10–20. <span className="fp-live">Try a query to see the suggested edit.</span></p>
      <div className={s.queries} role="group" aria-label="Example search queries">
        {opportunities.map(({query,evidence},i) => <button key={query} aria-pressed={i === selected} aria-controls="edit-preview" onClick={() => choose(i)}>
          <span>{query}<small>{evidence}</small></span><Arrow />
        </button>)}
      </div>
    </div>
    <div className={s.preview} id="edit-preview" aria-live="polite">
      <small>Suggested edit · Demo</small>
      <h3>{suggestion.title}</h3>
      <p>{suggestion.detail}</p>
      <div>
        <b>SEO title</b>
        {suggestion.before && <del>{suggestion.before}</del>}
        <ins>{suggestion.after}</ins>
      </div>
    </div>
  </div>;
}
