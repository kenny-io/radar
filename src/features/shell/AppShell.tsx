'use client';
// App shell — port of Root/Side/GhostDash from prototype/radar-app.jsx.
import React, { useEffect, useRef, useState } from 'react';
import { useApp, type Page } from '@/client/app';
import { Btn, Icon, LogoTile, Mark, Popover, Skel } from '@/components/ui';
import { Onboarding } from '@/features/onboarding/Onboarding';
import { SupportWidget } from '@/features/support/SupportWidget';
import { GscReconnectBanner, GscReconnectProvider } from '@/features/gsc/GscReconnect';
import '@/features/gsc/gsc.css';
import { GraceBanner } from '@/features/billing/GraceBanner';
import { TrialChip } from '@/features/billing/TrialChip';
// Page-level stylesheets under (app) suspend the first commit and remount AppProvider (a second workspace load), so
// screen CSS that is not in radar.css is imported here, at the shell.
import '@/features/dashboard/first-week.css';
import { ActivityBell } from './ActivityBell';
import type { BusinessSummary, DraftSummary } from '@/lib/types';

import { WorkspaceFinder, destinations } from './WorkspaceFinder';
import '../marketing/public-fonts.css';
import './workspace.css';
import '../dashboard/dashboard.css';
import '../brief/content-tools.css';
import '../performance/insights.css';

const NAV = destinations.filter(([page]) => page !== 'profile' && page !== 'settings');

export function AppShell({ children }: { children: React.ReactNode }) {
  const app = useApp(); const { B, route, onboarding, me } = app;
  const [side, setSide] = useState(false);
  const page = route.page;
  const [compact, setCompact] = useState(false);
  const menu = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!side) return;
    const desktop = matchMedia('(min-width: 901px)');
    const close = () => setSide(false);
    desktop.addEventListener('change', close);
    const trigger = menu.current;
    const onEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !e.defaultPrevented) close();
    };
    window.addEventListener('keydown', onEscape);
    return () => {
      window.removeEventListener('keydown', onEscape);
      desktop.removeEventListener('change', close);
      if (!desktop.matches) trigger?.focus();
    };
  }, [side]);
  const title = page === 'article' ? 'Article' : destinations.find(([key]) => key === page)?.[1];
  let body: React.ReactNode;
  if (!me.currentId) body = <GhostDash name={me.user.name} />;
  else if (!B) body = null; // workspace loading — keep the canvas calm
  else body = children;
  return <GscReconnectProvider key={app.bid || 'none'}><div className="app" data-workspace={page} data-compact={compact}>
    <Side workspace open={side} onClose={() => setSide(false)} />
    {side && <div onClick={() => setSide(false)} style={{ position: 'fixed', inset: 0, zIndex: 55, background: 'oklch(0 0 0 / .2)' }} />}
    <div className="workspace-canvas" inert={side}>
      <div className="workspace-bar">
        <Btn className="mobile-menu" aria-expanded={side} ref={menu} kind="ghost" icon="menu" onClick={() => setSide(true)} aria-label="Menu" />
        <Btn className="desk-menu" kind="ghost" aria-label={compact ? 'Show sidebar' : 'Hide sidebar'} aria-expanded={!compact}
          onClick={() => setCompact(!compact)} iconNode={<svg width="19" height="19" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.45" aria-hidden="true"><rect x="2" y="3" width="16" height="14" rx="3"/><path d="M7.5 3v14"/></svg>} />
        <span className="workspace-location trunc">{title}</span>
        <span className="grow" />
        {B && <WorkspaceFinder key={B.id} />}
        <ActivityBell />
      </div>
      <GraceBanner />
      <main className="main"><GscReconnectBanner /><React.Fragment key={page + (B?.id || '')}>{body}</React.Fragment></main>
    </div>
    {onboarding.open && <Onboarding actor="user" draft={draftOf(me.businesses)} saveCommits autoDomain={null} inApp />}
    {B && !onboarding.open && <SupportWidget key={`${me.user.id}:${B.id}`} businessId={B.id} userEmail={me.user.email} page={page} />}
  </div></GscReconnectProvider>;
}

