import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderVisualBlob, visualBlob, visualFontFamily } from './Visual';

const OPTS = { style: 'editorial', brand: { primary: '#000', secondary: '#fff' }, headline: 'H', seed: 1, name: 'N' };
const BID = '11111111-2222-3333-4444-555555555555';
afterEach(() => vi.unstubAllGlobals());

describe('visualBlob: Download gets the stored image', () => {
  it('reads a bucket image through the business’s same-origin media route', async () => {
    const f = vi.fn(async () => new Response(new Uint8Array([7, 7]), { headers: { 'content-type': 'image/png' } })); vi.stubGlobal('fetch', f);
    const url = `https://pub-abc.r2.dev/${BID}/brief/1-a.png`;
    const b = await visualBlob(url, OPTS, 1200, 628, BID);
    expect((f.mock.calls[0] as any[])[0]).toBe(`/api/b/${BID}/media?url=${encodeURIComponent(url)}`);
    expect(b && [...new Uint8Array(await b.arrayBuffer())]).toEqual([7, 7]);
  });
  it('reads a local image directly', async () => {
    const f = vi.fn(async () => new Response(new Uint8Array([1]))); vi.stubGlobal('fetch', f);
    await visualBlob(`/api/files/${BID}/brief/1-a.png`, OPTS, 1200, 628, BID);
    expect((f.mock.calls[0] as any[])[0]).toBe(`/api/files/${BID}/brief/1-a.png`);
  });
  it('returns null instead of the template when the stored image can’t be read', async () => {
    // No `document` here: drawing the template would throw, so null proves it wasn't attempted.
    vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('Failed to fetch'); }));
    expect(await visualBlob(`https://pub-abc.r2.dev/${BID}/a.png`, OPTS, 1200, 628, BID)).toBeNull();
    vi.stubGlobal('fetch', vi.fn(async () => new Response('Not found', { status: 404 })));
    expect(await visualBlob(`https://pub-abc.r2.dev/${BID}/a.png`, OPTS, 1200, 628, BID)).toBeNull();
  });
});

describe('browser graphics use the loaded font family', () => {
  it('resolves Next’s generated Geist family instead of an unregistered literal', () => {
    vi.stubGlobal('getComputedStyle', vi.fn(() => ({ getPropertyValue: () => '  "__GeistSans_abc123", "__GeistSans_Fallback_abc123"  ' })));
    expect(visualFontFamily({} as Element)).toBe('"__GeistSans_abc123", "__GeistSans_Fallback_abc123"');
  });
  it('waits for font readiness before drawing a downloaded template', async () => {
    let ready!: () => void; const fontsReady = new Promise<void>(resolve => { ready = resolve; });
    const create = vi.fn();
    vi.stubGlobal('document', { fonts: { ready: fontsReady }, createElement: create });
    const promise = renderVisualBlob(OPTS, 1200, 628);
    expect(create).not.toHaveBeenCalled();
    // Reject after the readiness boundary: no fake canvas needed to prove drawing was deferred.
    create.mockImplementation(() => { throw new Error('drawing started'); }); ready();
    await expect(promise).rejects.toThrow('drawing started'); expect(create).toHaveBeenCalledExactlyOnceWith('canvas');
  });
});
