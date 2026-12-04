import React from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
const M = vi.hoisted(() => ({ act: vi.fn(), toast: vi.fn(), go: vi.fn() }));
vi.mock('@/client/app', () => ({ useApp: () => ({ act: M.act, toast: M.toast, go: M.go }) }));
import { PrClosedBanner, PrOpenNotice, PrOpenStatus, checkOutcome, checkReviewNow, checkedLabel, prUrl, reopenReview, viewLabel } from './PullRequest';
import type { PublishReview } from '@/lib/types';

const review = (p: Partial<PublishReview> = {}): PublishReview => ({ repo: 'acme/site', number: 12, url: 'https://github.com/acme/site/pull/12', openedAt: '2026-12-05T10:00:00Z', checkedAt: null, mergedAt: null, closedAt: null, checkError: null, ...p });
const entry = (p: Partial<PublishReview> | null = {}) => ({ title: 'Scope creep', publishedUrl: 'https://github.com/acme/site/pull/12', publishReview: p === null ? null : review(p) });
const html = (el: React.ReactElement) => renderToStaticMarkup(el);
beforeEach(() => { M.act.mockReset(); M.toast.mockReset(); M.go.mockReset(); });

describe('closed pull request banner (pr_closed)', () => {
  it('says nothing was published and offers Reopen, Publish again and a link to the pull request', () => {
    const out = html(React.createElement(PrClosedBanner, { entryId: 'e1', e: entry(), onPublishAgain: () => {} }));
    expect(out).toContain('The pull request on acme/site was closed without merging. Nothing was published. Your article is saved.');
    expect(out).toContain('Reopen pull request'); expect(out).toContain('Publish again');
    expect(out).toContain('href="https://github.com/acme/site/pull/12"'); expect(out).toContain('rel="noopener noreferrer"');
    expect(M.act).not.toHaveBeenCalled();
  });
  it('gives viewers the link and who can act, but no recovery buttons', () => {
    const out = html(React.createElement(PrClosedBanner, { entryId: 'e1', e: entry() }));
    expect(out).toContain('View pull request'); expect(out).toContain('An owner or editor can reopen it or publish again.');
    expect(out).not.toContain('Reopen pull request'); expect(out).not.toContain('Publish again');
  });
  it('never links an address that is not https', () => {
    const out = html(React.createElement(PrClosedBanner, { entryId: 'e1', e: { ...entry({ url: 'javascript:alert(1)' }), publishedUrl: null }, onPublishAgain: () => {} }));
    expect(out).not.toContain('href='); expect(out).not.toContain('View pull request');
  });
});

describe('open pull request (pr_open)', () => {
  const now = Date.parse('2026-12-05T12:00:00Z');
  it('explains what happens next and when Radar last checked', () => {
    const out = html(React.createElement(PrOpenNotice, { e: entry({ checkedAt: '2026-12-05T11:48:00Z' }), now }));
    expect(out).toContain('Radar opened a pull request on acme/site. The post goes live when it’s merged. Radar checks it every few minutes.');
    expect(out).toContain('Last checked 12m ago.'); expect(out).not.toContain('Last check failed');
  });
  it('shows a failed check and where to fix the connection', () => {
    const out = html(React.createElement(PrOpenNotice, { e: entry({ checkError: 'Reconnect GitHub in Settings → Publishing.' }), now }));
    expect(out).toContain('Not checked yet.'); expect(out).toContain('Last check failed');
    expect(out).toContain('Reconnect GitHub in Settings → Publishing.'); expect(out).toContain('Open Publishing settings');
  });
  it('keeps the full status, repository included, in the top bar title', () => {
    const out = html(React.createElement(PrOpenStatus, { e: entry() }));
    expect(out).toContain('title="PR open on acme/site · waiting for merge"'); expect(out).toContain('hide-sm');
  });
  it('labels check times in minutes, hours, then a date', () => {
    expect(checkedLabel(null, now)).toBe('Not checked yet.');
    expect(checkedLabel('2026-12-05T11:59:50Z', now)).toBe('Last checked just now.');
    expect(checkedLabel('2026-12-05T09:00:00Z', now)).toBe('Last checked 3h ago.');
    expect(checkedLabel('2026-12-02T12:00:00Z', now)).toMatch(/^Last checked Dec 2\.$/);
  });
});

