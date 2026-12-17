// PC-4 QA: shared helpers for the browser scripts. Real Chromium (Playwright), signed in with a synthetic session.
import fs from 'node:fs/promises';
import crypto from 'node:crypto';
import pg from 'pg';
import { chromium } from 'playwright';
import { ENGINES } from './data.mjs';

export const dir = '.factory/performance-clarity/qa';
export const shots = dir + '/shots';
export const HEAD = 'http://localhost:3871';
export const BASE = 'http://localhost:3872'; // the same app at 66f54b74, for side-by-side regression checks
const scratch = process.env.QA_SCRATCH; if (!scratch) throw new Error('QA_SCRATCH is required');
export const f = JSON.parse(await fs.readFile(scratch + '/fixture.json', 'utf8'));
export const db = new pg.Client({ connectionString: f.databaseUrl }); await db.connect();
export const browser = await chromium.launch({ headless: true });
await fs.mkdir(shots, { recursive: true });

export const FILES = ['src/features/performance/Performance.tsx', 'src/features/performance/insights.css', 'src/features/performance/visibilityView.ts', 'src/features/performance/visibilityView.test.ts', 'src/lib/visibilityCadenceCopy.test.ts'];
export async function fingerprint() { const o = {}; for (const file of FILES) o[file] = crypto.createHash('sha256').update(await fs.readFile(file)).digest('hex'); return o; }

/** Console noise that is not the app's: the dev tools hint and Next's dev-only fast-refresh lines. */
const NOISE = [/Download the React DevTools/, /\[Fast Refresh\]/, /\[HMR\]/, /webpack-hmr/];
export const consoleLog = []; // { url, type, text } for every error or warning seen on any page
let contexts = [];
/** A signed-in page. `acts` collects the action names posted to /api/b/<bid>/act; `docs` counts document loads. */
export async function scene({ role = 'Owner', biz = 'mixed', width = 1440, height = 1000, path = '/performance', scheme = 'dark', motion = 'no-preference', base = HEAD, wait = true, before, signedOut = false } = {}) {
  const c = await browser.newContext({ viewport: { width, height }, colorScheme: scheme, reducedMotion: motion, deviceScaleFactor: 1 }); contexts.push(c);
  if (!signedOut) await c.addCookies([{ name: 'radar_session', value: f.sessions[role], url: base }, ...(biz ? [{ name: 'radar_biz', value: f.ids[biz], url: base }] : [])]);
  // The dev-mode indicator is not part of the app: keep it out of screenshots and hit-tests.
  await c.addInitScript(() => { const add = () => { const s = document.createElement('style'); s.textContent = 'nextjs-portal{display:none!important}'; document.documentElement.appendChild(s); };
    if (document.documentElement) add(); else new MutationObserver((_, o) => { if (document.documentElement) { o.disconnect(); add(); } }).observe(document, { childList: true }); });
  const p = await c.newPage(); p.setDefaultTimeout(20000);
  const acts = [], docs = [], rsc = [];
  p.on('request', r => { const u = r.url(); if (u.endsWith('/act')) { try { acts.push(r.postDataJSON()?.action); } catch { acts.push('?'); } } if (r.resourceType() === 'document' && r.frame() === p.mainFrame()) docs.push(u); if (u.includes('_rsc=')) rsc.push(u.replace(base, '')); });
  p.on('console', m => { if (['error', 'warning'].includes(m.type()) && !NOISE.some(n => n.test(m.text()))) consoleLog.push({ base, url: p.url().replace(base, ''), type: m.type(), text: m.text().slice(0, 600), src: (m.location()?.url || '').replace(base, '') }); });
  p.on('pageerror', e => consoleLog.push({ base, url: p.url().replace(base, ''), type: 'pageerror', text: String(e.message).slice(0, 600) }));
  if (before) await before(p, c);
  if (path) { await p.goto(base + path, { waitUntil: 'domcontentloaded' }); if (wait) await ready(p); }
  return { p, c, acts, docs, rsc };
}
export async function finish() { for (const c of contexts) await c.close().catch(() => {}); contexts = []; }

/** The Performance screen has rendered its report (either one, in any of its states). */
export async function ready(p) {
  await p.locator('.perf-switch, .tabs').first().waitFor({ timeout: 90000 });
  await p.waitForFunction(() => { const s = document.querySelector('[role=tab][aria-selected=true]'); const ai = s ? s.dataset.report === 'ai' : /[?&]tab=ai/.test(location.search);
    return ai ? !!document.querySelector('.ai-verdict-h, .ai-intro, .ai-summary') : !!document.querySelector('.search-intro, .perf-metrics, .page .enter .status, .page .enter p.sub'); }, null, { timeout: 60000 });
}
export const aiReady = p => p.locator('.ai-verdict-h, .ai-intro').first().waitFor({ timeout: 60000 });
export const sleep = ms => new Promise(r => setTimeout(r, ms));
export const q = async (sql, args = []) => (await db.query(sql, args)).rows;

