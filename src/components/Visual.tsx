'use client';
import React, { useEffect, useRef } from 'react';
import { drawVisual, type VisualOpts } from '@/lib/visual';

/** Next's Geist font has a generated family name; the CSS variable is the loaded face, not the literal "Geist". */
export function visualFontFamily(element: Element = document.documentElement): string {
  return getComputedStyle(element).getPropertyValue('--font-geist-sans').trim() || '"Geist", system-ui, sans-serif';
}

/** On-brand visual. Shows the generated image (url) when Radar has one, otherwise renders the brand template live. */
export function Visual({ style, brand, headline, seed = 1, ratio = 1.91, name, radius = 14, busy, url }: { style: string; brand: { primary: string; secondary: string }; headline: string; seed?: number; ratio?: number; name?: string; radius?: number; busy?: boolean; url?: string | null }) {
  const ref = useRef<HTMLCanvasElement>(null); const wrap = useRef<HTMLDivElement>(null);
  const [loaded, setLoaded] = React.useState(false); useEffect(() => { setLoaded(false); }, [url]);
  useEffect(() => {
    if (url) return;
    const c = ref.current!; let stopped = false; const draw = () => { if (stopped || !wrap.current) return; const W = wrap.current.clientWidth || 400; const dpr = Math.min(2, window.devicePixelRatio || 1); const w = Math.round(W * dpr), h = Math.round(W / ratio * dpr); c.width = w; c.height = h; drawVisual(c.getContext('2d'), { w, h, style, brand, headline, seed, name, fontFamily: visualFontFamily(wrap.current) }); };
    draw(); ((document as any).fonts && (document as any).fonts.ready || Promise.resolve()).then(draw); const ro = new ResizeObserver(draw); ro.observe(wrap.current!); return () => { stopped = true; ro.disconnect(); };
  }, [style, brand.primary, brand.secondary, headline, seed, ratio, name, url]);
  const fx: React.CSSProperties = { position: 'absolute', inset: 0, width: '100%', height: '100%', display: 'block', opacity: busy ? .35 : 1, transition: 'opacity .3s', filter: busy ? 'blur(6px)' : 'none' };
  return <div ref={wrap} style={{ position: 'relative', width: '100%', aspectRatio: ratio, borderRadius: radius, overflow: 'hidden', background: 'var(--fill)' }}>
    {url ? <img src={url} alt="" onLoad={() => setLoaded(true)} onError={() => setLoaded(true)} ref={el => { if (el && el.complete && el.naturalWidth && !loaded) setLoaded(true); }} style={{ ...fx, objectFit: 'contain', opacity: busy ? .35 : loaded ? 1 : 0 }} /> : <canvas ref={ref} style={fx} />}
    {(busy || (url && !loaded)) && <span className="spin" style={{ position: 'absolute', left: '50%', top: '50%', marginLeft: -7, marginTop: -7 }} />}
  </div>;
}

export async function renderVisualBlob(opts: Omit<VisualOpts, 'w' | 'h'>, w = 1200, h = 628): Promise<Blob | null> {
  await document.fonts?.ready;
  return new Promise(r => { const c = document.createElement('canvas'); c.width = w; c.height = h; drawVisual(c.getContext('2d'), { ...opts, w, h, fontFamily: opts.fontFamily || visualFontFamily() }); c.toBlob(r, 'image/png'); });
}
export const DL_ERROR = 'Radar couldn’t download the image. Try again.';
/** Download either the stored generated image or, when there is none, a client render of the template. A bucket URL (another
 *  origin, no CORS headers) is read through the business's same-origin media route. null when the stored image can't be
 *  read: never the template in its place. */
export async function visualBlob(url: string | null | undefined, opts: Omit<VisualOpts, 'w' | 'h'>, w: number, h: number, bid: string | null): Promise<Blob | null> {
  if (!url) return renderVisualBlob(opts, w, h);
  const src = /^https?:\/\//i.test(url) && bid ? `/api/b/${bid}/media?url=${encodeURIComponent(url)}` : url;
  try { const r = await fetch(src); if (r.ok) return await r.blob(); } catch { /* unreadable */ }
  return null;
}
