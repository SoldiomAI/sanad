'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const vm=require('node:vm');
const direct=require('../api/esnad-fast');
const {normalize}=direct;
const {build}=require('../esnad-ui/model');
const stream=require('../esnad-ui/stream');

// Fixed clocks keep network and fixture latency out of the unit assertions.
const now=Date.parse('2026-12-26T11:05:00Z');
const minute=60000;
const iso=t=>new Date(t).toISOString();
const headline='إغلاق ميناء الشويخ في الكويت وتعليق الرحلات البحرية بسبب الطقس';
const url='https://agency.example/news/1';
const article=(overrides={})=>({
  id:'agency-1',kind:'rss',source:'Agency',title:headline,url,
  ts:now-25000,found:now-6500,evaluated:now-6400,...overrides
});
const sample=(items=[article()],stats={})=>({
  items,stats:{start:now-10*minute,lastFetch:now-5000,version:'3.2',
    evaluation:{lastCheck:now-4000,samples:89,p95ms:701},totals:{live:9},...stats}
});
const fast=(items,stats)=>normalize(sample(items,stats),now);
function base(rows,checked=now){
  const data=build([{name:'Wire',kind:'wire',payload:{
    ok:true,updated:iso(now),items:rows.map(r=>({
      head:r.title,link:r.url,at:iso(r.ts),src:r.source
    }))
  }}],now);
  return {version:1,checked,...data};
}
async function request(method='GET',path='/api/esnad-fast'){
  const res={headers:{},setHeader(k,v){this.headers[k]=v;},end(s){this.data=JSON.parse(s);}};
  await direct({method,url:path,headers:{authorization:'private-sentinel'}},res);
  return res;
}

test('Direct feed requires both a recent fetch and recent evaluation',()=>{
  for(const v of [null,{},[],{items:[]},{...sample(),items:{}}])
    assert.equal(normalize(v,now),null);
  for(const t of [undefined,null,NaN,now-0.1,now+1,now-5*minute,now-7*minute,iso(now)]){
    assert.equal(fast([],{lastFetch:t}),null);
    assert.equal(fast([],{evaluation:{lastCheck:t}}),null);
  }
  const f=fast([],{version:'v'.repeat(200),lastFetch:now-5*minute+1,
    evaluation:{lastCheck:now,p95ms:-1,samples:2.5},totals:{live:'9'}});
  assert.deepEqual(f.items,[]);
  assert.deepEqual(f.signals,[]);
  assert.equal(f.monitor.version.length,12);
  assert.deepEqual([f.monitor.p95ms,f.monitor.samples,f.monitor.recentSources],[null,null,null]);
});

test('Only live, dated, unblocked direct rows within the six-hour window are accepted',()=>{
  const rejected=[null,...[
    {candidate:true},{blocked:true},{aggregator:true},{via:'archive'},{via:'esnad'},
    {kind:'unknown'},{kind:undefined},{id:'demo-123'},{source:' '},{title:''},
    {title:'placeholder'},{title:'https://bad.example/1'},
    {ts:now+1},{ts:now-360*minute-1},{ts:'2026-12-26'},{ts:now-0.5}
  ].map(article)];
  const f=fast(rejected);
  assert.deepEqual(f.items,[]);
  assert.deepEqual(f.signals,[]);
  // Rejected versions of the same URL must not reserve a deduplication key.
  assert.equal(fast([...rejected,article()]).items.length,1);
  const rows=Array.from({length:40},(_,i)=>article({
    url:url+'/'+i,title:'Fire '+i
  }));
  assert.equal(fast(rows).items.length,35);
});

