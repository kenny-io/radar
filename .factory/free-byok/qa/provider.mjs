// Run with node --import tsx on a disposable local byok_qa database. All HTTP is intercepted in memory.
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
const uri = new URL(process.env.DATABASE_URL);
assert.equal(uri.hostname,'127.0.0.1'); assert.equal(uri.pathname,'/byok_qa');
const marker = () => randomBytes(20).toString('hex');
const house = marker();
const key = () => 'sk-or-v1-' + marker();
const a = key(), b = key(), voice = 'sk_' + marker();
Object.assign(process.env,{RADAR_DEV_STUBS:'0',RADAR_FAILURE_ALERTS:'off',OPENROUTER_API_KEY:house,ANTHROPIC_API_KEY:marker(),OPENAI_API_KEY:marker(),ELEVENLABS_API_KEY:marker()});
const sent = [], credentialName = k => k === a ? 'first' : k === b ? 'second' : k === house ? 'managed' : k === voice ? 'voice' : 'unknown';
let reject = false;
globalThis.fetch = async (url, options) => {
  const headers = new Headers(options.headers);
  const token = headers.get('authorization')?.slice(7) || headers.get('xi-api-key');
  const u = new URL(url);
  const content = JSON.parse(options.body || '{}');
  if (u.pathname === '/api/v1/key') return Response.json({data:{label:'QA'}});
  if (u.pathname === '/v1/user/subscription') return Response.json({tier:'trial'});
  sent.push([u.hostname, u.pathname, credentialName(token), content.messages?.at(-1)?.content]);
  if (reject || u.hostname==='api.elevenlabs.io') return new Response('No balance ' + token,{status:401});
  if (u.pathname.endsWith('/images')) return Response.json({data:[{b64_json:'eA=='}],usage:{cost:.05}});
  return Response.json({choices:[{message:{content:'OK'},finish_reason:'stop'}],usage:{prompt_tokens:8,completion_tokens:3,cost:.005}});
};
const { pool } = await import('../../../src/server/db/index.ts');
const { saveByok,disconnectByok } = await import('../../../src/server/billing/byok.ts');
const { run } = await import('../../../src/server/ai/index.ts');
const { generatePhotoRaw } = await import('../../../src/server/services/images.ts');
const { askEngine } = await import('../../../src/server/services/visibility/engines.ts');
const { narrationFor } = await import('../../../src/server/services/social/media/narration.ts');
const one = async (...args) => (await pool.query(...args)).rows[0];
const users = [], businesses = [];
async function fixture() {
  const {id} = await one("insert into users(name,email,email_verified_at) values ('Fixture',$1,now()) returning id",[marker()+'@example.test']);
  users.push(id);
  const biz = await one("insert into businesses(owner_id,domain,status,profile) values ($1,$2,'active','{}') returning id",[id,marker()+'.test']);
  businesses.push(biz.id);
  return { id, bid:biz.id };
}
const call = (o,prompt,beforeAttempt) => run('writing',{purpose:'social.post',prompt,beforeAttempt},{businessId:o.bid,retries:0});
const img = o => generatePhotoRaw({bid:o.bid,kind:'social',style:'illustration',w:500,h:500,name:'QA',headline:'QA',seed:1,brand:{primary:'#123',secondary:'#234'}});
const narration = (o,guard=async()=>{}) => narrationFor(o.bid,{scenes:[{narration:'test'}]},guard,new AbortController().signal);
try {
  const [first,second,managed] = await Promise.all([fixture(),fixture(),fixture()]);
  await saveByok(first.id,{openrouter:a,elevenlabs:voice});
  await saveByok(second.id,{openrouter:b});
  await Promise.all([call(first,'first'),call(second,'second'),call(managed,'managed')]);
  assert.equal(sent.length,3);
  assert(sent.every(([host,path,who,message])=>host==='openrouter.ai' && path==='/api/v1/chat/completions' && who===message));
  await img(second); assert.equal(sent.at(-1)[2],'second');
  for (const engine of ['ChatGPT','Gemini','Claude','Perplexity','Grok']) {
    await askEngine(engine,'test',{stub:{bid:first.bid}}); assert.equal(sent.at(-1)[2],'first');
  }
  console.log('PASS database-owner routing, concurrent managed and two customers, image, all visibility engines');
  const earlier = sent.length;
  await assert.rejects(narration(second),e=>e.code==='media_voice_config');
  assert.equal(sent.length,earlier);
  await assert.rejects(narration(first));
  assert.equal(sent.at(-1)[2],'voice');
  console.log('PASS own narration credential and absent-key failure');
  reject=true;
  const count = sent.length;
  await assert.rejects(call(first,'reject'),e=>e.code==='byok_unavailable'&&!e.message.includes(a));
  await assert.rejects(img(first));
  await assert.rejects(askEngine('Claude','reject',{stub:{bid:first.bid}}));
  assert.equal(sent.length,count+3); assert(sent.slice(count).every(x=>x[2]==='first'));
  reject=false; await call(managed,'managed'); assert.equal(sent.at(-1)[2],'managed');
  await new Promise(r=>setTimeout(r,150));
  const logs = (await pool.query('select * from ai_calls where business_id=any($1::uuid[])',[businesses])).rows;
  const owned = logs.filter(r=>r.business_id!==managed.bid);
  assert(owned.length>=11 && owned.every(r=>r.provider.endsWith('-byok') && r.cost_usd===0));
  assert([a,b,voice,house].every(k=>!JSON.stringify(logs).includes(k)));
  console.log('PASS revoked auth does not fall through, poison managed state or leak via AI accounting');
  const before = sent.length;
  const race = await call(first,'reserved',async()=>{await disconnectByok(first.id)}).then(()=>true,()=>false);
  console.log('New dispatch after disconnect during admission:', sent.length-before, 'provider success',race);
  await assert.rejects(call(first,'post-disconnect'));
  const afterText = sent.length;
  await saveByok(second.id,{elevenlabs:voice});
  await assert.rejects(narration(second,async()=>{ await disconnectByok(second.id) }));
  console.log('Voice dispatch after disconnect during guard:',sent.length-afterText);
  assert.equal(afterText,before,'A key was used after disconnection completed during beforeAttempt');
  assert.equal(sent.length,afterText,'A voice key was used after disconnect completed during the narration guard');
  assert(!race);
  await saveByok(first.id,{openrouter:a,elevenlabs:voice});
  await saveByok(second.id,{openrouter:b});
  await one('update billing_accounts dest set byok_keys_enc=src.byok_keys_enc from billing_accounts src where dest.user_id=$1 and src.user_id=$2',[second.id,first.id]);
  for (const run of [()=>call(second,'copy'),()=>img(second),()=>askEngine('Claude','copy',{stub:{bid:second.bid}}),()=>narration(second)]) {
    await assert.rejects(run(),e=>e.code==='byok_unavailable');
  }
  assert.equal(sent.length,afterText);
  await disconnectByok(second.id);
  process.env.RADAR_BYOK='off';
  await assert.rejects(saveByok(second.id,{openrouter:b}),e=>e.code==='byok_disabled');
  await saveByok(first.id,{openrouter:a});
  await call(first,'first');
  assert.equal(sent.at(-1)[2],'first');
  await disconnectByok(first.id);
  console.log('PASS copied envelope fails closed for text, images, visibility and voice. Paused enrollment allows current routing, key rotation and removal only.');

} finally {
  await new Promise(r=>setTimeout(r,150));
  await pool.query('delete from ai_calls where business_id=any($1::uuid[])',[businesses]);
  await pool.query('delete from businesses where id=any($1::uuid[])',[businesses]);
  await pool.query('delete from users where id=any($1::uuid[])',[users]);
  await pool.end();
}
