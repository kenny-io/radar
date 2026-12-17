// PC-4 QA, PC-AC11: the working tree (head, :3871) beside the same app at 66f54b74 (base, :3872), same database.
// The base copy is `git archive 66f54b74` in the scratch directory, started with server.mjs on port 3872.
// Usage (repo root, both servers running): QA_SCRATCH=<dir> node .factory/performance-clarity/qa/compare.mjs
import assert from 'node:assert/strict';
import { BASE, HEAD, check, close, consoleLog, db, f, pixelDiff, q, ready, scene, shots, sleep, writeResults } from './lib.mjs';

const AI = '/performance?tab=ai'; const mixed = f.ids.mixed;
const QUIET = 'nextjs-portal,.radar-support{display:none!important}';
/** The Search report's own root: beside the "next report" row on head, alone in the panel on base. */
const rootOf = base => (base === HEAD ? '#perf-panel > :first-child' : '.page > .enter > :first-child');
const gsc = (status, error = null, progress = 100) => db.query('UPDATE gsc_connections SET status=$2, error=$3, progress=$4 WHERE business_id=$1', [mixed, status, error, progress]);
// For the pixel comparison the two reports must start at the same place on the page: the heading and the control above
// them (text tabs on base, the switcher on head) are taken out of the layout on both sides. Evidence screenshots put them back.
// The entry animation is switched off on both sides as well: while its wrapper stays a layer of its own, Chromium
// anti-aliases a few edges differently between the two builds (boxes identical, 0.4–4% of pixels, not visible to the eye).
const LEVEL = '.page-head,.page>.tabs,.perf-switch{display:none!important}.enter{animation:none!important}';
async function open(base, o, level = false) { const s = await scene({ base, motion: 'reduce', ...o }); await s.p.addStyleTag({ content: QUIET }); if (level) s.level = await s.p.addStyleTag({ content: LEVEL }); return s; }
const unlevel = async s => { await s.level?.evaluate(e => e.remove()); await sleep(300); };
/** Read one side: the report's HTML, its box, and a picture of it. */
async function side(p, base, settle = 1800) {
  await sleep(settle); const el = p.locator(rootOf(base)); const html = await el.evaluate(e => e.outerHTML); const r = await el.boundingBox();
  // Every computed style of every element in the report, and each element's box relative to the report.
  const css = await el.evaluate(root => { const o = root.getBoundingClientRect(); return [root, ...root.querySelectorAll('*')].map(e => { const c = getComputedStyle(e); const t = [...c].sort().map(k => k + ':' + c.getPropertyValue(k)).join(';') + ';'; const b = e.getBoundingClientRect(); return t + `|${(b.x - o.x).toFixed(2)},${(b.y - o.y).toFixed(2)},${b.width.toFixed(2)},${b.height.toFixed(2)}`; }); });
  const sheet = await p.locator('aside.sheet').count() ? await p.locator('aside.sheet').evaluate(e => e.outerHTML) : null;
  return { html, css, box: { x: Math.round(r.x), w: Math.round(r.width), h: Math.round(r.height) }, png: await el.screenshot(), sheet, sheetPng: sheet ? await p.locator('aside.sheet').screenshot() : null };
}
async function same(tool, a, b, label, problems, out) {
  const d = await pixelDiff(tool, a.png, b.png); const cssDiff = a.css.length !== b.css.length ? -1 : a.css.filter((x, i) => x !== b.css[i]).length;
  const res = { htmlIdentical: a.html === b.html, elements: a.css.length, elementsWithDifferentStyleOrBox: cssDiff, box: [a.box, b.box], pixels: d };
  if (cssDiff !== 0) { problems.push(label + ': computed styles or boxes differ on ' + cssDiff + ' elements');
    const props = {}; a.css.forEach((x, i) => { if (x === b.css[i] || !b.css[i]) return; const A = x.split(';'), B = b.css[i].split(';'); A.forEach((kv, j) => { if (kv !== B[j]) { const k = kv.split(':')[0]; (props[k] ||= []).push(kv.slice(0, 90) + ' → ' + String(B[j]).slice(0, 90)); } }); });
    res.differingProperties = Object.fromEntries(Object.entries(props).map(([k, v]) => [k, { elements: v.length, examples: v.slice(0, 2) }])); }
  if (a.html !== b.html) { let i = 0; while (i < a.html.length && a.html[i] === b.html[i]) i++; res.firstDifference = { base: a.html.slice(Math.max(0, i - 60), i + 120), head: b.html.slice(Math.max(0, i - 60), i + 120) }; problems.push(label + ': markup differs'); }
  if (JSON.stringify(a.box) !== JSON.stringify(b.box)) problems.push(label + ': box differs ' + JSON.stringify([a.box, b.box]));
  if (!d.sameSize || d.differing > 0) problems.push(label + ': pixels differ ' + JSON.stringify(d));
  if (a.sheet || b.sheet) { res.sheetIdentical = a.sheet === b.sheet; if (a.sheet !== b.sheet) problems.push(label + ': sheet markup differs'); else { const sd = await pixelDiff(tool, a.sheetPng, b.sheetPng); res.sheetPixels = sd; if (!sd.sameSize || sd.differing > 0) problems.push(label + ': sheet pixels differ'); } }
  out[label] = res;
}

