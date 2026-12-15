import { describe, it, expect } from 'vitest';
import { buildPlan, queriesFor, seenOf, threadKey, uniqueCands, type Candidate } from './plan';
import { scoreOf, selectReplies, type Scored } from './rank';

const profile: any = {
  business: { name: 'Thally', industry: 'Developer tools', description: 'Docs that stay in sync', offerings: ['Thally Track: impact analysis on your last five merged PRs'], differentiators: [] },
  audience: { segments: ['Developer experience leads'], buyers: ['Head of developer experience'], needs: ['Know which docs, website and help-center pages are wrong after a merge, without digging through tickets and diffs'], competitors: ['Mintlify', 'GitBook'] },
  keywords: { list: [{ kw: 'keep docs in sync with code', priority: true }, { kw: 'what is llms.txt' }, { kw: 'a very long keyword phrase that nobody would ever type into a search box', priority: true }] },
};

describe('buildPlan queries', () => {
  const plan = buildPlan(profile);
  it('uses short keyword phrases and competitor alternatives, never profile sentences', () => {
    expect(plan.queries).toContain('keep docs in sync with code');
    expect(plan.queries).toContain('Mintlify alternative');
    expect(plan.queries.every(q => q.split(' ').length <= 6)).toBe(true);
    expect(plan.queries.some(q => q.includes('help-center'))).toBe(false);
  });
  it('falls back to the industry when nothing short is available', () => {
    const p = buildPlan({ ...profile, audience: { ...profile.audience, competitors: [] }, keywords: { list: [{ kw: 'a very long keyword phrase that nobody would ever type in', priority: true }] } });
    expect(p.queries).toEqual(['developer tools']);
  });
  it('expands a short rescan plan with relevant short phrases while keeping the morning plan and budget', () => {
    const p = { ...profile, audience: { ...profile.audience, needs: [...profile.audience.needs, 'Reduce API documentation drift'] } };
    const morning = buildPlan(p), later = buildPlan(p, 1);
    expect(morning.queries).toEqual(plan.queries);
    expect(later.queries).toContain('reduce API documentation drift');
    expect(later.queries.every(q => q.split(/\s+/).length <= 6 && q.length <= 60)).toBe(true);
    const rotated = queriesFor(later.queries, 5, 1);
    expect(rotated.slice(0, 3)).toEqual(morning.queries.slice(0, 3));
    expect(rotated).not.toEqual(morning.queries);
    expect(rotated.length).toBeLessThanOrEqual(5);
  });
});

describe('ranking with unreported engagement', () => {
  const c: Candidate = { id: 'reddit:1', plat: 'reddit', title: 'API drift', postedAt: null, body: '', where: '', who: '', url: '', engN: 0, eng: '' };
  const r = { fit: 0.51, canHelp: 0.57, intent: 'discussion' as const };
  it('retains measured zeros, positive counts and the legacy default but normalizes missing evidence before rounding', () => {
    expect(scoreOf(c, r)).toBe(0.4447);
    expect(scoreOf({ ...c, engagementKnown: true }, r)).toBe(0.4447);
    expect(scoreOf({ ...c, engagementKnown: true, engN: 9 }, r)).toBe(0.4927);
    expect(scoreOf({ ...c, engagementKnown: false }, r)).toBe(0.5053);
    expect(scoreOf({ ...c, engagementKnown: false, engN: 9 }, { ...r, canHelp: 0.57018 })).toBe(0.5054);
  });
  it('admits a qualifying discussion without relaxing the cutoff, safety or company requirements', () => {
    const discussion: Scored = { ...c, ...r, engagementKnown: false, score: scoreOf({ ...c, engagementKnown: false }, r), reject: 'none', brand: false, asks: false, theme: 'API drift', replyToIdx: null };
    const rows: Scored[] = [discussion, { ...discussion, id: 'weak', score: 0.4499 }, { ...discussion, id: 'ad', score: 0.9, reject: 'promotional' }];
    expect(selectReplies(rows, ['reddit'], { reddit: 2 })).toEqual([discussion]);
    expect(selectReplies(rows, ['reddit'], { reddit: 2 }, { brand: true })).toEqual([]);
  });
});

import { cleanTitle } from './sources/search';
describe('cleanTitle', () => {
  it('strips platform decorations from search result titles', () => {
    expect(cleanTitle('How do you keep engineering docs in sync with the code? : r/EngineeringManagers')).toBe('How do you keep engineering docs in sync with the code?');
    expect(cleanTitle('r/webdev on Reddit: Docs keep going stale')).toBe('Docs keep going stale');
    expect(cleanTitle('Why our API docs drift | LinkedIn')).toBe('Why our API docs drift');
  });
});

import { plugOrFallback } from './draft';
import { mergeStats } from './store';
describe('plug variant', () => {
  const p: any = { ...profile, brand: {}, domain: 'thally.io' };
  it('keeps a model plug that names the business', () => {
    expect(plugOrFallback('Map docs to anchors. Full disclosure, I work on Thally, which flags this per PR.', 'Map docs to anchors.', p, 'reddit')).toContain('Thally, which flags');
  });
  it('never returns the help text unchanged', () => {
    const out = plugOrFallback('Map docs to anchors.', 'Map docs to anchors.', p, 'reddit');
    expect(out).not.toBe('Map docs to anchors.');
    expect(out).toMatch(/I work on Thally/);
  });
});
describe('mergeStats', () => {
  it('sums reads per platform across scans', () => {
    expect(mergeStats({ hn: { read: 3 } }, { hn: { read: 2 }, x: { read: 0 } })).toEqual({ hn: { read: 5 }, x: { read: 0 } });
  });
});

