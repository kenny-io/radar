import { beforeEach, describe, expect, it, vi } from 'vitest';
import { regenerationPlan, connectedPlatforms } from '@/lib/socialRegeneration';
import type { Profile, Pub, SocialAccount, SocialPost } from '@/lib/types';
import type { StoredPack } from './generate';

const M = vi.hoisted(() => ({ write: vi.fn(), render: vi.fn(), generate: vi.fn() }));
vi.mock('./generate', () => ({
  refuseCustom: (p: any) => { if (p.source.kind === 'custom') throw new Error('custom_pack'); },
  renderStyle: (s: string) => s === 'custom' ? 'illustration' : s,
  packAspect: () => 1.8,
  writePost: M.write, renderPostImage: M.render,
}));
vi.mock('../images', () => ({ MODEL_STYLES: ['illustration', 'photography'], generatePhotoRaw: M.generate }));
import { assertRegenerationClaim, regenerationClaimMatches, assertRegenerationCurrent, regeneratePackContent, regenerationContentHash, sameRegenerationIntent, type RegenerationPayload } from './regenerate';

const post = (extra: Partial<SocialPost> = {}): SocialPost => ({ text: 'Give every API page an owner. Link the runnable example to its source pull request.', style: 'branded', seed: 1, imageUrl: '/old.png', copiedAt: 0, v: 2, ...extra });
const pack = (posts: StoredPack['posts'] = { x: post(), linkedin: post() }): StoredPack => ({ id: 'p1', name: 'Docs', source: { kind: 'idea', label: 'Keep API docs current' }, headline: 'Keep API docs current', style: 'branded', created: '2026-12-10', auto: false, posts });
const pub = (status: Pub['status'], minutes = 20): Pub => ({ status, platform: 'x', dueAt: new Date(Date.now() + minutes * 60000).toISOString(), date: '2026-12-10', time: '12:00', acct: 'a' });
const account = (ch: SocialAccount['ch'], extra: Partial<SocialAccount> = {}): SocialAccount => ({ id: ch, ch, name: ch, ...extra });
function payload(p: StoredPack, kind: 'text' | 'image' = 'text', extra: Partial<RegenerationPayload> = {}): RegenerationPayload {
  return { packId: p.id, requestId: 'r1', kind, plan: regenerationPlan(p, [], {}, kind, Date.now(), extra.platforms), contentHash: regenerationContentHash(p), accountsHash: 'accts', ...extra };
}
const profile = { domain: 'docs.test', business: { name: 'Docs' }, brand: { primary: '#77782d', secondary: '#ffe790' } } as unknown as Profile;
beforeEach(() => {
  vi.clearAllMocks(); M.write.mockImplementation(async (_bid, _profile, k) => `A new ${k} caption with an API owner and a runnable example.`);
  M.render.mockResolvedValue({ url: '/new.png', photo: false, meta: { bytes: 100, type: 'image/png' } }); M.generate.mockResolvedValue(Buffer.from('raw'));
});

describe('pack regeneration target planning', () => {
  it('includes missing connected platforms and deduplicates both LinkedIn account slots', () => {
    const connected = connectedPlatforms([account('x'), account('li_profile'), account('li_page')]);
    expect(connected).toEqual(['x', 'linkedin']);
    expect(regenerationPlan(pack({ x: post() }), connected, {}, 'text').targets).toEqual(['linkedin', 'x']);
  });
  it('excludes expired, stale and verification-held connections', () => {
    expect(connectedPlatforms([account('x', { expired: true }), account('li_profile', { expiresAt: '2020-01-01' }), account('youtube', { verificationHold: true })])).toEqual([]);
  });
  it('keeps published/sending/soon-scheduled content but allows a future schedule unchanged', () => {
    const p = pack({ x: post(), linkedin: post(), instagram: post(), youtube: post() });
    const result = regenerationPlan(p, [], { x: pub('posted'), linkedin: pub('sending'), instagram: pub('scheduled', 2), youtube: pub('scheduled', 30) }, 'text');
    expect(result.targets).toEqual(['youtube']); expect(result.skipped.map(s => s.reason)).toEqual(['locked', 'posted', 'locked']);
  });
  it('preserves videos/slides/explainers and does not invent media for newly connected video platforms', () => {
    const p = pack({ x: post(), instagram: post({ slides: [{ url: '/slide', alt: '', meta: { bytes: 10, type: 'image/jpeg' } }] }), tiktok: post({ video: { url: '/video', meta: { bytes: 20, type: 'video/mp4' } } }) });
    const result = regenerationPlan(p, ['youtube'], {}, 'image'); expect(result.targets).toEqual(['x']); expect(result.skipped).toHaveLength(3);
  });
  it('never rewrites a user-authored variant', () => { expect(regenerationPlan(pack({ x: post({ author: 'user' }) }), [], {}, 'text').targets).toEqual([]); });
  it('scopes both targets and protected-version notices without creating unconnected variants', () => {
    const p = pack();
    expect(regenerationPlan(p, [], { linkedin: pub('posted') }, 'image', Date.now(), ['x'])).toEqual({ targets: ['x'], skipped: [] });
    expect(regenerationPlan(p, [], { linkedin: pub('posted') }, 'image', Date.now(), ['linkedin'])).toEqual({ targets: [], skipped: [{ platform: 'linkedin', reason: 'posted' }] });
    expect(regenerationPlan(p, [], {}, 'text', Date.now(), ['facebook'])).toEqual({ targets: [], skipped: [] });
  });
});

