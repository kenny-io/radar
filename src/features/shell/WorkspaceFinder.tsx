'use client';

import { useEffect, useRef, useState } from 'react';
import { useApp, type Page } from '@/client/app';
import { Btn, Icon, Modal, type IconName } from '@/components/ui';

export const destinations: [Page, string, IconName][] = [
  ['dashboard', 'Dashboard', 'home'], ['brief', 'Daily Brief', 'brief'],
  ['calendar', 'Content Calendar', 'calendar'], ['social', 'Social Marketing', 'social'],
  ['performance', 'Performance', 'chart'], ['backlinks', 'Backlinks', 'link'],
  ['profile', 'Business Profile', 'profile'], ['settings', 'Settings', 'gear'],
];

export function WorkspaceFinder() {
  const { B, go, onboarding } = useApp();
  const [open, setOpen] = useState(false);
  const [shortcutKey, setShortcutKey] = useState('⌘');
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState(0);
  const list = useRef<HTMLDivElement>(null);
  const show = () => { setQuery(''); setSelected(0); setOpen(true); };
  useEffect(() => {
    setShortcutKey(/Mac|iPhone|iPad/.test(navigator.platform) ? '⌘' : 'Ctrl');
    const shortcut = (e: KeyboardEvent) => {
      if (!(e.metaKey || e.ctrlKey) || e.key.toLowerCase() !== 'k' || e.defaultPrevented) return;
      if (onboarding.open || document.querySelector('.workspace-canvas[inert]') || document.querySelector('[aria-modal="true"],dialog[open]') ||
          (e.target instanceof Element && e.target.closest('input,textarea,[contenteditable]'))) return;
      e.preventDefault();
      show();
    };
    window.addEventListener('keydown', shortcut);
    return () => window.removeEventListener('keydown', shortcut);
  }, [onboarding.open]);

  const search = query.trim().toLowerCase();
  const results = destinations.map(([page, title, icon]) => ({
    title, icon, detail: 'Page', run: () => go(page),
  })).filter(item => item.title.toLowerCase().includes(search));
  if (search && B) {
    for (const entry of B.calendar.entries) {
      if (['proposed', 'approved', 'drafting'].includes(entry.status) || !entry.title.toLowerCase().includes(search)) continue;
      results.push({ title: entry.title, icon: 'doc', detail: 'Article', run: () => go('article', entry.id) });
    }
  }
  const choose = (i: number) => { if (results[i]) { setOpen(false); results[i].run(); } };
  return <>
    <button type="button" className="workspace-find" aria-label="Search workspace" onClick={show} aria-haspopup="dialog">
      <Icon n="search" s={17}/><span>Search</span><kbd>{shortcutKey} K</kbd>
    </button>
    <Modal label="Search workspace" width={540} open={open} onClose={() => setOpen(false)} focus>
      <div className="workspace-search">
        <div className="row">
          <Icon n="search" s={21}/>
          <input data-autofocus autoComplete="off" className="input-bare" placeholder="Search pages and articles" aria-label="Search pages and articles"
            role="combobox" aria-autocomplete="list" aria-expanded="true" aria-controls="workspace-results"
            aria-activedescendant={results[selected] ? 'workspace-hit-' + selected : undefined}
            value={query} onChange={e => { setQuery(e.target.value); setSelected(0); if (list.current) list.current.scrollTop = 0; }}
            onKeyDown={e => {
              if (e.nativeEvent.isComposing || !results.length) return;
              if (e.key === 'Enter') { e.preventDefault(); choose(selected); return; }
              if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
              e.preventDefault();
              const index = (selected + (e.key === 'ArrowDown' ? 1 : -1) + results.length) % results.length;
              setSelected(index);
              list.current?.children[index]?.scrollIntoView({ block: 'nearest' });
            }} />
          <Btn kind="ghost" icon="x" aria-label="Close search" onClick={() => setOpen(false)}/>
        </div>
        <div ref={list} id="workspace-results" role="listbox" aria-label="Matches">
          {results.map(({ title, detail, icon }, i) => <button type="button" key={i}
            role="option" aria-selected={selected === i} id={'workspace-hit-' + i} onClick={() => choose(i)}>
            <Icon n={icon} s={18}/><span className="grow trunc">{title}</span><span className="xs sub">{detail}</span>
          </button>)}
        </div>
        {!results.length && <p role="status">No matching pages or articles.</p>}
      </div>
    </Modal>
  </>;
}
