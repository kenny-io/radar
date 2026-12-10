import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import pg from 'pg';
import { chromium } from 'playwright';
const dir='.factory/social-visuals-regeneration/qa',f=JSON.parse(await fs.readFile(dir+'/.local/fixture.json','utf8')),base=f.environment.APP_URL,bid=f.businesses[0],db=new pg.Client({connectionString:f.databaseUrl});await db.connect();
for(const [ratio,k]of [['landscape','linkedin'],['square','instagram'],['portrait','tiktok']]){
 const id='qa-aspect-'+ratio,source=dir+'/graphics/thally-'+ratio+'-long.png',key=bid+'/social/aspect-'+ratio+'.png',file=path.join(process.cwd(),f.environment.STORAGE_DIR,key),buf=await fs.readFile(source);await fs.writeFile(file,buf);await fs.writeFile(file+'.type','image/png');const p=structuredClone(f.packs.both);p.id=id;p.name='Aspect '+ratio+' full graphic';p.order=[k];p.posts={[k]:{...p.posts.x,text:'Synthetic full-graphic preview.',imageUrl:'/api/files/'+key,imageMeta:{bytes:buf.length,type:'image/png'}}};await db.query('INSERT INTO social_packs(id,business_id,data) VALUES($1,$2,$3) ON CONFLICT(id) DO UPDATE SET data=$3',[id,bid,p]);
}
const p=structuredClone(f.packs.both);p.id='qa-aspect-fallback';p.name='Aspect fallback bundled font';p.order=['linkedin'];p.posts={linkedin:{...p.posts.linkedin,imageUrl:null}};await db.query('INSERT INTO social_packs(id,business_id,data) VALUES($1,$2,$3) ON CONFLICT(id) DO UPDATE SET data=$3',[p.id,bid,p]);await db.end();
const browser=await chromium.launch({headless:true}),results=[],errors=[];
try{for(const width of [1440,390]){
 const c=await browser.newContext({viewport:{width,height:1000},reducedMotion:'reduce'});await c.addCookies([{name:'radar_session',value:f.sessions.Owner,url:base},{name:'radar_biz',value:bid,url:base}]);
 const page=await c.newPage();page.setDefaultTimeout(20000);page.on('pageerror',e=>errors.push(e.message));
 await page.addInitScript(()=>{window.__qaCanvasFonts=[];const fill=CanvasRenderingContext2D.prototype.fillText;CanvasRenderingContext2D.prototype.fillText=function(...args){if(window.__qaCanvasFonts.length<1000)window.__qaCanvasFonts.push(this.font);return fill.apply(this,args);};});
 try{
  await page.goto(base+'/social?q=Aspect',{waitUntil:'domcontentloaded'});await page.getByRole('heading',{name:'Content library',exact:true}).waitFor();await page.evaluate(()=>document.fonts.ready);
  const details=[];
  for(const [ratio,dims]of [['landscape',[1200,628]],['square',[1200,1200]],['portrait',[1080,1920]]]){
   const card=page.getByRole('article',{name:'Aspect '+ratio+' full graphic',exact:true}),img=card.locator('img').first();await card.scrollIntoViewIfNeeded();await img.evaluate(el=>el.complete&&el.naturalWidth?Promise.resolve():new Promise(resolve=>el.addEventListener('load',resolve,{once:true})));
   const detail=await img.evaluate(el=>({width:el.naturalWidth,height:el.naturalHeight,objectFit:getComputedStyle(el).objectFit,overlays:el.parentElement.children.length-1,imageBox:{width:el.getBoundingClientRect().width,height:el.getBoundingClientRect().height},frame:{width:el.parentElement.getBoundingClientRect().width,height:el.parentElement.getBoundingClientRect().height}}));assert.deepEqual([detail.width,detail.height],dims);assert.equal(detail.objectFit,'contain');assert.equal(detail.overlays,0);assert(detail.imageBox.width<=detail.frame.width+1&&detail.imageBox.height<=detail.frame.height+1,'Image element must be constrained inside the thumbnail, so contain can preserve the complete graphic');details.push({ratio,...detail});
  }
  await page.getByRole('article',{name:'Aspect fallback bundled font',exact:true}).scrollIntoViewIfNeeded();await page.locator('canvas').first().waitFor({state:'attached'});await page.waitForFunction(()=>window.__qaCanvasFonts.length>0);
  const fonts=await page.evaluate(()=>({loaded:document.fonts.status,cssFamily:getComputedStyle(document.documentElement).getPropertyValue('--font-geist-sans').trim(),drawn:[...new Set(window.__qaCanvasFonts)]}));assert.equal(fonts.loaded,'loaded');const family=fonts.cssFamily.split(',')[0].replace(/["']/g,'').trim();assert(family);assert(fonts.drawn.some(font=>font.includes(family)));
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);await page.evaluate(()=>scrollTo(0,0));await page.screenshot({path:dir+`/library-${width}.png`,fullPage:true});results.push({name:'SOC-AC1/2 Full landscape/square/portrait library and bundled browser font '+width,pass:true,details,fonts});
 }catch(e){results.push({name:'SOC-AC1/2 Full library and browser font '+width,pass:false,error:e.stack});}finally{await c.close();}console.log(JSON.stringify(results.at(-1)));
}}finally{await browser.close();}
results.push({name:'No library browser runtime errors',pass:errors.length===0,errors});await fs.writeFile(dir+'/browser-library-results.json',JSON.stringify({at:new Date().toISOString(),base,fixture:'Synthetic source files produced by actual server renderer and genuine local authenticated workspace',results},null,2));process.exitCode=results.some(r=>!r.pass)?1:0;