/* ── What the report should say, worked out from the database alone (no app code involved) ── */
const myOrdinal = n => { const t = n % 100; if (t >= 11 && t <= 13) return n + 'th'; return n + ({ 1: 'st', 2: 'nd', 3: 'rd' }[n % 10] || 'th'); };
const HOST_SQL = "lower(split_part(regexp_replace(regexp_replace(x, '^https?://', '', 'i'), '^www\\.', '', 'i'), '/', 1))";
export async function expected(key) {
  const bid = f.ids[key]; const [{ domain, name }] = await q("SELECT domain, profile->'business'->>'name' AS name FROM businesses WHERE id=$1", [bid]);
  const [t] = await q(`SELECT count(*) FILTER (WHERE status<>'not-collected')::int collected, count(*) FILTER (WHERE status='mentioned')::int mentioned, count(*) FILTER (WHERE status='not-collected')::int uncollected, to_char(max(date),'Mon FMDD') last FROM ai_results WHERE business_id=$1`, [bid]);
  const cites = `SELECT r.id, ${HOST_SQL} host FROM ai_results r, jsonb_array_elements_text(r.cites) x WHERE r.business_id=$1 AND r.status<>'not-collected'`;
  const own = `(host = $2 OR host LIKE '%.' || $2)`;
  const [{ linked }] = await q(`SELECT count(DISTINCT id)::int linked FROM (${cites}) c WHERE ${own}`, [bid, domain]);
  const others = await q(`SELECT host, count(DISTINCT id)::int answers FROM (${cites}) c WHERE NOT ${own} AND host ~ '^[a-z0-9-]+(\\.[a-z0-9-]+)+$' GROUP BY host ORDER BY 2 DESC, 1 ASC`, [bid, domain]);
  const per = await q(`SELECT engine, count(*) FILTER (WHERE status<>'not-collected')::int collected, count(*) FILTER (WHERE status='mentioned')::int mentioned FROM ai_results WHERE business_id=$1 GROUP BY engine`, [bid]);
  const by = ENGINES.map(e => { const r = per.find(x => x.engine === e) || { collected: 0, mentioned: 0 }; return { engine: e, text: r.collected ? `${r.mentioned} of ${r.collected}` : 'No answers yet', pct: r.collected ? Math.round(r.mentioned / r.collected * 100) : 0 }; });
  const prompts = await q('SELECT id, prompt FROM ai_prompts WHERE business_id=$1 ORDER BY created_at', [bid]);
  const rows = await q('SELECT id, prompt_id, engine, status, pos FROM ai_results WHERE business_id=$1', [bid]);
  const questions = prompts.map(pr => {
    const mine = rows.filter(r => r.prompt_id === pr.id); const got = mine.filter(r => r.status !== 'not-collected'); const m = got.filter(r => r.status === 'mentioned').length;
    const results = {}; for (const e of ENGINES) { const r = mine.find(x => x.engine === e); if (!r) continue;
      results[e] = { id: r.id, words: r.status === 'mentioned' ? (r.pos > 0 ? 'Mentioned ' + myOrdinal(r.pos) : 'Mentioned') : r.status === 'not-mentioned' ? 'Not mentioned' : 'No answer yet',
        label: e + ': ' + (r.status === 'mentioned' ? (r.pos > 0 ? `mentioned, ${myOrdinal(r.pos)} among the products named` : 'mentioned') : r.status === 'not-mentioned' ? 'not mentioned' : 'no answer yet') }; }
    return { id: pr.id, q: pr.prompt, verdict: got.length ? `Mentioned by ${m} of ${got.length} assistant${got.length === 1 ? '' : 's'}` : 'Waiting for answers', mentioned: m, results };
  });
  const n = t.collected;
  return { key, name, domain, totals: { collected: n, mentioned: t.mentioned, linked, uncollected: t.uncollected },
    headline: !n ? `Radar is collecting answers about ${name}.` : !t.mentioned ? `AI assistants aren’t mentioning ${name} yet.` : `AI assistants mention ${name} in ${t.mentioned} of ${n} answer${n === 1 ? '' : 's'}.`,
    facts: { mentioned: n ? `${t.mentioned} of ${n}` : '—', linked: n ? `${linked} of ${n}` : '—', uncollected: t.uncollected ? String(t.uncollected) : null },
    checked: t.last ? 'Last checked ' + t.last : 'Awaiting first answers', tip: n > t.mentioned, by, questions,
    how: `Every week Radar asks 5 AI assistants the ${prompts.length} question${prompts.length === 1 ? '' : 's'} below, then reads each answer for ${name} and for links to ${domain}.`,
    count: `${prompts.length} question${prompts.length === 1 ? '' : 's'} · 5 assistants`,
    sources: linked || others.length ? { own: linked ? `${linked} answer${linked === 1 ? '' : 's'}` : 'Not linked yet', others: others.slice(0, 5).map(o => ({ host: o.host, n: `${o.answers} answer${o.answers === 1 ? '' : 's'}` })), all: others } : null };
}
/** What the AI Visibility report on the page says, read from the rendered DOM. */
export const readReport = p => p.evaluate(() => {
  const t = (el, s) => { const x = s ? el.querySelector(s) : el; return x ? x.textContent.replace(/\s+/g, ' ').trim() : null; };
  const fact = k => { const dd = document.querySelector(`.ai-facts [data-fact="${k}"] dd`); if (!dd) return null; const c = dd.cloneNode(true); c.querySelectorAll('.sr').forEach(x => x.remove()); return c.textContent.trim(); };
  return {
    headline: t(document, '.ai-verdict-h'), how: t(document, '.ai-verdict-how'), facts: { mentioned: fact('mentioned'), linked: fact('linked'), uncollected: fact('uncollected') },
    factLabels: [...document.querySelectorAll('.ai-facts dt')].map(x => x.textContent.trim()), checked: t(document, '.ai-checked'), tip: t(document, '.ai-tip'),
    by: [...document.querySelectorAll('.ai-by li')].map(li => ({ engine: t(li, '.ai-by-name'), text: t(li, '.ai-by-n'), pct: parseFloat(li.querySelector('.ai-meter i').style.width), icon: !!li.querySelector('.ai-by-name svg') })),
    heading: t(document, '#ai-questions-h'), count: t(document, '.ai-sec-title .sub'),
    key: { items: [...document.querySelectorAll('.ai-key li')].map(x => x.textContent.trim()), hint: t(document, '.ai-key p') },
    questions: [...document.querySelectorAll('.aiq')].map(li => ({ id: li.dataset.question, q: t(li, '.aiq-q'), verdict: t(li, '.aiq-verdict'), tone: li.querySelector('.aiq-verdict').dataset.mentioned,
      results: Object.fromEntries([...li.querySelectorAll('.aiq-result')].map(b => [b.dataset.engine, { words: t(b, '.aiq-words'), label: b.getAttribute('aria-label'), kind: b.dataset.result, name: t(b, '.aiq-engine'), icon: !!b.querySelector('.aiq-engine svg'), glyph: !!b.querySelector('.ai-glyph') }])) })),
    sources: document.querySelector('.ai-sources') ? { heading: t(document, '#ai-sources-h'), sub: t(document, '.ai-sources .sub'), rows: [...document.querySelectorAll('.ai-site')].map(li => ({ own: li.dataset.own === 'true', tag: t(li, '.ai-own-tag'), host: li.dataset.own === 'true' ? t(li, '.ai-site-host > span:last-child') : t(li, '.ai-site-host'), n: t(li, '.ai-site-n'), pct: parseFloat(li.querySelector('.ai-meter i').style.width) })) } : null,
  };
});

