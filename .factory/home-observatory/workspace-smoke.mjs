// Run against the seeded local development server with web stubs enabled.
// This script only signs in via the clearly marked local demo and reads the workspace.
import assert from 'node:assert/strict';
import { chromium } from 'playwright';

const base = 'http://localhost:3980';
const browser = await chromium.launch();
try {
  const page = await browser.newPage({ viewport: {width: 1360, height: 910}, reducedMotion: 'reduce' });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.goto(base + '/signin');
  await page.getByRole('button', {name: 'Continue with Google (local demo)'}).click();
  await page.waitForURL(base + '/dashboard');
  const shell = page.locator('.app[data-workspace]');
  await shell.getByRole('button', {name: 'Search workspace'}).waitFor();
  const sidebar = shell.locator('aside.side');
  await page.getByRole('button', {name: 'Hide sidebar'}).click();
  assert.equal(await sidebar.isVisible(), false);
  await page.getByRole('button', {name: 'Show sidebar'}).click();
  assert(await sidebar.isVisible());
  await page.keyboard.press('Control+k');
  const search = page.getByRole('combobox', {name: 'Search pages and articles'});
  await search.fill('xyzzy-no-such-page');
  await page.getByText('No matching pages or articles.').waitFor();
  await search.fill('brief');
  await search.press('Enter');
  await page.waitForURL(base + '/brief');
  await search.waitFor({state:'hidden'});
  await page.getByRole('button', {name: 'Search workspace'}).click();
  await search.fill('profile');
  await search.press('Enter');
  await page.waitForURL(base + '/profile');
  await search.waitFor({state:'hidden'});
  await page.setViewportSize({width: 390, height: 844});
  const menu = page.getByRole('button', {name: 'Menu', exact:true});
  await menu.click();
  for (const toggle of await sidebar.locator('button[aria-haspopup="menu"]').all()) {
    await toggle.click();
    await page.keyboard.press('Escape');
    assert.equal(await toggle.getAttribute('aria-expanded'), 'false');
    assert(await sidebar.isVisible());
  }
  await page.keyboard.press('Escape');
  await sidebar.waitFor({state:'hidden'});
  await menu.click();
  await sidebar.getByRole('button', {name:'Dashboard',exact:true}).click();
  await page.waitForURL(base + '/dashboard');
  for (const width of [390, 901, 1360]) {
    await page.setViewportSize({width, height:844});
    for (const route of ['dashboard','brief','calendar','social','performance','backlinks','profile','settings']) {
      await page.goto(base + '/' + route);
      await page.locator('main h1').first().waitFor();
      await page.evaluate(() => document.fonts.ready);
      assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), route + ' at ' + width);
    }
    console.log(width, 'workspace pages passed');
  }
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