test('Public permalinks are HTTPS-only and social attribution follows the linked account',()=>{
  const denied=['http://example.org/item','javascript:alert(1)','https://example.org/',
    'https://local.test.internal/a','https://user:pass@agency.example/a',
    'https://news.google.com/articles/2','https://esnad-signals-preview.up.railway.app/news/1',
    'https://www.isnad.news/esnad','https://t.me/s/channel','https://x.com/user',
    'https://www.ukmto.org/indian-ocean/recent-incidents'];
  const f=fast([...denied.map(url=>article({url})),article({kind:'tg',url})]);
  assert.deepEqual(f.items,[]);
  const tg=fast([article({kind:'tg',url:'https://t.me/s/Agency/23?utm_medium=x'}),
    article({kind:'tg',url:'https://t.me/agency/23'})]);
  assert.equal(tg.items.length,1);
  const [e]=tg.items[0].evidence;
  assert.equal(e.url,'https://t.me/agency/23');
  assert.equal(e.source,'t.me/@agency');
  assert.equal(e.social,true);
  assert.ok(tg.items[0].tags.includes('social'));
  assert.equal(tg.signals[0].status,'social');
  assert.equal(fast([article({kind:'social',level:'disputed'})]).signals[0].status,'conflict');
});

test('Source timestamps stay separate from monitor times, country metadata and coordinates',()=>{
  const f=fast([article({cc:'gb',lat:51,lon:0,countries:['gb'],severity:'FLASH'})]);
  const [r]=f.items;
  const [e]=r.evidence;
  assert.equal(f.version,1);
  assert.equal(f.checked,now);
  assert.equal(f.health[0].updated,now-5000);
  assert.deepEqual([f.monitor.p95ms,f.monitor.samples,f.monitor.recentSources],[701,89,9]);
  assert.deepEqual(r.countries,['kw']);
  for(const k of ['lat','lon','severity'])assert.ok(!(k in r));
  assert.equal(f.signals[0].point,null);
  assert.equal(e.mode,'source');
  assert.equal(e.at,now-25000);
  assert.equal(r.at,e.at);
  assert.equal(e.found,now-6500);
  assert.equal(e.evaluated-e.found,100);
  assert.deepEqual(fast([article({title:'Port closure',cc:'kw'})]).items[0].countries,[]);
});

test('A restart or impossible timestamp sequence strips latency metadata, not the source report',()=>{
  for(const [times,stats] of [
    [{},{start:now-10000}],[{},{start:undefined}],
    [{ts:now-6500,found:now-6500},{start:now-6500}],
    [{found:now-30000},{}],[{evaluated:now-7000},{}],[{evaluated:now+1},{}],
    [{found:null},{}],[{evaluated:now-0.5},{}]
  ]){
    const row=article(times);
    const [e]=fast([row],stats).items[0].evidence;
    assert.equal(e.at,row.ts);
    assert.ok(!('found' in e)&&!('evaluated' in e));
  }
});

test('Invalid fast-feed requests return 400 or 405 without any network access',async t=>{
  const network=t.mock.method(globalThis,'fetch',async()=>{throw Error('unreachable');});
  for(const [method,path,status] of [
    ['GET','/api/esnad-fast?url=https://other.example',400],['POST','/api/esnad-fast',405]
  ]){
    const res=await request(method,path);
    assert.equal(res.statusCode,status);
    assert.equal(res.headers.Allow,'GET');
    assert.deepEqual(res.data,{error:'invalid_request'});
    assert.equal(res.headers['Cache-Control'],'no-store');
  }
  assert.equal(network.mock.callCount(),0);
});

test('Success uses one fixed upstream URL and short shared cache, without client credentials',async t=>{
  t.mock.method(Date,'now',()=>now);
  const network=t.mock.method(globalThis,'fetch',async()=>Response.json(sample()));
  const res=await request();
  assert.equal(res.statusCode,200);
  assert.deepEqual(res.data,fast());
  assert.equal(network.mock.callCount(),1);
  const [target,options]=network.mock.calls[0].arguments;
  assert.equal(target,'https://esnad-signals-preview.up.railway.app/sanad-v2/api/feed');
  assert.equal(options.redirect,'error');
  assert.ok(options.signal instanceof AbortSignal);
  assert.deepEqual(options.headers,{Accept:'application/json'});
  assert.equal(res.headers['X-Content-Type-Options'],'nosniff');
  assert.equal(res.headers['Cache-Control'],'no-store');
  assert.match(res.headers['Vercel-CDN-Cache-Control'],/\bmax-age=5\b/);
});