/* ── Layout audit of the new surfaces: page overflow, things off-screen, content wider than its box, overlapping siblings ── */
export const layoutAudit = p => p.evaluate(() => {
  const vw = document.documentElement.clientWidth; const d = el => (el.className && typeof el.className === 'string' ? '.' + el.className.split(' ').filter(Boolean).join('.') : el.tagName.toLowerCase()) + ' “' + el.textContent.trim().slice(0, 40) + '”';
  const out = { vw, pageOverflowX: Math.max(document.documentElement.scrollWidth, document.body.scrollWidth) - vw, offscreen: [], wider: [], spill: [], overlaps: [] };
  const sel = '.page-head, .page-head *, .perf-switch, .perf-switch *, .perf-next, .perf-next *, .ai-report, .ai-report *, .search-intro, .search-intro *';
  for (const el of document.querySelectorAll(sel)) {
    if (el.closest('.sr') || el.closest('svg') && el.tagName !== 'svg') continue;
    const r = el.getBoundingClientRect(); if (!r.width || !r.height) continue; const cs = getComputedStyle(el);
    if (r.right > vw + 0.5 || r.left < -0.5) out.offscreen.push(d(el) + ` [${Math.round(r.left)}..${Math.round(r.right)}]`);
    if (cs.display !== 'inline' && el.clientWidth > 0 && el.scrollWidth > el.clientWidth + 1 && !el.matches('.ai-meter, .search-intro, .search-art, .search-art *')) out.wider.push(d(el) + ` scrollWidth ${el.scrollWidth} > ${el.clientWidth}`);
    const pr = el.parentElement.getBoundingClientRect(); if (el.parentElement.matches(sel) && !el.closest('.ai-meter, .search-art') && (r.right > pr.right + 1 || r.left < pr.left - 1 || r.bottom > pr.bottom + 1.5)) out.spill.push(d(el) + ' leaves ' + d(el.parentElement));
  }
  // Text itself (not just its box) must stay inside the control or block that holds it.
  for (const host of document.querySelectorAll('.perf-switch-tab, .perf-next, .aiq-result, .aiq-q, .ai-verdict-h, .ai-verdict-how, .ai-site-host, .ai-facts dt, .page-head p, .ai-tip p')) {
    const hr = host.getBoundingClientRect(); const w = document.createTreeWalker(host, NodeFilter.SHOW_TEXT); let n;
    while ((n = w.nextNode())) { if (!n.textContent.trim() || n.parentElement.closest('.sr')) continue; const rg = document.createRange(); rg.selectNodeContents(n);
      for (const r of rg.getClientRects()) if (r.width && (r.right > hr.right + 1 || r.left < hr.left - 1 || r.right > vw + 0.5)) { out.spill.push('text “' + n.textContent.trim().slice(0, 30) + '” leaves ' + d(host)); break; } }
  }
  const pairs = ['.perf-switch', '.perf-switch-tab', '.perf-next', '.aiq-results', '.aiq-result', '.aiq-head', '.ai-sec-head', '.ai-key', '.ai-key ul', '.ai-facts > div', '.ai-tip', '.ai-by li', '.ai-site', '.ai-site-host', '.ai-verdict', '.vis-add', '.aiq-list', '.ai-first-question'];
  for (const s of pairs) for (const box of document.querySelectorAll(s)) {
    const kids = [...box.children].filter(k => { const r = k.getBoundingClientRect(); return r.width > 0 && r.height > 0 && !k.classList.contains('sr'); });
    for (let i = 0; i < kids.length; i++) for (let j = i + 1; j < kids.length; j++) { const a = kids[i].getBoundingClientRect(), b = kids[j].getBoundingClientRect();
      const w = Math.min(a.right, b.right) - Math.max(a.left, b.left), h = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top); if (w > 1 && h > 1) out.overlaps.push(d(kids[i]) + ' × ' + d(kids[j]) + ` (${Math.round(w)}×${Math.round(h)})`); }
  }
  const rs = [...document.querySelectorAll('.aiq-results')].map(g => { const b = [...g.querySelectorAll('.aiq-result')].map(x => x.getBoundingClientRect()); return { cols: new Set(b.map(r => Math.round(r.left))).size, minH: Math.min(...b.map(r => r.height)), n: b.length }; });
  out.results = rs.length ? { columns: [...new Set(rs.map(r => r.cols))], minHeight: Math.round(Math.min(...rs.map(r => r.minH)) * 10) / 10 } : null;
  const tabs = [...document.querySelectorAll('.perf-switch-tab')].map(x => x.getBoundingClientRect());
  out.switcher = tabs.length ? { sideBySide: tabs.length === 2 && Math.abs(tabs[0].top - tabs[1].top) < 1 && tabs[1].left >= tabs[0].right - 0.5, heights: tabs.map(r => Math.round(r.height)), widths: tabs.map(r => Math.round(r.width)), descShown: [...document.querySelectorAll('.perf-switch-desc')].map(x => getComputedStyle(x).display !== 'none') } : null;
  const v = document.querySelector('.ai-verdict'); if (v) { const a = v.children[0].getBoundingClientRect(), b = v.children[1].getBoundingClientRect(); out.verdict = b.top >= a.bottom - 1 ? 'stacked' : 'two columns'; }
  return out;
});