/** "Add a business" resumes the account's unfinished draft, if any; Onboarding reads its step from the workspace. */
function draftOf(list: BusinessSummary[]): DraftSummary | null {
  const b = list.find(x => x.status === 'onboarding');
  return b ? { id: b.id, domain: b.domain, name: b.name, brand: b.brand, step: null, savedAt: null, analyzed: false } : null;
}

/** The dashboard placeholder behind onboarding. A guest has no name yet: "Welcome." */
export function GhostDash({ name }: { name?: string | null }) {
  return <div className="page" style={{ opacity: .5 }}><div className="col" style={{ gap: 16 }}><span className="sub">{name ? 'Welcome, ' + name.split(' ')[0] + '.' : 'Welcome.'}</span><Skel w="55%" h={40} /><div className="grid-2" style={{ marginTop: 24 }}><Skel h={280} style={{ borderRadius: 20 }} /><Skel h={280} style={{ borderRadius: 20 }} /></div></div></div>;
}

// Close the nested menu before Escape reaches the mobile drawer.
function useMenuEscape(open: boolean, setOpen: (open: boolean) => void, anchor: React.RefObject<HTMLDivElement | null>) {
  useEffect(() => {
    if (!open) return;
    const close = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      setOpen(false);
      anchor.current?.querySelector('button')?.focus();
    };
    document.addEventListener('keydown', close);
    return () => document.removeEventListener('keydown', close);
  }, [open, setOpen, anchor]);
}

export function Side({ open, onClose, workspace }: { workspace?: boolean; open: boolean; onClose: () => void }) {
  const { B, me, go, route, switchBusiness, onboarding } = useApp();
  const [sw, setSw] = useState(false); const swRef = useRef<HTMLDivElement>(null); const page = route.page;
  useMenuEscape(sw, setSw, swRef);
  const ct: Partial<Record<Page, number | null>> = { brief: B?.counts.briefOpen || null, calendar: B?.counts.review || null, backlinks: B?.counts.backlinksPending || null };
  const initials = (me.user.name || '?').split(' ').map(x => x[0]).join('').slice(0, 2);
  const nav = (p: Page) => { onClose(); go(p); };
  // Locked businesses (the owner has no trialing/active subscription) are hidden; absent `access` means unlocked.
  const biz = me.businesses.filter(b => b.status === 'active' && b.access !== false);
  return <aside className={'side' + (open ? ' open' : '')}>
    {workspace ? <div className="workspace-logo"><button type="button" onClick={() => nav('dashboard')} aria-label="Radar dashboard"><Mark s={26}/>Radar</button>
      {open && <Btn autoFocus kind="ghost" icon="x" aria-label="Close menu" onClick={onClose}/>}</div> :
      <div className="row" style={{ padding: '4px 8px 18px', gap: 9 }}><Mark s={22} /><span style={{ fontWeight: 600, fontSize: 16, letterSpacing: '-0.02em' }}>Radar</span><ActivityBell /></div>}
    {B ? <div style={{ position: 'relative', marginBottom: 18 }} ref={swRef}>
      <button className="nav-i workspace-switch" aria-expanded={sw} style={{ height: 52, background: sw ? 'var(--fill)' : undefined }} onClick={() => setSw(!sw)} aria-haspopup="menu"><LogoTile brand={B.profile.brand} s={30} /><span className="col grow" style={{ minWidth: 0, lineHeight: 1.25 }}><span className="trunc" style={{ color: 'var(--ink)' }}>{B.profile.business.name}</span><span className="xs sub trunc" style={{ fontWeight: 400 }}>{B.profile.domain}</span></span><Icon n="chevUD" s={14} /></button>
      <Popover anchor={swRef} open={sw} onClose={() => setSw(false)} style={{ width: '100%' }}>
        {biz.map(b => <button key={b.id} className="pop-i" style={{ height: 46 }} onClick={() => { setSw(false); onClose(); if (b.id !== me.currentId) switchBusiness(b.id); else go('dashboard'); }}><LogoTile brand={b.brand} s={26} /><span className="col grow" style={{ lineHeight: 1.2 }}><span className="small">{b.name}</span><span className="xs sub">{b.domain}</span></span>{b.id === me.currentId && <Icon n="check" s={15} />}</button>)}
        <hr className="hair" style={{ margin: '6px 0' }} />
        <button className="pop-i" onClick={() => { setSw(false); onClose(); onboarding.start(); }}><Icon n="plus" s={16} />Add a business</button>
      </Popover>
    </div> : <div style={{ height: 70 }} />}
    {workspace && <span className="workspace-group">Workspace</span>}
    {NAV.map(([k, l, ic]) => <button key={k} aria-current={page === k ? 'page' : undefined} className={'nav-i' + (page === k || (page === 'article' && k === 'calendar') ? ' on' : '')} onClick={() => nav(k)} disabled={!B}><Icon n={ic} s={18} />{l}{ct[k] ? <span className="ct">{ct[k]}</span> : null}</button>)}
    <span className="grow" />
    <button aria-current={page === 'profile' ? 'page' : undefined} className={'nav-i' + (page === 'profile' ? ' on' : '')} onClick={() => nav('profile')} disabled={!B}><Icon n="profile" s={18} />Business Profile</button>
    <button aria-current={page === 'settings' ? 'page' : undefined} className={'nav-i' + (page === 'settings' ? ' on' : '')} onClick={() => nav('settings')} disabled={!B}><Icon n="gear" s={18} />Settings</button>
    <TrialChip onNavigate={onClose} />
    <UserMenu name={me.user.name} email={me.user.email} initials={initials} onNavigate={onClose} />
  </aside>;
}

