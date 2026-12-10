import fs from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { createCanvas, loadImage, GlobalFonts } from '@napi-rs/canvas';
const dir='.factory/social-visuals-regeneration/qa',f=JSON.parse(await fs.readFile(dir+'/.local/fixture.json','utf8'));
if(!process.env.QA_RENDER_CHILD){const r=spawnSync(process.execPath,['--import','tsx',process.argv[1]],{env:{...f.environment,QA_RENDER_CHILD:'1'},stdio:'inherit'});process.exit(r.status??1);}
const {renderTemplatePng,GRAPHIC_FONT_FAMILY}=await import('../../../src/server/services/images.ts');
const {drawVisual}=await import('../../../src/lib/visual.ts');
await fs.mkdir(dir+'/graphics',{recursive:true});
const palettes={thally:{primary:'#17181C',secondary:'#EF6A2E'},light:{primary:'#FCFCFC',secondary:'#E5E5E5'},dark:{primary:'#050505',secondary:'#111111'},lowcontrast:{primary:'#B9B9BD',secondary:'#BEBEC2'}};
const ratios={landscape:[1200,628],square:[1200,1200],portrait:[1080,1920]};
const headlines={normal:'Keep product documentation useful after every merge',long:'Keep product documentation useful after every merge, even when the product changes faster than your team can review it',pathological:'DocumentationSourceOwnershipAndReview'.repeat(14)};
const results=[],outputs=[];const hash=b=>crypto.createHash('sha256').update(b).digest('hex');
function luminance(rgb){const c=rgb.map(v=>{const n=v/255;return n<=.04045?n/12.92:((n+.055)/1.055)**2.4});return .2126*c[0]+.7152*c[1]+.0722*c[2];}
const swatch=createCanvas(1,1),sw=swatch.getContext('2d');
function fgRgb(color){sw.clearRect(0,0,1,1);sw.fillStyle=color;sw.fillRect(0,0,1,1);return [...sw.getImageData(0,0,1,1).data].slice(0,3);}
for(const [brandName,brand]of Object.entries(palettes))for(const [ratio,[w,h]]of Object.entries(ratios))for(let seed=0;seed<4;seed++)for(const [headlineKind,headline]of Object.entries(headlines)){
 const opts={w,h,style:'branded',brand,headline,seed,name:'Thally QA'};const png=renderTemplatePng(opts);
 assert(GlobalFonts.has(GRAPHIC_FONT_FAMILY));
 const canvas=createCanvas(w,h),ctx=canvas.getContext('2d'),fill=ctx.fillText.bind(ctx),calls=[];
 ctx.fillText=(text,x,y,...rest)=>{const m=ctx.measureText(String(text)),box={left:x-m.actualBoundingBoxLeft,right:x+m.actualBoundingBoxRight,top:y-m.actualBoundingBoxAscent,bottom:y+m.actualBoundingBoxDescent};const sx=Math.min(w-1,Math.max(0,Math.ceil(box.left+1))),sy=Math.min(h-1,Math.max(0,Math.ceil(box.top+1))),background=[...ctx.getImageData(sx,sy,1,1).data].slice(0,3),fg=fgRgb(ctx.fillStyle),a=luminance(background),b=luminance(fg),contrast=(Math.max(a,b)+.05)/(Math.min(a,b)+.05);calls.push({text,font:ctx.font,box,contrast});return fill(text,x,y,...rest);};
 drawVisual(ctx,{...opts,fontFamily:`"${GRAPHIC_FONT_FAMILY}", sans-serif`});
 const checks={textVisible:calls.length>1,bounds:calls.every(c=>c.box.left>=-1&&c.box.right<=w+1&&c.box.top>=-1&&c.box.bottom<=h+1),contrast:calls.every(c=>c.contrast>=4.5),sameAsProductionExport:hash(canvas.toBuffer('image/png'))===hash(png)};
 results.push({brand:brandName,ratio,seed,headlineKind,pass:Object.values(checks).every(Boolean),checks,minContrast:Math.min(...calls.map(c=>c.contrast)),smallestTextPx:Math.min(...calls.map(c=>Number(/([\d.]+)px/.exec(c.font)?.[1]||0))),...(Object.values(checks).some(v=>!v)?{calls}:{} )});
 if(headlineKind==='long'&&seed===Object.keys(palettes).indexOf(brandName)||brandName==='thally'&&headlineKind==='pathological'&&seed===0){const filename=`${brandName}-${ratio}-${headlineKind}.png`;await fs.writeFile(dir+'/graphics/'+filename,png);outputs.push({filename,brand:brandName,ratio,kind:headlineKind,w,h,sha256:hash(png)});}
}
const sheet=createCanvas(1600,Math.ceil(outputs.length/3)*410),s=sheet.getContext('2d');s.fillStyle='#eeeae2';s.fillRect(0,0,sheet.width,sheet.height);s.font=`22px "${GRAPHIC_FONT_FAMILY}"`;s.fillStyle='#17181c';
for(let i=0;i<outputs.length;i++){const o=outputs[i],image=await loadImage(await fs.readFile(dir+'/graphics/'+o.filename)),x=(i%3)*530+10,y=Math.floor(i/3)*410+10,scale=Math.min(510/o.w,350/o.h);s.drawImage(image,x+(510-o.w*scale)/2,y,o.w*scale,o.h*scale);s.fillStyle='#17181c';s.fillText(o.brand+' / '+o.ratio+' / '+o.kind,x,y+385);}
await fs.writeFile(dir+'/graphics/contact-sheet.png',sheet.toBuffer('image/png'));
await fs.writeFile(dir+'/graphics-results.json',JSON.stringify({at:new Date().toISOString(),fontFamily:GRAPHIC_FONT_FAMILY,total:results.length,passed:results.filter(r=>r.pass).length,results,outputs},null,2));
console.log(JSON.stringify({total:results.length,passed:results.filter(r=>r.pass).length,failed:results.filter(r=>!r.pass).map(r=>({brand:r.brand,ratio:r.ratio,seed:r.seed,headlineKind:r.headlineKind,checks:r.checks})),exports:outputs.length,fontRegistered:GlobalFonts.has(GRAPHIC_FONT_FAMILY)}));
process.exit(results.some(r=>!r.pass)?1:0);
