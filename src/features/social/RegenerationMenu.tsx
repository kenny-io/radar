'use client';
import React, { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { PlatLogo } from '@/components/brand';
import { Btn, Icon, Popover } from '@/components/ui';
import { plat } from '@/lib/constants';
import type { Platform } from '@/lib/types';

/** Flip above when needed, keeping even a long menu inside the viewport. */
export function regenerationMenuPosition(anchor: { left: number; right: number; top: number; bottom: number }, viewport: { width: number; height: number }, count: number) {
  const margin = 12, gap = 6, width = Math.min(232, Math.max(0, viewport.width - margin * 2));
  const height = Math.min(12 + count * 44, 408, Math.max(0, viewport.height - margin * 2));
  const below = viewport.height - anchor.bottom - gap - margin, above = anchor.top - gap - margin;
  const top = below >= height || below >= above ? anchor.bottom + gap : anchor.top - gap - height;
  return { left: Math.max(margin, Math.min(anchor.right - width, viewport.width - margin - width)), top: Math.max(margin, Math.min(top, viewport.height - margin - height)), width, height };
}

export function RegenerationMenu({ label, context, targets, disabled, loading, generate = false, onChoose }: {
  label: string; context: string; targets: Platform[]; disabled?: boolean; loading?: boolean; generate?: boolean;
  onChoose: (platforms?: Platform[]) => void;
}) {
  const anchor = useRef<HTMLDivElement>(null), trigger = useRef<HTMLButtonElement>(null), menu = useRef<HTMLDivElement>(null);
  const id = useId();
  const key = `${context}:${targets.join(',')}:${!!disabled}:${!!loading}`;
  const [opened, setOpened] = useState<{ key: string; edge: 'first' | 'last' } | null>(null);
  const [position, setPosition] = useState<ReturnType<typeof regenerationMenuPosition> | null>(null);
  const open = opened?.key === key && !disabled && !loading && targets.length > 0;
  const close = (restore = false) => { setOpened(null); if (restore) trigger.current?.focus(); };
  useEffect(() => { setOpened(null); }, [key]);
  useLayoutEffect(() => {
    if (!open) return;
    const place = () => { if (anchor.current) setPosition(regenerationMenuPosition(anchor.current.getBoundingClientRect(), { width: window.innerWidth, height: window.innerHeight }, targets.length + 1)); };
    place();
    window.addEventListener('resize', place); window.addEventListener('scroll', place, true);
    return () => { window.removeEventListener('resize', place); window.removeEventListener('scroll', place, true); };
  }, [open, opened, targets.length]);
  const positioned = position !== null;
  useLayoutEffect(() => {
    if (!open || !positioned) return;
    const items = menu.current?.querySelectorAll<HTMLButtonElement>('[role="menuitem"]');
    (opened?.edge === 'last' ? items?.[items.length - 1] : items?.[0])?.focus();
  }, [open, opened, positioned]);
  const choose = (platforms?: Platform[]) => { if (!open) return; close(true); onChoose(platforms); };
  return <div ref={anchor} style={{ position: 'relative', maxWidth: '100%' }}>
    <Btn ref={trigger} size={generate ? undefined : 'sm'} kind={generate ? 'secondary' : 'ghost'} icon={generate ? 'image' : 'refresh'} iconR="chevD" loading={loading} disabled={disabled || !targets.length} aria-label={label} aria-haspopup="menu" aria-expanded={open} aria-controls={open ? id : undefined}
      onClick={() => open ? close() : setOpened({ key, edge: 'first' })}
      onKeyDown={event => { if (event.key === 'ArrowDown' || event.key === 'ArrowUp') { event.preventDefault(); setOpened({ key, edge: event.key === 'ArrowUp' ? 'last' : 'first' }); } }}>
      {generate ? 'Generate image' : 'Regenerate'}
    </Btn>
    {open && createPortal(<Popover anchor={anchor} open onClose={() => close()} style={{ position: 'fixed', left: position?.left, top: position?.top, width: position?.width, minWidth: 0, maxWidth: 'calc(100vw - 24px)', visibility: position ? 'visible' : 'hidden', animation: 'none' }}>
      <div ref={menu} id={id} role="menu" aria-label={label} style={{ maxHeight: position ? position.height - 12 : 396, overflowY: 'auto' }} onBlur={event => {
        const next = event.relatedTarget as Node | null;
        if (!menu.current?.contains(next) && !anchor.current?.contains(next)) close();
      }} onKeyDown={event => {
        if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); close(true); }
        else if (event.key === 'Tab') close(true);
        else if (['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) {
          event.preventDefault(); const items = [...event.currentTarget.querySelectorAll<HTMLButtonElement>('[role="menuitem"]')];
          const current = items.indexOf(document.activeElement as HTMLButtonElement);
          const next = event.key === 'Home' ? 0 : event.key === 'End' ? items.length - 1 : (current + (event.key === 'ArrowUp' ? -1 : 1) + items.length) % items.length;
          items[next]?.focus();
        }
      }}>
        <button type="button" role="menuitem" tabIndex={-1} className="pop-i tap" style={{ height: 44 }} onClick={() => choose()}><Icon n="grid" s={16} />All platforms</button>
        {targets.map(k => <button type="button" key={k} role="menuitem" tabIndex={-1} className="pop-i tap" style={{ height: 44 }} onClick={() => choose([k])}><span aria-hidden="true"><PlatLogo k={k} s={16} /></span>{plat(k).l}</button>)}
      </div>
    </Popover>, document.body)}
  </div>;
}