describe('atomic regeneration snapshots and deadlines', () => {
  function snapshot() { const p = pack(); p.regeneration = { requestId: 'r1', jobId: 'j1', kind: 'image', startedAt: '' }; return { p, request: payload(p, 'image'), state: { accountsHash: 'accts', connected: [], pubs: {} } }; }
  it('accepts unchanged content but refuses a late caption edit used by the image prompt', () => {
    const { p, request, state } = snapshot(); expect(() => assertRegenerationCurrent(p, request, state, Date.now() + 5000)).not.toThrow();
    p.posts.linkedin!.text += ' New API behavior.'; expect(() => assertRegenerationCurrent(p, request, state, Date.now() + 5000)).toThrow(/changed/);
  });
  it('accepts JSONB roundtrips whose object keys are reordered', () => {
    const { p, request, state } = snapshot();
    const reordered = JSON.parse(JSON.stringify(request)); reordered.plan = { skipped: reordered.plan.skipped, targets: reordered.plan.targets };
    p.posts.x = Object.fromEntries(Object.entries(p.posts.x!).reverse()) as unknown as SocialPost;
    expect(() => assertRegenerationCurrent(p, reordered, state, Date.now() + 5000)).not.toThrow();
  });
  it('ignores copy tracking but rejects changed media/options and newer reservation', () => {
    const { p, request, state } = snapshot(); p.posts.x!.copiedAt = 50; expect(() => assertRegenerationCurrent(p, request, state, Date.now() + 5000)).not.toThrow();
    p.posts.x!.mediaRevision = 5; expect(() => assertRegenerationCurrent(p, request, state, Date.now() + 5000)).toThrow(/changed/);
    p.regeneration!.requestId = 'new'; expect(() => assertRegenerationCurrent(p, request, state, Date.now() + 5000)).toThrow(/changed/);
  });
  it('rejects a newly published/locked target or changed connected account set', () => {
    const { p, request, state } = snapshot(); expect(() => assertRegenerationCurrent(p, request, { ...state, pubs: { x: pub('posted') } }, Date.now() + 5000)).toThrow(/changed/);
    expect(() => assertRegenerationCurrent(p, request, { ...state, accountsHash: 'different' }, Date.now() + 5000)).toThrow(/changed/);
  });
  it('only lets the current live worker claim commit, not a recovered old worker or terminal job', () => {
    const claim = { status: 'running' as const, lockedBy: 'worker-a', attempts: 1 };
    expect(() => assertRegenerationClaim(claim, claim)).not.toThrow();
    for (const job of [undefined, { ...claim, status: 'failed' as const }, { ...claim, status: 'queued' as const, lockedBy: null }, { ...claim, lockedBy: 'worker-b', attempts: 2 }]) expect(() => assertRegenerationClaim(job, claim)).toThrow(/changed/);
  });
  it('a stale worker cannot clear the reservation of a recovered claim', () => {
    const original = { lockedBy: 'worker-a', attempts: 1 };
    expect(regenerationClaimMatches({ lockedBy: 'worker-b', attempts: 2 }, original)).toBe(false);
    expect(regenerationClaimMatches({ lockedBy: 'worker-a', attempts: 2 }, original)).toBe(false);
    expect(regenerationClaimMatches({ lockedBy: 'worker-a', attempts: 1 }, original)).toBe(true);
  });
  it('refuses every late result after the local deadline, before the queue timeout', () => {
    const { p, request, state } = snapshot(); expect(() => assertRegenerationCurrent(p, request, state, Date.now() - 1)).toThrow(/too long/);
  });
  it('rechecks the scoped plan at commit rather than comparing it to every pack platform', () => {
    const { p, state } = snapshot(); const request = payload(p, 'image', { platforms: ['x'] });
    expect(() => assertRegenerationCurrent(p, request, state, Date.now() + 5000)).not.toThrow();
    expect(() => assertRegenerationCurrent(p, request, { ...state, pubs: { x: pub('posted') } }, Date.now() + 5000)).toThrow(/changed/);
  });
});

