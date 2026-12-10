import { describe, expect, it } from 'vitest';
import { createCanvas, GlobalFonts, loadImage } from '@napi-rs/canvas';
import { GRAPHIC_FONT_FAMILY, renderTemplatePng } from './images';
import { execFileSync } from 'node:child_process';
import path from 'node:path';

const request = { style: 'branded', brand: { primary: '#43533B', secondary: '#EEDB54' }, headline: 'Documentation that earns your customers’ trust.', name: 'Thally', seed: 0, w: 1200, h: 628 };
describe('actual exported brand graphics use bundled Geist', () => {
  it('registers the real font and exports the requested PNG dimensions', async () => {
    const png = renderTemplatePng(request); const image = await loadImage(png);
    expect([image.width, image.height]).toEqual([1200, 628]); expect(GlobalFonts.has(GRAPHIC_FONT_FAMILY)).toBe(true);
    GlobalFonts.registerFromPath(path.resolve('node_modules/geist/dist/fonts/geist-sans/Geist-SemiBold.woff2'), 'ReferenceGeist');
    const ctx = createCanvas(800, 100).getContext('2d');
    ctx.font = `600 48px "${GRAPHIC_FONT_FAMILY}"`; const actual = ctx.measureText(request.headline).width;
    ctx.font = '600 48px ReferenceGeist'; expect(actual).toBeCloseTo(ctx.measureText(request.headline).width, 2);
  });
  it('fails explicitly when deployed font files are missing, rather than exporting a silent fallback', () => {
    const script = `import {renderTemplatePng} from './src/server/services/images.ts'; import os from 'node:os'; process.chdir(os.tmpdir()); try {renderTemplatePng(${JSON.stringify(request)});process.exitCode=1;}catch(error){if(error.message!=='The bundled graphic font could not be loaded.')throw error;console.log('font-unavailable');}`;
    const output = execFileSync(process.execPath, ['--import', 'tsx', '--input-type=module', '-e', script], { cwd: process.cwd(), env: { PATH: process.env.PATH, NODE_ENV: 'test', RADAR_DEV_STUBS: '1' }, encoding: 'utf8' });
    expect(output.trim()).toBe('font-unavailable');
  });
});
