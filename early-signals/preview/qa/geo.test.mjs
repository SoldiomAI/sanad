import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync, rmSync, readFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createECDH, randomBytes} from 'node:crypto';
import webpush from '../app/node_modules/web-push/src/index.js';
import {distanceMiles, normalizeZone, inZone, validArea, eventDistance} from '../app/geo.mjs';
import {makeNotifier} from '../app/notify.mjs';

const kw = {lat:29.3759,lon:47.9774,miles:100};
const point = (lat,lon) => ({lat,lon,precision:'point',method:'georss:point'});
const local = point(29.27,48.05), far = point(26.22,50.58);
const testEvent = {id:'f1',source:'Source',cc:'KW',geo:local,level:'single',title:'Port closure'};

test('Distances in statute miles, date line, polar and antipodal positions',()=>{
  const origin=point(0,0);
  assert.equal(distanceMiles(origin,origin),0);
  assert.ok(Math.abs(distanceMiles(origin,point(1,0))-69.0934)<0.0001);
  assert.ok(Math.abs(distanceMiles(point(0,-179),point(0,179))-138.187)<0.001);
  assert.ok(distanceMiles(point(90,-175),point(90,165))<1e-8);
  assert.ok(Math.abs(distanceMiles(origin,point(0,180))-12436.816)<0.01);
  assert.equal(distanceMiles(null,origin),Infinity);
  assert.equal(distanceMiles(origin,point(90.01,0)),Infinity);
});
test('A 150-mile event matches only the wider preset and includes its exact boundary',()=>{
  const origin=point(0,0);
  const hit=point(150/distanceMiles(origin,point(1,0)),0);
  assert.equal(inZone(hit,{...origin,miles:100}),false);
  assert.equal(inZone(hit,{...origin,miles:150}),true);
  assert.equal(inZone({...hit,method:'geo:lat/long'},{...origin,miles:200}),true);
  assert.equal(inZone(local,kw),true);
  assert.equal(inZone(far,kw),false);
});
test('Bad center, bad radius, unlocated, guessed and area events always fail closed',()=>{
  for(const z of [null,{},...[
    {lat:NaN},{lat:-90.01},{lon:Infinity},{lon:'47.9774'},{lon:180.0001},{lat:null},
    {miles:0},{miles:2000.01},{miles:undefined},{miles:null},{miles:'100'}
  ].map(x=>({...kw,...x}))]){
    assert.equal(normalizeZone(z),null);
    assert.equal(inZone(local,z),false);
  }
  for(const g of [null,undefined,{...local,precision:'area'},{...local,method:'city'},
    {...local,lat:'29.27'},{...local,method:undefined},{...local,lon:Infinity}]){
    assert.equal(inZone(g,kw),false);
  }
  assert.deepEqual(normalizeZone({...kw,label:'private'}),kw);
  for(const miles of [1,2000])assert.equal(normalizeZone({...kw,miles}).miles,miles);
});

function device(){
  return {subscription:{endpoint:'https://web.push.apple.com/'+randomBytes(20).toString('base64url'),
    keys:{p256dh:createECDH('prime256v1').generateKeys('base64url'),auth:randomBytes(16).toString('base64url')}}};
}
function setup(t,translateTitle){
  const path=mkdtempSync(join(tmpdir(),'esnad-geotest-'));
  t.after(()=>rmSync(path,{recursive:true,force:true}));
  const sent=[];
  const notifier=makeNotifier(path,{translateTitle});
  t.mock.method(webpush,'sendNotification',async(sub,data)=>{
    sent.push(JSON.parse(data));
    return {statusCode:201};
  });
  return {path,sent,notifier};
}

