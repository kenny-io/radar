// The reads the page reader does for real covers, a pack's source and link verification: what each answers for a small
// document, as its caller is given it, and that they are the same reader's (one process, one document at a time, the
// same limit). What the callers make of the answers, the bounds and the unreadable outcomes are tested through the
// callers' own functions: realCover/unreadable.test.ts, social/source.test.ts, backlinks/linkcheck.test.ts, and
// sameAsBefore.test.ts for everything an ordinary document gives.
import { afterAll, describe, expect, it, vi } from 'vitest';
const H = vi.hoisted(() => ({ children: [] as any[] }));
vi.mock('node:child_process', async original => {
  const real = await original<typeof import('node:child_process')>();
  const spawn = (command: string, args: string[], options: any) => { const child = real.spawn(command, args, options); H.children.push(child); return child; };
  return { ...real, default: { ...real, spawn }, spawn };
});
import { PageUnreadable, readBrandPage, readCoverPage, readCoverSitemap, readLink, readShareAddresses, readSocialPage } from './pageReader';
import { stalling } from './stalling.fixtures';
import { LATE_MS, watched } from './watched.fixtures';

const PAGE = `<!doctype html><html><head><title> The  title </title><meta name="description" content="A description.">
<meta property="og:type" content="Article"><meta property="og:image" content=" /card.png "><meta name="twitter:image" content="/card.png"><link rel="image_src" href="https://cdn.other.example/card.jpg">
<script type="application/ld+json">{"@graph":[{"@type":"https://schema.org/Place","name":" Harbour   House ","image":["/a.jpg",{"url":"/b.jpg"},"/c.jpg"]},{"@type":["WebPage","ItemPage"],"name":"The page"}]}</script></head>
<body><header><img src="/logo.png" alt="Logo"></header><main><h1> </h1><h1>Harbour <em>House</em></h1>
<img alt=" The   front " srcset="/front-800.jpg 800w, /front-1600.jpg 1600w" src="/front.jpg"><img src="/thumb.jpg" alt="Thumb" width="120"><img src="data:image/gif;base64,AAAA" alt="Nothing to use">
<p>Stay at <a href="/notes/x/?utm=1#top" rel="NoFollow noopener"> Paper &amp; Pixel </a> or <a href="https://www.partner.example/notes/x">here</a>.</p><ul><li>By the sea</li></ul></main><footer><p>Footer text.</p></footer></body></html>`;

afterAll(async () => { await readCoverSitemap('<urlset/>', { idleMs: 1 }); });

describe('what each read answers for a small document', () => {
  it('a page of the business’s own site: entities, first heading, og:type, the <img> to consider and the share images, all as written', async () => {
    expect(await readCoverPage(PAGE)).toEqual({
      entities: [{ types: ['Place'], name: 'Harbour House', images: ['/a.jpg', '/b.jpg'] }, { types: ['WebPage', 'ItemPage'], name: 'The page', images: [] }],
      h1: 'Harbour House', ogType: 'Article',
      imgs: [{ address: '/front-1600.jpg', alt: 'The front' }], // not the header's, not the one declared small, not the one with nothing to use
      share: ['/card.png', 'https://cdn.other.example/card.jpg'],
    });
    expect(await readCoverPage('')).toEqual({ entities: [], h1: '', ogType: '', imgs: [], share: [] });
  });
  it('a page’s share images alone', async () => {
    expect(await readShareAddresses(PAGE)).toEqual(['/card.png', 'https://cdn.other.example/card.jpg']);
    expect(await readShareAddresses('')).toEqual([]);
  });
  it('a sitemap for real covers: the text of each loc, trimmed, by kind, whatever host it names', async () => {
    expect(await readCoverSitemap(`<sitemapindex><sitemap><loc> https://site.example/a.xml </loc></sitemap><url><loc>/relative</loc></url><sitemap><loc>https://other.example/b.xml</loc></sitemap><url><loc><![CDATA[https://site.example/c]]></loc></url><url><loc> </loc></url><url><loc>/relative</loc></url></sitemapindex>`))
      .toEqual({ sitemaps: ['https://site.example/a.xml', 'https://other.example/b.xml'], urls: ['/relative', 'https://site.example/c', '/relative'] });
    expect(await readCoverSitemap('')).toEqual({ sitemaps: [], urls: [] });
  });
  it('a page a pack is written from: title, description and text', async () => {
    expect(await readSocialPage(PAGE)).toEqual({ title: 'The title', description: 'A description.', text: '## Harbour House\nStay at Paper & Pixel or here.\nBy the sea' });
    expect(await readSocialPage('')).toEqual({ title: '', description: '', text: '' });
  });
  it('a page’s link to a target: the first whose rel is the expected one, else the first; null when there is none', async () => {
    const at = 'https://host.example/blog/post';
    expect(await readLink(PAGE, at, 'host.example/notes/x', 'rel="nofollow"')).toEqual({ relOk: true, rel: 'nofollow', anchorText: 'Paper & Pixel' });
    expect(await readLink(PAGE, at, 'host.example/notes/x', 'rel="sponsored"')).toEqual({ relOk: false, rel: 'nofollow', anchorText: 'Paper & Pixel' });
    expect(await readLink(PAGE, at, 'partner.example/notes/x', '')).toEqual({ relOk: true, rel: 'Editorial', anchorText: 'here' });
    expect(await readLink(PAGE, at, 'partner.example/notes/y', '')).toBeNull();
    expect(await readLink('', at, 'partner.example/notes/x', '')).toBeNull();
  });
});

describe('they are the same reader’s reads', () => {
  it('one process reads them all, one document at a time, and of those asked for at once only the stalling one fails', async () => {
    await readCoverSitemap('<urlset/>'); const before = H.children.length;
    const reads = [readCoverPage(PAGE), readSocialPage(PAGE), readBrandPage(PAGE, 'https://site.example'), readShareAddresses(PAGE), readLink(PAGE, 'https://host.example/p', 'host.example/notes/x', '')];
    expect((await Promise.all(reads)).map(answer => typeof answer)).toEqual(['object', 'object', 'object', 'object', 'object']);
    expect(H.children.length).toBe(before); // the reader that was there read all five
    const o = await watched(() => Promise.allSettled([readSocialPage(PAGE), readSocialPage(stalling.nestedDivs(), { timeoutMs: 500 }), readCoverPage(PAGE), readLink(PAGE, 'https://host.example/p', 'host.example/notes/x', '')]));
    expect(o.value!.map(r => r.status)).toEqual(['fulfilled', 'rejected', 'fulfilled', 'fulfilled']);
    const stalled = o.value![1] as PromiseRejectedResult; expect(stalled.reason).toBeInstanceOf(PageUnreadable); expect(stalled.reason.reason).toBe('timed_out');
    expect(H.children.length).toBe(before + 1); // the one that ran out of time ended itself; a new one read the two behind it
    expect(o.late).toBeLessThan(LATE_MS);
  }, 30_000);
});
