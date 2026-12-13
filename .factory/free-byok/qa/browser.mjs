// Run from the repository with node --import tsx. Requires an isolated stub web + worker and disposable database.
import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import { randomBytes, createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { pool } from '../../../src/server/db/index.ts';
import { decrypt } from '../../../src/server/crypto.ts';
import bcrypt from 'bcryptjs';
import { stubScenario } from '../../../src/features/billing/stubStripe.ts';

const base = process.env.APP_URL;
const uri = new URL(process.env.DATABASE_URL);
assert.equal(base, 'http://localhost:3176');
assert.equal(uri.hostname, '127.0.0.1');
assert.equal(uri.pathname, '/byok_qa');
assert.equal(process.env.RADAR_DEV_STUBS, '1');
const sql = async (...args) => (await pool.query(...args)).rows;
const one = async (...args) => (await sql(...args))[0];
const token = () => randomBytes(18).toString('hex');
const pass = token(), key = 'sk-or-v1-' + token(), voice = 'sk_' + token(), replacement = 'sk-or-v1-' + token();
const id = token().slice(0, 10);
const mail = who => 'byok-' + who + '-' + id + '@example.test';
const sensitive = [pass, key, voice, replacement];
const contains = data => sensitive.some(s => String(data).includes(s));
function fingerprint() {
  const fileSet = execFileSync('git', ['ls-files','--cached','--others','--exclude-standard','-z','src','drizzle']).toString().split('\0').filter(Boolean).sort();
  const hash = createHash('sha256');
  for (const name of fileSet) hash.update(name+'\0').update(readFileSync(name));
  return hash.digest('hex');
}
const build = fingerprint();
const api = '/api/billing/byok';
const browser = await chromium.launch();
const errors = [], leak = [], steps = [];
let phase;
function mark(message) { steps.push(message); console.log('✓', message); }
async function poll(test, label, ms = 40000) {
  const until = Date.now() + ms;
  do {
    const result = await test();
    if (result) return result;
    await new Promise(r => setTimeout(r, 250));
  } while(Date.now() < until);
  throw Error('Timeout at ' + label);
}
async function open(width = 1330) {
  const page = await browser.newPage({ baseURL: base, viewport: { width, height: 880 }, reducedMotion: 'reduce' });
  page.setDefaultTimeout(30000);
  await page.route('**/*', route => new URL(route.request().url()).origin === base ? route.continue() : route.abort());
  page.on('pageerror', e => errors.push(e.name));
  page.on('console', e => { if (contains(e.text())) leak.push('console'); if (/hydration|hydrated|hydrate|did not match/i.test(e.text())) errors.push('hydration'); });
  page.on('request', r => {
    if (contains(r.url())) leak.push('URL');
    if (contains(r.postData()) && ![api, '/api/auth/verify-email','/api/auth/signin'].includes(new URL(r.url()).pathname)) leak.push('other body');
  });
  page.on('response', async r => {
    if (r.url().startsWith(base + '/api/') && r.headers()['content-type']?.includes('application/json')) {
      const body = await r.text().catch(() => '');
      if (contains(body) || /"byokKeysEnc"/.test(body)) leak.push('response');
    }
  });
  return page;
}
const button = (p, name) => p.getByRole('button', { name, exact:true });
const link = (p, name) => p.getByRole('link', { name, exact:true });
const orKey = p => p.getByLabel('OpenRouter API key', { exact:true });
const elKey = p => p.getByLabel('ElevenLabs API key', { exact:true });
const autopilot = p => p.getByRole('switch', { name:'Autopilot' });
const post = async (p, body, opts={}) => p.request.post(api, { data:body, headers: { origin:base, ...opts } });
const account = async uid => one('select * from billing_accounts where user_id=$1',[uid]);
const workspace = async (p, bid) => p.request.get('/api/b/' + bid + '/workspace');
async function fit(p, name) {
  await p.evaluate(() => document.fonts.ready);
  const width = await p.evaluate(() => [document.documentElement.scrollWidth,innerWidth]);
  assert(width[0] <= width[1], name + ' overflow at ' + width.join('/'));
}
async function register(p, who) {
  phase = 'Register ' + who;
  await p.locator('#signup-name').fill('Test ' + who);
  await p.locator('#signup-email').fill(mail(who));
  await button(p,'Create account').click();
  await p.getByRole('heading', {name:'Check your email'}).waitFor();
  const row = await one('select text from outbox_emails where "to"=$1 and text like $2', [mail(who),'encrypted-auth:%']);
  const text = decrypt(row.text.slice('encrypted-auth:'.length)).text;
  const url = text.match(/http:\/\/localhost:3176\/verify-email#token=[\w-]+/)[0];
  sensitive.push(new URL(url).hash.slice(7));
  await p.goto(url);
  await p.locator('#confirmation-password').fill(pass);
  await button(p,'Confirm email and continue').click();
  await p.waitForURL(/\/start-trial|\/onboarding/);
  return (await one('select id from users where email=$1',[mail(who)])).id;
}
async function seeded(p, who) {
  const row = await one('insert into users(name,email,password_hash,email_verified_at) values ($1,$2,$3,now()) returning id',['Test '+who,mail(who),await bcrypt.hash(pass,8)]);
  return row.id;
}
async function login(p, who) {
  await p.goto('/signin');
  await p.locator('#signup-email').fill(mail(who));
  await p.locator('#signin-password').fill(pass);
  await button(p,'Sign in').click();
  await p.waitForURL(/\/dashboard|\/start-trial|\/onboarding/);
}
async function onboard(p, domain, commit) {
  phase = 'Website ' + domain;
  await p.getByLabel('Website domain').fill(domain);
  await button(p,'Analyze website').click();
  await button(p,'Review what Radar found').click({ timeout:75000 });
  await button(p,'Looks right').click();
  await button(p,'Skip for now').click();
  await button(p,commit ? 'Save profile & open dashboard' : 'Save profile & continue').click();
  await p.waitForURL(commit ? /\/dashboard/ : /\/signup/);
}
async function free(p, expected) {
  phase = 'Activate ' + expected;
  await orKey(p).fill(key);
  await orKey(p).press('Enter');
  await p.waitForURL(new RegExp('/' + expected));
}
async function firstJobs(bid) {
  const jobs = await poll(async () => {
    const r = await sql("select kind,status,result->>'skipped' skipped,result->>'failed' failed from jobs where business_id=$1 and kind=any($2::text[])",[bid,['calendar.generate','brief.scan','visibility.run']]);
    return r.length >= 3 && r.every(j=>['done','failed'].includes(j.status)) && r;
  },'first jobs',90000);
  assert(jobs.every(j => j.status==='done' && !j.skipped && !j.failed), 'job statuses ' + JSON.stringify(jobs));
  assert.equal(new Set(jobs.map(j=>j.kind)).size,3);
  mark('Worker completed calendar, Brief and visibility without access skips');
}
async function pricing(p) {
  phase = 'Public pricing';
  await p.goto('/#pricing');
  const pricing = p.locator('#pricing');
  const text = await pricing.innerText();
  assert.match(text,/OpenRouter/i); assert.match(text,/\$0/); assert.match(text,/\$50/); assert.match(text,/\$1\b/);
  await fit(p,'pricing');
  const freeLink = pricing.locator('a[href*="free"]');
  await freeLink.focus();
  await p.keyboard.press('Enter');
  await p.waitForURL(/\/signup/);
  assert.equal(new URL(p.url()).searchParams.get('next'),'/start-trial?plan=free');
  assert.match(await p.locator('body').innerText(),/OpenRouter/);
  await fit(p,'signup');
  mark('Pricing, paid and free disclosure, keyboard CTA, signup intent at '+p.viewportSize().width+'px');
}
async function run() {
  console.log('Source', build, 'Chromium', browser.version());
  const p = await open();
  if (process.argv.includes('--direct')) await p.goto('/start-trial?plan=free');
  else await pricing(p);
  phase = 'Guest access';
  assert.equal((await p.request.get(api)).status(),401);
  assert.equal((await post(p,{openrouter:key})).status(),401);
  assert.equal((await p.request.delete(api)).status(),401);
  const owner = await register(p,'owner');
  assert.equal(new URL(p.url()).searchParams.get('plan'),'free');
  await orKey(p).waitFor();
  assert.equal(await p.locator('input[autocomplete=cc-number]').count(),0);
  assert.equal(await orKey(p).getAttribute('type'),'password');
  assert.equal(await elKey(p).getAttribute('type'),'password');
  assert.equal(await orKey(p).getAttribute('name'),null);
  assert.match(await p.locator('body').innerText(),/No card/i);
  await fit(p,'Free signup');
  mark('Guest denied, email signup and confirmation preserved Free, no payment form');
  phase = 'Plan tabs and input errors';
  await link(p,'AI included · $50/mo').press('Enter');
  await p.locator('input[autocomplete=cc-number]').waitFor();
  await link(p,'Free · Your key').press('Enter');
  await button(p,'Connect and start free').click();
  await p.getByRole('alert').filter({ hasText:/Enter an OpenRouter/ }).waitFor();
  assert(await orKey(p).evaluate(el=>el===document.activeElement));
  await orKey(p).fill('invalid');
  await button(p,'Connect and start free').click();
  await p.getByRole('alert').filter({ hasText:/valid OpenRouter/ }).waitFor();
  await orKey(p).fill(key); await elKey(p).fill('invalid');
  await button(p,'Connect and start free').click();
  await p.getByRole('alert').filter({ hasText:/ElevenLabs/ }).waitFor();
  assert.equal(await account(owner),undefined);
  mark('Keyboard plan switching, blank key focus, invalid OpenRouter and narration cannot activate');
  phase = 'Cross-origin and bounded input';
  for (const [body,headers,status] of [
    [{openrouter:key},{origin:'https://other.example.test'},403],
    [{openrouter:key, userId:owner},{},400],
    ['{bad' + key,{'content-type':'application/json'},400],
    ['x'.repeat(8193),{'content-type':'application/json'},413],
    [JSON.stringify({openrouter:key}),{'content-type':'text/plain'},400],
  ]) {
    const r = await post(p,body,headers);
    assert.equal(r.status(),status);
    assert.match(r.headers()['cache-control'],/no-store/);
    assert(!contains(await r.text()));
  }
  assert.equal(await account(owner),undefined);
  mark('Cross-origin, extra owner field, malformed, oversized and wrong content type rejected without key echo');
  await elKey(p).fill('');
  await free(p,'onboarding');
  const first = await account(owner);
  assert.equal(first.byok_mode,'connected'); assert.equal(first.status,'none');
  assert(!first.stripe_customer_id && !first.stripe_subscription_id && !first.trial_payment_intent_id && !first.ever_subscribed && !first.comp);
  assert(!contains(first.byok_keys_enc)); assert(decrypt(first.byok_keys_enc).openrouter===key);
  const status = await p.request.get(api);
  assert.match(status.headers()['cache-control'],/no-store/);
  assert.deepEqual(await status.json(),{ connected:true, elevenlabs:false, available:true, blocked:null });
  await p.reload(); await link(p,'Manage AI keys').click();
  await button(p,'Manage keys').click(); assert.equal(await orKey(p).inputValue(),'');
  await button(p,'Cancel').click();
  await p.goto('/onboarding');
  mark('Encrypted key, no Stripe or comp state, no-business management survives reload');
  await onboard(p,'fieldnote'+id+'.app',true);
  const business = await one('select id, status, autopilot from businesses where owner_id=$1',[owner]);
  const bid = business.id;
  assert.equal(business.status,'active'); assert(!business.autopilot?.enabled);
  assert.equal((await workspace(p,bid)).status(),200);
  mark('Pre-connected onboarding analysis, review, save, dashboard and automation off by default');
  await firstJobs(bid);
  phase = 'Automation';
  await p.goto('/settings?section=autopilot');
  await autopilot(p).waitFor();
  assert.equal(await autopilot(p).getAttribute('aria-checked'),'false');
  await autopilot(p).click();
  await poll(async () => (await autopilot(p).getAttribute('aria-checked')) === 'true', 'enable');
  const auto = await poll(async () => one("select status,result->>'skipped' skipped from jobs where business_id=$1 and kind='autopilot.run' and status in ('done','failed')",[bid]),'Autopilot job',90000);
  assert.equal(auto.status,'done'); assert(!auto.skipped);
  await p.reload(); await autopilot(p).waitFor();
  assert.equal(await autopilot(p).getAttribute('aria-checked'),'true');
  await autopilot(p).click();
  await poll(async () => (await autopilot(p).getAttribute('aria-checked')) === 'false','disable');
  mark('Owner toggled Autopilot on, worker ran it, setting persisted, switched off');
  phase = 'Key management';
  await p.goto('/settings?section=billing');
  await button(p,'Manage keys').click();
  await orKey(p).fill('invalid');
  await button(p,'Save changes').click();
  await p.getByRole('alert').filter({hasText:/valid OpenRouter/}).waitFor();
  assert((await account(owner)).byok_keys_enc === first.byok_keys_enc);
  await orKey(p).fill(replacement); await elKey(p).fill(voice);
  await button(p,'Save changes').click();
  await p.getByText('AI keys updated.').waitFor();
  const next = await account(owner);
  const stored = decrypt(next.byok_keys_enc);
  assert(stored.openrouter===replacement && stored.elevenlabs===voice);
  await p.reload();
  await p.getByText('ElevenLabs connected').waitFor();
  await p.setViewportSize({width:375,height:820});
  await button(p,'Manage keys').click();
  await fit(p,'mobile settings');
  assert.equal(await orKey(p).inputValue(),''); assert.equal(await elKey(p).inputValue(),'');
  await p.getByLabel('Remove the ElevenLabs key').check(); assert(await elKey(p).isDisabled());
  await button(p,'Save changes').click(); await p.getByText('AI keys updated.').waitFor();
  const saved = decrypt((await account(owner)).byok_keys_enc);
  assert(saved.openrouter===replacement && !saved.elevenlabs);
  assert(!contains(await p.evaluate(()=>JSON.stringify([localStorage,sessionStorage, document.documentElement.outerHTML]))));
  mark('Billing rejects bad replacement without mutation, rotates both keys, reload, mobile voice-only removal and browser storage');
  phase = 'Team';
  const member = await open(390);
  const uid = await seeded(member,'viewer');
  await sql("insert into members(business_id,user_id,email,role,status) values($1,$2,$3,'Viewer','active')",[bid,uid,mail('viewer')]);
  await login(member,'viewer');
  const view = await workspace(member,bid); assert.equal(view.status(),200);
  assert(!contains(await view.text())); assert.equal((await view.json()).role,'Viewer');
  await member.goto('/settings?section=autopilot'); await autopilot(member).waitFor(); assert(await autopilot(member).isDisabled());
  assert.equal((await (await member.request.get(api)).json()).connected,false);
  assert.equal((await post(member,{userId:owner,openrouter:key})).status(),400);
  assert.equal((await member.request.delete(api,{headers:{origin:base}})).status(),409);
  assert.equal((await p.request.delete(api,{headers:{origin:'https://other.example.test'}})).status(),403);
  assert.equal((await account(owner)).byok_mode,'connected');
  mark('Unpaid teammate can read workspace, cannot toggle Autopilot, read or mutate owner keys, cross-origin removal denied');
  phase = 'Disconnect / reconnect';
  await button(p,'Disconnect keys').click();
  await fit(p,'disconnect confirmation');
  assert.match(await p.locator('body').innerText(),/Social posts you already scheduled can still go out. Requests in progress may finish/i);
  await button(p,'Cancel').click(); assert.equal((await account(owner)).byok_mode,'connected');
  await button(p,'Disconnect keys').click();
  await button(p,'Disconnect and pause').click();
  await p.waitForURL(/\/start-trial/);
  const removed = await account(owner);
  assert(removed.byok_mode==='disconnected' && !removed.byok_keys_enc);
  assert.equal((await workspace(member,bid)).status(),402);
  assert.equal((await workspace(p,bid)).status(),402);
  await link(p,'Free · Your key').click();
  await p.waitForURL('/start-trial?plan=free');
  await orKey(p).waitFor();
  await fit(p,'phone free plan');
  await free(p,'dashboard');
  assert.equal((await workspace(p,bid)).status(),200);
  assert.equal((await workspace(member,bid)).status(),200);
  mark('Confirmed disconnect removes ciphertext, blocks owner and viewer, mobile reconnect restores both');
  const recorded = await sql("select row_to_json(v)::text as line from (select * from jobs where business_id=$1) v union all select row_to_json(v)::text from (select * from ai_calls where business_id=$1) v union all select row_to_json(v)::text from (select * from events where business_id=$1) v",[bid]);
  assert(!recorded.some(r=>contains(r.line)));
  mark('No synthetic key in job payloads, AI usage, events or workspace');
  await p.close(); await member.close();
  const guest = await open(390);
  if (!process.argv.includes('--direct')) await pricing(guest);
  await guest.goto('/start');
  await onboard(guest,'northbeam'+id+'.test',false);
  assert.equal((await guest.request.get(api)).status(),401);
  const pending = await register(guest,'pending');
  await guest.waitForURL('/start-trial');
  await link(guest,'Free · Your key').click();
  await free(guest,'dashboard');
  const activation = await one('select id,status,onboarding from businesses where owner_id=$1',[pending]);
  assert.equal(activation.status,'active'); assert(activation.onboarding.savedAt && activation.onboarding.committedAt);
  await firstJobs(activation.id);
  mark('Mobile guest analysis, saved profile, verification, trial to free plan, automatic commit and jobs');
  phase = 'Paid upgrade';
  assert.equal((await guest.request.delete(api,{headers:{origin:base}})).status(),200);
  await guest.goto('/start-trial');
  const used = (await sql('select fingerprint from trial_fingerprints')).map(r=>r.fingerprint);
  const stubCard = Array.from({length:10000},(_,i)=>String(i+1).padStart(16,'0')).find(n=>stubScenario(n)==='succeed' && !used.includes('fp_stub_'+n.slice(-4)));
  await guest.locator('[autocomplete=cc-number]').fill(stubCard);
  await guest.locator('[autocomplete=cc-exp]').fill('1235');
  await guest.locator('[autocomplete=cc-csc]').fill('123');
  await guest.locator('[autocomplete=postal-code]').fill('10001');
  await button(guest,'Pay $1 and start trial').click();
  await button(guest,'Open dashboard').click();
  await guest.waitForURL(/\/dashboard/);
  const paid = await account(pending);
  assert(!paid.byok_mode && !paid.byok_keys_enc && paid.status==='trialing' && paid.ever_subscribed);
  assert.equal((await post(guest,{openrouter:key})).status(),409);
  assert.equal((await workspace(guest,activation.id)).status(),200);
  mark('Explicit paid upgrade on stub Stripe clears disabled marker, trial grants access and rejects forced BYOK');
  assert.equal(leak.length,0,'leak locations '+leak.join(','));
  assert.equal(errors.length,0,'page error types '+errors.join(','));
  for (const suffix of ['web','worker']) assert(!contains(readFileSync('/tmp/radar-byok-q1-'+suffix+'.log','utf8')));
  mark('No page exceptions or synthetic keys in browser diagnostics, URLs, unrelated bodies, JSON or server logs');
  console.log('Passed', steps.length, 'groups. Source unchanged',build===fingerprint());
}
async function returning() {
  console.log('Source', build, 'Chromium', browser.version());
  const p = await open(320);
  phase = 'Google stub';
  await pricing(p);
  await button(p,'Continue with Google (local demo)').click();
  await p.waitForURL('/start-trial?plan=free');
  await orKey(p).waitFor();
  await fit(p,'Free Google signup');
  assert.equal(await p.locator('input[autocomplete=cc-number]').count(),0);
  mark('Mobile Google demo redirect preserves Free plan');
  phase = 'Bounded body';
  const oversized = await post(p,'x'.repeat(8193),{'content-type':'application/json'});
  assert.equal(oversized.status(),413);
  assert.equal((await post(p,{openrouter:key},{'sec-fetch-site':'cross-site'})).status(),403);
  assert.equal((await (await p.request.get(api)).json()).connected,false);
  mark('Over 8192 bytes returns 413 and cross-site request blocked');
  await p.close();
  const u = await open(390);
  const owner = await seeded(u,'returning');
  phase = 'Returning owner';
  await sql("insert into billing_accounts (user_id,status,ever_subscribed) values ($1,'canceled',true)",[owner]);
  await u.goto('/signup?next=%2Fstart-trial%3Fplan%3Dfree');
  await link(u,'Sign in').click();
  await u.locator('#signup-email').fill(mail('returning'));
  await u.locator('#signin-password').fill(pass);
  await button(u,'Sign in').click();
  await u.waitForURL('/start-trial?plan=free');
  await orKey(u).waitFor();
  await link(u,'AI included · $50/mo').press('Enter');
  await u.getByRole('heading',{name:'Restart your subscription'}).waitFor();
  await link(u,'Free · Your key').press('Enter');
  await free(u,'onboarding');
  const paid = await account(owner);
  assert(paid.status==='canceled' && paid.ever_subscribed && !paid.stripe_customer_id && !paid.trial_payment_intent_id && paid.byok_mode==='connected');
  mark('Sign-in from Free preserves plan intent, canceled subscriber switches from restart to Free keeping prior history');
  assert.equal(leak.length,0);
  assert.equal(errors.length,0,'page error types '+errors.join(','));
  console.log('Passed',steps.length,'groups. Source unchanged',build===fingerprint());
}
try { if (process.argv.includes('--returning')) await returning(); else await run(); }
catch(e) {
  console.error('Failed step',phase,'after',steps.length,'groups');
  const reason = String(e.message || e).split('\n').slice(0,6).join(' ');
  if (!contains(reason)) console.error(reason);
  console.error(e.stack.split('\n').filter(line=>line.includes('browser.mjs')).slice(-3).join('\n'));
  for(const c of browser.contexts()) for(const p of c.pages()) {
    const data = await p.locator('body').innerText({timeout:1000}).catch(()=>'');
    if (!contains(data)) console.error('Page',new URL(p.url()).pathname, data.replace(/\S+@example\.test/g,'REDACTED').slice(-420));
  }
  process.exitCode=1;
} finally { await browser.close(); await pool.end(); }