/* ── Text contrast: the element's colour over every background painted beneath it, composited on a canvas ── */
export const contrast = (p, selector, opts = {}) => p.evaluate(({ selector, nth, hoverAncestor }) => {
  const all = [...document.querySelectorAll(selector)].filter(e => e.getClientRects().length); const el = all[nth || 0]; if (!el) return null;
  const cv = document.createElement('canvas'); cv.width = cv.height = 1; const ctx = cv.getContext('2d', { willReadFrequently: true });
  const px = () => [...ctx.getImageData(0, 0, 1, 1).data].slice(0, 3);
  ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, 1, 1);
  const chain = []; for (let n = el; n; n = n.parentElement) chain.unshift(n);
  let notes = []; let op = 1;
  for (const n of chain) { const cs = getComputedStyle(n); if (cs.backgroundImage !== 'none') notes.push('background-image on ' + n.tagName.toLowerCase() + '.' + n.className); if (parseFloat(cs.opacity) < 1) { op *= parseFloat(cs.opacity); notes.push('opacity ' + cs.opacity); }
    ctx.fillStyle = cs.backgroundColor; ctx.fillRect(0, 0, 1, 1); }
  const bg = px(); const cs = getComputedStyle(el); ctx.globalAlpha = op; ctx.fillStyle = cs.color; ctx.fillRect(0, 0, 1, 1); ctx.globalAlpha = 1; const fg = px();
  const lum = c => { const [r, g, b] = c.map(v => { v /= 255; return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
  const a = lum(fg), b = lum(bg); const ratio = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
  const r = el.getBoundingClientRect();
  return { ratio: Math.round(ratio * 100) / 100, fg: 'rgb(' + fg.join(',') + ')', bg: 'rgb(' + bg.join(',') + ')', css: cs.color, size: cs.fontSize, weight: cs.fontWeight, text: el.textContent.trim().slice(0, 40), notes, box: { x: r.x, y: r.y, w: r.width, h: r.height } };
}, { selector, ...opts });

/** Differing pixels between two PNG buffers of the same size, counted in a page (no image library needed). */
export async function pixelDiff(p, a, b) {
  return p.evaluate(async ([x, y]) => {
    const load = async s => { const img = await createImageBitmap(await (await fetch('data:image/png;base64,' + s)).blob()); const c = new OffscreenCanvas(img.width, img.height); const g = c.getContext('2d'); g.drawImage(img, 0, 0); return { w: img.width, h: img.height, d: g.getImageData(0, 0, img.width, img.height).data }; };
    const A = await load(x), B = await load(y); if (A.w !== B.w || A.h !== B.h) return { sameSize: false, a: [A.w, A.h], b: [B.w, B.h] };
    let n = 0, max = 0; for (let i = 0; i < A.d.length; i += 4) { const dd = Math.max(Math.abs(A.d[i] - B.d[i]), Math.abs(A.d[i + 1] - B.d[i + 1]), Math.abs(A.d[i + 2] - B.d[i + 2])); if (dd > 2) n++; if (dd > max) max = dd; }
    return { sameSize: true, size: [A.w, A.h], differing: n, share: n / (A.w * A.h), maxChannelDelta: max };
  }, [a.toString('base64'), b.toString('base64')]);
}

/* ── Results ── */
export const results = [];
export async function check(name, fn) {
  const only = process.env.QA_ONLY; if (only && !new RegExp(only).test(name)) return;
  const t = Date.now();
  try { const detail = await fn(); results.push({ name, status: detail && detail.__status ? detail.__status : 'pass', ms: Date.now() - t, detail }); }
  catch (e) { results.push({ name, status: 'fail', ms: Date.now() - t, error: String(e.stack || e).slice(0, 2500), ...(e.detail ? { detail: e.detail } : {}) }); }
  finally { await finish(); }
  const r = results.at(-1); console.log((r.status === 'pass' ? 'PASS ' : r.status.toUpperCase() + ' ') + name + (r.error ? '\n   ' + r.error.split('\n').slice(0, 6).join('\n   ') : ''));
}
export async function writeResults(file, extra = {}) {
  let combined = results; let logged = consoleLog;
  if (process.env.QA_ONLY) { try { const old = JSON.parse(await fs.readFile(dir + '/' + file, 'utf8')); combined = old.results.map(r => results.find(n => n.name === r.name) || r).concat(results.filter(n => !old.results.some(r => r.name === n.name))); logged = [...(old.console || []), ...consoleLog]; } catch { /* first run */ } }
  await fs.writeFile(dir + '/' + file, JSON.stringify({ at: new Date().toISOString(), browser: 'Playwright bundled Chromium ' + browser.version() + ', headless', head: HEAD, fingerprint: await fingerprint(), ...extra, results: combined, console: logged }, null, 1));
}
export async function close() { await finish(); await browser.close(); await db.end(); }
