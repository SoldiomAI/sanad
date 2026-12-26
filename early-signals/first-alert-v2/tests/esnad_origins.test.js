'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {read,collect,pool,channel,rss}=require('../api/_esnad-origins');
const {citations}=require('../api/_esnad-attribution');
const X=require('../api/_esnad-x-sources');
const {combine,inRange}=require('../esnad-ui/stream');
const {index,pages}=require('../api/esnad-pages');
const t=Date.parse('2026-12-26T11:00:00Z');
const url='https://issuer.example/1';
const head='أعلنت الجهة عن إقامة معرض ثقافي للأطفال في دولة الكويت';
const make=(rows,role='issuer',id='issuer')=>({id,role,name:id,url:'https://'+id+'.example/',parse:()=>rows});
const dummy=async()=>new Response('test');
test('direct publisher directory has unique ids, URLs and names',()=>{
 for(const k of ['id','url','name'])assert.equal(new Set(pool.map(s=>s[k])).size,pool.length);
 for(const s of pool){assert.ok(s.url.startsWith('https://'));assert.ok(['issuer','agency','media'].includes(s.role));}
});
test('older items and clocks in the future do not create recent coverage',()=>{
 const item=read(make([{head,link:url,day:'2026-12-27'},{head,link:url,day:'2026-12-01'},{head,link:url,at:'2027-01-02T00:00:00Z'},{head,link:url,day:'2026-02-29'}]),'',t);
 assert.equal(item.rows.length,0);assert.equal(item.day,'2026-12-01');
});
test('day precision remains day-only and unavailable to intra-day signals',async()=>{
 const d=await collect([make([{head:'إغلاق ميناء الشويخ في الكويت بسبب الطقس العاصف',link:url,day:'2026-12-26'}])],dummy,t);
 const out=combine(null,null,null,t,null,[d]);
 assert.equal(out.items.length,1);const r=out.items[0];
 assert.equal(r.at,null);assert.equal(r.evidence[0].at,null);
 assert.equal(r.evidence[0].mode,'day');
 assert.equal(out.alerts.size,0);assert.equal(inRange(r,24,t),true);
 assert.equal(inRange(r,6,t),false);assert.equal(inRange(r,24,t+86400000),false);
 assert.equal(inRange(r,48,t+86400000),true);
});
test('matching release and agency headline retain both links with issuer first in either order',async()=>{
 const press=await collect([make([{head,link:url,day:'2026-12-26'}])],dummy,t);
 const wire=await collect([make([{head,link:'https://other.example/2',day:'2026-12-26'}],'agency','other')],dummy,t);
 for(const desks of [[wire,press],[press,wire]]){
  const {items}=combine(null,null,null,t,null,desks);
  assert.equal(items.length,1);assert.deepEqual(items[0].evidence.map(e=>e.role),['issuer','agency']);
  assert.equal(items[0].evidence[0].url,url);
 }
});
test('article permalink repeated across indexes retains both filter names with one evidence link',async()=>{
 const a=make([{head,link:url,day:'2026-12-26'}]);
 const d=await collect([a,{...a,name:'second'}],dummy,t);
 assert.equal(d.items.length,1);assert.equal(d.items[0].evidence.length,1);
 assert.deepEqual(d.items[0].evidence[0].deskSources,['issuer','second']);
});
test('feed descriptions yield named references only, never a fetched target or quoted body',async()=>{
 const site=rss('iran','وكالة','https://ar.irna.ir/rss','agency');
 const xml='<rss><channel><item><title>أخبار اليوم</title><link>https://ar.irna.ir/news/1</link><pubDate>Sat, 26 Dec 2026 06:00:00 GMT</pubDate><description><![CDATA[أفادت قناة الميادين بنبأ جديد https://notapublisher.example/]]></description></item></channel></rss>';
 const calls=[];
 const d=await collect([site],async u=>{calls.push(u);return new Response(xml)},t);
 assert.deepEqual(calls,[site.url]);assert.equal(d.items[0].evidence[0].mentions[0].id,'mayadeen');
 assert.equal(d.items[0].evidence[0].mentions[0].basis,'feed');assert.ok(!JSON.stringify(d).includes('notapublisher'));
});
test('attribution rules distinguish news mentions from evidence of a statement',()=>{
 assert.equal(citations('أخبار وزارة الخارجية القطرية')[0].explicit,false);
 assert.equal(citations('قالت وزارة الخارجية القطرية اليوم')[0].explicit,true);
 assert.equal(citations('السفير العراقي في طهران يعلن وصول الوفد')[0].id,'ambassador');
 assert.deepEqual(citations('وكالة الأنباء العراقية','','ina'),[]);
});
test('read loop isolates denied, too large, wrong host and redirect responses',async()=>{
 const good={head,link:url,day:'2026-12-26'};
 const d=await collect([make([good]),make([good],'agency','away'),make([],'issuer','limit'),make([],'issuer','denied'),make([],'issuer','redirect')],async function(u,opt){
  assert.equal(opt.redirect,'manual');assert.ok(opt.signal);assert.deepEqual(Object.keys(opt.headers),['Accept']);
  if(u.includes('limit'))return new Response('',{headers:{'Content-Length':'4000000'}});
  if(u.includes('denied'))return new Response('',{status:403});
  if(u.includes('redirect'))return new Response('',{status:301,headers:{location:'https://untrusted.example/'}});return dummy();
 },t);
 assert.equal(d.items.length,1);
 assert.deepEqual(d.health.map(h=>h.status),['active','empty','unavailable','restricted','unavailable']);
});
test('a stale original cannot trigger a new signal through a fresh desk',async()=>{
 let d=await collect([make([{link:url,head:'انفجار في ميناء الكويت وتوقف الملاحة',at:new Date(t-1000).toISOString()}])],dummy,t);
 assert.equal(combine(null,null,null,t,null,[d]).alerts.size,1);
 assert.equal(combine(null,null,null,t+310000,null,[d]).alerts.size,0);
 const past=combine(null,null,null,t,null,[],d.items);
 assert.equal(past.alerts.size,0);assert.equal(past.items.length,1);
});
test('telegram accepts only dated posts by the configured channel, marks forwarded content',async()=>{
 const ch=channel('official','official','AgencyTest','issuer','https://agency.example/');
 const post=(n,who)=>'<div data-post="'+who+'/'+n+'"><i class="tgme_widget_message_forwarded_from"></i><div class="tgme_widget_message_text">خبر مهم</div><time datetime="2026-12-26T08:00:00Z"></time>';
 const d=await collect([ch],async()=>new Response(post(1,'AgencyTest')+post(2,'Other')),t);
 assert.equal(d.items.length,1);assert.equal(d.items[0].evidence[0].url,'https://t.me/agencytest/1');assert.equal(d.items[0].evidence[0].role,'media');
});
test('history is strictly paged and ignores unsafe query parameters',async()=>{
 for(const k of ['-1','0001','2&q=foo','0','96','2.5','https://test.test/'])assert.equal(index('/api/esnad-pages?page='+k),0);
 assert.equal(index('/api/esnad-pages?page=95'),95);
 const paths=[],data=await pages(2,async q=>{
   paths.push(q);if(q==='?offset=175')throw Error();
   return {items:[{id:'report1',kind:'rss',source:'Source',title:head,url,ts:t-9*3600000}],total:400,
    stats:{lastFetch:t-2000,evaluation:{lastCheck:t-1000}}};
 },()=>t);
 assert.deepEqual(paths,['?offset=140','?offset=175','?offset=210']);
 assert.equal(data.partial,true);assert.equal(data.more,true);assert.equal(data.items.length,1);
 assert.equal(data.items[0].evidence[0].origin,'ESNAD · Archive');
});
test('X allowlist classifies only exact post URLs, excluding relays and lookalikes',()=>{
 assert.ok(X.X_ALLOWED_USERS.split(',').includes('yaserhojjaj'));
 for(const [user,title,expected] of [['yaserhojjaj','خبر','issuer'],['yaserhojjaj','RT: خبر',undefined],['yaserhojjaj1','خبر',undefined]]){
  const e={url:'https://x.com/'+user+'/status/1234',origin:'ESNAD · Direct',mode:'source'};
  X.annotate(e,title);assert.equal(e.role,expected);
 }
 const other={url:'https://x.com/moi_kuw/status/9876',origin:'ESNAD · Live',mode:'observed'};
 X.annotate(other,'بيان');assert.ok(!other.role);assert.ok(other.accountLink);
});

