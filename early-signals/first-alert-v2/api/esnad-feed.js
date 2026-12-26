'use strict';
const {build}=require('../esnad-ui/model');
const {signals}=require('../esnad-ui/signals');
const {loadWire}=require('./_esnad-wire');
const {loadLive}=require('./_esnad-live');
const base='https://raw.githubusercontent.com/SoldiomAI/sanad-data/main/daily/';
const files=[['events','SANAD · Events','events'],['news','SANAD · News','news'],['pulse','SANAD · Pulse','live_state']];

async function snapshot([kind,name,file]){
  try {
    const r=await fetch(base+file+'.json',{redirect:'error',signal:AbortSignal.timeout(4500)});
    if(!r.ok||!r.body)throw Error('feed unavailable');
    let size=0;
    const parts=[];
    for await(const part of r.body){
      size+=part.byteLength;
      if(size>4*1024*1024)throw Error('feed too large');
      parts.push(part);
    }
    return {kind,name,payload:JSON.parse(Buffer.concat(parts).toString('utf8'))};
  } catch {return {kind,name,payload:null};}
}

module.exports=async function handler(req,res){
  res.setHeader('Content-Type','application/json; charset=utf-8');
  res.setHeader('Cache-Control','no-store');
  res.setHeader('X-Content-Type-Options','nosniff');
  if(req.method!=='GET'||req.url.includes('?')){
    res.setHeader('Allow','GET');
    res.statusCode=req.method!=='GET'?405:400;
    return res.end('{"error":"invalid_request"}');
  }
  const [inputs,wire,live]=await Promise.all([
    Promise.all(files.map(snapshot)),
    loadWire(fetch,Date.now(),120).catch(()=>[{name:'RSS',ok:false}]),
    loadLive()
  ]);
  inputs.unshift(live);
  for(const payload of wire)inputs.push({name:payload.name,kind:'wire',payload});
  const data=build(inputs);
  const hints=new Map(wire.flatMap(f=>(f.items||[]).filter(row=>row.mentions).map(row=>[row.link,row.mentions])));
  for(const r of data.items)for(const e of r.evidence)if(hints.has(e.url))e.mentions=hints.get(e.url);
  require('./_esnad-attribution').enrich(data.items);
  if(!data.items.length){
    res.statusCode=503;
    return res.end(JSON.stringify({error:'sources_unavailable',health:data.health}));
  }
  // Shared cache is intentionally independent from the age shown for each feed.
  res.setHeader('Vercel-CDN-Cache-Control','public, max-age=60, stale-while-revalidate=15');
  res.statusCode=200;
  const checked=Date.now();
  return res.end(JSON.stringify({version:1,...data,signals:signals(data.items,checked),checked}));
};
