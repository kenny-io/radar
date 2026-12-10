import fs from 'node:fs/promises';
import pg from 'pg';
const dir='.factory/social-regeneration-dropdown/qa',fixture=JSON.parse(await fs.readFile(dir+'/.local/fixture.json','utf8'));
if(new URL(process.env.DATABASE_URL).pathname!=='/radar_social_regeneration_dropdown_qa')throw Error('Refusing a non-QA database');
const [id,mode='normal']=process.argv.slice(2),db=new pg.Client({connectionString:process.env.DATABASE_URL});await db.connect();
const row=(await db.query('SELECT * FROM jobs WHERE id=$1',[id])).rows[0];if(!row||row.kind!=='social.regeneratePack')throw Error('Only selected social regeneration jobs are allowed');
if(!fixture.businesses.includes(row.business_id))throw Error('Job is outside the synthetic fixture');
const capture={mode,requestedStyle:row.payload.style,aiRequests:[],imageRequests:[],injected:false};
const {ai}=await import('../../../src/server/ai/index.ts');
const {env}=await import('../../../src/server/env.ts');
const actualAi=ai.run.bind(ai);let calls=0;
const cookie='radar_session='+fixture.sessions.Owner+'; radar_biz='+row.business_id;
async function edit(){
 if(capture.injected)return;capture.injected=true;
 const response=await fetch(fixture.environment.APP_URL+'/api/b/'+row.business_id+'/act',{method:'POST',headers:{cookie,'content-type':'application/json','x-radar-client':'2'},body:JSON.stringify({action:'social.text',input:{packId:row.payload.packId,platform:'x',text:'A real synthetic owner edit made while regeneration was running. Keep this exact text.'}})});
 if(!response.ok)throw Error('Synthetic late edit was refused: '+response.status);
}
ai.run=async(...args)=>{
 const input=args[1];capture.aiRequests.push({purpose:input.purpose,prompt:input.prompt,platform:input.stubContext?.platform});
 const result=await actualAi(...args);calls++;
 if(mode==='fail-text'&&calls===2)throw Error('Synthetic provider failure after the first caption was generated');
 if(mode==='late-text-edit'&&calls===1)await edit();
 if(mode==='late-posted'&&calls===1){capture.injected=true;await db.query("UPDATE social_pubs SET status='posted',posted_at=now() WHERE business_id=$1 AND sid=$2",[row.business_id,'s:'+row.payload.packId+':x']);}
 return result;
};
const actualWrite=fs.writeFile.bind(fs);let imageWrites=0;
fs.writeFile=async(file,...args)=>{
 if(String(file).includes('/uploads/')&&String(file).endsWith('.png')){
  imageWrites++;
  if(mode==='fail-image'&&imageWrites===2){capture.injected=true;throw Error('Synthetic storage failure before the second graphic');}
  if(mode==='late-image-caption-edit'&&imageWrites===1)await edit();
 }
 return actualWrite(file,...args);
};
const actualFetch=globalThis.fetch;
if(mode.startsWith('capture-image-model')){
 env.devStubs=false;env.openaiKey='synthetic-qa-image-key';env.openrouterKey='';env.xaiKey='';
 globalThis.fetch=async(url,options={})=>{
  if(String(url)==='https://api.openai.com/v1/images/generations'){
   capture.imageRequests.push(JSON.parse(options.body));
   if(mode==='capture-image-model-fail')return new Response(JSON.stringify({error:{message:'Synthetic provider rejection'}}),{status:503,headers:{'content-type':'application/json'}});
   const png=await fs.readFile(process.cwd()+'/'+fixture.environment.STORAGE_DIR+'/'+fixture.originalImage.slice('/api/files/'.length));
   return new Response(JSON.stringify({data:[{b64_json:png.toString('base64')}]}),{status:200,headers:{'content-type':'application/json'}});
  }
  if(String(url).startsWith(fixture.environment.APP_URL))return actualFetch(url,options);
  throw Error('QA blocked an unexpected external request');
 };
}
await import('../../../src/server/services/social/jobs.ts');
const {runJobNow}=await import('../../../src/server/jobs/queue.ts');
try{
 const claimed=await db.query("UPDATE jobs SET status='running',attempts=attempts+1,locked_by='qa-selected-job',locked_at=now() WHERE id=$1 AND business_id=$2 AND status='queued' RETURNING id",[id,row.business_id]);
 if(claimed.rowCount!==1)throw Error('Selected QA job could not be claimed');
 await runJobNow(id);
 const result=(await db.query('SELECT status,result,error,progress FROM jobs WHERE id=$1',[id])).rows[0];
 await actualWrite(dir+'/.local/job-'+id+'.json',JSON.stringify({capture,result},null,2));
 console.log(JSON.stringify({jobId:id,status:result.status,result:result.result,mode,aiCalls:capture.aiRequests.length,imageCalls:capture.imageRequests.length,injected:capture.injected}));
}finally{fs.writeFile=actualWrite;globalThis.fetch=actualFetch;await db.end();const {pool}=await import('../../../src/server/db/index.ts');await pool.end();}
// The production queue's timeout Promise intentionally outlives a successful inline run; this one-shot harness exits.
process.exit(0);