test('Geofence is opt-in, can be revoked, and a resync or malformed radius never expands it',async t=>{
  const {path,sent,notifier}=setup(t);
  const d=device();
  await notifier.subscribe({...d,zone:{...kw,label:'private'}});
  await notifier.subscribe(d);
  assert.deepEqual(JSON.parse(readFileSync(join(path,'webpush.json'))).devices[0].zone,kw);
  const reboot=makeNotifier(path);
  for(const zone of [false,{},'100',{...kw,miles:-100}])await assert.rejects(reboot.subscribe({...d,zone}));
  for(const geo of [undefined,far])assert.equal(await reboot.send({...testEvent,geo}),0);
  await reboot.subscribe({...d,zone:null});
  assert.equal(await reboot.send({...testEvent,geo:undefined}),1);
  assert.equal(sent.length,1);
});
test('Only the newly arrived report may satisfy location, publisher, keyword and status. Tap uses its ID.',async t=>{
  let count=0;
  const {sent,notifier}=setup(t,async article=>{
    count++;
    assert.equal(article.id,'sec');
    assert.ok(!article.subscription && !article.zone);
    return 'إغلاق الميناء';
  });
  await notifier.subscribe({...device(),zone:kw,cc:'KW',words:['closure'],onlyCorroborated:true});
  const source={...testEvent,id:'sec'};
  const stale={...testEvent,geo:far};
  const head={...testEvent,level:'corroborated'};
  for(const changes of [{cc:'US'},{candidate:true},{via:'archive'},{aggregator:true},{geo:undefined},{title:'weather'}]){
    await notifier.send({...head,id:'sec',sources:[stale,{...source,...changes}]},()=>{});
  }
  await notifier.send({...head,sources:[stale,source]},()=>{});
  assert.equal(count,0);
  const retained=[];
  await notifier.send({...head,id:'sec',sources:[stale,source]},v=>retained.push(v));
  assert.deepEqual(sent,[{id:'sec',title:'إغلاق الميناء',source:'Source',test:false,level:'corroborated'}]);
  assert.equal(retained[0].title,'Port closure');
  assert.equal(retained[0].id,'sec');
  assert.deepEqual(retained[0].geo,local);
});
test('Zone-only queue rechecks the radius after an edit and drains at the filtered rate',async t=>{
  const {sent,notifier}=setup(t);
  let now=Date.now();t.mock.method(Date,'now',()=>now);
  const d=device();
  await notifier.subscribe({...d,zone:kw});
  await notifier.send(testEvent,()=>{});
  await notifier.send({...testEvent,id:'f2',title:'Storm'},()=>{});
  await notifier.subscribe({...d,zone:{lat:far.lat,lon:far.lon,miles:100}});
  now+=2600;await notifier.flush();
  assert.equal(sent.length,1);
  await notifier.send({...testEvent,geo:far,id:'f3',title:'Wind'},()=>{});
  assert.equal(sent[1].id,'f3');
});
test('Concurrent recipients share translation. Errors fall back to the original title.',async t=>{
  let count=0;
  const {sent,notifier}=setup(t,async()=>{count++;throw Error('unavailable')});
  await notifier.subscribe({...device(),zone:kw});
  await notifier.subscribe(device());
  assert.equal(await notifier.send(testEvent),2);
  assert.equal(count,1);
  assert.ok(sent.every(v=>v.title===testEvent.title));
});
test('Revocation during translation cancels a pending dispatch',async t=>{
  let resolve;
  const wait=new Promise(r=>{resolve=r});
  const {sent,notifier}=setup(t,async()=>wait);
  const d=device();
  await notifier.subscribe({...d,zone:kw});
  const result=notifier.send(testEvent);
  await notifier.remove(d);
  resolve('إغلاق الميناء');
  assert.equal(await result,0);
  assert.equal(sent.length,0);
});

