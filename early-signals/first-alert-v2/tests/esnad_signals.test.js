'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {signals,forPwa}=require('../esnad-ui/signals');
const {build,link}=require('../esnad-ui/model');
const now=Date.parse('2026-12-23T17:00:00Z');
const iso=ms=>new Date(ms).toISOString();
const report=(title,at=now-5000)=>({
  id:'one',title,en:'',at,countries:['kw'],tags:['kw'],
  evidence:[{source:'News',url:'https://example.org/story/1',at,mode:'observed'}]
});
test('Arabic and English rules stay stable when reports move',()=>{
  const incident=report('إغْلاق ميناء الشويخ في الكويت');
  const other={...report('Club wins football final'),id:'two'};
  assert.deepEqual(signals([incident,other],now),signals([other,incident],now));
  assert.deepEqual(signals([incident,other],now).map(s=>s.reasons),[['disruption']]);
  assert.equal(signals([report('Power outage in Kuwait')],now)[0].status,'review');
});
test('No fabricated push, distance, points, severity, independence or confirmation',()=>{
  const incident=report('A reported fire');
  incident.lat=29;incident.lon=48;incident.severity='FLASH';incident.is_pushed_notification=true;
  const [a]=forPwa({checked:now,items:[incident]},null,now).alerts;
  assert.equal(a.timestamp,iso(incident.at));
  assert.equal(a.is_pushed_notification,false);
  assert.equal(a.geo_precision,'unknown');
  assert.equal(a.lat,null);assert.equal(a.lon,null);
  assert.equal(a.link_count,1);
  for(const k of ['severity','distance_mi','sources_count','confirmed'])assert.equal(k in a,false);
});
test('Future, stale, missing and non-specific links never form an early signal',()=>{
  for(const at of [now+1,now-6*3600000-1,null]){
    assert.deepEqual(signals([report('Storm warning',at)],now),[]);
  }
  const r=report('Storm warning');
  r.evidence[0].url='https://t.me/s/Example';
  assert.deepEqual(signals([r],now),[]);
  for(const u of ['https://example.org/?utm_source=x','https://x.com./user','https://x.com/u/status/123abc','https://t.me./s/channel'])assert.equal(link(u),'');
  assert.equal(build([{name:'test',kind:'news',payload:{updated:iso(now-80*3600000),cats:{News:[{head:'Fire',link:'https://example.org/story/1'}]}}}],now).items.length,0);
});
test('Cached news responses over five minutes old cannot enter the queue',()=>{
  const items=[report('Fire')];
  assert.equal(forPwa({checked:now-301000,items},null,now).alerts.length,0);
  assert.equal(forPwa({checked:now,items},null,now).alerts.length,1);
});
test('Disagreement and social reports stay visibly distinct',()=>{
  const r=report('Ransomware incident');
  r.evidence[0].social=true;
  assert.equal(signals([r],now)[0].status,'social');
  r.conflict=true;assert.equal(signals([r],now)[0].status,'conflict');
});
test('USGS is isolated from news failure and requires a recent sensor snapshot',()=>{
  const q={updated:iso(now),events:[{title:'M 5.0 quake',url:'https://earthquake.usgs.gov/earthquakes/eventpage/abcd',lat:0,lon:-110,at:iso(now-3000)}]};
  const [a]=forPwa(null,q,now).alerts;
  assert.equal(a.lat,0);assert.equal(a.lon,-110);assert.equal(a.review_status,'sensor');
  assert.equal(forPwa(null,q,now+301000).alerts.length,0);
});
test('Background coverage remains outside the time-sensitive queue',()=>{
  for(const title of ['هل ينجح الذكاء الاصطناعي في التنبؤ بالزلازل؟','لماذا تغيّرت تقنيات المسيّرات؟','Research into earthquake prediction','Why the fire spread']){
    assert.deepEqual(signals([report(title)],now),[]);
  }
});
test('Specific maritime events are distinguished from port commentary and drills',()=>{
 for(const h of ['استهداف سفينة تجارية قرب باب المندب','نداء استغاثة من سفينة','Oil spill reported by port authority','Tanker aground outside port']){
  const [s]=signals([report(h)],now);
  assert.ok(s.reasons.includes('maritime'),h);
  assert.equal(s.point,null);
 }
 for(const h of ['Marine innovation at the port','تمرين وهمي لمكافحة تسرب نفطي','تحليل تسرب نفطي العام الماضي','Shipping in the Red Sea']){
  assert.deepEqual(signals([report(h)],now),[]);
 }
});
