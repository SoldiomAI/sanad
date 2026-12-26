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

test('Sports, price metaphors and routine mentions stay out of the queue',()=>{
  for(const h of [
    'المنتخب يتعاقد مع لاعبين لتعزيز خط هجومه في الدوري',
    'Soccer striker on fire as team strengthens its attack',
    'Stock market crash hits Gulf shares as oil prices collapse',
    'انهيار أسعار النفط بعد إغلاق البورصة',
    'استغرق اجتماع الوزراء ساعتين','المتحدث يقول إن الظروف لن تعطل عملي',
    'Kuwait fire department opens new fire station',
    'Read this https://example.com/fire/evacuation'
  ])assert.deepEqual(signals([report(h)],now),[],h);
});
test('Retrospectives, speculation, diplomacy and exercises are background',()=>{
  for(const h of [
    'في مثل هذا اليوم حريق في الكويت','حصاد 2026 حوادث إغلاق المطارات',
    'عاجل | وفد يصل المنطقة لبحث استهداف ناقلات النفط',
    'مع تزايد احتمالات الهجوم العسكري رصد سفينة حربية',
    'ذكرى مرور عام على انفجار المرفأ','A year in review of tanker attacks',
    'Ministry condemns the attacks on ships','Fire drill at international airport',
    'تجربة إخلاء في ميناء الشويخ','Coast guard holds oil spill drill offshore'
  ])assert.deepEqual(signals([report(h)],now),[],h);
});
test('Denials are scoped to incident occurrence, with contradictory reports preserved',()=>{
  for(const h of [
    'وزارة الداخلية تنفي وقوع انفجار في الشويخ','النفط تنفي صحة الأنباء عن تسرب نفطي',
    'لا صحة لما يتداول عن إغلاق ميناء الشعيبة','ماكو حريق بالمطار',
    'Port authority denies reports of a tanker attack','No evidence of oil spill near port'
  ])assert.deepEqual(signals([report(h)],now),[],h);
  const conflict={...report('مسؤول ينفي وقوع انفجار في الميناء'),conflict:true};
  assert.equal(signals([conflict],now)[0].status,'conflict');
  const mixed=report('السلطات تنفي وقوع انفجار وأكدت إغلاق ميناء الشويخ');
  assert.deepEqual(signals([mixed],now)[0].reasons,['disruption']);
  assert.deepEqual(signals([report('No fire but a power outage at the port')],now)[0].reasons,['disruption']);
});
test('Preserve incidents even at sports venues, during exercises and alongside markets',()=>{
  for(const [h,reason] of [
    ['Football match suspended after stadium fire','safety'],
    ['Attack on football stadium reported in Kuwait','safety'],
    ['اندلاع حريق حقيقي خلال تمرين وهمي في المطار','safety'],
    ['Oil prices collapse after attack on tanker','maritime'],
    ['لا إصابات بعد انفجار في الميناء','safety'],
    ['Militia denies responsibility for attack on vessel near Hormuz','maritime'],
    ['توقّف الملاحة بعد جنوح السفينة في ميناء الأحمدي','disruption'],
    ['هجوم سيبراني على شركة كويتية','cyber'],
    ['متابعة العاصفة الرعدية وتحذير من أمطار غزيرة','weather'],
    ['Power outage at Kuwait oil terminal','disruption']
  ])assert.ok(signals([report(h)],now)[0]?.reasons.includes(reason),h);
});
test('Military verb storm cannot trigger weather, even in a second translation',()=>{
  const r={...report('قوات تقتحم مدينة'),en:'Troops storm the city'};
  assert.deepEqual(signals([r],now)[0].reasons,['safety']);
  assert.deepEqual(signals([report('Storm warning for the coast')],now)[0].reasons,['weather']);
  assert.deepEqual(signals([{...report('Oil'),en:'spill'}],now),[]);
});
