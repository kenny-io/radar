import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
vi.mock('@/client/app', () => ({ useApp: () => ({ B: { social: { publishing: false } } }) }));
vi.mock('@/components/Visual', () => ({ Visual: (props: any) => React.createElement('div', { 'data-preview-ratio': props.ratio, 'data-preview-style': props.style }) }));
import { PackThumb } from './PackThumb';
import type { Brand, SocialPack } from '@/lib/types';

const brand = { primary: '#43533B', secondary: '#EEDB54' } as Brand;
const pack = (post: Record<string, unknown>) => ({ id: 'pack-1', name: 'Documentation that works', style: 'branded', created: '2026-12-10', source: { kind: 'idea', label: 'Documentation that works' }, posts: { instagram: { text: 'Helpful post.', style: 'branded', seed: 0, ...post } } }) as SocialPack;
describe('library artwork framing', () => {
  it('contains the entire saved portrait rather than cropping it to the landscape tile', () => {
    const html = renderToStaticMarkup(React.createElement(PackThumb, { p: pack({ imageUrl: '/saved-portrait.png' }), brand, href: '/social?pack=pack-1' }));
    expect(html).toContain('src="/saved-portrait.png"'); expect(html).toContain('object-fit:contain'); expect(html).not.toContain('object-fit:cover');
  });
  it('previews missing media in the platform’s real ratio and saved per-post style', () => {
    const html = renderToStaticMarkup(React.createElement(PackThumb, { p: pack({ style: 'photography' }), brand, href: '/social?pack=pack-1' }));
    expect(html).toContain('data-preview-ratio="0.8"'); expect(html).toContain('data-preview-style="photography"');
  });
});