test('Malformed, stale, oversize and failed upstream responses return only an uncached 503',async t=>{
  t.mock.method(Date,'now',()=>now);
  const payload=JSON.stringify(sample());
  let fetchResponse;
  t.mock.method(globalThis,'fetch',async()=>fetchResponse());
  for(fetchResponse of [
    ()=>{throw Error('private upstream failure');},
    ()=>new Response(null,{status:302}),()=>new Response('',{status:503}),
    ()=>new Response('{'),()=>Response.json(sample([],{lastFetch:now-5*minute})),
    ()=>new Response(payload,{headers:{'content-length':String(256*1024+1)}}),
    ()=>new Response(payload+' '.repeat(256*1024))
  ]){
    const res=await request();
    assert.equal(res.statusCode,503);
    assert.deepEqual(res.data,{error:'direct_unavailable'});
    assert.equal(res.headers['Cache-Control'],'no-store');
    assert.equal(res.headers['Vercel-CDN-Cache-Control'],undefined);
  }
});

test('Browser global export and Node module agree on validity and permitted clock skew',()=>{
  const context={Esnad:require('../esnad-ui/model'),EsnadSignals:require('../esnad-ui/signals')};
  vm.runInNewContext(readFileSync(require.resolve('../esnad-ui/stream'),'utf8'),context);
  const payload=fast();
  for(const api of [stream,context.EsnadStream]){
    assert.equal(api.valid(payload,now),true);
    assert.equal(api.combine(null,payload,null,now).alerts.size,1);
    for(const d of [null,{},...[
      {version:2},{checked:now+minute+1},{checked:now-5*minute-1},
      {checked:iso(now)},{items:{}},{health:null}
    ].map(change=>({...payload,...change}))])assert.equal(api.valid(d,now),false);
  }
});

test('Repeated URLs keep one link with monitor timing, stable ID and no mutation of inputs',()=>{
  const slow=base([article({url:url+'?utm_medium=wire',ts:now-35000})]);
  const quick=fast([article({url:url+'?utm_source=monitor',level:'disputed'})]);
  const before=structuredClone([slow,quick]);
  const {items,alerts}=stream.combine(slow,quick,null,now);
  assert.equal(items.length,1);
  const [r]=items;
  assert.equal(r.id,slow.items[0].id);
  assert.equal(r.evidence.length,1);
  const [e]=r.evidence;
  assert.deepEqual([e.url,e.mode,e.at],[url,'published',now-35000]);
  assert.deepEqual([e.direct,e.found,e.evaluated],[true,now-6500,now-6400]);
  assert.equal(alerts.size,1);
  assert.equal(alerts.get(r.id).status,'conflict');
  assert.deepEqual([slow,quick],before);
});

test('Long folded press headlines can share a group, short and social titles keep distinct links',()=>{
  const pair=(title,extra={})=>stream.combine(base([article({title})]),
    fast([article({title:title+'!',url:'https://other.example/2',...extra})]),null,now);
  const combined=pair(headline);
  assert.equal(combined.items.length,1);
  assert.deepEqual(combined.items[0].evidence.map(e=>e.url),[url,'https://other.example/2']);
  assert.equal(combined.alerts.size,1);
  assert.equal(pair('Port closure').items.length,2);
  assert.equal(pair(headline,{kind:'tg',url:'https://t.me/channel/123'}).items.length,2);
  const posts=fast([article({kind:'social',url:'https://social.example/1'}),
    article({kind:'social',url:'https://another.example/post/1'})]);
  assert.equal(posts.items.length,2);
  assert.ok(posts.items.every(r=>r.tags.includes('social')&&r.evidence.length===1));
  assert.ok(posts.signals.every(s=>s.status==='social'));
});

