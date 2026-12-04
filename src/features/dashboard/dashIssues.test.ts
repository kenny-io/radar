import { describe, expect, it, vi } from 'vitest';
vi.mock('@/client/app', () => ({ useApp: () => ({}), routeToUrl: () => '/' }));
import { dashIssues } from './Dashboard';
import type { AppCtx } from '@/client/app';
import type { EntryStatus, Workspace } from '@/lib/types';

const go = vi.fn();
const app = { go, act: vi.fn() } as unknown as AppCtx;
const ws = (entries: { id: string; title: string; status: EntryStatus }[]) => ({
  gsc: { status: 'connected' }, calendar: { entries }, social: { publishing: false }, blog: { paused: false }, counts: { highSuggestions: 0 },
}) as unknown as Workspace;
const issues = (entries: { id: string; title: string; status: EntryStatus }[]) => dashIssues(app, ws(entries), null, Date.now()).map(i => ({ id: i.id, tone: i.tone, label: i.label, head: i.head, body: i.body }));

describe('Needs attention: GitHub pull requests', () => {
  it('names a closed pull request as a bad-tone issue, after a hard publishing failure', () => {
    const out = issues([{ id: 'a', title: 'Scope creep', status: 'pr_closed' }, { id: 'b', title: 'Rates', status: 'failed' }]);
    expect(out.map(i => i.id)).toEqual(['pub', 'pr-closed']);
    expect(out[1]).toEqual({ id: 'pr-closed', tone: 'bad', label: 'Pull request closed', head: 'A pull request was closed without merging.', body: '“Scope creep” was not published. Reopen the pull request or publish again.' });
  });
  it('groups open pull requests into one signal-tone issue', () => {
    expect(issues([{ id: 'a', title: 'A', status: 'pr_open' }])).toEqual([{ id: 'pr-open', tone: 'signal', label: 'Waiting for merge', head: '1 article is waiting for you to merge the pull request on GitHub.', body: '1 article is waiting for you to merge the pull request on GitHub.' }]);
    const two = issues([{ id: 'a', title: 'A', status: 'pr_open' }, { id: 'b', title: 'B', status: 'pr_open' }, { id: 'c', title: 'C', status: 'published' }]);
    expect(two).toHaveLength(1); expect(two[0].body).toBe('2 articles are waiting for you to merge the pull requests on GitHub.');
  });
  it('says nothing about published or scheduled articles', () => {
    expect(issues([{ id: 'a', title: 'A', status: 'published' }, { id: 'b', title: 'B', status: 'scheduled' }])).toEqual([]);
  });
});