describe('Check now', () => {
  it('says what the check found', () => {
    const e = entry();
    expect(checkOutcome({ status: 'pr_open', changed: false }, e)).toEqual({ msg: 'Still waiting for the pull request on acme/site to be merged.', tone: null });
    expect(checkOutcome({ status: 'published', changed: false }, e)).toEqual({ msg: 'Merged. “Scope creep” is published.', tone: 'ok' });
    expect(checkOutcome({ status: 'pr_closed', changed: false }, e)).toEqual({ msg: 'The pull request on acme/site was closed without merging. Nothing was published.', tone: 'bad' });
  });
  it('says a failed check failed, even though the status is unchanged (QA-1 D1)', () => {
    expect(checkOutcome({ status: 'pr_open', changed: false, checkError: 'Reconnect GitHub in Settings → Publishing.' }, entry()))
      .toEqual({ msg: 'Radar couldn’t check the pull request. Reconnect GitHub in Settings → Publishing.', tone: 'warn' });
  });
  it('leaves a merge or close it caused to the live notification, but says a quiet reopen (QA-1 D2)', () => {
    expect(checkOutcome({ status: 'published', changed: true }, entry())).toBeNull();
    expect(checkOutcome({ status: 'pr_closed', changed: true }, entry())).toBeNull();
    expect(checkOutcome({ status: 'pr_open', changed: true }, entry())?.msg).toBe('Still waiting for the pull request on acme/site to be merged.');
  });
  it('toasts the outcome once the server answers', async () => {
    M.act.mockResolvedValue({ status: 'published', changed: false });
    await checkReviewNow({ act: M.act, toast: M.toast }, 'e1', entry());
    expect(M.act).toHaveBeenCalledWith('publish.checkReview', { entryId: 'e1' });
    expect(M.toast).toHaveBeenCalledWith('Merged. “Scope creep” is published.', { tone: 'ok' });
  });
  it('adds no toast of its own when the check fails (app.act shows the server message)', async () => {
    M.act.mockRejectedValue(new Error('GitHub needs reconnecting'));
    await expect(checkReviewNow({ act: M.act, toast: M.toast }, 'e1', entry())).resolves.toBeUndefined();
    expect(M.toast).not.toHaveBeenCalled();
  });
});

describe('Reopen pull request', () => {
  it('confirms once GitHub has reopened it', async () => {
    M.act.mockResolvedValue({});
    await reopenReview({ act: M.act, toast: M.toast }, 'e1', entry());
    expect(M.act).toHaveBeenCalledWith('publish.reopen', { entryId: 'e1' });
    expect(M.toast).toHaveBeenCalledWith('Pull request reopened on acme/site. The post goes live when it’s merged.', { tone: 'ok' });
  });
  it('claims nothing when GitHub refuses (the plain server message is shown by app.act)', async () => {
    M.act.mockRejectedValue(new Error('The branch may have been deleted. Use Publish again.'));
    await reopenReview({ act: M.act, toast: M.toast }, 'e1', entry());
    expect(M.toast).not.toHaveBeenCalled();
  });
});

describe('the published button', () => {
  it('reads View pull request for a merged GitHub publish and View post everywhere else', () => {
    expect(viewLabel(entry({ mergedAt: '2026-12-05T11:00:00Z' }))).toBe('View pull request');
    expect(viewLabel({ title: 'x', publishedUrl: 'https://blog.example.com/x', publishReview: null })).toBe('View post');
    expect(prUrl(entry())).toBe('https://github.com/acme/site/pull/12');
  });
});
