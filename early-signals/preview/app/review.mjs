import {readFileSync,writeFileSync,renameSync} from 'node:fs';
import {join} from 'node:path';
import {brotliDecompressSync} from 'node:zlib';
import {download} from './download.mjs';
import {parse} from './parse.mjs';
const domain=u=>u.hostname.toLowerCase().replace(/^www\./,'');
export function declaredFeed(html,website){
 const origin=new URL(website);
 for(const m of html.slice(0,160000).matchAll(/<link\s[^<>]{1,1400}>/ig)){
  const node=m[0];
  if(!/\brel\s*=\s*["']alternate["']/i.test(node)||!/\btype\s*=\s*["']application\/(?:rss|atom)\+xml["']/i.test(node))continue;
  const link=node.match(/\bhref\s*=\s*["']([^<>"']{1,900})["']/i)?.[1];
  if(!link||/comment|password|token=|secret=|key=|auth=/i.test(link))continue;
  try{
   const u=new URL(link.replaceAll('&amp;','&'),origin);
   if(u.protocol==='https:'&&!u.port&&!u.username&&!u.password&&domain(u)===domain(origin))return u.href;
  }catch{}
 }
}
// Discovery is read-only. It cannot add a publisher to the live alert set.
export function makeReview(path,skip=new Set()){
 const data=Object.keys(process.env).filter(k=>/^NEWSPAPER_REVIEW_BR_\d\d$/.test(k)).sort().map(k=>process.env[k]).join('');
 const raw=JSON.parse(data?brotliDecompressSync(Buffer.from(data,'base64')):readFileSync('reserve.json'));
 const rows=raw.map(([cc,name,url,kind],i)=>({id:'c'+i,cc,name,url,kind})).filter(r=>!skip.has(r.url.replace(/\/+$/,'')));
 const file=join(path,'review.json');let status={};
 try{status=JSON.parse(readFileSync(file))}catch{}
 const queue=rows.filter(r=>!status[r.id]);
 let working=false;
 async function next(){
  if(working||!queue.length)return;
  working=true;
  const r=queue.shift(),s={at:Date.now(),state:'error'};
  try{
   let v=await download(r.url);let test=r.url;
   if(v.code===200&&r.kind==='web'){
    const alt=declaredFeed(v.text,r.url);
    if(alt&&alt!==r.url){test=alt;v=await download(alt)}
   }
   s.code=v.code;
   if(v.code===200){
    const kind=test!==r.url?'rss':r.kind;
    const hits=parse(v.text,{...r,kind,url:test});
    s.state=hits.length?(hits[0].ts>Date.now()-36*3600000?'candidate':'old'):'empty';
    if(hits.length){s.latest=hits[0].ts;s.type=kind}
   }else if([403,401,429,451].includes(v.code))s.state='restricted';
  }catch{}finally{
   status[r.id]=s;working=false;
   writeFileSync(file+'.tmp',JSON.stringify(status));renameSync(file+'.tmp',file);
  }
 }
 const run=()=>{const step=()=>next().catch(()=>console.warn('Review deferred'));step();return setInterval(step,21000)};
 function page(cc,q,state,offset){
  const filtered=rows.filter(r=>(!cc||r.cc===cc)&&(!q||(r.name+' '+r.url).toLowerCase().includes(q.toLowerCase()))&&(!state||(status[r.id]?.state||'waiting')===state));
  return {total:filtered.length,checked:rows.filter(r=>status[r.id]).length,registrySize:rows.length,items:filtered.slice(offset,offset+35).map(r=>({...r,state:'waiting',...status[r.id],review:true}))};
 }
 return {run,page};
}
