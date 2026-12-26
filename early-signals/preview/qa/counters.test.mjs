import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,readFileSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {makeMonitor} from '../app/monitor.mjs';

// The bundled demo seed is time-sensitive. Place the fixture window entirely
// beyond it so these tests also work on the day the bundle was created.
const app=fileURLToPath(new URL('../app/',import.meta.url));
const seed=JSON.parse(readFileSync(join(app,'seed.json')));
const now=Math.max(Date.now(),...seed.map(s=>s.ts))+48*3600000;
const point={lat:29.3,lon:47.9,precision:'point',method:'georss:point'};
function item(id,age,fields={}){
 return {id,sid:'fixture-'+id,kind:'rss',cc:'SA',source:'Source '+id,
  url:'https://'+id+'.example/story',ts:now-age,title:'Fixture '+id,...fields};
}
function monitor(t,items,options,clock=()=>now,send=()=>assert.fail('snapshot sent an alert')){
 const path=mkdtempSync(join(tmpdir(),'esnad-counter-'));
 let m;
 t.after(()=>{try{m?.stop()}finally{rmSync(path,{force:true,recursive:true})}});
 t.mock.method(Date,'now',clock);
 writeFileSync(join(path,'monitor.json'),JSON.stringify({items,geoVersion:1}));
 const cwd=process.cwd();
 try{
  process.chdir(app);
  // Never call run(): the snapshot alone exercises filtering and aggregation.
  m=makeMonitor(path,{stop(){},send},()=>{},options);
 }finally{process.chdir(cwd)}
 return m;
}

test('All active filters select the same report in a multi-publisher cluster',async t=>{
 const lead=item('riyadh',1000,{title:'Storm disrupts coastal shipping near central port tonight',
  summary:'Saudi details',titleAr:'عنوان الرياض',source:'Riyadh Desk',geo:point,primary:true});
 const local=item('kuwait',2000,{title:'Storm disrupts coastal shipping near central port overnight',
  summary:'Kuwaiti details',cc:'KW',source:'Local Desk',kind:'tg'});
 const archive=item('archive',3000,{title:lead.title,kind:'social',cc:'QA',source:'Archive Wire',via:'archive'});
 const direct=item('direct',4000,{title:lead.title,kind:'social',cc:'BH',source:'Direct Wire',via:'Jetstream'});
 const candidate=item('candidate',5000,{title:lead.title,kind:'rss',cc:'KW',source:'Unreviewed Desk',candidate:true});
 const m=monitor(t,[lead,local,archive,direct,candidate,{...local},item('too-old',37*3600000),item('future',-300000)]);
 const all=m.list('','','');
 assert.equal(all.total,1,JSON.stringify(all.items.map(r=>[r.id,r.title,r.n])));
 assert.equal(all.items[0].id,lead.id);
 assert.equal(all.items[0].level,'corroborated');
 assert.equal(all.items[0].n,5);
 assert.equal(all.stats.count,5);
 assert.equal(all.stats.evaluation.verified,5);
 assert.equal(all.stats.groups,1);
 assert.equal(all.stats.similar,1);
 await t.test('country selects matching publisher and preserves group status and link count',()=>{
  const r=m.list('KW','','corroborated');
  assert.equal(r.total,1);
  const article=r.items[0];
  for(const k of ['id','sid','cc','source','url','kind','title','ts','titleAr','geo','primary','via'])
   assert.equal(article[k],local[k],k);
  assert.equal(article.level,all.items[0].level);
  assert.equal(article.n,5);
  assert.equal(m.list('KW','','disputed').total,0);
  assert.equal(m.event(article.id).summary,local.summary);
  assert.equal(m.event(article.id).url,local.url);
  assert.equal(m.event(article.id).geo,undefined);
  assert.equal(m.event(lead.id).summary,lead.summary);
 });
 await t.test('search by title or publisher displays that report, independent of the leading item',()=>{
  for(const q of ['OvErNiGhT','local desk']){
   const result=m.list('',q,'');
   assert.equal(result.items[0].id,local.id);
   assert.equal(result.items[0].url,local.url);
  }
  assert.equal(m.list('KW','riyadh','').total,0);
  assert.equal(m.list('SA','overnight','').total,0);
  assert.equal(m.list('KW','unreviewed','').items[0].id,candidate.id);
 });
 await t.test('mode cannot borrow country or search terms from a different member',()=>{
  const list=(mode,cc='',q='')=>m.list(cc,q,'',0,mode);
  for(const [mode,record] of [['direct',direct],['social',archive],['primary',lead],['tg',local],['candidate',candidate]]){
   const result=list(mode);
   assert.equal(result.items[0].id,record.id,mode);
   assert.equal(result.items[0].n,5);
  }
  assert.equal(list('social','','direct wire').items[0].id,direct.id);
  assert.equal(list('direct','QA').total,0);
  assert.equal(list('direct','','archive wire').total,0);
  assert.equal(list('tg','KW','unreviewed').total,0);
  assert.equal(list('primary','','overnight').total,0);
  assert.equal(list('candidate','KW','local desk').total,0);
  assert.equal(list('tg','KW','overnight').items[0].id,local.id);
  assert.equal(m.list('','','').items[0].id,lead.id);
 });
});

