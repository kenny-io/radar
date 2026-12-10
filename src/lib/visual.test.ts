import { describe, it, expect } from 'vitest';
import { BRANDED_LAYOUTS, INFOGRAPHIC_LAYOUTS, contrast, drawVisual, fitHeadline, onColor } from './visual';
import { createCanvas, GlobalFonts } from '@napi-rs/canvas';
import path from 'node:path';

const family = 'GraphicsTestGeist';
GlobalFonts.registerFromPath(path.resolve('node_modules/geist/dist/fonts/geist-sans/Geist-SemiBold.woff2'), family);

// social.regenImage steps the seed by 11; createPack seeds platforms seed0*7+i. Each step must land on a new layout.
describe('Branded graphic regenerate', () => {
  it('every regenerate (seed + 11) picks a different composition', () => {
    for (let s = 1; s < 200; s++) expect((s + 11) % BRANDED_LAYOUTS).not.toBe(s % BRANDED_LAYOUTS);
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
  it('draws all complete headline text inside each composition, including portrait and square', () => {
    for (const [w, h] of [[1200, 628], [1080, 1080], [1080, 1920]]) for (let seed = 0; seed < BRANDED_LAYOUTS; seed++) {
      const native = createCanvas(w, h).getContext('2d');
      const painted: string[] = [];
      const ctx = new Proxy(native, { get(target, key) { if (key === 'fillText') return (text: string, x: number, y: number) => { const m = target.measureText(text); expect(x - m.actualBoundingBoxLeft).toBeGreaterThanOrEqual(-.01); expect(x + m.actualBoundingBoxRight).toBeLessThanOrEqual(w + .01); expect(y - m.actualBoundingBoxAscent).toBeGreaterThanOrEqual(-.01); expect(y + m.actualBoundingBoxDescent).toBeLessThanOrEqual(h + .01); painted.push(text); }; const value = Reflect.get(target, key); return typeof value === 'function' ? value.bind(target) : value; }, set(target, key, value) { Reflect.set(target, key, value); return true; } });
      drawVisual(ctx, { w, h, seed, style: 'branded', brand: { primary: '#43533B', secondary: '#EEDB54' }, headline: titles[1], fontFamily: family });
      expect(painted.join('').replace(/\s/g, '')).toBe(titles[1].replace(/\s/g, ''));
    }
  });
  it.each(['#fff', '#000', '#777777', '#EEDB54', '#43533B', '#E5E2DA', '#141127'])('chooses readable attribution on %s', background => {
    expect(contrast(background, onColor(background))).toBeGreaterThanOrEqual(4.5);
  });
});
