import { isEducationLanding } from '../services/lifecycle/educationLinks';
// Every page-level gating decision (architecture §4.3, §3.4 of the handoff). Pages and auth endpoints call only these.
import { currentGuest, currentUser, type SessionUser } from '../auth/session';
import { env } from '../env';
import { DOMAIN_RE } from '@/lib/format';
import type { OnboardingStageProps, PendingProfile, TrialPageProps } from '@/lib/types';
import { accessSummary, accountOf, billingEnforced, ownAccess } from './access';
import { byokProps } from './byokStatus';
import { byokAvailable } from './byokKeys';
import { commitDraft, draftOf, toDraftSummary } from './draft';
import { billingState } from './state';
import { restartDueCents } from './provider';
import { listDeleted } from '../deletion';

export type Entry = { redirect: string } | { render: true; committed?: string };

/** Where a just-committed profile opens. */
export const SAVED_DASHBOARD = '/dashboard?saved=profile';
/** A server component can't set cookies, so it sends the browser through GET /api/b/current, which makes `bid` current
 *  and continues to `next` (D2: a committed profile opens on itself, not on the account's oldest business). */
export const openBusinessUrl = (bid: string, next = '/dashboard') => `/api/b/current?id=${encodeURIComponent(bid)}&next=${encodeURIComponent(next)}`;

/** Where a signed-in user belongs: (app)/layout.tsx, the auth endpoints and the Google callback. Self-heals a saved draft
 *  for a user with access (a claim by a user who already pays, or a webhook that ran before the draft was saved). */
export async function resolveEntry(u: SessionUser): Promise<Entry> {
  let a = await accessSummary(u.id);
  if (a.draft?.savedAt && a.own) {
    const bid = await commitDraft(a.draft.id);
    a = await accessSummary(u.id);
    if (bid && a.accessible.length) return { render: true, committed: bid };
  }
  if (a.accessible.length) return { render: true };          // members ride on the owner (D6)
  if (a.draft?.savedAt) return { redirect: '/start-trial' };
  if (a.ownsActive) return { redirect: '/start-trial' };     // AC-G6: returning owner without access
  return { redirect: '/onboarding' };                        // no business, or a draft not saved yet
}

