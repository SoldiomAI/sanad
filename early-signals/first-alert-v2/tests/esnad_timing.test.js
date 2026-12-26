'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const handler=require('../api/esnad-timing');
const endpoint='/api/esnad-timing';
const now=1798283605634;
const row=(id,duration=177187,end=now-78000)=>({
  previous:end-duration-60000,at:end-duration,absentAt:end-80000,seenAt:end,
  observedMs:duration,url:'https://example.org/news/'+id+'?utm_source=feed',
  source:'  Independent  news  ',id,title:'Private upstream title'
});
const report=rows=>({probes:6,last:now,total:rows.length,results:rows});
async function invoke(method='GET',url=endpoint){
  const headers={};
  const res={setHeader(k,v){headers[k]=v;},end(s){this.body=JSON.parse(s);}};
  await handler({method,url},res);
  return {status:res.statusCode,body:res.body,headers};
}
function mock(t,input){
  t.mock.method(Date,'now',()=>now);
  return t.mock.method(globalThis,'fetch',async()=>Response.json(input));
}

test('fixed read-only route returns only sanitized data and positive median',async t=>{
  const rows=[row(1,315249),row(2),row(3),row(4),row(5),row(6,281781),row(7,314318)];
  const fetch=mock(t,{...report(rows),total:41});
  const {body,headers,status}=await invoke();
  assert.equal(status,200);
  assert.equal(headers['Cache-Control'],'no-store');
  assert.equal(headers['Vercel-CDN-Cache-Control'],'public, max-age=30');
  assert.equal(fetch.mock.calls[0].arguments[0],'https://esnad-signals-preview.up.railway.app/sanad-v2/api/timing');
  assert.equal(fetch.mock.calls[0].arguments[1].redirect,'error');
  assert.equal(body.probes,6);assert.equal(body.total,41);assert.equal(body.checked,now);
  assert.equal(body.stale,false);assert.equal(body.medianMs,177187);
  assert.equal(body.results.length,7);
  const {at,absentAt,seenAt,observedMs}=rows[0];
  assert.deepEqual(body.results[0],{at,absentAt,seenAt,observedMs,url:'https://example.org/news/1',source:'Independent news'});
  assert.ok(!JSON.stringify(body).includes('Private upstream'));
});

test('filters broken sample order, probe gaps, forged duration, duplicate URLs and unsafe links',async t=>{
  const a=row('good');
  const bad=[{previous:a.at+1},{previous:a.at-150001},{absentAt:a.at},{absentAt:a.seenAt},
    {absentAt:a.seenAt-150001},{seenAt:now+1},{observedMs:5},{url:'https://u:p@news.example/post'},
    {source:'<script>'},{url:'https://t.me/channel'}];
  mock(t,report([a,...bad.map((diff,i)=>({...row(i),...diff})),{...a,url:'https://example.org/news/good'}]));
  const {body}=await invoke();
  assert.equal(body.results.length,1);assert.equal(body.medianMs,a.observedMs);
});

test('five-minute cutoff uses completion and excludes stale observations from the even median',async t=>{
  mock(t,report([row(1,90000),row(2,100000,now-300000),row(3,140000,now-300001)]));
  const {body}=await invoke();
  assert.equal(body.results.length,2);assert.equal(body.medianMs,95000);
  assert.equal(body.staleResults.length,1);assert.equal(body.staleResults[0].observedMs,140000);
});

test('stopped upstream and uninitialized monitors never report a current median',async t=>{
  const f={...report([row(1,144000,now-400000)]),last:now-310000};
  mock(t,f);
  const {body}=await invoke();
  assert.equal(body.stale,true);assert.equal(body.medianMs,null);assert.equal(body.staleResults.length,1);
  Object.assign(f,{probes:0,total:0,last:0,results:[]});
  const fresh=await invoke();
  assert.equal(fresh.status,200);assert.equal(fresh.body.medianMs,null);assert.equal(fresh.body.stale,true);
});

test('query strings and write methods never reach the monitor',async t=>{
  const fetch=mock(t,report([]));
  assert.equal((await invoke('POST')).status,405);
  assert.equal((await invoke('GET',endpoint+'?url=external')).status,400);
  assert.equal(fetch.mock.callCount(),0);
});

test('response size, shape and upstream failures do not leak or cache data',async t=>{
  const invalid=[()=>new Response('',{status:503}),()=>new Response('not json'),
    ()=>new Response('{}',{headers:{'content-length':'250000'}}),()=>new Response(' '.repeat(140000)),
    ()=>Response.json({...report([]),last:now+1}),()=>Response.json({...report([]),probes:-1}),
    ()=>Response.json({...report([row(1)]),total:0}),()=>Response.json(report(Array(13).fill(row(1)))),
    ()=>{throw Error('internal detail');}];
  t.mock.method(Date,'now',()=>now);
  t.mock.method(globalThis,'fetch',async()=>invalid.shift()());
  while(invalid.length){
    const res=await invoke();
    assert.equal(res.status,502);assert.deepEqual(res.body,{error:'timing_unavailable'});
    assert.equal(res.headers['Vercel-CDN-Cache-Control'],undefined);
  }
});

test('bounded request reports timeout separately',async t=>{
  const timeout=t.mock.method(AbortSignal,'timeout',()=>AbortSignal.abort());
  t.mock.method(globalThis,'fetch',async (_,o)=>o.signal.throwIfAborted());
  assert.equal((await invoke()).status,504);assert.equal(timeout.mock.calls[0].arguments[0],4000);
});
