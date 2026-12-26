'use strict';
const {snapshot,normalize}=require('./esnad-fast');
// Collector pages are positional, not a frozen archive. Query strings select
// only a bounded page index. Never relay an arbitrary path or client query.
const index=url=>{
  const m=/^\/api\/esnad-pages\?page=([1-9]\d?)$/.exec(url);
  return m&&+m[1]<=95?+m[1]:0;
};
async function pages(page,read=snapshot,now=Date.now){
 const offset=(page-1)*105+35;
 const results=await Promise.all([offset,offset+35,offset+70].map(async n=>{
   try{return await read('?offset='+n);}catch{return null;}
 }));
 const checked=now(),items=[],seen=new Set();
 let good=0,more=false;
 for(const p of results){
   const normalized=normalize(p,checked,72*3600000);
   if(!normalized)continue;
   good++;
   if(p.total>offset+105&&page<95)more=true;
   for(const row of normalized.items){
     if(seen.has(row.id))continue;
     seen.add(row.id);
     for(const e of row.evidence)e.origin='ESNAD · Archive';
     items.push(row);
   }
 }
 if(!good)return null;
 return {version:1,checked,items,health:[],page,more,partial:good<3};
}
module.exports=async function handler(req,res){
 const page=index(req.url);
 res.setHeader('Content-Type','application/json; charset=utf-8');
 res.setHeader('X-Content-Type-Options','nosniff');
 res.setHeader('Cache-Control','no-store');
 if(req.method!=='GET'||!page){
   res.statusCode=req.method!=='GET'?405:400;res.setHeader('Allow','GET');return res.end('{"error":"invalid_request"}');
 }
 const data=await pages(page);
 if(!data){res.statusCode=503;return res.end('{"error":"history_unavailable"}');}
 res.statusCode=200;
 res.setHeader('Vercel-CDN-Cache-Control','public, max-age=35, stale-while-revalidate=10');
 res.end(JSON.stringify(data));
};
module.exports.pages=pages;
module.exports.index=index;