describe('queriesFor (query rotation across the day’s scans)', () => {
  const q = ['k1', 'k2', 'k3', 'k4', 'k5', 'k6', 'k7', 'k8', 'k9', 'k10'];
  it('round 0 searches exactly what the first scan always searched', () => {
    expect(queriesFor(q, 5)).toEqual(q.slice(0, 5));
    expect(queriesFor(q, 6, 0)).toEqual(q.slice(0, 6));
  });
  it('keeps the top 3 every round and rotates the rest of the budget, wrapping without duplicates', () => {
    expect(queriesFor(q, 5, 1)).toEqual(['k1', 'k2', 'k3', 'k6', 'k7']);
    expect(queriesFor(q, 6, 1)).toEqual(['k1', 'k2', 'k3', 'k7', 'k8', 'k9']);
    expect(queriesFor(q, 6, 2)).toEqual(['k1', 'k2', 'k3', 'k10', 'k4', 'k5']);
    for (let r = 0; r < 12; r++) {
      const got = queriesFor(q, 6, r);
      expect(got).toHaveLength(6);
      expect(new Set(got).size).toBe(6);
      expect(got.slice(0, 3)).toEqual(['k1', 'k2', 'k3']);
    }
  });
  it('over successive rounds every query gets searched', () => {
    const all = new Set(Array.from({ length: 4 }, (_, r) => queriesFor(q, 5, r)).flat());
    expect([...all].sort()).toEqual([...q].sort());
  });
  it('returns every query when there are no more than the budget, whatever the round', () => {
    expect(queriesFor(['a', 'b', 'c', 'd'], 5, 3)).toEqual(['a', 'b', 'c', 'd']);
    expect(queriesFor(['a', 'b', 'c', 'd', 'e'], 5, 7)).toEqual(['a', 'b', 'c', 'd', 'e']);
    expect(queriesFor([], 6, 2)).toEqual([]);
  });
  it('a budget of 3 or less is only the top queries', () => {
    expect(queriesFor(q, 3, 5)).toEqual(['k1', 'k2', 'k3']);
    expect(queriesFor(q, 2, 5)).toEqual(['k1', 'k2']);
  });
});

describe('same post under another id (threadKey, uniqueCands)', () => {
  const show = 'Show HN: ADRs for AI – Deliberation records for human–AI work, versioned in Git';
  const c = (id: string, plat: Candidate['plat'], title: string, engN = 0, postedAt: string | null = null): Candidate => ({ id, plat, title, engN, postedAt, where: '', who: '', url: '', body: '', eng: '' });
  const none = seenOf([], []);
  it('keys titles by platform, ignoring case, punctuation and accents', () => {
    expect(threadKey({ plat: 'hn', title: show })).toBe(threadKey({ plat: 'hn', title: 'show hn adrs for ai deliberation records for human ai work versioned in git' }));
    expect(threadKey({ plat: 'reddit', title: 'Café owners: how do you keep your docs current?' })).toBe(threadKey({ plat: 'reddit', title: 'cafe owners how do you keep your docs current' }));
    expect(threadKey({ plat: 'hn', title: show })).not.toBe(threadKey({ plat: 'reddit', title: show }));
  });
  it('gives generic titles no key, so they are never merged', () => {
    expect(threadKey({ plat: 'x', title: 'Dan Kornas (@DanKornas) on X' })).toBeNull();
    expect(threadKey({ plat: 'reddit', title: 'Docs question' })).toBeNull();
    expect(threadKey({ title: show })).toBeNull();
  });
  it('keeps one of two new threads with the same title: the one with more engagement, then the newer', () => {
    expect(uniqueCands([c('hn:1', 'hn', show, 3), c('hn:2', 'hn', show, 12)], none).map(x => x.id)).toEqual(['hn:2']);
    expect(uniqueCands([c('hn:1', 'hn', show, 5, '2026-10-26T10:00:00Z'), c('hn:2', 'hn', show, 5, '2026-10-26T12:00:00Z')], none).map(x => x.id)).toEqual(['hn:2']);
  });
  it('keeps the same title on another platform, generic titles, and repeats of one id only once', () => {
    expect(uniqueCands([c('hn:1', 'hn', show), c('reddit:1', 'reddit', show)], none)).toHaveLength(2);
    expect(uniqueCands([c('x:1', 'x', 'Dan Kornas (@DanKornas) on X'), c('x:2', 'x', 'Dan Kornas (@DanKornas) on X')], none)).toHaveLength(2);
    expect(uniqueCands([c('hn:1', 'hn', show, 1), c('hn:1', 'hn', show, 9)], none)).toHaveLength(1);
  });
  it('skips threads the day has seen: by id, by an earlier scan’s key, or by a reply already in the day', () => {
    const earlier = seenOf([{ id: 'hn:1', tk: threadKey({ plat: 'hn', title: show })! }], []);
    expect(uniqueCands([c('hn:1', 'hn', 'Something else entirely, with enough words'), c('hn:2', 'hn', show)], earlier)).toEqual([]);
    // Days scanned before keys were stored: the replies' titles still count. Feed posts don't.
    const fromItems = seenOf([{ id: 'hn:1' }], [{ kind: 'reply', plat: 'hn', title: show }, { kind: 'post', title: 'We moved our docs into Git and they are still stale' }]);
    expect(uniqueCands([c('hn:2', 'hn', show), c('reddit:9', 'reddit', 'We moved our docs into Git and they are still stale')], fromItems).map(x => x.id)).toEqual(['reddit:9']);
  });
});
