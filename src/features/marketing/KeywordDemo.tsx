'use client';

import { useState } from 'react';
import { RunOnView } from './demos';

const keywords = [
  ['time tracking software', '~40,500', 84],
  ['best time tracker for freelancers', '~2,400', 52],
  ['how to estimate design projects', '~880', 31],
  ['track billable hours without a timer', '~590', 21],
  ['design studio utilization rate', '~260', 26],
  ['calendar based time tracking', '~320', 17],
] as const;

export function KeywordDemo() {
  const [ceiling, setCeiling] = useState(34);
  const count = keywords.filter(([, , score]) => score <= ceiling).length;
  return (
    <RunOnView className="demo kx" th={.4} delay={350} label="Keyword difficulty for fieldnote.app">
      <div className="kx-controls">
        <label htmlFor="threshold">Difficulty ceiling <output htmlFor="threshold">{ceiling}</output></label>
        <input id="threshold" type="range" min="0" max="100" value={ceiling} onChange={e => setCeiling(e.currentTarget.valueAsNumber)} />
      </div>
      <div className="kx-h"><span>Target keywords</span><span className="vol">Volume</span><span>Difficulty</span></div>
      <ol style={{ '--limit': ceiling + '%' } as React.CSSProperties}>
        {keywords.map(([keyword, volume, score]) => (
          <li key={keyword} className={score > ceiling ? 'out' : undefined}>
            <span className="kw">{keyword}</span><span className="vol">{volume}</span>
            <span className="bar" style={{ '--d': score } as React.CSSProperties}><i /></span>
            <span className="dv">{score}</span>
          </li>
        ))}
      </ol>
      <p className="kx-n"><span>Fieldnote · Estimated volume and difficulty</span>
        <b aria-live="polite">{count} {count === 1 ? 'keyword' : 'keywords'} in reach</b>
      </p>
    </RunOnView>
  );
}
