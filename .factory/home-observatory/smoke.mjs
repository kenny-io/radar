// Run from the repository root with a local web server. No account or provider requests.
import { strict as assert } from 'node:assert';
import { mkdir } from 'node:fs/promises';
import { chromium } from 'playwright';

const origin = 'http://localhost:' + (process.env.PORT || 3980);
const artifacts = '.data/home-observatory';
await mkdir(artifacts, { recursive: true });
const browser = await chromium.launch();
const failures = [];
try {
  for (const [name, width, height] of [['desktop', 1440, 900], ['mobile', 390, 844]]) {
    const page = await browser.newPage({
      viewport: { width, height }, colorScheme: 'dark', reducedMotion: 'reduce', isMobile: name === 'mobile',
    });
    page.setDefaultTimeout(8000);
    page.on('pageerror', e => failures.push(e.message));
    page.on('console', m => { if (m.type() === 'error') failures.push(m.text()); });
    const submissions = [];
    await page.route('**/*', route => {
      const url = new URL(route.request().url());
      if (url.origin !== origin) return route.abort();
      if (route.request().method() !== 'GET') return route.abort();
      if (url.pathname === '/start') {
        submissions.push(url.searchParams.get('domain'));
        return route.fulfill({ body: 'Test handoff' });
      }
      return route.continue();
    });
    await page.goto(origin, { waitUntil: 'networkidle', timeout: 30000 });
    await page.evaluate(() => document.fonts.ready);
    assert.equal(await page.locator('main a[aria-haspopup="dialog"]').count(), 1);
    assert.equal(await page.locator('#features a').count(), 6);
    assert.equal(await page.locator('#stack li').count(), 10);
    assert.equal(await page.locator('#hero-t [data-word]').textContent(), 'brand');
    assert.equal(await page.locator('button[aria-label$="headline and radar"]').count(), 0);
    assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    const logo = page.locator('header img[src="/brand/radar-mark.svg"]');
    assert(await logo.evaluate(el => el.complete && el.naturalWidth > 0));
    const accent = await page.locator('#hero-t em').evaluate(el => getComputedStyle(el).color);
    assert.equal(accent, 'rgb(237, 96, 24)');
    const underline = await page.locator('#hero-t [data-word]').evaluate(el => {
      const style = getComputedStyle(el, '::after');
      return [style.backgroundColor, style.maskImage !== 'none', parseFloat(style.width) >= el.offsetWidth];
    });
    assert.deepEqual(underline, [accent, true, true]);
    const copy = await page.locator('#top').textContent();
    assert.doesNotMatch(copy, /illustrative|fieldnote|sample results|free check|every night|nightly/i);
    assert.match(copy, /Checked every week/);
    const hero = page.locator('section[aria-labelledby="hero-t"]');
    const intro = await hero.locator('h1 + p').innerText();
    assert.match(intro, /solo founders reach their first customers/);
    assert.match(intro, /Google Search and AI recommendations/);
    assert.match(intro, /without a marketing team or ad budget/);
    assert.doesNotMatch(await hero.textContent(), /customer questions|your customers|sales calls/i);
    assert.doesNotMatch(await hero.innerText(), /weekly|AI visibility checks/i);
    const bars = await page.locator('footer .brand rect').evaluateAll(els => els.map(el => getComputedStyle(el).fill));
    assert.equal(bars[1], accent);
    assert.notEqual(bars[0], accent);
    const scope = page.getByRole('group', { name: /AI visibility. Choose/ });
    assert.equal(await scope.getByRole('button').count(), 5);
    const insight = scope.locator('[aria-live="polite"]');
    assert.equal(await insight.textContent(), '');
    assert(await scope.evaluate(el => [...el.querySelectorAll('div')].some(child =>
      getComputedStyle(child).backgroundImage.includes('/brand/radar-app-icon.svg'))));
    await page.screenshot({ path: artifacts + '/' + name + '.png' });
    await page.screenshot({ path: artifacts + '/' + name + '-full.png', fullPage: true });

    const menu = page.locator('header summary:visible');
    await menu.press('Enter');
    await page.locator('header details[open]').waitFor();
    await page.keyboard.press('Escape');
    assert.equal(await page.locator('header details[open]').count(), 0);
    await scope.getByRole('button', {name: 'Grok'}).click();
    assert(await scope.getByText('Questions', {exact: true}).isVisible());
    await scope.getByRole('button', {name: 'Claude'}).press('Enter');
    assert(await scope.getByText('Position', {exact: true}).isVisible());
    await scope.getByRole('button', {name: 'Claude'}).press('Enter');
    assert.equal(await insight.textContent(), '');
    assert.equal(await scope.locator('[aria-pressed="true"]').count(), 0);
    const check = page.locator('main a[aria-haspopup="dialog"]');
    await check.click();
    const field = page.locator('#site-check');
    await field.fill('example.com');
    await page.keyboard.press('Escape');
    assert(await field.isHidden());
    assert.equal(submissions.length, 0);
    await check.click();
    await field.fill('bad');
    await field.press('Enter');
    await page.locator('#check-status').filter({ hasText: 'Enter your website' }).waitFor();
    assert(await field.evaluate(el => document.activeElement === el));
    assert.equal(await field.getAttribute('aria-invalid'), 'true');
    await field.fill(' https://www.Example.com/features ');
    await field.press('Enter');
    await page.waitForURL(origin + '/start?domain=example.com');
    assert.deepEqual(submissions, ['example.com']);
    await page.goto(origin, {waitUntil: 'networkidle'});
    await page.locator('main a[href="#how"]').click();
    for (const step of ['join', 'publish', 'check']) {
      const link = page.locator('#how nav a[href="#' + step + '"]');
      await link.press('Enter');
      await page.locator('#tour-' + step + ':visible').waitFor();
      assert.equal(await link.getAttribute('aria-current'), 'step');
      assert.equal(await page.locator('#how [aria-live] > div:visible').count(), 1);
      assert.equal(new URL(page.url()).hash, '#' + step);
    }
    await page.goto(origin + '/#publish');
    await page.reload({ waitUntil: 'networkidle' });
    await page.locator('#tour-publish:visible').waitFor();
    assert(await page.locator('#tour-publish a[href="/features/organic-search"]').isVisible());
    await page.locator('#how nav a[href="#check"]').press('Enter');
    const radio = page.locator('input[name="tour-assistant"]').first();
    await radio.press('ArrowDown');
    assert(await page.locator('#guide-Claude').isVisible());
    const inverse = page.locator('#pricing img[src="/brand/radar-mark-white.svg"]');
    await inverse.scrollIntoViewIfNeeded();
    await inverse.evaluate(el => el.decode());
    await page.locator('#faq summary').first().press('Enter');
    assert(await page.locator('#faq details[open] p').isVisible());
    const domain = page.locator('#dom-fin');
    assert.match(await page.locator('#dom-fin-note').textContent(), /3-day trial, then \$50\/month.*\$1 payment/);
    const analyze = page.getByRole('button', {name: 'Analyze website'});
    await analyze.hover();
    // The legacy dark-panel button turned white on hover while its label stayed white.
    assert(await analyze.evaluate(el => {
      const style = getComputedStyle(el);
      const background = style.backgroundImage === 'none' ? style.backgroundColor : style.backgroundImage;
      const stops = [...background.matchAll(/rgb\((\d+), (\d+), (\d+)\)/g)];
      return el.matches(':hover') && style.color === 'rgb(255, 255, 255)' && stops.length > 0
        && stops.every(([, r, g, b]) => {
          const linear = [r, g, b].map(v => v / 255).map(c => c <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4);
          const luminance = .2126 * linear[0] + .7152 * linear[1] + .0722 * linear[2];
          return 1.05 / (luminance + .05) >= 4.5;
        });
    }));
    await page.mouse.move(0, 0);
    await domain.press('Tab');
    assert(await analyze.evaluate(el => el.matches(':focus-visible') && getComputedStyle(el).outlineStyle !== 'none'));
    await domain.fill('invalid');
    await domain.press('Enter');
    await page.locator('#begin [aria-live]').filter({ hasText: 'Enter your website' }).waitFor();
    assert.equal(await domain.getAttribute('aria-invalid'), 'true');
    assert(await domain.evaluate(el => document.getElementById(el.getAttribute('aria-describedby'))?.textContent.includes('Enter your website')));
    await domain.fill('https://www.Example.com/pricing');
    assert.equal(await domain.getAttribute('aria-invalid'), 'false');
    await domain.press('Enter');
    await page.waitForURL(origin + '/start?domain=example.com');
    assert.deepEqual(submissions, ['example.com', 'example.com']);
    await page.close();
    console.log(name + ' passed');
  }
  const motion = await browser.newPage({ viewport: { width: 320, height: 800 }, reducedMotion: 'no-preference' });
  motion.on('pageerror', e => failures.push(e.message));
  const start = new Date('2026-01-01T00:00:00Z');
  await motion.clock.install({ time: start });
  await motion.clock.pauseAt(new Date(start.getTime() + 1000));
  await motion.goto(origin, { waitUntil: 'networkidle' });
  await motion.locator('[data-playing="true"]').waitFor();
  await motion.evaluate(() => document.fonts.ready);
  const word = motion.locator('#hero-t [data-word]');
  const terms = new Set();
  for (let i = 0; i < 12; i++) {
    // The fake clock advances the interval. The browser still runs the entrance animations in real time.
    await motion.locator('#hero-t').evaluate(el => Promise.all(el.getAnimations({ subtree: true }).map(a => a.finished)));
    const current = await word.textContent();
    terms.add(current);
    assert(await word.evaluate(el => {
      const line = getComputedStyle(el, '::after');
      const bounds = el.getBoundingClientRect();
      return parseFloat(line.width) >= el.offsetWidth && bounds.left >= 0 && bounds.right <= innerWidth;
    }), current);
    await motion.clock.fastForward(2600);
    await motion.locator('#hero-t [data-word="' + current + '"]').waitFor({ state: 'detached' });
  }
  assert.equal(terms.size, 12);
  for (const term of ['brand', 'product', 'tool', 'CRM', 'company']) assert(terms.has(term));
  assert.equal(await motion.locator('button[aria-label$="headline and radar"]').count(), 0);
  const assistant = motion.getByRole('button', { name: 'Claude', exact: true });
  await assistant.press('Space');
  await motion.locator('[data-playing="false"]').waitFor();
  const paused = await word.textContent();
  await motion.clock.fastForward(5600);
  assert.equal(await word.textContent(), paused);
  await assistant.press('Space');
  await motion.locator('[data-playing="true"]').waitFor();
  await motion.close();
  console.log('rotation and pause passed');

  const staticPage = await browser.newPage({ javaScriptEnabled: false });
  await staticPage.goto(origin);
  assert.equal(await staticPage.locator('#hero-t [data-word]').textContent(), 'brand');
  assert(await staticPage.locator('#begin form').isHidden());
  await staticPage.locator('#begin a[href="/#how"]').click();
  await staticPage.locator('#how nav a[href="#join"]').click();
  assert(await staticPage.locator('#tour-join').isVisible());
  console.log('no-JS fallback passed');
  assert.deepEqual(failures, []);
} finally {
  await browser.close();
}
