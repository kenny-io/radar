'use client';
// GitHub site pull requests on the article page (brief: .factory/github-pr-merge-state). A GitHub publish opens a pull
// request on the site repository; the entry is `pr_open` until Radar sees it merged (`published`) or closed (`pr_closed`).
import React, { useState } from 'react';
import { useApp, type AppCtx } from '@/client/app';
import { Btn, Icon, Status, type Tone } from '@/components/ui';
import { fmtD, iso } from '@/lib/format';
import { PUBLISH_BANNER } from './PublishFailure';
import type { CalendarEntry, EntryStatus } from '@/lib/types';

type Entry = Pick<CalendarEntry, 'title' | 'publishedUrl' | 'publishReview'>;

/** owner/repo the pull request was opened on, as recorded when it opened. */
export const prRepo = (e: Entry): string => e.publishReview?.repo || 'your site repository';
/** The pull request's address (only an https address is ever opened or linked). */
export function prUrl(e: Entry): string | null {
  const u = e.publishReview?.url || e.publishedUrl || null;
  return u && /^https:\/\//i.test(u) ? u : null;
}
/** What the top bar's button opens on a published entry: a merged GitHub publish links its pull request, not a live post. */
export const viewLabel = (e: Entry): string => (e.publishReview ? 'View pull request' : 'View post');

/** "Last checked just now." / "Last checked 12m ago." / "Last checked 3h ago." / "Last checked Dec 2." */
export function checkedLabel(checkedAt: string | null | undefined, now = Date.now()): string {
  const t = checkedAt ? Date.parse(checkedAt) : NaN;
  if (!Number.isFinite(t)) return 'Not checked yet.';
  const m = Math.max(0, Math.round((now - t) / 60000));
  return 'Last checked ' + (m < 1 ? 'just now' : m < 60 ? m + 'm ago' : m < 24 * 60 ? Math.round(m / 60) + 'h ago' : fmtD(iso(t))) + '.';
}

/** The toast after "Check now", from the status the check returned. */
export type CheckReply = { status?: EntryStatus; changed?: boolean; checkError?: string | null } | null;
/** What "Check now" says. A failed read says so (the status never changes on an error). A merge or close found by this
 *  check returns no message: the server's live notification says it, and a second toast would repeat it. */
export function checkOutcome(r: CheckReply, e: Entry): { msg: string; tone: Tone | null } | null {
  if (r?.checkError) return { msg: `Radar couldn’t check the pull request. ${r.checkError}`, tone: 'warn' };
  if (r?.changed && (r.status === 'published' || r.status === 'pr_closed')) return null;
  if (r?.status === 'published') return { msg: `Merged. “${e.title}” is published.`, tone: 'ok' };
  if (r?.status === 'pr_closed') return { msg: `The pull request on ${prRepo(e)} was closed without merging. Nothing was published.`, tone: 'bad' };
  return { msg: `Still waiting for the pull request on ${prRepo(e)} to be merged.`, tone: null };
}

type Acts = Pick<AppCtx, 'act' | 'toast'>;
/** "Check now": checks the pull request right away and says what Radar found. An action that is refused is toasted once,
 *  by `app.act`, with the server's message. Resolves either way. */
export async function checkReviewNow(app: Acts, entryId: string, e: Entry): Promise<void> {
  let r: CheckReply;
  try { r = await app.act<CheckReply>('publish.checkReview', { entryId }); } catch { return; }
  const o = checkOutcome(r, e); if (o) app.toast(o.msg, o.tone ? { tone: o.tone } : undefined);
}
/** "Reopen pull request": the entry moves to `pr_open` only once GitHub confirms. A refusal (e.g. the branch was deleted)
 *  is toasted once, by `app.act`, with the server's plain message. Resolves either way. */
