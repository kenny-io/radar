'use client';

import { useState } from 'react';
import { RunOnView } from './demos';
import s from './OrganicSearch.module.css';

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

const week = [
  ['Mon', 'Guide', 'How to estimate design projects', 'how to estimate design projects', '~880', 31],
  ['Tue', 'Template', 'A weekly timesheet for freelancers', 'weekly timesheet template', '~720', 24],
  ['Wed', 'Explainer', 'What is a studio utilization rate?', 'design studio utilization rate', '~260', 26],
  ['Thu', 'How-to', 'How to track billable hours without a timer', 'track billable hours without a timer', '~590', 21],
  ['Fri', 'Guide', 'A guide to calendar-based time tracking', 'calendar based time tracking', '~320', 17],
  ['Sat', 'Comparison', 'Fixed fees or hourly rates for design?', 'fixed fee vs hourly design', '~210', 22],
  ['Sun', 'Listicle', 'Five ways to simplify client billing', 'freelance client billing tips', '~190', 18],
] as const;

export function EditorialCalendar() {
  const [day, setDay] = useState(3);
  const [approved, setApproved] = useState<number[]>([]);
  const [, , title, keyword, volume, difficulty] = week[day];
  const done = approved.includes(day);
  return <div className={s.calendar} role="group" aria-label="Content calendar demo">
    <div className={s.month}>
      <strong>October 2026</strong>
      <span>Fieldnote · Calendar demo</span>
    </div>
    <div role="radiogroup" aria-label="Choose an article to review" className={s.week}>
      {week.map(([name, type, subject], i) =>
        <label key={name}>
          <input type="radio" name="day" checked={day === i} onChange={() => setDay(i)} />
          <span>{name} <b>{12 + i}</b></span>
          <span><small>{type}</small>{subject}</span>
          {approved.includes(i) && <span aria-label="Approved" role="img">✓</span>}
        </label>
      )}
    </div>
    <div className={s.review}>
      <div aria-live="polite">
        <span>{done ? 'Approved' : 'Topic for review'} · October {12 + day}</span>
        <h2>{title}</h2>
        <p>Keyword <strong>{keyword}</strong> · {volume} monthly searches · Difficulty {difficulty}</p>
      </div>
      <button type="button" onClick={() => setApproved(done ? approved.filter(i => day !== i) : [...approved, day])}>
        {done ? 'Undo approval' : 'Approve topic'}
      </button>
    </div>
  </div>;
}
