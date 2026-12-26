'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {normalizeLive,loadLive}=require('../api/_esnad-live');
const {build,link}=require('../esnad-ui/model');
const handler=require('../api/esnad-feed');
const now=Date.parse('2026-12-26T07:38:30Z');
const at=(seconds=0)=>new Date(now-seconds*1000).toISOString();
const story={
  id:'live-tg-example-1',source_primary:'Telegram @Example',source_url:'https://t.me/s/Example/1',
  original_title:'Kuwait port closure',title_ar:'إغلاق ميناء%0Aالشويخ',title_en:'Shuwaikh port closure',
  timestamp:at(30),lat:29.2,lon:48,location_label:'Placeholder',
  severity:'URGENT',sources_count:5,authenticity_badge:'Verified',is_pushed_notification:true
};
const data=(alerts=[story])=>({ok:true,alerts,newest_item_utc:at(10),ingested_utc:at(1),updated_utc:at(10)});

test('ESNAD keeps the post time and bilingual text without fabricated badges or positions',()=>{
  const p=normalizeLive(data(),now);
  assert.deepEqual(p,{updated:at(30),cats:{Live:[{
    head:'إغلاق ميناء الشويخ',he:story.title_en,link:'https://t.me/example/1',at:at(30),src:story.source_primary
  }]}});
  const [r]=build([{kind:'news',name:'ESNAD · Live',payload:p}],now).items;
  assert.equal(r.evidence[0].social,true);
  assert.deepEqual(r.countries,['kw']);
  assert.equal(r.evidence[0].grade,'');
  for(const key of ['lat','lon','severity','is_pushed_notification'])assert.ok(!(key in r));
});

test('ESNAD validates direct URLs, avoids unlinked placeholders and deduplicates repeated stories',()=>{
  const alerts=[
    null,...['https://www.isnad.news/esnad','https://example.org/','https://t.me/s/Example',
      'https://t.me/Another/1','https://bsky.app/profile/test.org',
      'https://www.ukmto.org/indian-ocean/recent-incidents','https://news.google.com/search?q=Kuwait',
      'https://earthquake.usgs.gov/earthquakes/eventpage/abc','javascript:alert(1)'].map(source_url=>({...story,source_url})),
    {...story,id:'kcg-near-001'},{...story,original_title:'https://example.org/a'},
    {...story,original_title:'placeholder'}
  ];
  assert.equal(normalizeLive(data(alerts),now),null);
  const old={...story,source_url:'https://t.me/example/1',timestamp:at(180)};
  const alt={...story,source_url:null,url_primary:'https://www.example.org/article/7',timestamp:null,
    timestamp_utc:at(20),source_primary:'Example News'};
  const rows=normalizeLive(data([old,alt,story]),now).cats.Live;
  assert.deepEqual(rows.map(r=>r.at),[at(20),at(30)]);
});

test('ESNAD rejects future, stale, absent or inconsistent timestamps and error bodies',()=>{
  for(const timestamp of [null,'Yesterday',at(-30),at(2),at(86401)])
    assert.equal(normalizeLive(data([{...story,timestamp}]),now),null);
  for(const obj of [null,{}, {...data(),ok:false},{...data(),newest_item_utc:at(-500)},
    {...data(),newest_item_utc:at(86401)},{...data(),ingested_utc:at(100)}])
    assert.equal(normalizeLive(obj,now),null);
});

test('Bluesky post URLs collapse across live and legacy pulse and retain account attribution',()=>{
  const url='https://bsky.app/profile/news.example.org/post/3n5klaEyqte2f';
  const row={...story,source_url:'https://www.bsky.app/profile/NEWS.Example.org/post/3n5klaEyqte2f/?ref=post#reply'};
  const live={kind:'news',name:'ESNAD · Live',payload:normalizeLive(data([row]),now)};
  const pulse={kind:'pulse',name:'Pulse',payload:{generated_at:at(600),updated_utc:at(10),alerts:[
    {...row,source_url:null,url_primary:url,timestamp_utc:row.timestamp,timestamp:null}
  ]}};
  const {items,health}=build([live,pulse],now);
  assert.deepEqual(health.map(h=>h.accepted),[1,1]);
  assert.equal(items.length,1);
  assert.equal(items[0].evidence.length,1);
  const [e]=items[0].evidence;
  assert.equal(e.url,url);
  assert.equal(e.source,'bsky.app/@news.example.org');
  assert.equal(e.social,true);
  assert.ok(items[0].tags.includes('social'));
  assert.equal(items[0].at,Date.parse(row.timestamp));
  assert.equal(link('https://bsky.app/profile/did%3Aplc%3Aexample/post/123?a=1'),
    'https://bsky.app/profile/did:plc:example/post/123');
});

