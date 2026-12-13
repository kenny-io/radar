'use client';

import { useEffect, useRef, useState } from 'react';
import { BRIEF_REPLIES } from './feature-demo-data';
import { Logo } from './parts';
import s from './DailyBrief.module.css';

const threads = [
  {
    source: 'r/freelance', age: '3h',
    title: 'How do you track time without a timer running all day?',
    replies: BRIEF_REPLIES,
  },
  {
    source: 'r/graphic_design', age: '5h',
    title: 'Freelancers, how do you price your first projects?',
    replies: [
      'I priced by the hour at first and lost money on every revision. Switching to a fixed fee with two rounds of edits helped. I still track the hours so I know how much to quote next time.',
      'I work on Fieldnote, a time tracking app. I’d start with a fixed fee and two rounds of revisions. Keep track of how long the work takes, even if you just use your calendar, so you can price the next project more accurately.',
    ],
  },
];

type Stage = 'Open' | 'Copied' | 'Posted' | 'Skipped';

export function MorningIssue() {
  const [selected, select] = useState(0);
  const [stages, update] = useState<Stage[]>(['Open', 'Open']);
  const [styles, change] = useState([0, 0]);
  return <div id="br" className={s.brief} role="group" aria-label="Daily Brief reply demo">
    <div className={s.ribbon}>
      <span><Logo k="reddit" s={21} />Reddit</span>
      <span>Interactive demo</span>
    </div>
    <div className={s.spread}>
      <div className={s.queue} role="group" aria-label="Select a thread">
        {threads.map((thread, index) => (
          <button key={thread.source} type="button" onClick={() => select(index)} aria-pressed={index === selected}>
            <span>{thread.source} · {thread.age}<span data-open={stages[index] === 'Open' || undefined}>{stages[index]}</span></span>
            <strong>{thread.title}</strong>
          </button>
        ))}
      </div>
      <Composer key={selected} index={selected} mode={styles[selected]} stage={stages[selected]}
        choose={value => change(old => old.map((v, i) => i === selected ? value : v))}
        setStage={value => update(old => old.map((v, i) => i === selected ? value : v))} />
    </div>
  </div>;
}

function Composer({ index, mode, stage, choose, setStage }: {
  index: number; mode: number; stage: Stage; choose: (value: number) => void; setStage: (value: Stage) => void;
}) {
  const [message, setMessage] = useState('');
  const [copying, setCopying] = useState(false);
  const action = useRef<HTMLButtonElement>(null), undo = useRef<HTMLButtonElement>(null), revision = useRef(0);
  const thread = threads[index];
  useEffect(() => () => { revision.current++; }, []);
  const reset = () => { revision.current++; setStage('Open'); setMessage(''); setCopying(false); };
  const finish = (value: Stage) => {
    setStage(value);
    setMessage('');
    requestAnimationFrame(() => undo.current?.focus());
  };
  const copy = async () => {
    if (stage === 'Copied') return finish('Posted');
    const current = ++revision.current;
    setCopying(true);
    setMessage('');
    try {
      await navigator.clipboard.writeText(thread.replies[mode]);
      if (current === revision.current) setStage('Copied');
    } catch {
      if (current === revision.current) setMessage('Copy unavailable. Select the reply text and copy it manually.');
    } finally {
      if (current === revision.current) setCopying(false);
    }
  };
  const done = stage === 'Skipped' || stage === 'Posted';
  return <div className={s.composer}>
    <div className={s.heading}>
      <h2>Your reply</h2>
      <div role="group" aria-label="Reply style" className={s.mode}>
        {['Just help', 'Mention Fieldnote'].map((label, i) => <button type="button" key={label} aria-pressed={mode === i} onClick={() => { choose(i); reset(); }}>{label}</button>)}
      </div>
    </div>
    <p className={s.draft} id="br-x" aria-live="polite" key={mode}>{thread.replies[mode]}</p>
    <p className="br-f">{mode ? 'Reddit drafts disclose your connection to Fieldnote and never include links.' : 'Reddit drafts never include links. Only you can post a reply.'}</p>
    <div className={s.actions}>
      {!done && <button type="button" ref={action} id="br-b" onClick={copy} disabled={copying}>
        {copying ? 'Copying…' : stage === 'Copied' ? 'I posted it' : 'Copy reply'}
      </button>}
      <span className="br-st" aria-live="polite">{stage !== 'Open' && stage}</span>
      {done
        ? <button className="br-u" ref={undo} type="button" onClick={() => { reset(); requestAnimationFrame(() => action.current?.focus()); }}>Undo</button>
        : <button type="button" disabled={copying} onClick={() => finish('Skipped')}>Skip</button>}
    </div>
    {message && <p className="br-f" role="status">{message}</p>}
  </div>;
}