describe('pack-wide generation before the atomic commit', () => {
  it.each(['x', 'linkedin'] as const)('regenerates only %s text and leaves every sibling field unchanged', async k => {
    const p = pack(), before = JSON.stringify(p);
    const out = await regeneratePackContent('b', profile, p, payload(p, 'text', { platforms: [k] }), async () => {}, () => {});
    expect(Object.keys(out)).toEqual([k]); expect(M.write.mock.calls.map(c => c[2])).toEqual([k]);
    expect(out[k]?.text).toContain(`new ${k}`); expect(JSON.stringify(p)).toBe(before);
  });
  it('uses X caption details for scoped artwork and applies style only to that replacement', async () => {
    const p = pack({ x: post({ text: 'Audit the signed PDF archive before export. Schema v1.2 keeps 12.5 percent as entered.' }), linkedin: post({ text: 'A completely different long LinkedIn story. '.repeat(20) }) }), before = JSON.stringify(p);
    const out = await regeneratePackContent('b', profile, p, payload(p, 'image', { platforms: ['x'], style: 'photography' }), async () => {}, () => {});
    expect(Object.keys(out)).toEqual(['x']); expect(out.x?.style).toBe('photography');
    expect(M.render).toHaveBeenCalledTimes(1); expect(M.generate.mock.calls[0][0].prompt).toContain('signed PDF archive');
    expect(M.generate.mock.calls[0][0].prompt).not.toContain('LinkedIn story'); expect(JSON.stringify(p)).toBe(before);
  });
  it('applies an explicit style to every eligible replacement, sharing artwork without mutating saved assets', async () => {
    const p = pack({ x: post(), linkedin: post({ style: 'infographic' }) }), before = JSON.stringify(p);
    const out = await regeneratePackContent('b', profile, p, payload(p, 'image', { style: 'photography' }), async () => {}, () => {});
    expect(M.generate).toHaveBeenCalledTimes(1);
    expect(M.generate.mock.calls[0][0]).toMatchObject({ style: 'photography' });
    expect(Object.values(out).map(p => p?.style)).toEqual(['photography', 'photography']);
    expect(M.render.mock.calls.map(c => c[3].style)).toEqual(['photography', 'photography']);
    expect(JSON.stringify(p)).toBe(before);
  });
  it('upgrades retired styles and keeps current per-platform styles when an older caller supplies no override', async () => {
    const p = pack({ x: post(), linkedin: post({ style: 'infographic' }) });
    const out = await regeneratePackContent('b', profile, p, payload(p, 'image'), async () => {}, () => {});
    expect(out.x?.style).toBe('illustration'); expect(out.linkedin?.style).toBe('infographic');
    expect(M.generate).not.toHaveBeenCalled();
    expect(M.render.mock.calls.find(c => c[2] === 'x')?.[6]).toBe('template');
    expect(out.x).toMatchObject({ photo: false });
  });
  it.each([{ style: 'branded' as const }, { style: 'illustration' as const, localIllustration: true }])('keeps old image jobs local while respecting explicit image prompts for $style', async request => {
    const p = pack({ x: post(), linkedin: post({ style: 'photography', imagePrompt: 'A sailboat.' }) });
    const out = await regeneratePackContent('b', profile, p, payload(p, 'image', request), async () => {}, () => {});
    expect(M.generate).toHaveBeenCalledTimes(1);
    expect(M.generate.mock.calls[0][0]).toMatchObject({ style: 'illustration', modelRequired: true, prompt: expect.stringContaining('A sailboat.') });
    expect(out.x).toMatchObject({ style: 'illustration', photo: false });
    expect(out.linkedin).toMatchObject({ style: 'illustration', photo: true });
    expect(M.render.mock.calls.find(c => c[2] === 'x')?.[6]).toBe('template');
    expect(M.render.mock.calls.find(c => c[2] === 'linkedin')?.[7].strict).toBe(true);
  });
  it('a failed style change keeps every saved style, media and creative direction intact', async () => {
    const p = pack({ x: post({ imagePrompt: 'Use a blue studio.' }), linkedin: post({ imagePrompt: 'Use a blue studio.' }) }), before = JSON.stringify(p);
    M.render.mockResolvedValueOnce({ url: '/first.png' }).mockRejectedValueOnce(new Error('storage failed'));
    await expect(regeneratePackContent('b', profile, p, payload(p, 'image', { style: 'photography' }), async () => {}, () => {})).rejects.toThrow('storage failed');
    expect(M.generate.mock.calls[0][0].prompt).toContain('Use a blue studio.');
    expect(M.generate.mock.calls[0][0].prompt).toContain('runnable example');
    expect(JSON.stringify(p)).toBe(before);
  });
  it('writes platform-specific captions, creates missing drafts, and clears TikTok consent without changing media', async () => {
    const p = pack({ x: post(), tiktok: post({ video: { url: '/kept.mp4', meta: { bytes: 1, type: 'video/mp4' } }, publishOptions: { tiktok: { consent: true } } }) });
    const request = payload(p, 'text', { plan: { targets: ['linkedin', 'x', 'tiktok'], skipped: [] } });
    const out = await regeneratePackContent('b', profile, p, request, async () => {}, () => {});
    expect(M.write.mock.calls.map(c => c[2])).toEqual(['linkedin', 'x', 'tiktok']); expect(out.linkedin?.text).toContain('linkedin'); expect(out.linkedin?.pub).toBeUndefined();
    expect(out.tiktok?.publishOptions?.tiktok?.consent).toBe(false); expect(out.tiktok?.video).toEqual(p.posts.tiktok?.video); expect(p.posts.tiktok?.publishOptions?.tiktok?.consent).toBe(true);
  });
  it('a later provider failure leaves every original caption unchanged', async () => {
    const p = pack(), before = JSON.stringify(p); M.write.mockResolvedValueOnce('First replacement').mockRejectedValueOnce(new Error('provider unavailable'));
    await expect(regeneratePackContent('b', profile, p, payload(p), async () => {}, () => {})).rejects.toThrow('provider unavailable'); expect(JSON.stringify(p)).toBe(before);
  });
  it('shares one model image per style/direction group and includes actual current post detail', async () => {
    const p = pack({ x: post({ style: 'illustration', imagePrompt: 'A paper map in olive.' }), linkedin: post({ style: 'illustration', imagePrompt: 'A paper map in olive.' }) });
    const out = await regeneratePackContent('b', profile, p, payload(p, 'image'), async () => {}, () => {});
    expect(M.generate).toHaveBeenCalledTimes(1); const request = M.generate.mock.calls[0][0]; expect(request.prompt).toContain('A paper map in olive.'); expect(request.prompt).toContain('runnable example');
    expect(M.render).toHaveBeenCalledTimes(2); expect(M.render.mock.calls[0][6]).toEqual({ raw: Buffer.from('raw') }); expect(out.x?.imageUrl).toBe('/new.png'); expect(p.posts.x?.imageUrl).toBe('/old.png');
  });
  it('does not silently swap a failed image group for templates or save partial images', async () => {
    const p = pack({ x: post({ style: 'illustration' }), linkedin: post({ style: 'illustration' }) }), before = JSON.stringify(p);
    M.render.mockResolvedValueOnce({ url: '/first.png', meta: { bytes: 1, type: 'image/png' } }).mockRejectedValueOnce(new Error('storage failed'));
    await expect(regeneratePackContent('b', profile, p, payload(p, 'image'), async () => {}, () => {})).rejects.toThrow('storage failed'); expect(JSON.stringify(p)).toBe(before);
  });
  it('uses a fresh derived default without persisting it as custom image direction', async () => {
    const p = pack(); const out = await regeneratePackContent('b', profile, p, payload(p, 'image', { useDefaultPrompt: true }), async () => {}, () => {});
    expect(M.generate).toHaveBeenCalledTimes(1); expect(M.generate.mock.calls[0][0].prompt).toContain('runnable example'); expect(out.x?.imagePrompt).toBeUndefined();
  });
  it('checks deadlines again after awaited provider work', async () => {
    const p = pack(); let checks = 0;
    await expect(regeneratePackContent('b', profile, p, payload(p), async () => {}, () => { if (++checks > 1) throw new Error('deadline'); })).rejects.toThrow('deadline'); expect(p.posts.x?.v).toBe(2);
  });
});

describe('regeneration intent deduplication', () => {
  it('deduplicates identical selected style but rejects a different or absent override', () => {
    const requested = { kind: 'image' as const, style: 'photography' as const, prompt: 'Use blue lighting.' };
    expect(sameRegenerationIntent(requested, { ...requested })).toBe(true);
    expect(sameRegenerationIntent(requested, { ...requested, style: 'illustration' })).toBe(false);
    expect(sameRegenerationIntent(requested, { ...requested, style: undefined })).toBe(false);
    expect(sameRegenerationIntent(requested, { ...requested, useDefaultPrompt: true })).toBe(false);
    expect(sameRegenerationIntent({ kind: 'image' }, { kind: 'image', useDefaultPrompt: false })).toBe(true);
  });
  it('compares platform sets canonically and distinguishes a single platform from all', () => {
    const request = { kind: 'image' as const, platforms: ['x', 'linkedin'] as ('x' | 'linkedin')[] };
    expect(sameRegenerationIntent(request, { ...request, platforms: ['linkedin', 'x', 'x'] })).toBe(true);
    expect(sameRegenerationIntent(request, { ...request, platforms: ['x'] })).toBe(false);
    expect(sameRegenerationIntent(request, { kind: 'image' })).toBe(false);
  });
});
