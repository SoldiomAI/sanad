'use strict';

// Selected positive observations against ESNAD Live, never TV airtime or user delivery.
const {link,clean}=require('../esnad-ui/model');
const FEED='https://esnad-signals-preview.up.railway.app/sanad-v2/api/timing';
const MAX_BYTES=128*1024;
const FRESH=5*60*1000;
const MAX_GAP=150000; // upstream stopwatch resets after a gap this long
const count=n=>Number.isSafeInteger(n)&&n>=0;

async function readTiming(signal){
  const res=await fetch(FEED,{signal,redirect:'error',headers:{Accept:'application/json'}});
  if(res.status!==200||!res.body||Number(res.headers.get('content-length'))>MAX_BYTES){
    await res.body?.cancel();
    throw Error('timing unavailable');
  }
  let bytes=0;
  const chunks=[];
  for await(const chunk of res.body){
    bytes+=chunk.byteLength;
    if(bytes>MAX_BYTES)throw Error('large timing report');
    chunks.push(chunk);
  }
  return JSON.parse(Buffer.concat(chunks,bytes).toString('utf8'));
}

function summarize(report,checked=Date.now()){
  const {probes,last,total,results:rows}=report;
  if(!count(probes)||!count(total)||!count(last)||last>checked||(!last)!==(!probes)||
    !Array.isArray(rows)||rows.length>12||rows.length>total||(total&&probes<3))
    throw Error('invalid timing report');
  const stale=!last||checked-last>FRESH;
  const urls=new Set(),results=[],staleResults=[];
  for(const row of rows){
    const {previous,at,absentAt,seenAt,observedMs}=row||{};
    // Require the prior baseline, then a negative sample after independent
    // capture, then a positive sample no later than the monitor's last probe.
    if(![previous,at,absentAt,seenAt,observedMs].every(count)||
      !(0<previous&&previous<=at&&at<absentAt&&absentAt<seenAt&&seenAt<=last)||
      at-previous>MAX_GAP||seenAt-absentAt>MAX_GAP||
      observedMs!==seenAt-at||observedMs>6*3600000)continue;
    const url=link(row.url),source=clean(row.source,100);
    if(!url.startsWith('https://')||urls.has(url)||!source||/[<>]/.test(source))continue;
    urls.add(url);
    const group=stale||checked-seenAt>FRESH?staleResults:results;
    group.push({at,absentAt,seenAt,observedMs,url,source});
  }
  const times=results.map(r=>r.observedMs).sort((a,b)=>a-b);
  const mid=Math.floor(times.length/2);
  const medianMs=times.length===0?null:times.length%2?times[mid]:(times[mid-1]+times[mid])/2;
  // total is the cumulative monitor counter, not the denominator of this median.
  return {checked,last,stale,probes,total,results,staleResults,medianMs};
}

module.exports=async function handler(req,res){
  res.setHeader('Content-Type','application/json; charset=utf-8');
  res.setHeader('Cache-Control','no-store');
  res.setHeader('X-Content-Type-Options','nosniff');
  const reply=(status,data)=>{res.statusCode=status;return res.end(JSON.stringify(data));};
  if(req.method!=='GET'){
    res.setHeader('Allow','GET');
    return reply(405,{error:'method_not_allowed'});
  }
  if(req.url?.includes('?'))return reply(400,{error:'query_not_supported'});
  const signal=AbortSignal.timeout(4000);
  let data;
  try{data=summarize(await readTiming(signal));}
  catch{return reply(signal.aborted?504:502,{error:'timing_unavailable'});}
  res.setHeader('Vercel-CDN-Cache-Control','public, max-age=30');
  return reply(200,data);
};
