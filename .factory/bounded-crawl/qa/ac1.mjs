// AC1 at run time: after a crawl of a site with a robots.txt, has the crawling process loaded robots-parser at all?
// (The base has; the change must not.)   node --import tsx .factory/bounded-crawl/qa/ac1.mjs
import { createRequire } from 'node:module';
import { load, serve, page, txt, log, reads, ROOT } from './lib.mjs';
const require = createRequire(import.meta.url);
const { crawlSite } = await load();
serve(url => (url.origin !== 'https://site.example' ? { fail: true } : url.pathname === '/' ? page('Home', ['/a', '/no']) : url.pathname === '/robots.txt' ? txt('User-agent: *\nDisallow: /no\n') : url.pathname === '/a' || url.pathname === '/no' ? page('x', []) : undefined));
const r = await crawlSite('site.example');
const loaded = Object.keys(require.cache).filter(f => /robots-parser/.test(f)); const cheerio = Object.keys(require.cache).filter(f => /node_modules\/cheerio\//.test(f)).length;
log({ root: ROOT, pages: r.pages.map(p => p.path), robotsParserFilesLoadedInThisProcess: loaded.length, cheerioFilesLoadedInThisProcess: cheerio, robotsReadsSentToTheReader: reads.filter(x => x.kind === 'robots').length });
process.exit(0);