test('Pagination applies after filtering and does not turn report count into group count',t=>{
 const items=Array.from({length:80},(_,i)=>item('ticker'+i,1000+i,{cc:i%2?'SA':'KW'}));
 const m=monitor(t,[...items,...items.slice(0,15)]);
 const first=m.list('KW','','',0),next=m.list('KW','','',35);
 assert.equal(first.items.length,35);
 assert.equal(next.items.length,5);
 assert.equal(first.total,40);
 assert.equal(next.total,40);
 assert.equal(m.list('KW','','',40).items.length,0);
 assert.deepEqual([...first.items,...next.items].map(v=>v.id),items.filter(v=>v.cc==='KW').map(v=>v.id));
 assert.equal(first.stats.count,80);
 assert.equal(next.stats.groups,80);
 assert.equal(next.stats.count,next.stats.evaluation.verified);
});

test('A full window retains at most 6,500 distinct reports including the geographic reserve',t=>{
 const items=Array.from({length:6502},(_,i)=>item('report'+i,2000+i));
 const geo=item('georeport',3600000,{geo:point,primary:true});
 const m=monitor(t,[...items,geo,items[0]]);
 const result=m.list('','','');
 assert.equal(result.stats.materialWindow.capacity,6500);
 assert.equal(result.stats.materialWindow.maxAgeHours,36);
 assert.equal(result.stats.materialWindow.seq,result.stats.seq);
 assert.equal(result.stats.materialWindow.asOf,result.stats.evaluation.lastCheck);
 assert.equal(result.stats.count,6500);
 assert.equal(result.stats.count,result.stats.evaluation.verified);
 assert.equal(result.total,6500);
 assert.equal(result.stats.groups,result.total);
 assert.equal(result.stats.similar,0);
 assert.equal(m.event(items[6498].id).id,items[6498].id);
 assert.equal(m.event(items[6499].id),null);
 assert.equal(m.event(geo.id).id,geo.id);
 assert.equal(m.geo().items.length,1);
 assert.equal(m.geo().stats.count,result.stats.count);
});

test('A stats cache miss during intake does not expose the unfinished batch',t=>{
 const sent=[];
 let receive,clock=now;
 const m=monitor(t,[item('old',300000,{title:'Port expansion plans submitted to municipal council'})],
  {connectSocial({onItem}){receive=onItem;return {stats:()=>[],stop(){}}}},()=>clock,async news=>{sent.push(news.id)});
 const first=m.stats();
 assert.equal(first.count,1);
 const incoming=item('incoming',160000,{kind:'social',title:'New vaccination clinics open in rural areas'});
 clock+=4100; // beyond the stats cache TTL, before the next explicit refresh
 receive(incoming);
 receive({...incoming});
 receive(item('new',120000,{kind:'social',title:'Airline announces summer schedule for island flights'}));
 const pending=m.list('','','');
 assert.equal(pending.stats.seq,first.seq);
 assert.equal(pending.stats.count,first.count);
 assert.equal(pending.stats.evaluation.verified,first.count);
 assert.equal(pending.total,first.groups);
 assert.equal(pending.items.length,1);
 assert.deepEqual(sent,[]);
 m.refresh();
 const published=m.list('','','');
 assert.equal(published.stats.seq,first.seq+1);
 assert.equal(published.stats.materialWindow.seq,published.stats.seq);
 assert.equal(published.stats.count,3);
 assert.equal(published.stats.evaluation.verified,3);
 assert.equal(published.total,3);
 assert.deepEqual(sent.sort(),['incoming','new']);
 assert.equal(published.stats.groups,published.total);
 clock+=37*3600000;
 receive(item('fresh',0,{kind:'social',ts:clock-60000,title:'Students collect prizes at annual science fair'}));
 m.refresh();
 assert.equal(m.stats().count,1);
 assert.deepEqual(m.list('','','').items.map(r=>r.id),['fresh']);
 assert.equal(sent.at(-1),'fresh');
});

test('A selected report stays visible in a large group even beyond the coverage limit',t=>{
 const items=Array.from({length:31},(_,i)=>item('wire'+i,1000+i,
  {title:'Annual harvest festival opens in mountain village this morning',cc:i===30?'KW':'SA'}));
 const m=monitor(t,items);
 const selected=m.list('KW','','').items[0];
 assert.equal(selected.id,'wire30');
 assert.equal(selected.n,31);
 const story=m.event(selected.id);
 assert.equal(story.id,selected.id);
 assert.equal(story.coverageCount,31);
 assert.equal(story.sources.length,25);
 assert.equal(story.sources[0].id,selected.id);
 assert.equal(new Set(story.sources.map(s=>s.id)).size,25);
});
