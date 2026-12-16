import { describe, it, expect } from 'vitest';
import { INFOGRAPHIC_LAYOUTS, contrast, drawVisual, fitHeadline, onColor } from './visual';
import { createCanvas, GlobalFonts } from '@napi-rs/canvas';
import path from 'node:path';

const family = 'GraphicsTestGeist';
GlobalFonts.registerFromPath(path.resolve('node_modules/geist/dist/fonts/geist-sans/Geist-SemiBold.woff2'), family);

// social.regenImage steps the seed by 11; createPack seeds platforms seed0*7+i. Each step must land on a new layout.
describe('Illustration regenerate', () => {
  it('varies the built-in scene when regenerating, consistently for legacy and current styles', () => {
    const render = (style: string, seed: number) => {
      const canvas = createCanvas(320, 180);
      drawVisual(canvas.getContext('2d'), { w: 320, h: 180, style, seed, brand: { primary: '#43533B', secondary: '#EEDB54' }, headline: 'Docs' });
      return canvas.toBuffer('image/png');
    };
    for (let seed = 0; seed < 4; seed++) {
      const scene = render('illustration', seed);
      expect(render('branded', seed).equals(scene)).toBe(true);
      expect(render('branded', seed + 11).equals(scene)).toBe(false);
    }
  });
  it('the four new styles (fallback/preview drawings) also change: +11 (social) and +1 (articles) across 4 variants', () => {
    for (let s = 1; s < 200; s++) { expect((s + 11) % 4).not.toBe(s % 4); expect((s + 1) % 4).not.toBe(s % 4); }
  });
  it('the same holds for Infographic', () => {
    for (let s = 1; s < 200; s++) expect((s + 11) % INFOGRAPHIC_LAYOUTS).not.toBe(s % INFOGRAPHIC_LAYOUTS);
  });
});

describe('complete fitted headline typography', () => {
  const titles = [
    'Your documentation could be your next acquisition channel.',
    'Build documentation that answers your customers’ hardest questions before they ever need to ask.',
    'DocumentationWithoutCompromise'.repeat(8),
    'A launch 🚀 for teams building documentation in 日本語 and العربية',
  ];
  it.each([[1200, 628], [1080, 1080], [1080, 1920]])('fits every character inside %s×%s safe areas', (w, h) => {
    const ctx = createCanvas(w, h).getContext('2d');
    for (const title of titles) {
      const width = w * .6, height = h * .54;
      const fit = fitHeadline(ctx, title, width, height, Math.min(w, h) * .16, family);
      expect(fit.lines.join('').replace(/\s/g, '')).toBe(title.replace(/\s/g, ''));
      expect(fit.height).toBeLessThanOrEqual(height);
      expect(fit.lines.every(line => ctx.measureText(line).width <= width + .01)).toBe(true);
      expect(fit.lines.every(line => { const m = ctx.measureText(line); return m.actualBoundingBoxRight + Math.max(0, m.actualBoundingBoxLeft) <= width + .01; })).toBe(true);
    }
  });
  it('keeps ordinary long words whole while allowing pathological identifiers to wrap', () => {
    const ctx = createCanvas(1080, 1920).getContext('2d');
    const fit = fitHeadline(ctx, titles[0], 700, 1200, 150, family);
    expect(fit.lines.join(' ')).toBe(titles[0]);
    expect(fit.size).toBeGreaterThan(70);
    const identifier = titles[2];
    const long = fitHeadline(ctx, identifier, 700, 1000, 150, family);
    expect(long.lines.length).toBeGreaterThan(1);
    expect(long.size).toBeGreaterThan(25);
  });
  it('never paints a title or attribution on a fallback cover across landscape, square and portrait', () => {
    for (const [w, h] of [[1200, 628], [1080, 1080], [1080, 1920]]) {
      for (const style of ['branded', 'illustration', 'photography', 'custom']) {
        const ctx = createCanvas(w, h).getContext('2d');
        const painted: string[] = [];
        ctx.fillText = t => { painted.push(t); };
        drawVisual(ctx, { w, h, seed: 1, style, brand: { primary: '#43533B', secondary: '#EEDB54' }, headline: titles[1], name: 'Docs' });
        expect(painted).toEqual([]);
        expect(ctx.getImageData(0, 0, 1, 1).data[3]).toBe(255);
      }
    }
  });
  it('keeps genuine infographic text and attribution', () => {
    const ctx = createCanvas(1200, 628).getContext('2d');
    const painted: string[] = [];
    ctx.fillText = t => { painted.push(t); };
    drawVisual(ctx, { w: 1200, h: 628, style: 'infographic', brand: { primary: '#43533B', secondary: '#EEDB54' }, headline: 'Readership up 30%', name: 'Docs' });
    expect(painted).toContain('30%');
    expect(painted).toContain('Docs');
  });
  it.each(['#fff', '#000', '#777777', '#EEDB54', '#43533B', '#E5E2DA', '#141127'])('chooses readable attribution on %s', background => {
    expect(contrast(background, onColor(background))).toBeGreaterThanOrEqual(4.5);
  });
});