test('image-only office statements stay in the review queue; a vetted caption is bound to channel, post and date',async()=>{
 const agency=pool.find(s=>s.id==='amri');
 function html(n,at='2026-12-26T05:58:36+00:00',photo=true){
  return '<div data-post="HadiALamriMediaOffice/'+n+'">'+(photo?'<a class="tgme_widget_message_photo_wrap" href="https://example.invalid/photo"></a>':'')+
   '<div class="tgme_widget_message_text">Telegram ➖ Facebook ➖ Youtube</div><time datetime="'+at+'"></time></div>';
 }
 const data=await collect([agency],async()=>new Response(html(5709)+html(5710)+html(5711,undefined,false)),t);
 assert.equal(data.items.length,2);
 const reviewed=data.items.find(r=>r.evidence[0].image==='reviewed');
 const pending=data.items.find(r=>r.evidence[0].image==='pending');
 assert.ok(reviewed.title.includes('طهران'));assert.ok(!pending.title.includes('طهران'));
 assert.equal(agency.parse(html(5709,'2026-12-26T03:50:00Z'))[0].image,'pending');
 assert.equal(agency.parse(html(5709,undefined,false)).length,0);
 assert.equal(combine(null,null,null,t,null,[data]).alerts.size,0);
});
test('image placeholders do not absorb other channels or existing verified summaries',async()=>{
 const ch=channel('a','المكتب','AgencyAA','issuer','https://agency.example/');
 const item=who=>'<div data-post="'+who+'/8"><div class="tgme_widget_message_photo_wrap"></div><time datetime="2026-12-26T08:00:00Z"></time></div>';
 const d=await collect([ch],async()=>new Response(item('AgencyAA')+item('Wrong')),t);
 assert.equal(d.items.length,1);assert.equal(d.items[0].evidence[0].url,'https://t.me/agencyaa/8');
 assert.equal(d.items[0].evidence[0].image,'pending');
});
