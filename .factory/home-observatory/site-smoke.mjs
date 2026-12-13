// Browser regression checks for the public site. Only local read requests are allowed.
import assert from 'node:assert/strict';
import { chromium } from 'playwright';

const base = 'http://localhost:' + (process.env.PORT || 3980);
const browser = await chromium.launch();
const errors = [];
try {
  for (const width of [390, 1440]) {
    const page = await browser.newPage({ viewport: { width, height: 900 }, reducedMotion: 'reduce' });
    page.setDefaultTimeout(10000);
    page.on('pageerror', error => errors.push(error.message));
    await page.route('**/*', route => {
      const request = route.request();
      const url = new URL(request.url());
      if (url.origin !== base || request.method() !== 'GET' || /^\/(api|start)\b/.test(url.pathname)) return route.abort();
      return route.continue();
    });

    async function visit(path) {
      const response = await page.goto(base + path, { waitUntil: 'load', timeout: 30000 });
      assert.equal(response.status(), 200, path);
      await page.evaluate(() => document.fonts.ready);
      assert.equal(await page.locator('h1').count(), 1, path);
      assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), path);
      assert.doesNotMatch(await page.title(), /by Thally/i);
      if (await page.locator('footer.foot').count()) {
        assert.match(await page.locator('footer.foot').innerText(), /A product of Fairspleet/);
        assert.equal(await page.locator('meta[property="og:site_name"]').getAttribute('content'), 'Radar by Fairspleet');
      }
    }

    await visit('/');
    const chart = page.locator('#features a[href="/features/performance"]');
    assert(await chart.locator('svg path[pathLength="1"]').isVisible());
    assert.match(await chart.innerText(), /Search clicks/);
    const features = await page.locator('#features a').evaluateAll(links => links.map(a => a.pathname));
    assert.equal(new Set(features).size, 6);
    for (const path of features) {
      await visit(path);
      const form = page.locator('#dom-hero');
      assert(await page.locator('main a[href="/signup"]:visible').first().isVisible(), path);
      await form.fill('invalid');
      await page.locator('form').filter({ has: form }).getByRole('button', { name: 'Analyze website' }).click();
      assert.equal(await form.getAttribute('aria-invalid'), 'true', path);
      await form.fill('example.com');
      assert.equal(await page.locator('#dom-fin').inputValue(), 'example.com');
      if (path === '/features/ai-visibility') {
        await page.getByRole('tab', { name: 'ChatGPT' }).press('End');
        assert.match(await page.locator('#ai-res').innerText(), /Not mentioned/);
      } else if (path === '/features/performance') {
        await page.getByRole('tab', { name: /Clicks/ }).press('ArrowDown');
        const cursor = page.getByRole('slider', { name: /impressions/ });
        await cursor.press('End');
        assert.match(await cursor.getAttribute('aria-valuetext'), /Nov 2/);
        await page.getByRole('button', { name: /How to estimate design projects/ }).click();
        assert.match(await page.locator('#edit-preview').innerText(), /Write a new article/);
      } else if (path === '/features/daily-brief') {
        await page.getByRole('button', { name: 'Skip', exact: true }).click();
        assert.match(await page.getByRole('group', { name: 'Select a thread' }).innerText(), /Skipped/);
        await page.getByRole('button', { name: 'Undo' }).press('Enter');
      } else if (path === '/features/organic-search') {
        await page.getByRole('button', { name: 'Approve topic' }).click();
        await page.getByRole('button', { name: 'Undo approval' }).press('Enter');
      } else if (path === '/features/social-marketing') {
        await page.getByRole('tab', { name: 'Reddit' }).click();
        assert.match(await page.locator('#sx-panel').innerText(), /Disclosure/);
      } else if (path === '/features/backlinks') {
        await page.getByRole('button', { name: 'Approve', exact: true }).click();
        const undo = page.getByRole('button', { name: 'Undo', exact: true });
        assert(await undo.evaluate(el => el.getBoundingClientRect().right <= innerWidth));
        await undo.press('Enter');
        assert(await page.getByRole('button', { name: 'Approve', exact: true }).isVisible());
      }
    }

    await visit('/blog');
    const articles = await page.locator('main a[href^="/blog/"]').evaluateAll(links => [...new Set(links.map(a => a.pathname))]);
    assert.equal(articles.length, 5);
    for (const path of [...articles, '/privacy', '/terms', '/bot']) {
      await visit(path);
      const toc = page.locator('[aria-label="On this page"]');
      const summary = toc.locator('summary');
      if (await summary.isVisible()) await summary.press('Enter');
      const link = toc.locator('a:visible').nth(1);
      const hash = await link.getAttribute('href');
      await link.press('Enter');
      await page.waitForURL(base + path + hash);
      await page.waitForFunction(anchor => {
        const top = document.querySelector(anchor)?.getBoundingClientRect().top;
        return top >= 64 && top < innerHeight;
      }, hash);
    }
    for (const path of ['/signin', '/signup', '/forgot-password', '/reset-password', '/verify-email']) {
      await visit(path);
      assert.match(await page.locator('meta[name="robots"]').first().getAttribute('content'), /noindex/);
      assert(await page.getByRole('banner').getByRole('link', { name: 'Radar home' }).isVisible());
      if (width === 1440 && (path === '/signin' || path === '/signup')) {
        const scope = page.locator('header + [aria-hidden="true"] > div').first();
        const sweep = () => scope.evaluate(el => getComputedStyle(el, '::before').transform);
        assert.equal(await sweep(), 'none');
        await page.emulateMedia({ reducedMotion: 'no-preference' });
        const start = await sweep();
        await page.waitForTimeout(200);
        assert.notEqual(await sweep(), start, path + ' scanner should rotate');
        await page.emulateMedia({ reducedMotion: 'reduce' });
      }
    }
    await page.close();
    console.log(width + 'px public pages passed');
  }
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
