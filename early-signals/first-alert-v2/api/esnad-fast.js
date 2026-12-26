'use strict';
// Fixed public monitor, read-only. No forwarding client strings, headers, or credentials.
const {clean,cleanHeadline,link,build}=require('../esnad-ui/model');
const {signals}=require('../esnad-ui/signals');
const base='https://esnad-signals-preview.up.railway.app/sanad-v2/api/feed';
const cap=256*1024;
const seconds=5;
async function snapshot(suffix){
 const res=await fetch(base+suffix,{redirect:'error',headers:{Accept:'application/json'},signal:AbortSignal.timeout(2800)});
 if(res.status!==200||!res.body||Number(res.headers.get('content-length'))>cap){
   await res.body?.cancel();throw Error('unavailable');
 }
 let size=0,buf=[];
 for await(const chunk of res.body){if((size+=chunk.byteLength)>cap)throw Error('oversize');buf.push(chunk);}
 return JSON.parse(Buffer.concat(buf,size).toString('utf8'));
}
function normalize(p,now=Date.now(),span=21600000){
 const stats=p?.stats;
 const recent=t=>Number.isSafeInteger(t)&&t<=now&&t>now-300000;
 if(!Array.isArray(p?.items)||!recent(stats?.lastFetch)||!recent(stats?.evaluation?.lastCheck))return null;
 const start=stats.start;
 const rows=[],byURL=new Map();
 for(const r of p.items.slice(0,35)){
   if(!r||!['tg','rss','social'].includes(r.kind)||r.aggregator||r.candidate||r.blocked||
     r.via==='archive'||r.via==='esnad'||!Number.isSafeInteger(r.ts)||r.ts>now||r.ts<now-span)continue;
   const url=link(r.url),title=cleanHeadline(r.title).slice(0,360),source=clean(r.source,100);
   if(/^(?:kcg-(?:near|cna)|demo|test|placeholder)(?:[-_:]|$)/i.test(clean(r.id)))continue;
   if(!url.startsWith('https://')||!title||!source||byURL.has(url))continue;
   const u=new URL(url);
   if((r.kind==='tg'&&u.hostname!=='t.me')||/(^|\.)(news\.google\.com|isnad\.news|up\.railway\.app)$/.test(u.hostname))continue;
   const at=new Date(r.ts).toISOString();
   rows.push({id:r.id,head:title,at,link:url,src:source,social:r.kind!=='rss'});
   const meta={kind:r.kind,conflict:r.level==='disputed'};
   // A process restart may restore articles with a synthetic observation time.
   // Discard these times. Country of publisher (cc) is never an event position.
   if([start,r.found,r.evaluated].every(Number.isSafeInteger)&&r.ts>=start&&r.found>start&&
       r.ts<=r.found&&r.found<=r.evaluated&&r.evaluated<=now){
     meta.found=r.found;meta.evaluated=r.evaluated;
   }
   byURL.set(url,meta);
 }
 const data=build([{kind:'news',name:'ESNAD · Direct',payload:{updated:new Date(now).toISOString(),cats:{direct:rows}}}],now);
 for(const r of data.items){
   for(const e of r.evidence){
     const m=byURL.get(e.url);
     e.mode='source';
     if(m.kind!=='rss')e.social=true;
     if(m.found){e.found=m.found;e.evaluated=m.evaluated;}
     if(m.conflict)r.conflict=true;
   }
   if(r.evidence.every(e=>e.social)&&!r.tags.includes('social'))r.tags.push('social');
 }
 require('./_esnad-attribution').enrich(data.items);
 const natural=n=>Number.isSafeInteger(n)&&n>=0?n:null;
 return {version:1,checked:now,items:data.items,health:[{...data.health[0],updated:stats.lastFetch}],
   signals:signals(data.items,now),monitor:{version:clean(stats.version,12),lastFetch:stats.lastFetch,
    p95ms:natural(stats.evaluation.p95ms),samples:natural(stats.evaluation.samples),recentSources:natural(stats.totals?.live)}};
}
function makeHandler(kuwait=false){
 return async function handler(req,res){
 res.setHeader('Content-Type','application/json; charset=utf-8');
 res.setHeader('X-Content-Type-Options','nosniff');
 res.setHeader('Cache-Control','no-store');
 if(req.method!=='GET'||req.url.includes('?')){
   res.setHeader('Allow','GET');res.statusCode=req.method!=='GET'?405:400;
   return res.end('{"error":"invalid_request"}');
 }
 try{
   const data=normalize(await snapshot(kuwait?'?q='+encodeURIComponent('الكويت'):''));
   if(!data)throw Error('stale');
   if(kuwait){
     // Search may also hit the publisher's name. Require the title to match.
     data.items=data.items.filter(r=>r.countries.includes('kw'));
     for(const r of data.items)for(const e of r.evidence)e.origin='ESNAD · Kuwait';
     data.signals=signals(data.items,data.checked);
     data.health[0]={...data.health[0],name:'ESNAD · Kuwait',accepted:data.items.length};
   }
   res.setHeader('Vercel-CDN-Cache-Control','public, max-age='+(kuwait?15:seconds)+', stale-while-revalidate=2');
   res.statusCode=200;return res.end(JSON.stringify(data));
 }catch{res.statusCode=503;return res.end('{"error":"direct_unavailable"}');}
}
}
module.exports=makeHandler();
module.exports.kuwait=makeHandler(true);
module.exports.normalize=normalize;
module.exports.snapshot=snapshot;