const box=[[29,47],[30,47],[30,48],[29,48],[29,47]];
const region=(...rings)=>({precision:'area',method:'cap:polygon',expires:Date.now()+60000,rings});
test('Live CAP distance is to the closest region boundary, zero inside or on an edge',()=>{
  const area=region(box);
  assert.ok(validArea(area));
  assert.equal(eventDistance(area,kw),0);
  assert.equal(eventDistance(area,{lat:29.5,lon:48}),0);
  assert.equal(eventDistance(area,{lat:30,lon:48}),0);
  const beyond={lat:29.5,lon:48.5};
  const miles=eventDistance(area,beyond);
  assert.ok(miles>30 && miles<31);
  assert.equal(inZone(area,{...beyond,miles:30}),false);
  assert.equal(inZone(area,{...beyond,miles:31}),true);
  assert.ok(Math.abs(eventDistance(area,{lat:28,lon:47})-69.0934)<0.0001);
  assert.ok(eventDistance(area,{lat:-29.5,lon:-132.5})>12000);
  const box2=box.map(([lat,lon])=>[lat,lon+1]);
  assert.equal(eventDistance(region(box,box2),beyond),0);
  assert.equal(eventDistance(region(box.slice().reverse()),kw),0);
});
test('Reject expired, out-of-bounds, unclosed, malformed and self-crossing areas',()=>{
  for(const area of [
    {...region(box),expires:Date.now()},{...region(box),expires:'later'},
    {...region(box),method:'city'},region(),region([]),region(box.slice(1)),
    region([...box,box[0]]),region(...Array(17).fill(box)),
    region(box,[[29,47],[29,48],[29,49],[29,47]]),
    region([[29,47],[30,48],[29,48],[29.8,47],[29,47]]),
    region([box[0],null,...box.slice(2)]),
    region([box[0],[29,-47],...box.slice(2)]),
    region([box[0],[29,'47'],...box.slice(2)]),
  ]){
    assert.equal(validArea(area),false);
    assert.equal(eventDistance(area,kw),Infinity);
    assert.equal(inZone(area,kw),false);
  }
});
test('A supplemental geofenced feed never alerts legacy or unfiltered devices',async t=>{
  const {sent,notifier}=setup(t);
  await notifier.subscribe(device());
  await notifier.subscribe({...device(),zone:kw});
  const event={...testEvent,zoneOnly:true};
  const prior={...testEvent,id:'older'};
  assert.equal(await notifier.send({...event,sources:[event,prior]}),1);
  assert.equal(sent[0].id,event.id);
});
test('CAP expiry during translation suppresses delivery',async t=>{
  let now=Date.now();
  t.mock.method(Date,'now',()=>now);
  const {sent,notifier}=setup(t,async()=>{now+=61000;return 'تحذير جوي'});
  await notifier.subscribe({...device(),zone:kw});
  assert.equal(await notifier.send({...testEvent,geo:region(box)}),0);
  assert.equal(sent.length,0);
});
test('A CAP update or cancellation invalidates a dispatch awaiting translation',async t=>{
  let resolve;
  const wait=new Promise(r=>{resolve=r});
  const {sent,notifier}=setup(t,async()=>wait);
  await notifier.subscribe({...device(),zone:kw});
  const article={...testEvent,geo:region(box)};
  const pending=notifier.send(article);
  notifier.cancel(article.id);
  resolve('تحذير جوي');
  assert.equal(await pending,0);
  assert.equal(await notifier.send(article),0);
  assert.equal(sent.length,0);
});
test('Push gateway time-to-live ends no later than the CAP expiry',async t=>{
  const now=Date.now();
  t.mock.method(Date,'now',()=>now);
  const {notifier}=setup(t);
  let ttl;
  t.mock.method(webpush,'sendNotification',async(sub,data,options)=>{
    ttl=options.TTL;
    return {statusCode:201};
  });
  await notifier.subscribe({...device(),zone:kw});
  const geo={...region(box),expires:now+25500};
  assert.equal(await notifier.send({...testEvent,geo}),1);
  assert.equal(ttl,25);
});

test('An Arabic phrase can match a translated in-range title without disclosing the rule',async t=>{
 const {sent,notifier}=setup(t,async i=>{
  assert.equal(i.title,'Port closure');assert.equal(i.words,undefined);assert.equal(i.zone,undefined);
  return 'إغلاق الميناء';
 });
 await notifier.subscribe({...device(),zone:kw,words:['إغلاق الميناء']});
 assert.equal(await notifier.send({...testEvent,sources:[testEvent]}),1);
 assert.equal(sent[0].title,'إغلاق الميناء');
});
test('Two different located alerts may have identical short headlines',async t=>{
 const {sent,notifier}=setup(t);let clock=Date.now();
 t.mock.method(Date,'now',()=>clock);
 await notifier.subscribe({...device(),zone:kw});
 const a={...testEvent,title:'ضباب'};
 await notifier.send(a,()=>{});
 clock+=3500;
 await notifier.send({...a,id:'different',geo:point(29.39,47.95)},()=>{});
 clock+=3500;
 await notifier.send(a,()=>{});
 assert.deepEqual(sent.map(i=>i.id),[a.id,'different']);
});