/** Sidebar user row → menu with name, email and Log out (the only place to log out). Logging out ends the session and
 *  returns to sign in; business data stays saved. */
function UserMenu({ name, email, initials, onNavigate }: { name: string; email: string; initials: string; onNavigate: () => void }) {
  const [open, setOpen] = useState(false); const ref = useRef<HTMLDivElement>(null); const [busy, setBusy] = useState(false);
  useMenuEscape(open, setOpen, ref);
  const logout = async () => {
    setBusy(true); setOpen(false); onNavigate();
    try { await fetch('/api/auth/signout', { method: 'POST' }); } catch { /* the session cookie is cleared server-side when reachable */ }
    window.location.href = '/signin';
  };
  return <div style={{ position: 'relative', marginTop: 8, paddingTop: 8, borderTop: '1px solid var(--line)' }} ref={ref}>
    <button className="nav-i" style={{ height: 44, background: open ? 'var(--fill)' : undefined }} onClick={() => setOpen(!open)} aria-haspopup="menu" aria-expanded={open} disabled={busy}>
      <span style={{ width: 28, height: 28, borderRadius: 99, background: 'var(--ink)', color: 'var(--on-ink)', display: 'grid', placeItems: 'center', fontSize: 11, fontWeight: 600, flex: 'none' }}>{initials}</span>
      <span className="grow trunc" style={{ color: 'var(--ink)' }}>{name}</span><Icon n="chevUD" s={14} />
    </button>
    <Popover anchor={ref} open={open} onClose={() => setOpen(false)} style={{ width: '100%', top: 'auto', bottom: 'calc(100% + 6px)' }}>
      <div className="col" style={{ padding: '8px 10px 10px', lineHeight: 1.3 }}><span className="small" style={{ fontWeight: 500 }}>{name}</span><span className="xs sub trunc">{email}</span></div>
      <hr className="hair" style={{ margin: '0 0 6px' }} />
      <button className="pop-i" onClick={logout}><Icon n="logout" s={16} />Log out</button>
    </Popover>
  </div>;
}
