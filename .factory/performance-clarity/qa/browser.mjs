// PC-4 QA: browser checks for PC-AC1 … PC-AC10 against the working tree (head, http://localhost:3871).
// Usage (repo root, server.mjs running): QA_SCRATCH=<dir> node .factory/performance-clarity/qa/browser.mjs
// QA_ONLY=<regex> runs a subset and merges into results.json. Synthetic data only; no worker runs, so nothing is collected.
import assert from 'node:assert/strict';
import { HEAD, aiReady, check, close, consoleLog, contrast, db, expected, f, layoutAudit, q, readReport, ready, scene, shots, sleep, writeResults } from './lib.mjs';
import { ENGINES, STRESS, businesses } from './data.mjs';

const M = f.questions.mixed; // [{ id, q, results: { engine: resultId } }]
const AI = '/performance?tab=ai';
const eq = (problems, what, got, want) => { if (JSON.stringify(got) !== JSON.stringify(want)) problems.push(`${what}: page says ${JSON.stringify(got)}, expected ${JSON.stringify(want)}`); };

/** Put the data back as seeded, so a rerun starts from the same place. */
async function reset() {
  await db.query('DELETE FROM jobs');
  await db.query("DELETE FROM ai_prompts WHERE business_id = ANY($1) OR created_at > now() - interval '5 days'", [[f.ids.auto, f.ids.empty]]);
  await db.query("UPDATE ai_results SET status='not-collected', pos=NULL, date=NULL, resp=NULL, collected_at=NULL, attempted_at=NULL, cites=$2 WHERE id=$1", [M[1].results.Claude, '[]']);
  await db.query("UPDATE ai_results SET status='not-collected', pos=NULL, date=NULL, resp=NULL, collected_at=NULL, attempted_at=NULL, cites=$2 WHERE id=$1", [M[1].results.Grok, '["https://stale.example/x"]']);
  await db.query("UPDATE gsc_connections SET status='connected', error=NULL, progress=100 WHERE business_id=$1", [f.ids.mixed]);
  await db.query("UPDATE users SET appearance='system'");
}
const counts = async key => (await q('SELECT (SELECT count(*)::int FROM ai_prompts WHERE business_id=$1) prompts, (SELECT count(*)::int FROM ai_results WHERE business_id=$1) results, (SELECT count(*)::int FROM jobs WHERE business_id=$1) jobs', [f.ids[key]]))[0];
const tabsState = p => p.evaluate(() => [...document.querySelectorAll('.perf-switch-tab')].map(b => { const t = s => b.querySelector(s)?.textContent.trim() ?? null; const cs = getComputedStyle(b);
  return { report: b.dataset.report, role: b.getAttribute('role'), selected: b.getAttribute('aria-selected'), tabindex: b.getAttribute('tabindex'), controls: b.getAttribute('aria-controls'), marks: b.querySelectorAll('.perf-switch-marks svg').length, title: t('.perf-switch-title'), desc: t('.perf-switch-desc'), state: t('.perf-switch-state'), stateKind: b.querySelector('.perf-switch-state')?.dataset.state, arrow: !!b.querySelector('.perf-switch-state svg'), dot: !!b.querySelector('.perf-switch-state .dot'), bg: cs.backgroundColor, shadow: cs.boxShadow !== 'none', border: cs.borderTopColor }; }));
const panel = p => p.evaluate(() => { const x = document.getElementById('perf-panel'); return x && { role: x.getAttribute('role'), labelledby: x.getAttribute('aria-labelledby'), name: document.getElementById(x.getAttribute('aria-labelledby'))?.getAttribute('aria-labelledby') }; });
const shown = p => p.evaluate(() => document.querySelector('.ai-report, .ai-intro') ? 'ai' : document.querySelector('.search-intro, .perf-metrics') ? 'search' : 'neither');
const focused = p => p.evaluate(() => { const e = document.activeElement; return e ? { tag: e.tagName, id: e.id, role: e.getAttribute('role'), cls: typeof e.className === 'string' ? e.className : '', text: (e.getAttribute('aria-label') || e.textContent || '').trim().slice(0, 40), inSwitch: !!e.closest('.perf-switch') } : null; });
const url = p => p.url().replace(HEAD, '');
const readSheet = p => p.evaluate(() => { const s = document.querySelector('aside.sheet'); if (!s) return null; const t = x => (x ? x.textContent.replace(/\s+/g, ' ').trim() : null);
  return { role: s.getAttribute('role'), eyebrow: t(s.querySelector('.eyebrow')), title: t(s.querySelector('h2')), result: t(s.querySelector('.ai-answer-result')), resultKind: s.querySelector('.ai-answer-result')?.dataset.result ?? null, glyph: s.querySelector('.ai-answer-result .ai-glyph')?.dataset.kind ?? null,
    labels: [...s.querySelectorAll('.label')].map(t), marks: [...s.querySelectorAll('mark')].map(t), cites: [...s.querySelectorAll('.ai-cite')].map(c => ({ text: t(c.querySelector('.mono')), own: c.dataset.own === 'true', tag: t(c.querySelector('.ai-own-tag')) })),
    body: t(s), buttons: [...s.querySelectorAll('button')].map(b => b.getAttribute('aria-label') || t(b)), links: [...s.querySelectorAll('a')].map(t) }; });
const resultBtn = (p, qid, engine) => p.locator(`.aiq[data-question="${qid}"] .aiq-result[data-engine="${engine}"]`);
const closeSheet = async p => { await p.keyboard.press('Escape'); await p.locator('aside.sheet').waitFor({ state: 'detached' }); };
const toasts = p => p.evaluate(() => [...document.querySelectorAll('.toast')].map(t => ({ text: t.querySelector('span')?.textContent.trim(), region: t.closest('.toast-reg')?.getAttribute('role') })));