/** `?domain=` as the marketing fields clean it (AC-M3): trim, lowercase, strip scheme and www., cut at / ? # or space. */
export function cleanAutoDomain(v?: string | null): string | null {
  if (!v) return null;
  const d = v.trim().toLowerCase().replace(/^https?:\/\//, '').replace(/^www\./, '').split(/[/?#\s]/)[0];
  return DOMAIN_RE.test(d) ? d : null;
}
const withDomain = (path: string, d: string | null) => d ? `${path}?domain=${encodeURIComponent(d)}` : path;

/** /start-trial: no user → /signup; access → commit a saved draft → /dashboard (?saved=profile when it committed); else the page. */
export async function trialGuard(): Promise<{ redirect: string } | { props: TrialPageProps }> {
  const u = await currentUser();
  if (!u) return { redirect: '/signup' };
  if (await ownAccess(u)) {
    const d = await draftOf(u.id);
    const committed = d?.onboarding?.savedAt ? await commitDraft(d.id) : null;
    return { redirect: committed ? openBusinessUrl(committed, SAVED_DASHBOARD) : '/dashboard' };
  }
  return { props: { state: await billingState(u, { restartDueCents }), publishableKey: env.stripePublishableKey || null, email: u.email } };
}

/** /start (anonymous onboarding): a real user goes to /onboarding; otherwise the guest's draft (or none yet). */
export async function startGuard(domain?: string | null): Promise<{ redirect: string } | { props: OnboardingStageProps }> {
  const autoDomain = cleanAutoDomain(domain);
  if (await currentUser()) return { redirect: withDomain('/onboarding', autoDomain) };
  const g = await currentGuest();
  const d = g ? await draftOf(g.id) : null;
  return { props: { actor: g ? 'guest' : 'none', user: null, draft: d ? toDraftSummary(d) : null, saveCommits: false, autoDomain, deleted: [] } };
}

/** /onboarding (signed in): no user → /start (guest cookie) or /signup; else the user's draft. This is also the
 *  no-business screen, so it carries the owner's deleted businesses that can still be restored. */
export async function onboardingGuard(domain?: string | null): Promise<{ redirect: string } | { props: OnboardingStageProps }> {
  const autoDomain = cleanAutoDomain(domain);
  const u = await currentUser();
  if (!u) return { redirect: (await currentGuest()) ? withDomain('/start', autoDomain) : '/signup' };
  const saveCommits = await ownAccess(u);
  const [d, deleted, account] = await Promise.all([draftOf(u.id), listDeleted(u.id), accountOf(u.id)]);
  return { props: { actor: 'user', user: { name: u.name, email: u.email }, draft: d ? toDraftSummary(d) : null, saveCommits, autoDomain, deleted, ...byokProps(account, billingEnforced(u.email)) } };
}

/** /signup and /signin: the pending variant when this browser's guest has a saved draft (AC-S2). */
export async function signupContext(): Promise<{ pending: PendingProfile | null }> {
  const g = await currentGuest();
  const d = g ? await draftOf(g.id) : null;
  if (!d?.onboarding?.savedAt) return { pending: null };
  const s = toDraftSummary(d);
  return { pending: { name: s.name, domain: s.domain, brand: s.brand } };
}

const APP_PATH = /^\/(dashboard|calendar|article|performance|profile|settings|social|brief|backlinks)(\/|\?|#|$)/;
/** Work emails may return through this one landing route after authentication. No generic /email or /api allowance. */
function isWorkLanding(n: string) {
  if (!n.startsWith('/email/open?') || n.includes('#') || /[\\\u0000-\u001f\u007f]/.test(n)) return false;
  const params = new URLSearchParams(n.slice('/email/open?'.length));
  if ([...params].length !== 3 || [...params.keys()].some(key => !['businessId', 'kind', 'ref'].includes(key))) return false;
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(params.get('businessId') || '')) return false;
  if (!['brief_reply', 'calendar_review', 'article_social', 'social_publish'].includes(params.get('kind') || '')) return false;
  return /^[A-Za-z0-9_.:-]{1,120}$/.test(params.get('ref') || '');
}
export const safeNext = (n?: string | null) => typeof n === 'string' && n.startsWith('/') && !n.startsWith('//') && !/[\u0000-\u0020\u007f\\]/.test(n) ? n : null;

/** Only this authenticated cookie-setting hop is allowed through login; its destination remains a safe page. */
export function safeBusinessHop(next?: string | null): string | null {
  const n = safeNext(next);
  if (!n || /[\u0000-\u001f\u007f]/.test(n)) return null;
  const url = new URL(n, 'https://radar.invalid');
  if (url.origin !== 'https://radar.invalid' || url.pathname !== '/api/b/current' || url.hash) return null;
  const id = url.searchParams.get('id') || '';
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) return null;
  const candidate = safeNext(url.searchParams.get('next'));
  const page = candidate && !candidate.startsWith('/api/') && !/[\u0000-\u001f\u007f]/.test(candidate) ? candidate : '/dashboard';
  return openBusinessUrl(id, page);
}


/** After signup, signin or Google: invites first, then resolveEntry (claim already ran). `committed` is the business the
 *  auth route makes current (setCurrentBusiness) so the dashboard opens the profile just saved. */
export async function entryAfterAuth(u: SessionUser, next?: string | null): Promise<{ next: string; committed: string | null }> {
  const n = safeNext(next);
  // Account pages that work with no business: email settings, and the restore page (the way back when none is left).
  if (n === '/start-trial?plan=free' && byokAvailable() && !await ownAccess(u)) return { next: n, committed: null };
  if (n === '/email-preferences' || n === '/restore') return { next: n, committed: null };
  if (n && isEducationLanding(n)) return { next: n, committed: null };
  if (n?.startsWith('/api/invites/')) return { next: n, committed: null };
  const e = await resolveEntry(u);
  if ('redirect' in e) return { next: e.redirect, committed: null };
  const hop = safeBusinessHop(n);
  const work = !!n && isWorkLanding(n);
  const to = hop || (n && (APP_PATH.test(n) || work) ? n : '/dashboard');

  if (!e.committed) return { next: to, committed: null };
  if (work || hop) return { next: to, committed: e.committed };
  return { next: to + (to.includes('?') ? '&' : '?') + 'saved=profile', committed: e.committed };
}
export const destinationAfterAuth = async (u: SessionUser, next?: string | null) => (await entryAfterAuth(u, next)).next;