export async function reopenReview(app: Acts, entryId: string, e: Entry): Promise<void> {
  try { await app.act('publish.reopen', { entryId }); } catch { return; }
  app.toast(`Pull request reopened on ${prRepo(e)}. The post goes live when it’s merged.`, { tone: 'ok' });
}

/** The top bar's status for `pr_open`: it can shrink (truncating the repo) so the bar keeps its buttons on one line. */
export function PrOpenStatus({ e }: { e: Entry }) {
  const full = `PR open on ${prRepo(e)} · waiting for merge`;
  return <span title={full} style={{ display: 'inline-flex', minWidth: 0, maxWidth: '100%' }}><Status tone="warn" style={{ minWidth: 0, maxWidth: '100%' }}><span className="trunc" style={{ minWidth: 0 }}>PR open<span className="hide-sm"> on {prRepo(e)}</span> · waiting for merge</span></Status></span>;
}

/** The top bar's "Check now" for `pr_open`. */
export function CheckNow({ entryId, e }: { entryId: string; e: Entry }) {
  const app = useApp(); const [busy, setBusy] = useState(false);
  const check = async () => { if (busy) return; setBusy(true); try { await checkReviewNow(app, entryId, e); } finally { setBusy(false); } };
  return <Btn kind="ghost" icon="refresh" loading={busy} onClick={check}>Check now</Btn>;
}

/** Under the top bar while the pull request is open: what happens next, when Radar last looked, and why a check failed. */
export function PrOpenNotice({ e, now }: { e: Entry; now?: number }) {
  const app = useApp(); const err = e.publishReview?.checkError || null;
  return <div className="row enter" role="group" aria-label="Waiting for the pull request to be merged" style={PUBLISH_BANNER}>
    <Icon n="clock" s={16} style={{ color: 'var(--mute)', flex: 'none' }} />
    <span className="small grow" style={{ minWidth: 220 }}>Radar opened a pull request on {prRepo(e)}. The post goes live when it’s merged. Radar checks it every few minutes. <span className="sub">{checkedLabel(e.publishReview?.checkedAt, now)}</span></span>
    {err && <span className="row" role="status" style={{ flexBasis: '100%', gap: '6px 14px', flexWrap: 'wrap' }}>
      <Status tone="warn">Last check failed</Status>
      <span className="small" style={{ flex: '1 1 220px', minWidth: 0, overflowWrap: 'anywhere' }}>{err}</span>
      <Btn kind="link" size="sm" onClick={() => app.go('settings', { publishing: true })}>Open Publishing settings</Btn>
    </span>}
  </div>;
}

/** `pr_closed`: nothing was published and the article is saved. Editors and admins can reopen the same pull request or
 *  publish again (a new pull request); `onPublishAgain` is left out for viewers. */
export function PrClosedBanner({ entryId, e, onPublishAgain }: { entryId: string; e: Entry; onPublishAgain?: () => void }) {
  const app = useApp(); const [busy, setBusy] = useState(false); const url = prUrl(e);
  const reopen = async () => { if (busy) return; setBusy(true); try { await reopenReview(app, entryId, e); } finally { setBusy(false); } };
  return <div className="row enter" role="group" aria-label="Pull request closed" style={PUBLISH_BANNER}>
    <Status tone="bad">Pull request closed</Status>
    <span className="small grow" style={{ minWidth: 220 }}>The pull request on {prRepo(e)} was closed without merging. Nothing was published. Your article is saved.{!onPublishAgain && ' An owner or editor can reopen it or publish again.'}</span>
    {url && <a className="btn btn-ghost btn-sm" href={url} target="_blank" rel="noopener noreferrer"><span>View pull request</span><Icon n="ext" s={16} /></a>}
    {onPublishAgain && <>
      <Btn size="sm" loading={busy} onClick={reopen}>Reopen pull request</Btn>
      <Btn kind="primary" size="sm" icon="refresh" disabled={busy} onClick={onPublishAgain}>Publish again</Btn>
    </>}
  </div>;
}
