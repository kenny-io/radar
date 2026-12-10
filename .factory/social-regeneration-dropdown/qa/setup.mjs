import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawnSync } from 'node:child_process';
import pg from 'pg';
import { createCanvas } from '@napi-rs/canvas';

const qa='.factory/social-regeneration-dropdown/qa',local=path.resolve(qa,'.local'),cluster=path.join(local,'postgres');
await fs.mkdir(local,{recursive:true,mode:0o700});
const pgBin='/opt/homebrew/opt/postgresql@16/bin';
const run=(bin,args)=>{const r=spawnSync(bin,args,{encoding:'utf8'});if(r.status!==0)throw Error(r.stderr||r.stdout||`${bin} failed`);return r;};
if(!await fs.stat(path.join(cluster,'PG_VERSION')).catch(()=>null))run(pgBin+'/initdb',['-D',cluster,'-U','postgres','-A','trust','--no-locale','-E','UTF8']);
const check=spawnSync(pgBin+'/pg_ctl',['-D',cluster,'status'],{encoding:'utf8'});
if(check.status!==0)run(pgBin+'/pg_ctl',['-D',cluster,'-l',path.join(local,'postgres.log'),'-o','-h 127.0.0.1 -p 55493 -c unix_socket_directories=','-w','start']);
const database='radar_social_regeneration_dropdown_qa',admin=new pg.Client({connectionString:'postgres://postgres@127.0.0.1:55493/postgres'});await admin.connect();
if(!(await admin.query('SELECT 1 FROM pg_database WHERE datname=$1',[database])).rowCount)await admin.query('CREATE DATABASE '+database);await admin.end();
const databaseUrl='postgres://postgres@127.0.0.1:55493/'+database;
const environment={PATH:process.env.PATH,HOME:process.env.HOME,TMPDIR:process.env.TMPDIR,NODE_ENV:'development',DATABASE_URL:databaseUrl,RADAR_DEV_STUBS:'1',RADAR_SOCIAL_PUBLISHING:'all',RADAR_BILLING:'off',RADAR_FAILURE_ALERTS:'off',RADAR_SECRET_KEY:'social-visuals-isolated-local-only',APP_URL:'http://localhost:3872',NEXT_DIST_DIR:'.next-social-dropdown-qa',NEXT_TELEMETRY_DISABLED:'1',STORAGE_DIR:path.relative(process.cwd(),path.join(local,'uploads'))};
const migrated=spawnSync(process.execPath,['--import','tsx','src/server/db/migrate.ts'],{env:environment,encoding:'utf8'});await fs.writeFile(qa+'/migration.log',migrated.stdout+migrated.stderr);if(migrated.status!==0)throw Error('QA migration failed; inspect ignored migration.log');
const db=new pg.Client({connectionString:databaseUrl});await db.connect();
const label='dropdown-'+Date.now(),users={},sessions={};
for(const role of ['Owner','Editor','Viewer','Outsider']){
 users[role]=(await db.query('INSERT INTO users(name,email,email_verified_at) VALUES($1,$2,now()) RETURNING id,email',['Social Visuals QA '+role,label+'-'+role.toLowerCase()+'@test.local'])).rows[0];
 const token=crypto.randomBytes(32).toString('base64url');sessions[role]=token;await db.query("INSERT INTO sessions(id,user_id,expires_at) VALUES($1,$2,now()+interval '1 day')",[crypto.createHash('sha256').update(token).digest('hex'),users[role].id]);
}
const profile={domain:'regeneration-dropdown-qa.test',business:{name:'Thally QA',description:'Keep product documentation useful after each software change.',offerings:['Documentation sites','Source drift checks'],industry:'Developer tools',positioning:'Documentation maintenance for software teams',differentiators:['Changes are reviewed before publication']},audience:{segments:['Software teams'],buyers:['Documentation owners'],needs:['Keep documentation accurate','Review changed source material'],competitors:[]},keywords:{list:[{kw:'documentation maintenance',priority:true}]},brand:{logo:null,primary:'#17181C',secondary:'#EF6A2E',voice:'Plain and practical',language:'English (US)',markets:['United States']}};
const businesses=[];
for(const domain of ['regeneration-dropdown-qa.test','other-social-qa.test']){
 const b=(await db.query("INSERT INTO businesses(owner_id,domain,status,profile,timezone,social_auto) VALUES($1,$2,'active',$3,'UTC',$4) RETURNING id",[users.Owner.id,domain,{...profile,domain,business:{...profile.business,name:domain==='regeneration-dropdown-qa.test'?'Thally QA':'Other Social QA'}},{on:false,platforms:['x','linkedin'],style:'branded',time:'08:00',post:'library'}])).rows[0];businesses.push(b.id);for(const role of ['Owner','Editor','Viewer'])await db.query("INSERT INTO members(business_id,user_id,email,role,status) VALUES($1,$2,$3,$4,'active')",[b.id,users[role].id,users[role].email,role]);
}
const key=crypto.createHash('sha256').update(environment.RADAR_SECRET_KEY).digest();
function encrypted(data){const iv=crypto.randomBytes(12),c=crypto.createCipheriv('aes-256-gcm',key,iv),buf=Buffer.concat([c.update(JSON.stringify(data)),c.final()]);return ['v1',iv.toString('base64'),c.getAuthTag().toString('base64'),buf.toString('base64')].join('.');}
const accounts={};
for(const ch of ['x','li_profile','li_page'])accounts[ch]=(await db.query("INSERT INTO social_accounts(business_id,ch,remote_id,name,handle,tokens_enc,expires_at,connected_by) VALUES($1,$2,$3,$4,$5,$6,now()+interval '30 days',$7) RETURNING id",[businesses[0],ch,'synthetic-'+ch,'Synthetic '+ch,ch==='x'?'@syntheticqa':null,encrypted({stub:true,access_token:'synthetic-local-'+ch,refresh_token:'synthetic-refresh',expires_at:Date.now()+30*864e5,scope:ch==='x'?'tweet.write':'w_member_social w_organization_social'}),users.Owner.id])).rows[0].id;
const cv=createCanvas(1200,628),ctx=cv.getContext('2d');ctx.fillStyle='#f4f0ea';ctx.fillRect(0,0,1200,628);ctx.fillStyle='#17181c';ctx.font='60px sans-serif';ctx.fillText('Saved original graphic',76,180);const png=cv.toBuffer('image/png'),assetKey=businesses[0]+'/social/original.png',assetPath=path.join(process.cwd(),environment.STORAGE_DIR,assetKey);await fs.mkdir(path.dirname(assetPath),{recursive:true});await fs.writeFile(assetPath,png);await fs.writeFile(assetPath+'.type','image/png');
const originalImage='/api/files/'+assetKey;
const post=k=>({text:`Original ${k} caption. Documentation changes deserve a review before publication.`,style:'branded',seed:1,imageUrl:originalImage,imageMeta:{bytes:png.length,type:'image/png'},copiedAt:null,v:0,mediaRevision:0});
const pack=(id,posts)=>({id,name:'Documentation maintenance after every merge',headline:'Keep product documentation useful after every merge',source:{kind:'idea',label:'Review documentation after source changes'},grounding:{brief:'Synthetic source: product changes should be reviewed against documentation before publication. Thally provides documentation sites and source drift checks.',link:null},created:'2026-12-10',style:'branded',custom:'',voice:'',auto:false,order:Object.keys(posts),posts});
const packs={both:pack('qa-both',{x:post('X'),linkedin:post('LinkedIn')}),missing:pack('qa-missing',{x:post('X')}),custom:{...pack('qa-custom',{x:{...post('X'),author:'user'},linkedin:{...post('LinkedIn'),author:'user'}}),source:{kind:'custom',label:'User-written synthetic post'},name:'Written by the user'},media:pack('qa-media',{x:post('X'),linkedin:post('LinkedIn'),youtube:{...post('YouTube'),video:{url:'/api/files/'+businesses[0]+'/social/saved-video.mp4',meta:{bytes:3000,type:'video/mp4'},durationSec:20,width:1080,height:1920}},instagram:{...post('Instagram'),slides:[{url:originalImage,meta:{bytes:png.length,type:'image/png'},alt:'Saved synthetic slide'}]},tiktok:{...post('TikTok'),mediaGeneration:{id:'synthetic-pending',requestId:'synthetic-pending',format:'video',status:'rendering',reason:'Synthetic pending explainer',overridden:false}}})};
for(const p of Object.values(packs))await db.query('INSERT INTO social_packs(id,business_id,data) VALUES($1,$2,$3) ON CONFLICT(id) DO UPDATE SET business_id=$2,data=$3',[p.id,businesses[0],p]);
await fs.writeFile(path.join(local,'fixture.json'),JSON.stringify({databaseUrl,environment,users,sessions,businesses,accounts,packs,originalImage}),{mode:0o600});await db.end();console.log('Prepared isolated local PostgreSQL55493/social visuals QA fixtures and stub-only environment.');
