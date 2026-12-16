import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { PackStyle, SocialPack, SocialPost } from '@/lib/types';
import type { RegenerationMenu } from './RegenerationMenu';
import { PackView } from './PackView';

const act = vi.fn().mockResolvedValue({ jobId: 'job' });
const menus = new Map<string, React.ComponentProps<typeof RegenerationMenu>>();
vi.mock('@/client/app', () => ({
  routeToUrl: () => '/social',
  useApp: () => ({ bid: 'business', B: { profile: { business: { name: 'Docs' }, brand: {} }, social: {} }, act, flushLater: async () => {} }),
}));
vi.mock('./RegenerationMenu', () => ({
  RegenerationMenu(props: React.ComponentProps<typeof RegenerationMenu>) { menus.set(props.label, props); return null; },
}));

function renderPack(style: PackStyle = 'photography', imagePrompt?: string) {
  const post: SocialPost = { text: 'Publish your API docs from source.', style: 'branded', seed: 1, imageUrl: '/old.png', copiedAt: null, v: 0 };
  const pack: SocialPack & { order: string[] } = {
    id: 'pack', name: 'Docs', source: { kind: 'article', label: 'Publishing docs' }, created: '2026-12-03', auto: true,
    style: 'branded', order: ['linkedin', 'x'], posts: { linkedin: { ...post, style, imagePrompt, imageUrl: '/updated.png' }, x: post },
  };
  return renderToStaticMarkup(React.createElement(PackView, { pack }));
}

describe('editor regeneration for a pack with different LinkedIn and X image styles', () => {
  beforeEach(() => { act.mockClear(); menus.clear(); });

  it.each(['Regenerate images', 'Generate image'])('%s uses the displayed style for All platforms without requiring a dropdown change', async label => {
    const html = renderPack();
    expect(html).toContain('value="photography" selected=""');
    expect(act).not.toHaveBeenCalled();
    await menus.get(label)!.onChoose();
    expect(act).toHaveBeenCalledWith('social.regeneratePack', {
      packId: 'pack', kind: 'image', style: 'photography', ...(label === 'Generate image' ? { useDefaultPrompt: true } : {}),
    });
  });

  it('shows a retired cover as an illustration and offers only active styles', async () => {
    const html = renderPack('branded');
    expect(html).toContain('value="illustration" selected=""');
    expect(html).not.toContain('Branded graphic');
    expect(html).not.toContain('value="branded"');
    await menus.get('Regenerate images')!.onChoose();
    expect(act).toHaveBeenCalledWith('social.regeneratePack', { packId: 'pack', kind: 'image', style: 'illustration' });
  });

  it('keeps legacy custom directions with the supported illustration style', async () => {
    const html = renderPack('custom', 'Show a folded map.');
    expect(html).toContain('value="illustration" selected=""');
    await menus.get('Generate image')!.onChoose();
    expect(act).toHaveBeenCalledWith('social.regeneratePack', { packId: 'pack', kind: 'image', style: 'illustration', prompt: 'Show a folded map.' });
  });

  it('leaves the chosen platform’s own style in place for an unstaged single-platform action', async () => {
    renderPack();
    await menus.get('Regenerate images')!.onChoose(['x']);
    expect(act).toHaveBeenCalledWith('social.regeneratePack', { packId: 'pack', kind: 'image', platforms: ['x'] });
  });

  it('omits image settings from text requests', async () => {
    renderPack();
    await menus.get('Regenerate text')!.onChoose();
    expect(act).toHaveBeenCalledWith('social.regeneratePack', { packId: 'pack', kind: 'text' });
  });
});