await reset();
try {
  /* ───────── PC-AC1 ───────── */
  await check('AC1 switcher: one two-part control with mark, title, description; "Showing now" / "View …"; either half and its call to action switch', async () => {
    const { p, acts } = await scene();
    const list = p.getByRole('tablist', { name: 'Performance reports' }); await list.waitFor(); assert.equal(await list.getByRole('tab').count(), 2);
    assert.equal(await p.locator('.tabs').count(), 0, 'the old text tabs are gone from this page');
    assert.equal((await p.locator('.page-head p.sub').innerText()).trim(), 'See how people find paperpixel.test on Google and in AI answers.');
    let s = await tabsState(p);
    assert.deepEqual(s.map(x => [x.report, x.selected, x.title, x.desc, x.state, x.marks]), [['search', 'true', 'Search', 'Clicks, rankings and the pages to improve on Google.', 'Showing now', 1], ['ai', 'false', 'AI Visibility', 'Whether ChatGPT, Perplexity, Gemini, Claude and Grok recommend you.', 'View AI Visibility', 5]]);
    assert(s[0].dot && !s[0].arrow && s[1].arrow && !s[1].dot, 'signal dot on the selected half, arrow on the other');
    assert(s[0].bg !== s[1].bg && s[0].shadow && !s[1].shadow, 'the selected half is raised');
    assert.equal(await shown(p), 'search');
    await p.locator('.perf-switch').screenshot({ path: shots + '/switcher-search-selected-dark.png' });
    // Selected half: pressing it changes nothing and asks the server for nothing.
    const before = acts.length; await p.getByRole('tab', { name: 'Search', exact: true }).click(); await sleep(300); assert.equal(url(p), '/performance'); assert.equal(acts.length, before);
    // The other half, pressed away from its call to action.
    await p.getByRole('tab', { name: 'AI Visibility', exact: true }).click({ position: { x: 24, y: 20 } }); await aiReady(p);
    s = await tabsState(p); assert.deepEqual(s.map(x => [x.selected, x.state]), [['false', 'View Search'], ['true', 'Showing now']]); assert.equal(await shown(p), 'ai');
    await p.locator('.perf-switch').screenshot({ path: shots + '/switcher-ai-selected-dark.png' });
    // The call to action itself.
    await p.getByText('View Search', { exact: true }).first().click(); await p.locator('.perf-metrics').waitFor();
    s = await tabsState(p); assert.deepEqual(s.map(x => x.selected), ['true', 'false']);
    await p.locator('.perf-switch-state[data-state=go]').click(); await aiReady(p); assert.equal(await shown(p), 'ai');
    // Hover on the unselected half: the arrow moves.
    const arrow = () => p.locator('.perf-switch-tab[aria-selected=false] .perf-switch-state svg').evaluate(e => getComputedStyle(e).transform);
    const rest = await arrow(); await p.locator('.perf-switch-tab[aria-selected=false]').hover(); await sleep(400); const hov = await arrow();
    assert.notEqual(rest, hov, 'arrow moves on hover');
    return { states: s, arrow: { rest, hover: hov } };
  });

  /* ───────── PC-AC2 ───────── */
  await check('AC2 keyboard tablist: Tab reaches the selected tab only; Left/Right/Home/End move and select; focus ring; aria', async () => {
    const out = {};
    for (const start of ['/performance', AI]) {
      const { p } = await scene({ path: start });
      await p.evaluate(() => { document.activeElement?.blur(); window.scrollTo(0, 0); });
      const seq = []; let seenTab = false, after = null;
      for (let i = 0; i < 60; i++) { await p.keyboard.press('Tab'); const e = await focused(p); seq.push(e); if (e?.inSwitch) seenTab = true; else if (seenTab) { after = e; break; } }
      const tabsHit = seq.filter(e => e?.inSwitch); const want = start === AI ? 'perf-tab-ai' : 'perf-tab-search';
      assert.deepEqual(tabsHit.map(e => e.id), [want], 'Tab stops on the selected tab once, never on the other');
      assert(after && !after.inSwitch, 'the next Tab leaves the switcher');
      await p.keyboard.press('Shift+Tab'); assert.equal((await focused(p)).id, want, 'Shift+Tab comes back to the selected tab');
      out[start] = { stopsBeforeTab: seq.length - 2, tab: want, nextStop: `${after.tag.toLowerCase()}${after.role ? '[role=' + after.role + ']' : ''} “${after.text}”` };
      await p.context().close();
    }
    const { p, acts } = await scene();
    const tab = p.getByRole('tab', { name: 'Search', exact: true }); await tab.focus();
    const step = async (key, wantTab, wantUrl) => {
      await p.keyboard.press(key); await sleep(250); const s = await tabsState(p); const fo = await focused(p); const pn = await panel(p);
      assert.equal(fo.id, 'perf-tab-' + wantTab, key + ' moves focus'); assert.equal(url(p), wantUrl, key + ' updates the address');
      assert.deepEqual(s.map(x => [x.selected, x.tabindex]), wantTab === 'search' ? [['true', '0'], ['false', '-1']] : [['false', '-1'], ['true', '0']], key + ' selects, roving tabindex follows');
      assert.deepEqual(pn, { role: 'tabpanel', labelledby: 'perf-tab-' + wantTab, name: 'perf-tab-' + wantTab + '-l' }); assert.equal(await shown(p), wantTab);
      return key + ' → ' + wantTab;
    };
    out.keys = [await step('ArrowRight', 'ai', AI), await step('ArrowRight', 'search', '/performance'), await step('ArrowLeft', 'ai', AI), await step('Home', 'search', '/performance'), await step('End', 'ai', AI), await step('End', 'ai', AI), await step('ArrowLeft', 'search', '/performance'), await step('Home', 'search', '/performance')];
    // Keys with a modifier are left to the browser.
    await p.keyboard.press('Control+ArrowRight'); await sleep(150); assert.equal(url(p), '/performance');
    // Roles and names as assistive technology reads them.
    await p.getByRole('tab', { name: 'Search', exact: true, selected: true }).waitFor(); assert.equal(await p.getByRole('tab', { name: 'AI Visibility', exact: true, selected: false }).count(), 1);
    // The panel is labelled by the selected tab. Its computed name is the tab's whole text (an aria-labelledby chain is not followed twice), recorded as read.
    assert.equal(await p.getByRole('tabpanel').count(), 1); out.panelName = (await p.locator('#perf-panel').ariaSnapshot()).split('\n')[0]; assert.match(out.panelName, /^- tabpanel "Search/);
    out.nestedTablistsInPanel = await p.locator('#perf-panel [role=tablist]').count();
    const s = await tabsState(p); assert(s.every(x => x.role === 'tab' && x.controls === 'perf-panel'));
    out.described = await p.evaluate(() => [...document.querySelectorAll('.perf-switch-tab')].map(b => document.getElementById(b.getAttribute('aria-describedby'))?.textContent));
    out.aria = await p.locator('.perf-switch').ariaSnapshot();
    // Focus ring after keyboard focus.
    await p.keyboard.press('ArrowRight'); await aiReady(p);
    const ring = await p.evaluate(() => { const e = document.activeElement; const cs = getComputedStyle(e); return { id: e.id, focusVisible: e.matches(':focus-visible'), outline: `${cs.outlineWidth} ${cs.outlineStyle} ${cs.outlineColor}`, offset: cs.outlineOffset, width: parseFloat(cs.outlineWidth), style: cs.outlineStyle }; });
    assert(ring.focusVisible && ring.style !== 'none' && ring.width >= 2, 'visible focus outline');
    const box = await p.locator('.perf-switch').boundingBox(); const clip = { x: box.x - 14, y: box.y - 14, width: box.width + 28, height: box.height + 28 };
    await p.screenshot({ path: shots + '/switcher-keyboard-focus.png', clip });
    await p.emulateMedia({ colorScheme: 'light' }); await sleep(200); await p.screenshot({ path: shots + '/switcher-keyboard-focus-light.png', clip });
    out.ring = ring; out.requestsWhileArrowing = acts.filter(a => a !== 'app.seen');
    return out;
  });

  /* ───────── PC-AC3 ───────── */
  await check('AC3 /performance opens Search; ?tab=ai opens AI Visibility on first paint without mounting Search', async () => {
    const watch = async p => p.addInitScript(() => { window.__qa = { first: null, searchSelected: false, searchDom: false };
      const look = () => { const s = document.querySelector('[role=tab][aria-selected=true]'); if (s) { window.__qa.first ??= s.dataset.report; if (s.dataset.report === 'search') window.__qa.searchSelected = true; } if (document.querySelector('.search-intro, .perf-metrics, .perf-next[data-next=ai]')) window.__qa.searchDom = true; };
      new MutationObserver(look).observe(document, { subtree: true, childList: true, attributes: true }); });
    const a = await scene({ before: watch }); await sleep(1500);
    assert.equal(await shown(a.p), 'search'); assert.equal(url(a.p), '/performance'); assert(a.acts.includes('gsc.search')); assert(!a.acts.includes('visibility.list'));
    const out = { search: { acts: a.acts, seen: await a.p.evaluate(() => window.__qa) } };
    for (const biz of ['mixed', 'waiting']) {
      const b = await scene({ biz, path: AI, before: watch }); await sleep(2000);
      const seen = await b.p.evaluate(() => window.__qa);
      assert.equal(await shown(b.p), 'ai'); assert.equal(url(b.p), AI); assert.deepEqual(seen, { first: 'ai', searchSelected: false, searchDom: false }, 'Search was never selected or rendered');
      assert(!b.acts.includes('gsc.search') && !b.acts.includes('suggestions.list'), 'no Search request on a direct ?tab=ai load: ' + b.acts.join(',')); assert(b.acts.includes('visibility.list'));
      out['ai:' + biz] = { acts: b.acts, seen, documents: b.docs.length };
    }
    // Other values of the parameter fall back to Search.
    for (const path of ['/performance?tab=foo', '/performance?tab=AI', '/performance?tab=', '/performance?tab=search']) { const c = await scene({ path }); assert.equal(await shown(c.p), 'search', path); out[path] = 'search'; await c.c.close(); }
    const d = await scene({ path: '/performance?tab=ai&utm_source=digest' }); assert.equal(await shown(d.p), 'ai'); await d.p.getByRole('tab', { name: 'Search', exact: true }).click(); await d.p.locator('.perf-metrics').waitFor();
    out['extra parameter after switching away'] = url(d.p);
    return out;
  });

  await check('AC3 switching updates the address with no reload and no scroll jump; reload keeps the report', async () => {
    const { p, docs, rsc } = await scene({ height: 700 });
    await p.evaluate(() => { window.__marker = 'kept'; }); const d0 = docs.length; const r0 = rsc.length;
    await p.evaluate(() => window.scrollTo(0, 150)); await sleep(100); assert.equal(await p.evaluate(() => scrollY), 150);
    const hops = [];
    for (const [name, want, wantUrl] of [['AI Visibility', 'ai', AI], ['Search', 'search', '/performance'], ['AI Visibility', 'ai', AI]]) {
      await p.getByRole('tab', { name, exact: true }).click(); const y0 = await p.evaluate(() => scrollY);
      await (want === 'ai' ? aiReady(p) : p.locator('.perf-metrics').waitFor()); await sleep(700);
      const y = await p.evaluate(() => scrollY); assert.equal(url(p), wantUrl); assert.equal(await shown(p), want);
      assert.equal(y0, 150, 'no jump at the click'); assert.equal(y, 150, 'no jump after the report rendered');
      hops.push({ to: want, url: wantUrl, scrollY: y });
    }
    assert.equal(await p.evaluate(() => window.__marker), 'kept', 'same document: no reload'); assert.equal(docs.length, d0, 'no document request');
    const out = { hops, documentRequests: docs.length - d0, rscRequestsWhileSwitching: rsc.slice(r0), historyLength: await p.evaluate(() => history.length) };
    await p.reload({ waitUntil: 'domcontentloaded' }); await ready(p); assert.equal(url(p), AI); assert.equal(await shown(p), 'ai'); assert.equal((await tabsState(p))[1].selected, 'true');
    await p.getByRole('tab', { name: 'Search', exact: true }).click(); await p.locator('.perf-metrics').waitFor();
    await p.reload({ waitUntil: 'domcontentloaded' }); await ready(p); assert.equal(url(p), '/performance'); assert.equal(await shown(p), 'search');
    out.reload = 'kept both ways'; return out;
  });

  await check('AC3 Back after switching leaves the page (switching replaces the history entry)', async () => {
    const { p } = await scene({ path: '/dashboard', wait: false });
    const side = name => p.getByRole('button', { name, exact: true }).first();
    await side('Performance').waitFor({ timeout: 90000 }); await side('Performance').click(); await ready(p); assert.equal(url(p), '/performance');
    const len = await p.evaluate(() => history.length);
    await p.getByRole('tab', { name: 'AI Visibility', exact: true }).click(); await aiReady(p);
    await p.getByRole('tab', { name: 'Search', exact: true }).click(); await p.locator('.perf-metrics').waitFor();
    await p.getByRole('tab', { name: 'AI Visibility', exact: true }).click(); await aiReady(p);
    assert.equal(await p.evaluate(() => history.length), len, 'switching adds no history entries');
    await p.goBack(); await p.waitForURL('**/dashboard'); const back = url(p);
    await p.goForward(); await p.waitForURL('**/performance**'); await ready(p); const fwd = url(p); const fwdShown = await shown(p);
    assert.equal(back, '/dashboard'); assert.equal(fwd, AI); assert.equal(fwdShown, 'ai');
    // Leaving for another page and coming Back returns to the report that was in view.
    await side('Backlinks').click(); await p.waitForURL('**/backlinks'); await p.goBack(); await p.waitForURL('**/performance**'); await ready(p);
    return { back, forward: fwd + ' shows ' + fwdShown, backFromBacklinks: url(p) + ' shows ' + await shown(p) };
  });

  await check('AC3 sidebar "Performance" from ?tab=ai: recorded behaviour', async () => {
    const { p, docs, rsc, acts } = await scene({ path: AI, height: 700 }); await sleep(800);
    await p.evaluate(() => window.scrollTo(0, 400)); const d0 = docs.length, r0 = rsc.length, a0 = acts.length;
    await p.getByRole('button', { name: 'Performance', exact: true }).first().click();
    await p.locator('.perf-metrics').waitFor(); await sleep(600);
    const out = { url: url(p), shown: await shown(p), selected: (await tabsState(p)).map(x => x.selected), scrollY: await p.evaluate(() => scrollY), documentRequests: docs.length - d0, rscRequests: rsc.slice(r0), actions: acts.slice(a0) };
    assert.equal(out.url, '/performance'); assert.equal(out.shown, 'search'); assert.deepEqual(out.selected, ['true', 'false']);
    // And again while already on /performance (Search): nothing changes.
    await p.getByRole('button', { name: 'Performance', exact: true }).first().click(); await sleep(500); assert.equal(url(p), '/performance'); assert.equal(await shown(p), 'search');
    return out;
  });

  await check('AC3 the emails’ entry path /api/b/current?id=…&next=/performance?tab=ai lands on AI Visibility for that business', async () => {
    const entry = '/api/b/current?id=' + f.ids.mixed + '&next=' + encodeURIComponent(AI);
    const { p, acts } = await scene({ biz: 'waiting', path: entry }); await aiReady(p); await sleep(800);
    assert.equal(url(p), AI); assert.equal(await shown(p), 'ai');
    assert.equal((await p.locator('.ai-verdict-h').innerText()).trim(), 'AI assistants mention Paper & Pixel in 7 of 17 answers.', 'the business in the link, not the one that was open');
    assert(!acts.includes('gsc.search'));
    const cookie = (await p.context().cookies()).find(c => c.name === 'radar_biz')?.value; assert.equal(cookie, f.ids.mixed);
    // Signed out: sign-in first, and the way back is kept.
    const so = await scene({ signedOut: true, path: entry, wait: false }); await so.p.waitForURL('**/signin**'); const signin = decodeURIComponent(decodeURIComponent(so.p.url().replace(HEAD, '')));
    assert(signin.includes('/performance?tab=ai'), signin);
    // Not a member of that business: no report.
    const out = await scene({ role: 'Outsider', biz: null, path: null }); const r = await out.c.request.get(HEAD + entry, { maxRedirects: 0 });
    assert([403, 404].includes(r.status()), 'outsider gets ' + r.status());
    return { landed: url(p), acts, signedOut: signin.slice(0, 120), outsiderStatus: r.status() };
  });

  await check('AC3/constraint visibility.list is not requested on Search or by the switcher; nothing is created or queued', async () => {
    const out = {};
    for (const biz of ['auto', 'mixed', 'waiting']) {
      const before = await counts(biz); const { p, acts } = await scene({ biz }); await sleep(2500);
      await p.getByRole('tab', { name: 'AI Visibility', exact: true }).hover(); await sleep(400);
      await p.getByRole('tab', { name: 'Search', exact: true }).focus(); await p.keyboard.press('Tab'); await p.keyboard.press('Shift+Tab'); await sleep(400);
      assert(!acts.includes('visibility.list') && !acts.some(a => String(a).startsWith('visibility.')), biz + ': ' + acts.join(','));
      const after = await counts(biz); assert.deepEqual(after, before, biz + ': nothing created or queued');
      out[biz] = { acts, counts: after }; await p.context().close();
    }
    return out;
  });

  /* ───────── PC-AC4 ───────── */
  await check('AC4 each report ends with a "next report" row that switches and returns to the top', async () => {
    const out = {};
    const { p } = await scene({ height: 800 });
    const row = p.locator('.perf-next'); assert.equal(await row.count(), 1);
    assert.equal((await row.locator('.perf-next-text').innerText()).trim(), 'Next: see whether AI assistants recommend Paper & Pixel.'); assert.equal((await row.locator('.perf-next-go').innerText()).trim(), 'View AI Visibility');
    assert.equal(await row.evaluate(e => e.tagName + ':' + e.type), 'BUTTON:button');
    assert(await row.evaluate(e => !e.nextElementSibling && e.parentElement.id === 'perf-panel'), 'last thing in the report');
    await row.scrollIntoViewIfNeeded(); const y1 = await p.evaluate(() => scrollY); assert(y1 > 300, 'scrolled down first: ' + y1);
    await row.click(); await aiReady(p); await p.waitForFunction(() => scrollY === 0, null, { timeout: 5000 });
    assert.equal(url(p), AI); assert.equal(await shown(p), 'ai'); const f1 = await focused(p); assert.equal(f1.id, 'perf-tab-ai', 'focus moves to the tab now selected');
    out.fromSearch = { scrolledFrom: y1, scrollY: 0, focus: f1.id };
    const row2 = p.locator('.perf-next');
    assert.equal((await row2.locator('.perf-next-text').innerText()).trim(), 'Next: see how people find paperpixel.test on Google.'); assert.equal((await row2.locator('.perf-next-go').innerText()).trim(), 'View Search');
    await row2.scrollIntoViewIfNeeded(); const y2 = await p.evaluate(() => scrollY); assert(y2 > 800, 'scrolled down first: ' + y2);
    // By keyboard this time.
    await row2.focus(); await p.keyboard.press('Enter'); await p.locator('.perf-metrics').waitFor(); await p.waitForFunction(() => scrollY === 0, null, { timeout: 5000 });
    assert.equal(url(p), '/performance'); assert.equal(await shown(p), 'search'); const f2 = await focused(p); assert.equal(f2.id, 'perf-tab-search');
    out.fromAi = { scrolledFrom: y2, scrollY: 0, focus: f2.id, by: 'Enter' };
    // The row is there in the other states of each report too.
    for (const [biz, path, text] of [['waiting', '/performance', 'Next: see whether AI assistants recommend Lantern Tea Co.'], ['empty', AI, 'Next: see how people find quietharbor.test on Google.'], ['waiting', AI, 'Next: see how people find lanterntea.test on Google.']]) {
      const s = await scene({ biz, path }); assert.equal((await s.p.locator('.perf-next-text').innerText()).trim(), text); await s.c.close(); }
    out.otherStates = 'present on Search (not connected), first-question state and nothing-collected state';
    return out;
  });

  /* ───────── PC-AC5 / AC6 / AC7: the numbers ───────── */
  const HAND = {
    waiting: { headline: 'Radar is collecting answers about Lantern Tea Co.', facts: { mentioned: '—', linked: '—', uncollected: '15' }, checked: 'Awaiting first answers', tip: false, by: Array(5).fill('No answers yet'), pct: [0, 0, 0, 0, 0], verdicts: Array(3).fill('Waiting for answers'), words: Array(3).fill(Array(5).fill('No answer yet')), sources: null },
    none: { headline: 'AI assistants aren’t mentioning Northfield Bikes yet.', facts: { mentioned: '0 of 20', linked: '0 of 20', uncollected: null }, checked: 'Last checked Dec 14', tip: true, by: Array(5).fill('0 of 4'), pct: [0, 0, 0, 0, 0], verdicts: Array(4).fill('Mentioned by 0 of 5 assistants'), words: Array(4).fill(Array(5).fill('Not mentioned')),
      sources: [['northfieldbikes.test', 'Not linked yet'], ['bikeradar.example', '3 answers'], ['rei.example', '2 answers'], ['cyclingweekly.example', '1 answer'], ['reddit.example', '1 answer']] },
    mixed: { headline: 'AI assistants mention Paper & Pixel in 7 of 17 answers.', facts: { mentioned: '7 of 17', linked: '4 of 17', uncollected: '8' }, checked: 'Last checked Dec 15', tip: true, by: ['2 of 4', '1 of 4', '2 of 4', '1 of 3', '1 of 2'], pct: [50, 25, 50, 33, 50],
      verdicts: ['Mentioned by 5 of 5 assistants', 'Mentioned by 1 of 3 assistants', 'Mentioned by 1 of 4 assistants', 'Waiting for answers', 'Mentioned by 0 of 5 assistants'],
      words: [['Mentioned 1st', 'Mentioned 2nd', 'Mentioned 3rd', 'Mentioned 11th', 'Mentioned 22nd'], ['Mentioned', 'Not mentioned', 'Not mentioned', 'No answer yet', 'No answer yet'], ['Not mentioned', 'Not mentioned', 'Mentioned 2nd', 'Not mentioned', 'No answer yet'], Array(5).fill('No answer yet'), Array(5).fill('Not mentioned')],
      sources: [['paperpixel.test', '4 answers'], ['g2.example', '5 answers'], ['capterra.example', '4 answers'], ['reddit.example', '3 answers'], ['alpha.example', '2 answers'], ['beta.example', '2 answers']] },
    nolinks: { headline: 'AI assistants mention Solo Kiln Pottery in 1 of 5 answers.', facts: { mentioned: '1 of 5', linked: '0 of 5', uncollected: null }, checked: 'Last checked Dec 14', tip: true, by: ['1 of 1', '0 of 1', '0 of 1', '0 of 1', '0 of 1'], pct: [100, 0, 0, 0, 0], verdicts: ['Mentioned by 1 of 5 assistants'], words: [['Mentioned 1st', 'Not mentioned', 'Not mentioned', 'Not mentioned', 'Not mentioned']], sources: null },
  };
  for (const key of ['waiting', 'none', 'mixed', 'nolinks', 'stress']) await check(`AC5/6/7 numbers match the data: ${key} (page vs SQL${HAND[key] ? ' vs hand count' : ''})`, async () => {
    const want = await expected(key); const { p } = await scene({ biz: key, path: AI }); const got = await readReport(p); const problems = [];
    eq(problems, 'headline', got.headline, want.headline); eq(problems, 'what Radar does', got.how, want.how);
    eq(problems, 'fact labels', got.factLabels, ['Answers that mention you', 'Answers that link to your site', ...(want.facts.uncollected ? ['Answers not collected yet'] : [])]);
    eq(problems, 'facts', got.facts, want.facts); eq(problems, 'last checked', got.checked, want.checked);
    eq(problems, 'tip shown', !!got.tip, want.tip); if (got.tip) eq(problems, 'tip', got.tip, 'Assistants tend to cite pages that answer the question directly.Open content calendar');
    eq(problems, 'by assistant', got.by.map(b => [b.engine, b.text, b.pct, b.icon]), want.by.map(b => [b.engine, b.text, b.pct, true]));
    eq(problems, 'heading', got.heading, 'Questions Radar asks'); eq(problems, 'count', got.count, want.count);
    eq(problems, 'key', got.key, { items: ['Mentioned you', 'Didn’t mention you', 'No answer yet'], hint: 'Select a result to read the full answer.' });
    eq(problems, 'questions', got.questions.map(x => [x.q, x.verdict, x.tone]), want.questions.map(x => [x.q, x.verdict, x.mentioned ? 'yes' : 'no']));
    for (const [i, wq] of want.questions.entries()) { const gq = got.questions[i]; if (!gq) continue;
      eq(problems, `Q${i + 1} assistants`, Object.keys(gq.results), ENGINES.filter(e => wq.results[e]));
      for (const e of Object.keys(wq.results)) { const g = gq.results[e]; if (!g) continue; eq(problems, `Q${i + 1} ${e}`, [g.words, g.label, g.name, g.icon, g.glyph], [wq.results[e].words, wq.results[e].label, e, true, true]); } }
    if (want.sources) { eq(problems, 'sources heading', [got.sources?.heading, got.sources?.sub], ['Where the answers come from', 'Sites the assistants linked to in these answers.']);
      eq(problems, 'sources', got.sources?.rows.map(r => [r.own, r.tag, r.host, r.n]), [[true, 'Your site', want.domain, want.sources.own], ...want.sources.others.map(o => [false, null, o.host, o.n])]);
    } else eq(problems, 'sources', got.sources, null);
    const h = HAND[key]; if (h) { // the same page against figures counted by hand from data.mjs
      eq(problems, 'hand: headline', got.headline, h.headline); eq(problems, 'hand: facts', got.facts, h.facts); eq(problems, 'hand: checked', got.checked, h.checked); eq(problems, 'hand: tip', !!got.tip, h.tip);
      eq(problems, 'hand: by assistant', got.by.map(b => b.text), h.by); eq(problems, 'hand: meters', got.by.map(b => b.pct), h.pct); eq(problems, 'hand: verdicts', got.questions.map(x => x.verdict), h.verdicts);
      eq(problems, 'hand: results', got.questions.map(x => ENGINES.map(e => x.results[e]?.words)), h.words); eq(problems, 'hand: sources', got.sources ? got.sources.rows.map(r => [r.host, r.n]) : null, h.sources); }
    // PC-AC6: no bare 0 or #n anywhere in the report; the key is above the results.
    const bare = await p.evaluate(() => { const bad = []; const w = document.createTreeWalker(document.querySelector('.ai-report'), NodeFilter.SHOW_TEXT); let n; while ((n = w.nextNode())) if (/^\s*(0|#\d+)\s*$/.test(n.textContent)) bad.push(n.parentElement.className + ':' + n.textContent); return bad; });
    eq(problems, 'bare 0 / #n', bare, []);
    const order = await p.evaluate(() => { const k = document.querySelector('.ai-key').getBoundingClientRect(), h = document.querySelector('#ai-questions-h').getBoundingClientRect(), r = document.querySelector('.aiq').getBoundingClientRect(); return { headingThenKey: h.bottom <= k.top + 1, keyThenResults: k.bottom <= r.top + 1, gap: Math.round(r.top - k.bottom) }; });
    eq(problems, 'key under the heading and above the results', [order.headingThenKey, order.keyThenResults], [true, true]);
    assert.deepEqual(problems, []);
    return { totals: want.totals, headline: got.headline, facts: got.facts, by: got.by.map(b => `${b.engine} ${b.text} (${b.pct}%)`), verdicts: got.questions.map(x => x.verdict), sources: got.sources?.rows.map(r => `${r.host}: ${r.n} (${r.pct}%)`) ?? 'absent', otherSitesInData: want.sources?.all.map(o => `${o.host} ${o.answers}`) };
  });

  await check('AC6 every result opens the answer sheet for its assistant and question (mixed 25, stress 14)', async () => {
    const out = {};
    for (const key of ['mixed', 'stress']) {
      const want = await expected(key); const { p } = await scene({ biz: key, path: AI }); let n = 0;
      for (const wq of want.questions) for (const e of Object.keys(wq.results)) {
        const btn = p.locator(`.aiq[data-question="${wq.id}"]`).getByRole('button', { name: wq.results[e].label, exact: true }); assert.equal(await btn.count(), 1, wq.results[e].label);
        await btn.click(); await p.locator('aside.sheet').waitFor(); const s = await readSheet(p);
        assert.equal(s.title, wq.q.replace(/\s+/g, ' ')); assert(s.eyebrow.startsWith(e + ' · '), s.eyebrow + ' for ' + e);
        if (wq.results[e].words === 'No answer yet') { assert.equal(s.eyebrow, e + ' · no answer yet'); assert(s.buttons.includes('Collect now')); } else assert.match(s.eyebrow, new RegExp('^' + e + ' · checked Dec 1[45]$'));
        await closeSheet(p); n++;
      }
      out[key] = n + ' results opened';
    }
    return out;
  });

  await check('Keyboard: a result opens its sheet with Enter and Space; where focus goes (recorded)', async () => {
    const { p } = await scene({ path: AI }); const out = {};
    const b = resultBtn(p, M[0].id, 'Perplexity'); await b.focus(); await p.keyboard.press('Enter'); await p.locator('aside.sheet').waitFor(); await sleep(300);
    out.afterEnter = await p.evaluate(() => { const s = document.querySelector('aside.sheet'); const a = document.activeElement; return { focusInSheet: s.contains(a), focusOn: a.getAttribute('aria-label') || a.tagName, dialogLabel: s.getAttribute('aria-label'), ariaModal: s.getAttribute('aria-modal'), sheetIsLastInBody: s === document.body.lastElementChild || s.nextElementSibling === null }; });
    let tabs = 0; while (tabs < 80 && !(await p.evaluate(() => document.querySelector('aside.sheet').contains(document.activeElement)))) { await p.keyboard.press('Tab'); tabs++; }
    out.tabPressesToReachSheet = tabs; await p.keyboard.press('Escape'); await p.locator('aside.sheet').waitFor({ state: 'detached' });
    out.afterEscape = await p.evaluate(() => document.activeElement.getAttribute('aria-label') || document.activeElement.tagName);
    await b.focus(); await p.keyboard.press('Space'); await p.locator('aside.sheet').waitFor(); out.space = 'opens'; await closeSheet(p);
    const ring = await b.evaluate(e => { e.focus(); const c = getComputedStyle(e); return c.outlineStyle + ' ' + c.outlineWidth; }); await p.keyboard.press('Tab'); await p.keyboard.press('Shift+Tab');
    out.resultFocusRing = await b.evaluate(e => { const c = getComputedStyle(e); return { focusVisible: e.matches(':focus-visible'), outline: `${c.outlineWidth} ${c.outlineStyle}` }; });
    assert(out.resultFocusRing.focusVisible && !/none/.test(out.resultFocusRing.outline)); void ring;
    const next = p.locator('.perf-next'); await next.focus(); await p.keyboard.press('Shift+Tab'); await p.keyboard.press('Tab'); out.nextRowFocusRing = await next.evaluate(e => { const c = getComputedStyle(e); return { focusVisible: e.matches(':focus-visible'), outline: `${c.outlineWidth} ${c.outlineStyle}` }; });
    assert(out.nextRowFocusRing.focusVisible && !/none/.test(out.nextRowFocusRing.outline));
    out.headings = await p.evaluate(() => [...document.querySelectorAll('.page h1, .page h2, .page h3')].map(h => h.tagName + ' ' + h.textContent.trim().slice(0, 50)));
    return out;
  });

  /* ───────── PC-AC8: the answer sheet ───────── */
  await check('AC8 answer sheet copy: mentioned (with and without position), missed (calendar link), uncollected', async () => {
    const { p } = await scene({ path: AI }); const out = {};
    const open = async (qi, e) => { await resultBtn(p, M[qi].id, e).click(); await p.locator('aside.sheet').waitFor(); await sleep(750); return readSheet(p); };
    let s = await open(0, 'Perplexity'); out.mentionedWithPosition = s;
    assert.equal(s.eyebrow, 'Perplexity · checked Dec 14'); assert.equal(s.title, M[0].q); assert.equal(s.result, 'Perplexity mentioned Paper & Pixel, 2nd among the products it named.'); assert.equal(s.resultKind, 'mentioned'); assert.equal(s.glyph, 'mentioned');
    assert.deepEqual(s.labels, ['What Perplexity answered', 'Sources Perplexity linked to']); assert.deepEqual(s.marks, ['Paper & Pixel', 'paperpixel.test'], 'the business is highlighted in the answer');
    assert.deepEqual(s.cites, [{ text: 'paperpixel.test/blog/studio-tools', own: true, tag: 'Your site' }, { text: 'paperpixel.test', own: true, tag: 'Your site' }, { text: 'paperpixel.test/pricing', own: true, tag: 'Your site' }, { text: 'g2.example/x', own: false, tag: null }]);
    assert.deepEqual(s.links, [], 'no calendar link on a mention');
    await p.screenshot({ path: shots + '/sheet-mentioned.png' }); await closeSheet(p);
    s = await open(0, 'Gemini'); assert.deepEqual(s.cites, [{ text: 'docs.paperpixel.test/start', own: true, tag: 'Your site' }, { text: 'reddit.example/r/design', own: false, tag: null }], 'a subdomain is the business'); await closeSheet(p);
    s = await open(0, 'Claude'); assert.equal(s.result, 'Claude mentioned Paper & Pixel, 11th among the products it named.'); assert(s.body.includes('No sources linked in this answer.')); await closeSheet(p);
    s = await open(0, 'Grok'); assert.equal(s.result, 'Grok mentioned Paper & Pixel, 22nd among the products it named.'); await closeSheet(p);
    s = await open(1, 'ChatGPT'); out.mentionedNoPosition = s;
    assert.equal(s.result, 'ChatGPT mentioned Paper & Pixel in this answer.'); assert.deepEqual(s.cites, [{ text: 'notpaperpixel.test/a', own: false, tag: null }, { text: 'capterra.example/handoff', own: false, tag: null }], 'a lookalike domain is not the business');
    await p.screenshot({ path: shots + '/sheet-mentioned-no-position.png' }); await closeSheet(p);
    s = await open(2, 'Perplexity'); assert.equal(s.cites[2].text, 'paperpixel.test.evil.example/x'); assert.equal(s.cites[2].own, false); await closeSheet(p);
    s = await open(1, 'Perplexity'); out.missed = s;
    assert.equal(s.eyebrow, 'Perplexity · checked Dec 14'); assert.equal(s.result, 'Perplexity didn’t mention Paper & Pixel in this answer.'); assert.equal(s.resultKind, 'missed'); assert.equal(s.glyph, 'missed'); assert.deepEqual(s.marks, []);
    assert(s.body.includes('Articles that answer this question directly tend to be cited. Add a topic to your calendar')); assert.deepEqual(s.links, ['Add a topic to your calendar']); assert.equal(s.cites.length, 4); assert(s.cites.every(c => !c.own));
    await p.screenshot({ path: shots + '/sheet-missed.png' });
    s = await (async () => { await closeSheet(p); return open(1, 'Claude'); })(); out.uncollected = s;
    assert.equal(s.eyebrow, 'Claude · no answer yet'); assert.equal(s.title, M[1].q);
    assert(s.body.includes('Radar hasn’t collected Claude’s answer to this question yet, so there is nothing to check. That is different from not being mentioned.'), s.body); assert(s.buttons.includes('Collect now')); assert.equal(s.result, null);
    await p.screenshot({ path: shots + '/sheet-uncollected.png' });
    // Closing: the X button, the backdrop, Escape.
    await p.locator('aside.sheet').getByRole('button', { name: 'Close' }).click(); await p.locator('aside.sheet').waitFor({ state: 'detached' });
    await open(1, 'Gemini'); await p.locator('.sheet-wrap').click({ position: { x: 20, y: 300 } }); await p.locator('aside.sheet').waitFor({ state: 'detached' });
    // The calendar link on a miss works.
    await open(1, 'Perplexity'); await p.locator('aside.sheet').getByText('Add a topic to your calendar').click(); await p.waitForURL('**/calendar**'); out.calendarLink = url(p);
    // And the verdict panel's button.
    const b = await scene({ path: AI }); await b.p.getByRole('button', { name: 'Open content calendar' }).click(); await b.p.waitForURL('**/calendar**'); out.verdictButton = url(b.p);
    // Sheet on a phone.
    const m = await scene({ path: AI, width: 390, height: 844 }); await resultBtn(m.p, M[0].id, 'Perplexity').click(); await m.p.locator('aside.sheet').waitFor(); await sleep(400);
    out.phoneSheet = await m.p.evaluate(() => { const r = document.querySelector('aside.sheet').getBoundingClientRect(); return { left: Math.round(r.left), right: Math.round(r.right), vw: innerWidth, overflowX: document.documentElement.scrollWidth - innerWidth, inner: [...document.querySelectorAll('aside.sheet *')].filter(e => e.getBoundingClientRect().right > innerWidth + 0.5).length }; });
    assert(out.phoneSheet.left >= 0 && out.phoneSheet.right <= 390 && out.phoneSheet.inner === 0, JSON.stringify(out.phoneSheet));
    await m.p.screenshot({ path: shots + '/sheet-mentioned-390-dark.png' });
    return out;
  });

  await check('AC8 "Collect now": queues one job, shows "Checking…", nothing errors; completion toasts (job finished by hand in the database)', async () => {
    const out = {}; const bid = f.ids.mixed; const claude = M[1].results.Claude, grok = M[1].results.Grok;
    try {
      const { p, acts } = await scene({ path: AI }); const errs0 = consoleLog.length;
      const collect = async (engine, rid) => {
        await resultBtn(p, M[1].id, engine).click(); await p.locator('aside.sheet').waitFor();
        const [resp] = await Promise.all([p.waitForResponse(r => r.url().endsWith('/act') && r.request().postDataJSON()?.action === 'visibility.collect'), p.locator('aside.sheet').getByRole('button', { name: 'Collect now' }).click()]);
        const body = await resp.json(); assert.equal(resp.status(), 200); const jobId = body.data.jobId; assert(jobId);
        await p.locator(`.aiq-result[data-engine="${engine}"][data-result="checking"]`).first().waitFor();
        const b = resultBtn(p, M[1].id, engine); const state = { words: (await b.locator('.aiq-words').innerText()).trim(), label: await b.getAttribute('aria-label'), pulse: await b.locator('.dot.pulse').count(), sheetButton: await p.locator('aside.sheet .btn-primary').evaluate(x => ({ disabled: x.disabled, spinner: !!x.querySelector('.spin'), text: x.textContent.trim() })) };
        assert.deepEqual([state.words, state.label, state.pulse], ['Checking…', engine + ': checking now', 1]); assert(state.sheetButton.disabled && state.sheetButton.spinner, 'the sheet button shows it is working and cannot be pressed twice');
        const jobs = await q("SELECT id, kind, status, ref, attempts FROM jobs WHERE business_id=$1 AND kind='visibility.collect' AND ref=$2", [bid, rid]);
        assert.deepEqual(jobs.map(j => [j.id, j.status, j.attempts]), [[jobId, 'queued', 0]], 'one queued job, not run');
        return { jobId, state };
      };
      const a = await collect('Claude', claude); out.pending = a.state;
      await p.screenshot({ path: shots + '/sheet-uncollected-checking.png' });
      await sleep(4000);
      assert.equal((await resultBtn(p, M[1].id, 'Claude').locator('.aiq-words').innerText()).trim(), 'Checking…', 'stays pending with no worker'); assert.deepEqual(await toasts(p), []);
      const during = await readReport(p); assert.equal(during.headline, 'AI assistants mention Paper & Pixel in 7 of 17 answers.', 'a pending answer changes no count'); assert.equal(during.facts.uncollected, '8');
      assert.equal(during.questions[1].verdict, 'Mentioned by 1 of 3 assistants');
      // Finish the job the way the worker would: write the answer, mark the job done.
      await db.query("UPDATE ai_results SET status='mentioned', pos=4, date='2026-12-16', resp=$2, cites=$3, collected_at=now(), attempted_at=now() WHERE id=$1", [claude, 'Options include Northwind Suite, Fieldnote, Harbor Kit and Paper & Pixel (paperpixel.test).\n\nClaude synthetic answer, QA fixture.', '["https://paperpixel.test/handoff"]']);
      await db.query("UPDATE jobs SET status='done', result=$2, finished_at=now() WHERE id=$1", [a.jobId, '{"status":"mentioned"}']);
      await p.getByText('Response collected', { exact: true }).waitFor({ timeout: 20000 }); out.doneToast = await toasts(p);
      await p.locator(`.aiq[data-question="${M[1].id}"] .aiq-result[data-engine="Claude"][data-result="mentioned"]`).waitFor();
      const after = await readReport(p); const sheet = await readSheet(p);
      assert.equal(after.questions[1].results.Claude.words, 'Mentioned 4th'); assert.equal(after.headline, 'AI assistants mention Paper & Pixel in 8 of 18 answers.'); assert.deepEqual(after.facts, { mentioned: '8 of 18', linked: '5 of 18', uncollected: '7' }); assert.equal(after.checked, 'Last checked Dec 16');
      assert.equal(sheet.eyebrow, 'Claude · checked Dec 16'); assert.equal(sheet.result, 'Claude mentioned Paper & Pixel, 4th among the products it named.', 'the open sheet turns into the answer');
      out.afterDone = { headline: after.headline, facts: after.facts, sheet: sheet.result }; await closeSheet(p);
      // A job that fails.
      const b = await collect('Grok', grok);
      await db.query("UPDATE jobs SET status='failed', error='synthetic failure', finished_at=now() WHERE id=$1", [b.jobId]);
      await p.getByText('Radar couldn’t collect a response. Try again later.', { exact: true }).waitFor({ timeout: 20000 }); out.failedToast = (await toasts(p)).filter(t => /couldn’t collect/.test(t.text));
      await p.locator(`.aiq[data-question="${M[1].id}"] .aiq-result[data-engine="Grok"][data-result="waiting"]`).waitFor();
      assert.equal(await p.locator('aside.sheet .btn-primary').evaluate(x => x.disabled), false, '"Collect now" can be pressed again');
      out.requests = acts.filter(x => x.startsWith('visibility.')); out.newConsoleMessages = consoleLog.slice(errs0);
      assert.deepEqual(out.newConsoleMessages.filter(m => m.type !== 'warning'), []);
      assert.equal((await q("SELECT count(*)::int n FROM jobs WHERE status='running' OR attempts>0"))[0].n, 0, 'no job was ever picked up by a worker');
    } finally { await reset(); }
    return out;
  });

  /* ───────── PC-AC9: add a question ───────── */
  await check('AC9 add a question: six-character minimum, loading state, list updates, input clears, toast; survives a reload', async () => {
    const out = {}; const { p, acts } = await scene({ biz: 'nolinks', path: AI });
    const input = p.getByRole('textbox', { name: 'Add a question your customers ask' }); const btn = p.locator('.vis-add').getByRole('button', { name: 'Track question' });
    assert.equal(await input.getAttribute('placeholder'), 'Add a question your customers ask'); assert(await btn.isDisabled(), 'disabled when empty');
    for (const v of ['a', 'abcde', '     a', 'abcde ', '  ab  c ']) { await input.fill(v); assert.equal(await btn.isDisabled(), v.trim().length < 6, JSON.stringify(v)); }
    await input.fill('abcde'); await input.press('Enter'); await sleep(400); assert(!acts.includes('visibility.addPrompt'), 'Enter under six characters sends nothing');
    await input.fill('abcdef'); assert(await btn.isEnabled(), 'enabled at six');
    const text = 'Which pottery studios offer wheel classes?';
    await p.route('**/act', async route => { if (route.request().postDataJSON()?.action === 'visibility.addPrompt') await sleep(1200); await route.continue(); });
    await input.fill('  ' + text + '  '); await btn.click(); await sleep(350);
    out.loading = await btn.evaluate(b => ({ disabled: b.disabled, spinner: !!b.querySelector('.spin') })); assert(out.loading.disabled && out.loading.spinner, 'loading state while the request is out');
    await p.getByText('Question added. Radar is collecting its first answers now.', { exact: true }).waitFor(); out.toast = await toasts(p);
    assert.deepEqual(out.toast, [{ text: 'Question added. Radar is collecting its first answers now.', region: 'status' }]);
    assert.equal(await input.inputValue(), '', 'input clears'); assert(await btn.isDisabled());
    const r = await readReport(p); assert.deepEqual(r.questions.map(x => x.q), [businesses.nolinks.questions[0].q, text], 'new question at the end of the list, trimmed'); assert.equal(r.count, '2 questions · 5 assistants');
    assert.equal(r.how, 'Every week Radar asks 5 AI assistants the 2 questions below, then reads each answer for Solo Kiln Pottery and for links to solokiln.test.');
    assert.deepEqual(Object.values(r.questions[1].results).map(x => [x.words, x.kind]), Array(5).fill(['Checking…', 'checking'])); assert.deepEqual(Object.values(r.questions[1].results).map(x => x.label), ENGINES.map(e => e + ': checking now'));
    assert.equal(r.questions[1].verdict, 'Waiting for answers'); assert.equal(r.headline, 'AI assistants mention Solo Kiln Pottery in 1 of 5 answers.', 'answers still out are not counted'); assert.deepEqual(r.facts, { mentioned: '1 of 5', linked: '0 of 5', uncollected: '5' });
    const row = await q("SELECT p.id, p.source, (SELECT count(*)::int FROM ai_results r WHERE r.prompt_id=p.id AND r.status='not-collected') cells FROM ai_prompts p WHERE p.business_id=$1 AND p.prompt=$2", [f.ids.nolinks, text]);
    assert.deepEqual(row.map(x => [x.source, x.cells]), [['user', 5]]);
    const jobs = await q("SELECT kind, status, attempts, payload FROM jobs WHERE business_id=$1", [f.ids.nolinks]); assert.deepEqual(jobs.map(j => [j.kind, j.status, j.attempts, j.payload.promptIds]), [['visibility.run', 'queued', 0, [row[0].id]]], 'one queued run for this question only; not executed');
    await p.screenshot({ path: shots + '/ai-question-added-1440-dark.png', fullPage: true });
    await p.unroute('**/act'); await p.reload({ waitUntil: 'domcontentloaded' }); await aiReady(p); const r2 = await readReport(p); assert.deepEqual(r2.questions.map(x => x.q), r.questions.map(x => x.q)); assert.equal(r2.questions[1].results.Grok.words, 'Checking…');
    // By keyboard, and the server's own limits.
    await input.fill('What glazes are food safe?'); await input.press('Enter'); await p.locator('.aiq').nth(2).waitFor(); assert.equal((await readReport(p)).questions.length, 3); out.enterSubmits = true;
    await p.getByText('Question added. Radar is collecting its first answers now.', { exact: true }).first().waitFor();
    await input.fill('x'.repeat(301)); await btn.click(); await sleep(1200); out.over300 = { toasts: await toasts(p), inputKept: (await input.inputValue()).length, questions: (await readReport(p)).questions.length };
    // A request that fails: the question stays in the box and the error is said.
    await p.route('**/act', async route => { if (route.request().postDataJSON()?.action === 'visibility.addPrompt') return route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ ok: false, error: 'Synthetic failure for QA.' }) }); await route.continue(); });
    await input.fill('Is stoneware dishwasher safe?'); await btn.click(); await p.getByText('Synthetic failure for QA.').waitFor();
    out.failure = { toasts: (await toasts(p)).filter(t => /Synthetic/.test(t.text)), inputKept: await input.inputValue(), buttonEnabled: await btn.isEnabled(), questions: (await readReport(p)).questions.length };
    assert.equal(out.failure.inputKept, 'Is stoneware dishwasher safe?'); assert(out.failure.buttonEnabled); assert.equal(out.failure.questions, 3);
    return out;
  });

  await check('AC9 first-question state: panel, "Track question", six-character rule, first question starts the report', async () => {
    const out = {}; const { p, acts } = await scene({ biz: 'empty', path: AI }); await p.locator('.ai-intro').waitFor(); await sleep(600);
    assert.deepEqual(await counts('empty'), { prompts: 0, results: 0, jobs: 0 }, 'viewing creates nothing when the profile has no keywords');
    assert.equal((await p.locator('.ai-intro h2').innerText()).trim(), 'Would AI recommend Quiet Harbor Books?');
    assert.equal((await p.locator('.ai-intro > p.sub').first().innerText()).trim(), 'Enter a question someone might ask when looking for a product like yours. Radar will check the answers from 5 assistants for mentions and links to your site.');
    const input = p.getByRole('textbox', { name: 'Question to track' }); const btn = p.locator('.ai-intro').getByRole('button', { name: 'Track question' }); const status = p.locator('.ai-intro [role=status]');
    assert(await btn.isDisabled()); assert.equal((await status.innerText()).trim(), 'Radar checks your questions every week.');
    assert.equal(await p.locator('.ai-engines [role=img]').count(), 5);
    await p.screenshot({ path: shots + '/ai-first-question-1440-dark.png', fullPage: true });
    await input.fill('abc'); assert(await btn.isDisabled()); assert.equal((await status.innerText()).trim(), 'Enter at least six characters.');
    await input.press('Enter'); await sleep(300); assert(!acts.includes('visibility.addPrompt'));
    const text = 'Where can I find signed first editions?'; await input.fill(text); assert(await btn.isEnabled()); await btn.click();
    await p.locator('.ai-verdict-h').waitFor(); out.toast = await toasts(p); assert.deepEqual(out.toast.map(t => t.text), ['Question added. Radar is collecting its first answers now.']);
    const r = await readReport(p); assert.equal(r.headline, 'Radar is collecting answers about Quiet Harbor Books.'); assert.deepEqual(r.questions.map(x => x.q), [text]); assert.equal(r.count, '1 question · 5 assistants');
    assert.equal(r.how, 'Every week Radar asks 5 AI assistants the 1 question below, then reads each answer for Quiet Harbor Books and for links to quietharbor.test.');
    assert.deepEqual(Object.values(r.questions[0].results).map(x => x.words), Array(5).fill('Checking…')); assert.deepEqual(r.facts, { mentioned: '—', linked: '—', uncollected: '5' }); assert.equal(r.checked, 'Awaiting first answers'); assert.equal(r.sources, null); assert.equal(r.tip, null);
    assert.deepEqual(r.by.map(b => b.text), Array(5).fill('No answers yet'));
    assert.deepEqual(await counts('empty'), { prompts: 1, results: 5, jobs: 1 });
    await p.screenshot({ path: shots + '/ai-first-question-added-1440-dark.png', fullPage: true });
    out.report = { headline: r.headline, facts: r.facts, results: Object.values(r.questions[0].results).map(x => x.words) };
    return out;
  });

  await check('AC9 keyword questions are created on the first AI Visibility view (dev stub) and a run is queued, not executed: "Checking…" state', async () => {
    assert.deepEqual(await counts('auto'), { prompts: 0, results: 0, jobs: 0 });
    // A Viewer goes first: nothing is created for a Viewer.
    const v = await scene({ role: 'Viewer', biz: 'auto', path: AI }); await v.p.locator('.ai-intro').waitFor(); await sleep(800); const viewerFirst = await counts('auto'); assert.deepEqual(viewerFirst, { prompts: 0, results: 0, jobs: 0 }); await v.c.close();
    const { p } = await scene({ biz: 'auto', path: AI }); await p.locator('.ai-verdict-h').waitFor();
    await p.locator('.aiq-result[data-result=checking]').first().waitFor({ timeout: 20000 }); await sleep(6000);
    const c = await counts('auto'); const r = await readReport(p); const jobs = await q('SELECT kind, status, attempts, payload FROM jobs WHERE business_id=$1', [f.ids.auto]);
    assert.deepEqual(jobs.map(j => [j.kind, j.status, j.attempts]), [['visibility.run', 'queued', 0]], 'one run queued, never started');
    assert(c.prompts >= 1 && c.results === c.prompts * 5); const inRun = new Set(jobs[0].payload.promptIds);
    // The questions the queued run covers say "Checking…". In development React fires the first load twice at the same
    // moment, and the server (unchanged by this task) can then create the keyword questions twice: the second set is in
    // no run and says "No answer yet". Recorded as `duplicateSetCreated`; see the report (pre-existing, server side).
    const distinct = new Set(r.questions.map(x => x.q)).size; const duplicateSetCreated = distinct !== r.questions.length;
    for (const x of r.questions) { const words = [...new Set(Object.values(x.results).map(y => y.words))]; assert.deepEqual(words, [inRun.has(x.id) ? 'Checking…' : 'No answer yet'], x.q); assert.equal(x.verdict, 'Waiting for answers'); }
    assert.equal(inRun.size, distinct, 'the run covers one full set of questions');
    assert.equal(r.headline, 'Radar is collecting answers about Maple Ledger.'); assert.deepEqual(r.facts, { mentioned: '—', linked: '—', uncollected: String(c.results) });
    await p.screenshot({ path: shots + '/ai-collecting-1440-dark.png', fullPage: true });
    assert.equal((await q("SELECT count(*)::int n FROM ai_results WHERE business_id=$1 AND status<>'not-collected'", [f.ids.auto]))[0].n, 0, 'no provider was asked');
    return { viewerFirst, created: c, distinctQuestions: distinct, duplicateSetCreated, job: jobs.map(j => [j.kind, j.status, j.attempts, j.payload.promptIds.length + ' questions']), questions: r.questions.map(x => x.q + ' → ' + Object.values(x.results)[0].words), headline: r.headline };
  });

  /* ───────── Roles and tenants ───────── */
  await check('Viewer role on AI Visibility: what a Viewer can and cannot do (recorded)', async () => {
    const out = {}; const { p, acts } = await scene({ role: 'Viewer', path: AI }); const r = await readReport(p);
    assert.equal(r.headline, 'AI assistants mention Paper & Pixel in 7 of 17 answers.'); out.reads = 'same report as the Owner';
    const input = p.getByRole('textbox', { name: 'Add a question your customers ask' }); const btn = p.locator('.vis-add').getByRole('button', { name: 'Track question' });
    out.formShown = await input.isVisible(); const before = await counts('mixed');
    await input.fill('A question typed by a Viewer'); out.buttonEnabled = await btn.isEnabled();
    const [resp] = await Promise.all([p.waitForResponse(x => x.url().endsWith('/act') && x.request().postDataJSON()?.action === 'visibility.addPrompt'), btn.click()]); await sleep(700);
    out.add = { status: resp.status(), toasts: await toasts(p), inputKept: await input.inputValue(), questions: (await readReport(p)).questions.length };
    await resultBtn(p, M[1].id, 'Claude').click(); await p.locator('aside.sheet').waitFor(); out.sheetOpens = true;
    const [resp2] = await Promise.all([p.waitForResponse(x => x.url().endsWith('/act') && x.request().postDataJSON()?.action === 'visibility.collect'), p.locator('aside.sheet').getByRole('button', { name: 'Collect now' }).click()]); await sleep(900);
    out.collect = { status: resp2.status(), toasts: await toasts(p), cell: (await resultBtn(p, M[1].id, 'Claude').locator('.aiq-words').innerText()).trim() };
    assert.equal(out.add.status, 403); assert.equal(out.collect.status, 403); assert.deepEqual(await counts('mixed'), before, 'nothing written'); assert.equal(out.add.questions, 5);
    await closeSheet(p); await p.getByRole('tab', { name: 'Search', exact: true }).click(); await p.locator('.perf-metrics').waitFor(); out.search = 'opens';
    out.acts = acts.filter(a => a !== 'app.seen');
    return out;
  });

  await check('Tenant boundary: an account that is not a member cannot read or write another business’s AI Visibility', async () => {
    const { c } = await scene({ role: 'Outsider', biz: null, path: null }); const act = (action, input = {}) => c.request.post(`${HEAD}/api/b/${f.ids.mixed}/act`, { data: { action, input }, headers: { 'x-radar-client': '2' } });
    const list = await act('visibility.list'); const add = await act('visibility.addPrompt', { prompt: 'Outsider question' }); const col = await act('visibility.collect', { id: M[1].results.Claude });
    for (const r of [list, add, col]) assert([401, 403, 404].includes(r.status()), 'got ' + r.status());
    const anon = await scene({ signedOut: true, path: null }); const a = await anon.c.request.post(`${HEAD}/api/b/${f.ids.mixed}/act`, { data: { action: 'visibility.list', input: {} } }); assert([401, 403, 404].includes(a.status()));
    assert.equal((await q("SELECT count(*)::int n FROM ai_prompts WHERE prompt='Outsider question'"))[0].n, 0);
    return { outsider: { list: list.status(), add: add.status(), collect: col.status() }, signedOut: a.status() };
  });

  /* ───────── Loading and failure ───────── */
  await check('Loading skeleton while visibility.list is out; what a failed load shows (recorded)', async () => {
    const out = {}; const slow = async p => p.route('**/act', async route => { if (route.request().postDataJSON()?.action === 'visibility.list') await sleep(2500); await route.continue(); });
    const a = await scene({ path: AI, wait: false, before: slow }); await a.p.locator('.ai-report[aria-busy=true]').waitFor({ timeout: 90000 }); await sleep(300);
    out.skeleton = await a.p.evaluate(() => ({ status: document.querySelector('.ai-report [role=status]')?.textContent, verdictShaped: !!document.querySelector('.ai-verdict .ai-skel'), questionBlocks: document.querySelectorAll('.aiq.ai-skel').length, resultPlaceholders: document.querySelectorAll('.aiq-results .skel, .aiq-results > *').length, tabSelected: document.querySelector('[role=tab][aria-selected=true]')?.dataset.report, nextRow: !!document.querySelector('.perf-next') }));
    assert.equal(out.skeleton.status, 'Loading AI Visibility'); assert(out.skeleton.verdictShaped); assert.equal(out.skeleton.questionBlocks, 2);
    await a.p.screenshot({ path: shots + '/ai-loading-1440-dark.png', fullPage: true }); await aiReady(a.p); assert.equal(await a.p.locator('.ai-report[aria-busy=true]').count(), 0);
    const fail = async p => p.route('**/act', async route => { if (route.request().postDataJSON()?.action === 'visibility.list') return route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ ok: false, error: 'Synthetic failure for QA.' }) }); await route.continue(); });
    const b = await scene({ path: AI, wait: false, before: fail }); await b.p.locator('.ai-report[aria-busy=true]').waitFor({ timeout: 90000 }); await sleep(3500);
    out.failedLoad = await b.p.evaluate(() => ({ stillSkeleton: !!document.querySelector('.ai-report[aria-busy=true]'), toasts: [...document.querySelectorAll('.toast')].map(t => t.textContent.trim()), anyMessage: document.querySelector('#perf-panel').innerText.replace(/\s+/g, ' ').trim().slice(0, 200) }));
    return out;
  });

  /* ───────── PC-AC10: layout ───────── */
  const WIDTHS = [[1440, 1000], [1024, 800], [900, 800], [390, 844], [320, 568]];
  const KEEP = new Set(['ai-mixed', 'ai-stress', 'ai-none-1440-dark', 'ai-none-1440-light', 'ai-none-390-dark', 'ai-waiting-1440-dark', 'ai-waiting-390-light', 'ai-empty-390-dark', 'search-notconnected-1440-dark', 'search-notconnected-1440-light', 'search-notconnected-390-dark', 'search-notconnected-320-light', 'search-connected-1440-dark', 'search-connected-1440-light', 'search-connected-390-dark', 'search-connected-900-light', 'search-stress-320-light', 'search-stress-1440-dark']);
  for (const [name, biz, path] of [['ai-mixed', 'mixed', AI], ['ai-none', 'none', AI], ['ai-stress', 'stress', AI], ['ai-waiting', 'waiting', AI], ['ai-empty', 'empty', AI], ['search-notconnected', 'waiting', '/performance'], ['search-connected', 'mixed', '/performance'], ['search-stress', 'stress', '/performance']]) {
    await check(`AC10 layout ${name}: 1440 / 1024 / 900 / 390 / 320 px, light and dark: no page overflow, nothing off-screen, clipped or overlapping`, async () => {
      if (name === 'ai-empty') await db.query('DELETE FROM ai_prompts WHERE business_id=$1', [f.ids.empty]);
      const { p } = await scene({ biz, path, motion: 'reduce' }); const out = {}; const problems = [];
      for (const scheme of ['dark', 'light']) { await p.emulateMedia({ colorScheme: scheme, reducedMotion: 'reduce' });
        for (const [w, h] of WIDTHS) {
          await p.setViewportSize({ width: w, height: h }); await sleep(name === 'search-connected' ? 1700 : 350); await p.evaluate(() => window.scrollTo(0, 0));
          const a = await layoutAudit(p); const id = `${w} ${scheme}`;
          if (a.pageOverflowX > 0) problems.push(`${id}: page is ${a.pageOverflowX}px wider than the screen`);
          for (const k of ['offscreen', 'wider', 'spill', 'overlaps']) for (const x of a[k]) problems.push(`${id}: ${k}: ${x}`);
          if (a.switcher && !a.switcher.sideBySide) problems.push(`${id}: switcher halves are not side by side`);
          if (a.results) { if (w <= 390 && (a.results.columns.join() !== '1' || a.results.minHeight < 44)) problems.push(`${id}: phone results ${JSON.stringify(a.results)}`); if (w === 1440 && !a.results.columns.every(c => c === 5 || (name === 'ai-stress' && c === 4))) problems.push(`${id}: desktop results ${JSON.stringify(a.results)}`); }
          out[id] = { overflowX: a.pageOverflowX, results: a.results, verdict: a.verdict, switcher: a.switcher && { heights: a.switcher.heights, desc: a.switcher.descShown[0] } };
          const file = `${name}-${w}-${scheme}`; if (KEEP.has(name) || KEEP.has(file)) await p.screenshot({ path: `${shots}/${file}.png`, fullPage: true });
        } }
      assert.deepEqual(problems, []);
      return out;
    });
  }

  await check('AC10 phones: result rows are a single-column list at least 44px tall; other touch targets measured (recorded)', async () => {
    const out = {};
    // The add box: does its placeholder fit? (Measured with the input's own font.)
    out.placeholder = {};
    for (const w of [1440, 1024, 900, 640, 480, 430, 414, 390, 375, 360, 320]) { const { p } = await scene({ path: AI, width: w, height: 700 });
      out.placeholder[w] = await p.evaluate(() => { const i = document.querySelector('.vis-add .input'); const cs = getComputedStyle(i); const g = document.createElement('canvas').getContext('2d'); g.font = `${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
        const need = Math.ceil(g.measureText(i.placeholder).width); const room = Math.floor(i.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight)); const b = document.querySelector('.vis-add .btn').getBoundingClientRect(), r = i.getBoundingClientRect();
        return { needs: need, room, fits: need <= room, buttonBeside: Math.abs(b.top - r.top) < 10 }; }); await p.context().close(); }
    for (const w of [390, 320]) { const { p } = await scene({ path: AI, width: w, height: 700 });
      out[w] = await p.evaluate(() => { const h = s => [...document.querySelectorAll(s)].map(e => Math.round(e.getBoundingClientRect().height * 10) / 10); const r = [...document.querySelectorAll('.aiq-result')];
        const first = r[0].getBoundingClientRect(), eng = r[0].querySelector('.aiq-engine').getBoundingClientRect(), words = r[0].querySelector('.aiq-words').getBoundingClientRect();
        return { resultHeights: [Math.min(...h('.aiq-result')), Math.max(...h('.aiq-result'))], assistantLeftResultRight: eng.left < words.left && Math.abs(eng.top - words.top) < 6 && words.right <= first.right, sameColumn: new Set(r.map(e => Math.round(e.getBoundingClientRect().left))).size === 1,
          switcherTabs: h('.perf-switch-tab'), nextRow: h('.perf-next'), trackButton: h('.vis-add .btn'), addInput: h('.vis-add .input'), calendarButton: h('.ai-tip .btn'), descHidden: getComputedStyle(document.querySelector('.perf-switch-desc')).display === 'none', marks: document.querySelectorAll('.perf-switch-tab[data-report=ai] .perf-switch-marks svg').length, inputFont: getComputedStyle(document.querySelector('.vis-add .input')).fontSize }; });
      assert(out[w].resultHeights[0] >= 44 && out[w].assistantLeftResultRight && out[w].sameColumn && out[w].descHidden && out[w].marks === 5, JSON.stringify(out[w])); await p.context().close(); }
    return out;
  });

  await check('AC10 text contrast of the new text styles, light and dark (4.5:1)', async () => {
    const out = {}; const low = [];
    const targets = [
      ['"Showing now" (selected half)', '.perf-switch-state[data-state=on]'], ['"View …" (other half)', '.perf-switch-state[data-state=go]'], ['switcher title, selected', '.perf-switch-tab[aria-selected=true] .perf-switch-title'], ['switcher title, other', '.perf-switch-tab[aria-selected=false] .perf-switch-title'],
      ['switcher description, selected', '.perf-switch-tab[aria-selected=true] .perf-switch-desc'], ['switcher description, other', '.perf-switch-tab[aria-selected=false] .perf-switch-desc'], ['page sub-heading', '.page-head p.sub'],
      ['verdict headline', '.ai-verdict-h'], ['what Radar does', '.ai-verdict-how'], ['fact label', '.ai-facts dt'], ['fact value', '.ai-facts dd'], ['"Last checked"', '.ai-checked'], ['tip', '.ai-tip p'], ['"By assistant" label', '.ai-by .label'], ['assistant name', '.ai-by-name span'], ['assistant tally', '.ai-by-n'],
      ['questions count', '.ai-sec-title .sub'], ['key item', '.ai-key li'], ['key hint (muted)', '.ai-key p'], ['question', '.aiq-q'], ['question verdict, mentioned', '.aiq-verdict[data-mentioned=yes]'], ['question verdict, muted', '.aiq-verdict[data-mentioned=no]'],
      ['result: assistant name', '.aiq-result .aiq-engine span'], ['result: mention text on its tint', '.aiq-result[data-result=mentioned] .aiq-words span:last-child'], ['result: "Not mentioned"', '.aiq-result[data-result=missed] .aiq-words span:last-child'], ['result: "No answer yet" (muted)', '.aiq-result[data-result=waiting] .aiq-words span:last-child'],
      ['sources sub-heading', '.ai-sources .sub'], ['"Your site" tag', '.ai-site .ai-own-tag'], ['source host', '.ai-site:not([data-own]) .ai-site-host span'], ['source count', '.ai-site-n'], ['next row text', '.perf-next-text'], ['next row "View …"', '.perf-next-go'],
    ];
    for (const scheme of ['light', 'dark']) { const o = out[scheme] = {}; const { p } = await scene({ path: AI, scheme, motion: 'reduce' });
      for (const [label, sel] of targets) o[label] = await contrast(p, sel);
      // Hover states of the mention result and the next row.
      await p.locator('.aiq-result[data-result=mentioned]').first().hover(); await sleep(250); o['result: mention text, hovered'] = await contrast(p, '.aiq-result[data-result=mentioned] .aiq-words span:last-child');
      await p.locator('.perf-next').hover(); await sleep(250); o['next row text, hovered'] = await contrast(p, '.perf-next-text'); o['next row "View …", hovered'] = await contrast(p, '.perf-next-go');
      await p.locator('.perf-switch-tab[aria-selected=false]').hover(); await sleep(300); o['"View …", hovered half'] = await contrast(p, '.perf-switch-state[data-state=go]'); o['switcher description, hovered half'] = await contrast(p, '.perf-switch-tab[aria-selected=false] .perf-switch-desc');
      await p.mouse.move(5, 5);
      // The method, checked against real pixels: the tint behind a mention as rendered.
      await p.locator('.aiq-result[data-result=mentioned]').first().scrollIntoViewIfNeeded(); await sleep(150); const mb = await p.locator('.aiq-result[data-result=mentioned]').first().boundingBox(); const shot = await p.screenshot({ clip: { x: Math.round(mb.x + mb.width / 2), y: Math.round(mb.y + 4), width: 2, height: 2 } });
      o._pixelCheck = { computed: o['result: mention text on its tint'].bg, rendered: await p.evaluate(async b64 => { const img = await createImageBitmap(await (await fetch('data:image/png;base64,' + b64)).blob()); const c = new OffscreenCanvas(2, 2); const g = c.getContext('2d'); g.drawImage(img, 0, 0); return 'rgb(' + [...g.getImageData(0, 0, 1, 1).data].slice(0, 3).join(',') + ')'; }, shot.toString('base64')) };
      // The answer sheet.
      await resultBtn(p, M[0].id, 'Perplexity').click(); await p.locator('aside.sheet').waitFor(); await sleep(400);
      for (const [label, sel] of [['sheet: eyebrow', 'aside.sheet .eyebrow'], ['sheet: result sentence, mentioned', '.ai-answer-result[data-result=mentioned] span:last-child'], ['sheet: section label', 'aside.sheet .label'], ['sheet: highlighted business', 'aside.sheet mark'], ['sheet: source', '.ai-cite .mono'], ['sheet: "Your site" tag', '.ai-cite .ai-own-tag']]) o[label] = await contrast(p, sel);
      await closeSheet(p); await resultBtn(p, M[1].id, 'Perplexity').click(); await p.locator('aside.sheet').waitFor(); await sleep(400);
      o['sheet: result sentence, missed'] = await contrast(p, '.ai-answer-result[data-result=missed] span:last-child'); o['sheet: calendar link'] = await contrast(p, 'aside.sheet a'); await closeSheet(p);
      await resultBtn(p, M[1].id, 'Claude').click(); await p.locator('aside.sheet').waitFor(); await sleep(400); o['sheet: uncollected text'] = await contrast(p, 'aside.sheet p.sub'); await closeSheet(p);
      // Search selected: the same switcher styles the other way round; placeholder of the add box.
      o['add box placeholder'] = await p.evaluate(() => { const i = document.querySelector('.vis-add .input'); const c = getComputedStyle(i, '::placeholder').color; return { css: c, opacity: getComputedStyle(i, '::placeholder').opacity }; });
      await p.context().close();
      // "Checking…" (signal ink on the surface) on the business whose first run is queued.
      const c = await scene({ biz: 'auto', path: AI, scheme, motion: 'reduce' }); await c.p.locator('.aiq-result[data-result=checking]').first().waitFor(); o['result: "Checking…"'] = await contrast(c.p, '.aiq-result[data-result=checking] .aiq-words span:last-child'); o['question verdict, waiting'] = await contrast(c.p, '.aiq-verdict'); await c.c.close();
      for (const [label, v] of Object.entries(o)) if (v && typeof v.ratio === 'number' && v.ratio < 4.5) low.push(`${scheme}: ${label} ${v.ratio}:1 (${v.fg} on ${v.bg}, ${v.size}/${v.weight})`);
      for (const [label, v] of Object.entries(o)) if (v === null) low.push(`${scheme}: ${label} not found on the page`);
    }
    out.below = low; assert.deepEqual(low, []);
    return out;
  });

  await check('AC10 pinned appearance (data-theme on the root) gives the same colours as the emulated scheme', async () => {
    const probe = p => p.evaluate(() => { const g = s => { const e = document.querySelector(s); const c = getComputedStyle(e); return [c.color, c.backgroundColor]; }; return { theme: document.documentElement.dataset.theme || null, body: g('body'), tab: g('.perf-switch-tab[aria-selected=true]'), mention: g('.aiq-result[data-result=mentioned]'), words: g('.aiq-result[data-result=mentioned] .aiq-words'), tag: g('.ai-own-tag') }; });
    const out = {};
    try { for (const [pin, os] of [['dark', 'light'], ['light', 'dark']]) {
      await db.query("UPDATE users SET appearance='system' WHERE id=$1", [f.users.Owner.id]); const a = await scene({ path: AI, scheme: pin }); const sys = await probe(a.p); await a.c.close();
      await db.query('UPDATE users SET appearance=$2 WHERE id=$1', [f.users.Owner.id, pin]); const b = await scene({ path: AI, scheme: os }); const pinned = await probe(b.p); await b.c.close();
      assert.equal(pinned.theme, pin); assert.equal(sys.theme, null); assert.deepEqual({ ...pinned, theme: null }, sys, pin + ' pinned over an ' + os + ' system'); out[pin] = 'pinned over ' + os + ' system: identical';
    } } finally { await db.query("UPDATE users SET appearance='system'"); }
    return out;
  });

  await check('AC10 reduced motion is respected: transitions and the pulse stop, the return to the top is instant', async () => {
    const out = {};
    const probe = p => p.evaluate(() => { const d = s => { const e = document.querySelector(s); if (!e) return null; const c = getComputedStyle(e); return { transition: c.transitionDuration, animation: c.animationName + ' ' + c.animationDuration }; };
      return { tab: d('.perf-switch-tab'), arrow: d('.perf-switch-state svg'), next: d('.perf-next'), result: d('.aiq-result'), panel: d('#perf-panel'), pulse: d('.aiq-result .dot.pulse') }; });
    const jump = p => p.evaluate(() => { window.scrollTo(0, 99999); const from = scrollY; document.querySelector('.perf-next').click(); return { from, immediately: scrollY }; });
    for (const motion of ['reduce', 'no-preference']) { const { p } = await scene({ biz: 'auto', path: AI, motion, height: 600 }); await p.locator('.aiq-result[data-result=checking]').first().waitFor();
      const styles = await probe(p); const j = await jump(p); await p.locator('.search-intro').waitFor(); await p.waitForFunction(() => scrollY === 0, null, { timeout: 5000 }); out[motion] = { styles, scroll: j }; await p.context().close(); }
    const r = out.reduce; const ms = v => v.split(',').every(x => parseFloat(x) <= 0.001 || /ms$/.test(x.trim()) && parseFloat(x) <= 1);
    assert(ms(r.styles.tab.transition) && ms(r.styles.result.transition) && ms(r.styles.next.transition) && ms(r.styles.arrow.transition), 'transitions are cut: ' + JSON.stringify(r.styles));
    assert(/^none /.test(r.styles.pulse.animation), 'the pulsing dot stops: ' + r.styles.pulse.animation); assert.equal(r.scroll.immediately, 0, 'instant return to the top'); assert(r.scroll.from > 100);
    assert(out['no-preference'].scroll.immediately > 0, 'smooth without the preference'); assert(!/^none /.test(out['no-preference'].styles.pulse.animation));
    return out;
  });

  await check('Console: no errors or React warnings on the Performance page during this run', async () => {
    // The only messages allowed are the browser's own "Failed to load resource" lines for the action calls this run
    // made fail on purpose: 403 ×2 (Viewer writes), 500 ×2 (synthetic failures), 400 ×1 (a 301-character question).
    const mine = consoleLog.filter(m => m.base === HEAD); const deliberate = mine.filter(m => /^Failed to load resource: the server responded with a status of (400|403|500)/.test(m.text) && /\/act$/.test(m.src || ''));
    const real = mine.filter(m => !deliberate.includes(m));
    assert.deepEqual(real.map(m => `${m.type} ${m.url}: ${m.text.slice(0, 200)}`), []);
    return { messages: mine.length, fromDeliberateFailures: deliberate.map(m => m.text.match(/status of (\d+)/)[1] + ' ' + m.url), other: real.length };
  });
} finally {
  await reset();
  await writeResults('results.json', { environment: 'next dev (development build) on an isolated local PostgreSQL 16 with synthetic users and businesses; RADAR_DEV_STUBS=1, no provider keys, no worker process', stress: { nameLength: STRESS.LONG_NAME.length, domainLength: STRESS.LONG_DOMAIN.length } });
  await close();
}