test('A malformed item cannot pass the envelope check or enter the merger through either path',()=>{
  const f=fast(),row=f.items[0];
  for(const item of [null,{},...[
    {id:null},{title:42},{evidence:[]},{tags:{}},{countries:null},
    {evidence:[null]},{evidence:[{url:'javascript:malicious()'}]}
  ].map(patch=>({...row,...patch}))]){
    const malformed={...f,items:[item]};
    assert.equal(stream.valid(malformed,now),false);
    assert.equal(stream.combine(malformed,malformed,null,now).items.length,0);
    assert.equal(stream.combine({...malformed,checked:now-6*minute},null,null,now).items.length,0);
  }
});

test('Stale news is context only, neither stale pathway can lift a record into the queue',()=>{
  const stale=now-5*minute-1;
  const slow=base([article()],stale);
  const quick=fast([article({url:'https://other.example/2',title:'Power outage'})]);
  const oldQuick={...quick,checked:stale};
  const future={...quick,checked:now+minute+1};
  assert.equal(stream.combine(future,future,null,now).items.length,0);
  const result=stream.combine(slow,quick,null,now);
  assert.equal(result.items.length,2);
  assert.deepEqual([...result.alerts.keys()],[quick.items[0].id]);
  assert.equal(stream.combine(slow,oldQuick,null,now).alerts.size,0);
  assert.equal(stream.combine(null,oldQuick,null,now).items.length,0);
  const healthy=base([article()]);
  assert.deepEqual([...stream.combine(healthy,oldQuick,null,now).alerts.keys()],[healthy.items[0].id]);
  // Same title but only the retained news item has recent evidence.
  const expired=base([article({url:'https://other.example/3',ts:now-361*minute})]);
  assert.equal(stream.combine(slow,expired,null,now).alerts.size,0);
});

test('Stale duplicates cannot contaminate a fresh headline, its countries or dispute status',()=>{
  const slow=base([article({url:'https://context.example/old'})],now-6*minute);
  Object.assign(slow.items[0],{conflict:true,countries:['gb'],tags:['cyber']});
  const quick=fast();
  const result=stream.combine(slow,quick,null,now);
  assert.deepEqual(result.items,quick.items);
  assert.equal(result.alerts.size,1);
  assert.equal(result.alerts.get(quick.items[0].id).status,'review');
});

test('Retained buffer rejects stale or out-of-order batches, skips malformed rows and ages each row independently',()=>{
  const cache=stream.create(),first=fast();
  assert.equal(cache.current(now),null);
  assert.equal(cache.ingest(first,now+5*minute+1),false);
  assert.equal(cache.ingest({...first,monitor:null},now),false);
  assert.equal(cache.ingest(first,now),true);
  assert.equal(cache.ingest({...first,checked:now-500},now),false);
  const next={...fast([article({title:'Another report',url:url+'/2'})]),checked:now+minute};
  next.items.push(null,{}, {...next.items[0],id:'future',at:now+minute+1},
    {...next.items[0],id:'missing',evidence:[]},
    {...next.items[0],id:'invalid',evidence:[{url:'javascript:malicious()'}]});
  assert.equal(stream.valid(next,now+minute),false);
  assert.equal(cache.ingest(next,now+minute),true);
  assert.equal(cache.current(now+2*minute).items.length,2);
  assert.deepEqual(cache.current(now+5*minute+1).items,[next.items[0]]);
  assert.deepEqual(cache.current(now+6*minute+1).items,[]);
});

test('Rolling bursts remain bounded at 220 unique retained articles after repeated polls',()=>{
  const cache=stream.create();
  for(let i=0;i<8;i++){
    const batch=fast(Array.from({length:30},(_,j)=>article({
      title:'Fire '+i+' '+j,url:url+'/'+i+'/'+j
    })));
    batch.checked=now+1000*i;
    assert.equal(cache.ingest(batch,batch.checked),true);
    assert.equal(cache.ingest(batch,batch.checked),true);
  }
  const kept=cache.current(now+8000).items;
  assert.equal(kept.length,220);
  assert.equal(new Set(kept.map(r=>r.id)).size,220);
  assert.equal(kept.filter(r=>r.title.startsWith('Fire 7 ')).length,30);
});