test('Bluesky profiles, malformed routes and undated social posts stay out of all feeds',()=>{
  for(const path of ['profile/news.example.org','profile/news.example.org/post/123/likes',
    'profile/bad%2Faccount/post/123','profile/invalid/post/123','search?q=Kuwait'])
    assert.equal(link('https://bsky.app/'+path),'');
  const url='https://bsky.app/profile/news.example.org/post/123';
  const news={kind:'news',name:'News',payload:{updated:at(10),cats:{Live:[{head:'Update from Kuwait',link:url}]}}};
  assert.equal(build([news],now).items.length,0);
});

test('Legacy pulse rejects synthetic rows and UKMTO index variants while keeping a specific report',()=>{
  const index=['https://www.ukmto.org/?ref=home','https://ukmto.org/indian-ocean/',
    'https://ukmto.org/Indian-Ocean/Recent-Incidents/?lang=en#entry',
    'https://www.ukmto.org/indian-ocean//recent%2Dincidents'];
  for(const url of index)assert.equal(link(url),'');
  const article='https://www.ukmto.org/indian-ocean/recent-incidents/report-12.pdf';
  const valid={title_ar:'اختبار أنظمة الملاحة في الكويت',timestamp:at(30),url_primary:article};
  const rows=[...index.map(source_url=>({...valid,source_url})),
    ...['kcg-near-1','kcg-cna-2','Demo-3','placeholder_4','test:5'].map(id=>({...valid,id})),
    ...['PLACEHOLDER','تنبيه تجريبي','Test alert.','n/a','بدون عنوان','UNKNOWN'].map(title_ar=>({...valid,title_ar})),
    {...valid,original_title:'placeholder'},valid];
  const {items,health}=build([{kind:'pulse',name:'Pulse',payload:{updated_utc:at(10),alerts:rows}}],now);
  assert.equal(health[0].received,rows.length);
  assert.equal(health[0].accepted,1);
  assert.equal(items[0].title,valid.title_ar);
  assert.equal(items[0].evidence[0].url,article);
});

test('ESNAD failure stays isolated and the configured feed rejects redirects and oversized input',async()=>{
  for(const fetcher of [
    async()=>{throw Error('offline');},
    async()=>new Response('not json'),
    async()=>Response.json({ok:false,alerts:[]}),
    async()=>new Response(null,{status:302}),
    async()=>new Response('x',{headers:{'content-length':String(5*1024*1024)}}),
    async()=>new Response('a'.repeat(4*1024*1024+1))
  ])assert.deepEqual(await loadLive(fetcher),{name:'ESNAD · Live',kind:'news',payload:null});
});

test('ESNAD can supply a review signal independently of all other inputs',async t=>{
  const timestamp=new Date(Date.now()-30000).toISOString();
  const calls=[];
  t.mock.method(globalThis,'fetch',async(url,options)=>{
    if(url!=='https://www.isnad.news/api/live_feed')return new Response(null,{status:503});
    calls.push(options);
    return Response.json({ok:true,updated_utc:timestamp,alerts:[{...story,timestamp}]});
  });
  const res={setHeader(){},end(raw){this.data=JSON.parse(raw);}};
  await handler({method:'GET',url:'/api/esnad-feed'},res);
  assert.equal(calls.length,1);
  assert.equal(calls[0].redirect,'error');
  assert.ok(calls[0].signal instanceof AbortSignal);
  assert.equal(res.statusCode,200);
  assert.deepEqual(res.data.health.filter(h=>h.ok).map(h=>h.name),['ESNAD · Live']);
  assert.equal(res.data.items.length,1);
  assert.equal(res.data.signals[0].status,'social');
});