await db.query('DELETE FROM jobs'); await gsc('connected');
/** A blank page to count pixels in (each check closes its pages when it ends). */
const toolPage = async () => { const t = (await scene({ path: null, signedOut: true })).p; await t.goto('about:blank'); return t; };
try {
  await check('AC11 Search report, every reachable state: identical markup, size and pixels to 66f54b74 (switcher, sub-heading and next row aside)', async () => {
    const out = {}; const problems = []; const tool = await toolPage();
    const states = [
      ['not connected', 'waiting', async () => {}],
      ['connected with data', 'mixed', () => gsc('connected')],
      ['syncing', 'mixed', () => gsc('syncing', null, 40)],
      ['sync paused (temporary error)', 'mixed', () => gsc('error', 'Search Console HTTP 503 backendError: Service unavailable')],
      ['authorization lost (reconnect banner)', 'mixed', () => gsc('error', 'token refresh failed: invalid_grant')],
      ['connected, no data yet', 'none', async () => { await db.query("INSERT INTO gsc_connections(business_id,status,property,progress) VALUES($1,'connected','sc-domain:northfieldbikes.test',100) ON CONFLICT (business_id) DO UPDATE SET status='connected'", [f.ids.none]); }],
      ['skipped', 'waiting', async () => { await db.query("INSERT INTO gsc_connections(business_id,status,progress) VALUES($1,'skipped',0) ON CONFLICT (business_id) DO UPDATE SET status='skipped'", [f.ids.waiting]); }],
    ];
    try {
      for (const [label, biz, prep] of states) { await prep();
        // A tall window, so the whole report is on screen and nothing sticky crosses it while it is photographed.
        for (const [w, h, scheme] of [[1440, 2400, 'dark'], [1440, 2400, 'light'], [390, 2400, 'dark']]) {
          const a = await open(BASE, { biz, width: w, height: h, scheme }, true); const b = await open(HEAD, { biz, width: w, height: h, scheme }, true);
          const sa = await side(a.p, BASE), sb = await side(b.p, HEAD); await same(tool, sa, sb, `${label} · ${w} ${scheme}`, problems, out);
          if (label === 'connected with data' && scheme === 'dark') {
            // The same clicks on both sides: range, metric, table, the suggestion's sheet.
            const steps = [['7 days', p => p.getByRole('tab', { name: '7 days' }).click()], ['90 days', p => p.getByRole('tab', { name: '90 days' }).click()], ['Impressions', p => p.getByRole('button', { name: /^Impressions/ }).click()], ['CTR', p => p.getByRole('button', { name: /^CTR/ }).click()], ['Avg. position', p => p.getByRole('button', { name: /^Avg\. position/ }).click()],
              ['Queries', p => p.getByRole('tab', { name: 'Queries' }).click()], ['Pages', p => p.getByRole('tab', { name: 'Pages' }).click()], ['Review changes', p => p.getByRole('button', { name: 'Review changes' }).click()]];
            for (const [name, act] of steps) { await act(a.p); await act(b.p); await same(tool, await side(a.p, BASE, 1700), await side(b.p, HEAD, 1700), `${label} · ${w} ${scheme} · after “${name}”`, problems, out); }
            if (w === 1440) { await b.p.keyboard.press('Escape'); await unlevel(b); await b.p.screenshot({ path: shots + '/search-connected-pages-1440-dark.png', fullPage: true }); }
          }
          if (label === 'sync paused (temporary error)' && w === 1440 && scheme === 'dark') { await unlevel(b); await b.p.screenshot({ path: shots + '/search-sync-paused-1440-dark.png', fullPage: true }); }
          if (label === 'syncing' && w === 1440 && scheme === 'dark') { await unlevel(b); await b.p.screenshot({ path: shots + '/search-syncing-1440-dark.png', fullPage: true }); }
          await a.c.close(); await b.c.close();
        } }
    } finally { await gsc('connected'); await db.query('DELETE FROM gsc_connections WHERE business_id = ANY($1)', [[f.ids.none, f.ids.waiting]]); }
    out.problems = problems; if (problems.length) { const e = new Error(problems.length + ' differences: ' + problems.slice(0, 6).join(' | ')); e.detail = out; throw e; }
    return { compared: Object.keys(out).length - 1, allIdentical: true, states: Object.fromEntries(Object.entries(out).filter(([k]) => k !== 'problems').map(([k, v]) => [k, `markup ${v.htmlIdentical ? 'identical' : 'DIFFERS'}, ${v.elements} elements with ${v.elementsWithDifferentStyleOrBox} style/box differences, ${v.pixels.sameSize ? v.pixels.size.join('×') + ', ' + v.pixels.differing + ' px differ' : 'size differs'}${v.sheetIdentical != null ? ', sheet ' + (v.sheetIdentical ? 'identical' : 'DIFFERS') : ''}`])) };
  });

  await check('AC11 what does differ on the Search view: only the sub-heading, the switcher in place of the tabs, and the next row', async () => {
    const out = {};
    for (const [biz, label] of [['mixed', 'connected'], ['waiting', 'not connected']]) {
      const a = await open(BASE, { biz }); const b = await open(HEAD, { biz }); await sleep(1500);
      const read = (p, base) => p.evaluate(sel => { const page = document.querySelector('.page'); const root = document.querySelector(sel);
        return { head: document.querySelector('.page-head').innerText.replace(/\s+/g, ' ').trim(), between: [...page.children].map(c => c.className || c.tagName), reportTop: Math.round(root.getBoundingClientRect().top + scrollY), afterReport: [...root.parentElement.children].slice(1).map(c => c.className), pageHeight: document.documentElement.scrollHeight }; }, rootOf(base));
      out[label] = { base: await read(a.p, BASE), head: await read(b.p, HEAD) };
      assert.deepEqual(out[label].base.afterReport, []); assert.deepEqual(out[label].head.afterReport, ['perf-next']);
      await a.c.close(); await b.c.close();
    }
    return out;
  });

  await check('AC11 shared .tabs on Backlinks: identical markup, computed styles and pixels; other workspace pages pixel-identical', async () => {
    const out = {}; const problems = []; const tool = await toolPage();
    const styles = p => p.evaluate(() => { const props = ['display', 'gap', 'padding', 'margin', 'borderBottom', 'font', 'color', 'backgroundColor', 'borderRadius', 'height', 'width', 'letterSpacing', 'boxShadow']; const pick = e => { const c = getComputedStyle(e); return Object.fromEntries(props.map(k => [k, c[k]])); };
      const t = document.querySelector('.tabs'); return t ? { html: t.outerHTML, self: pick(t), buttons: [...t.children].map(pick) } : null; });
    // Backlinks shows its tabs once the business has joined the partner network: set that on the synthetic business.
    await db.query("UPDATE businesses SET backlinks=$2 WHERE id=$1", [mixed, { joined: true, prefs: { topics: [], max: 4, excludeCompetitors: true, outbound: true, qualify: true, autoApprove: false, minAuth: 30 } }]);
    try {
    for (const [w, h, scheme] of [[1440, 1000, 'dark'], [1440, 1000, 'light'], [390, 844, 'dark']]) {
      const a = await open(BASE, { path: '/backlinks', wait: false, width: w, height: h, scheme }); const b = await open(HEAD, { path: '/backlinks', wait: false, width: w, height: h, scheme });
      await a.p.locator('.tabs').waitFor({ timeout: 90000 }); await b.p.locator('.tabs').waitFor({ timeout: 90000 }); await sleep(1500);
      const id = `${w} ${scheme}`;
      for (const step of ['first tab', 'second tab', 'third tab', 'fourth tab']) {
        if (step !== 'first tab') { const n = ['first tab', 'second tab', 'third tab', 'fourth tab'].indexOf(step); if (await a.p.locator('.tabs > button').count() > n) { await a.p.locator('.tabs > button').nth(n).click(); await b.p.locator('.tabs > button').nth(n).click(); await sleep(700); } else continue; }
        const sa = await styles(a.p), sb = await styles(b.p); assert(sa && sb, 'tabs present');
        const d = await pixelDiff(tool, await a.p.locator('.tabs').screenshot(), await b.p.locator('.tabs').screenshot());
        const whole = await pixelDiff(tool, await a.p.screenshot({ fullPage: true }), await b.p.screenshot({ fullPage: true }));
        out[`${id} · ${step}`] = { tabs: sa.buttons.length, markupAndStylesIdentical: JSON.stringify(sa) === JSON.stringify(sb), tabsPixels: d.differing, pagePixels: whole.sameSize ? whole.differing : 'size differs' };
        if (JSON.stringify(sa) !== JSON.stringify(sb)) problems.push(`${id} ${step}: tabs markup or styles differ`); if (!d.sameSize || d.differing) problems.push(`${id} ${step}: tabs pixels differ`); if (!whole.sameSize || whole.differing) problems.push(`${id} ${step}: Backlinks page pixels differ ${JSON.stringify(whole)}`);
      }
      if (w === 1440 && scheme === 'dark') await b.p.screenshot({ path: shots + '/backlinks-tabs-1440-dark.png' });
      await a.c.close(); await b.c.close();
    }
    for (const path of ['/dashboard', '/social', '/calendar', '/profile', '/settings', '/brief']) {
      const a = await open(BASE, { path, wait: false }); const b = await open(HEAD, { path, wait: false });
      for (const s of [a, b]) { await s.p.locator('.page, .main').first().waitFor({ timeout: 120000 }); await s.p.waitForLoadState('networkidle').catch(() => {}); }
      await sleep(2500); const tabsOn = await b.p.locator('.tabs').count();
      const d = await pixelDiff(tool, await a.p.screenshot({ fullPage: true }), await b.p.screenshot({ fullPage: true }));
      out[path] = { tabsOnPage: tabsOn, pixels: d.sameSize ? d.differing : 'size differs ' + JSON.stringify([d.a, d.b]) }; if (!d.sameSize || d.differing) problems.push(`${path}: pixels differ ${JSON.stringify(d)}`);
      await a.c.close(); await b.c.close();
    }
    } finally { await db.query("UPDATE businesses SET backlinks='{}' WHERE id=$1", [mixed]); }
    out.problems = problems; assert.deepEqual(problems, []);
    return out;
  });

  await check('Baseline: requests and Viewer behaviour at 66f54b74 beside head (recorded)', async () => {
    const out = {};
    // A direct ?tab=ai load: base mounts Search first (its requests fire), head does not.
    for (const [name, base] of [['base', BASE], ['head', HEAD]]) { const s = await scene({ base, path: AI }); await sleep(2500); out[name + ' ?tab=ai requests'] = s.acts.filter(a => a !== 'app.seen'); await s.c.close();
      const t = await scene({ base, path: '/performance' }); await sleep(2500); out[name + ' /performance requests'] = t.acts.filter(a => a !== 'app.seen'); await t.c.close(); }
    assert(out['base ?tab=ai requests'].includes('gsc.search'), 'base mounted Search first'); assert(!out['head ?tab=ai requests'].includes('gsc.search'));
    // Viewer on the mixed business.
    const before = (await q('SELECT count(*)::int n FROM ai_prompts WHERE business_id=$1', [mixed]))[0].n;
    for (const [name, base] of [['base', BASE], ['head', HEAD]]) {
      const { p } = await scene({ base, role: 'Viewer', path: AI }); const o = out[name + ' viewer'] = {};
      const input = p.locator('.vis-add input'); const btn = p.locator('.vis-add button'); await input.waitFor();
      o.formShown = await input.isVisible(); o.buttonDisabledWhenEmpty = await btn.isDisabled(); await input.fill('A question typed by a Viewer'); o.buttonEnabledWithText = await btn.isEnabled();
      const [r] = await Promise.all([p.waitForResponse(x => x.url().endsWith('/act') && x.request().postDataJSON()?.action === 'visibility.addPrompt'), btn.click()]); await sleep(700);
      o.addStatus = r.status(); o.toast = await p.evaluate(() => [...document.querySelectorAll('.toast span')].map(t => t.textContent.trim())); o.inputKept = (await input.inputValue()).length > 0;
      await p.locator(base === HEAD ? '.aiq-result[data-result=waiting]' : '.ai-grid td[data-eng] button[aria-label$="not collected"]').first().click(); await p.locator('aside.sheet').waitFor();
      const [r2] = await Promise.all([p.waitForResponse(x => x.url().endsWith('/act') && x.request().postDataJSON()?.action === 'visibility.collect'), p.locator('aside.sheet').getByRole('button', { name: 'Collect now' }).click()]); await sleep(900);
      o.collectStatus = r2.status(); o.collectToast = await p.evaluate(() => [...document.querySelectorAll('.toast span')].map(t => t.textContent.trim()));
      if (base === BASE) await p.screenshot({ path: shots + '/base-66f54b74-ai-mixed-1440-dark.png', fullPage: true });
      await p.context().close();
    }
    assert.equal((await q('SELECT count(*)::int n FROM ai_prompts WHERE business_id=$1', [mixed]))[0].n, before);
    assert.deepEqual([out['head viewer'].addStatus, out['head viewer'].collectStatus, out['head viewer'].formShown], [out['base viewer'].addStatus, out['base viewer'].collectStatus, out['base viewer'].formShown], 'same permissions and the same form as base');
    // Console output of both on the same loads.
    out.console = { base: consoleLog.filter(m => m.base === BASE && !/status of 403/.test(m.text)).map(m => m.type + ': ' + m.text.slice(0, 160)), head: consoleLog.filter(m => m.base === HEAD && !/status of 403/.test(m.text)).map(m => m.type + ': ' + m.text.slice(0, 160)) };
    return out;
  });
} finally {
  await gsc('connected'); await db.query('DELETE FROM jobs');
  await writeResults('compare-results.json', { base: BASE + ' = git archive 66f54b74 (scratch copy, same node_modules, same database)' });
  await close();
}