test('Seismic freshness is independent of both news pathways and exact coordinates survive',()=>{
  const q={updated:iso(now-1000),events:[{title:'M 4.9',lat:0,lon:54.21,at:iso(now-7*minute),
    url:'https://earthquake.usgs.gov/earthquakes/eventpage/example'}]};
  const news=fast();
  const old=now-5*minute-1;
  const only=stream.combine(null,{...news,checked:old},q,now);
  assert.equal(only.alerts.size,1);
  const event=only.alerts.get(only.items[0].id);
  assert.equal(event.status,'sensor');
  assert.deepEqual(event.point,{lat:0,lon:54.21});
  assert.equal(stream.combine(null,news,q,now).alerts.size,2);
  const late=stream.combine(null,news,{...q,updated:iso(old)},now);
  assert.deepEqual([...late.alerts.keys()],[news.items[0].id]);
  assert.equal(stream.combine(null,null,{...q,updated:iso(now+minute+1)},now).alerts.size,0);
});

test('Kuwait lane filters publisher-only matches, merges links and is fixed to a safe query',async t=>{
 const handler=require('../api/esnad-kuwait');
 const t0=Date.now(),raw=sample([article({ts:t0-15000,found:t0-7000,evaluated:t0-6500}),
   article({title:'وقف حركة المرور في البرازيل',source:'الكويت',url:url+'/2',ts:t0-30000})],
   {lastFetch:t0-500,start:t0-120000,evaluation:{lastCheck:t0-100}});
 const mock=t.mock.method(globalThis,'fetch',async ()=>Response.json(raw));
 const res={headers:{},setHeader(k,v){this.headers[k]=v;},end(s){this.data=JSON.parse(s)}};
 await handler({method:'GET',url:'/api/esnad-kuwait'},res);
 assert.equal(res.statusCode,200);
 const d=res.data;
 assert.equal(d.items.length,1);
 assert.equal(d.health[0].accepted,1);
 assert.equal(new URL(mock.mock.calls[0].arguments[0]).searchParams.get('q'),'الكويت');
 assert.equal(d.items[0].evidence[0].origin,'ESNAD · Kuwait');
 const mix=stream.combine(null,normalize(raw),null,Date.now(),d);
 assert.equal(mix.items.length,2);
 assert.equal(mix.items.filter(r=>r.countries.includes('kw')).length,1);
 assert.equal(mix.items[0].evidence[0].kuwait,true);
 await handler({method:'GET',url:'/api/esnad-kuwait?target=foo'},res);
 assert.equal(res.statusCode,400);
 assert.equal(mock.mock.calls.length,1);
});
test('Muscat as birthplace does not imply Oman',()=>{
 const [r]=fast([article({title:'عودة الكاتب إلى مسقط رأسه في الكويت'})]).items;
 assert.deepEqual(r.countries,['kw']);
 assert.ok(fast([article({title:'انقطاع الكهرباء في مسقط'})]).items[0].countries.includes('om'));
});
test('A grouped direct result reuses the two existing link owners without duplicating either',()=>{
 const rows=[article(),article({url:url+'/2'})];
 const full=base([rows[0],{...rows[1],title:'تأخير الرحلات بالميناء بسبب الرياح في الكويت'}]);
 const quick=fast(rows);
 assert.equal(quick.items.length,1);
 assert.equal(full.items.length,2);
 const out=stream.combine(full,quick,null,now);
 assert.equal(out.items.length,2);
 assert.equal(out.items.flatMap(r=>r.evidence).length,2);
 assert.ok(out.items.every(r=>r.evidence[0].found===now-6500));
});
