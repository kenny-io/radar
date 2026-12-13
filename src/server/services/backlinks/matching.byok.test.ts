import { expect, it } from 'vitest';
import { placementTargetContext } from './matching';
import type { BizRow } from './network';

it('keeps partner audience, offerings and keywords out of the requesting business’s AI account', () => {
  const partner = { id: 'partner', domain: 'partner.example', profile: {
    business: { name: 'Partner', description: 'Public profile', offerings: ['private launch'], differentiators: [] },
    audience: { segments: [], buyers: ['private buyers'], needs: [], competitors: [] },
    keywords: { list: [{ priority: true, kw: 'private search' }] }, brand: { markets: [] },
  } } as unknown as BizRow;
  expect(placementTargetContext(partner, 'host')).toBe('Partner (partner.example) — Public profile');
  expect(placementTargetContext(partner, 'partner')).toContain('private buyers');
});
