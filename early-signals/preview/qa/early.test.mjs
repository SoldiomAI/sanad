import {test} from 'node:test';
import assert from 'node:assert/strict';
import {stopwatch,archivedSocial} from '../app/timing.mjs';
import {key,parse} from '../app/parse.mjs';
import {cluster} from '../app/engine.mjs';
import {readFileSync}from 'node:fs';
const registry=JSON.parse(readFileSync(new URL('../app/book.json',import.meta.url)));
const link='https://publisher.com/event/12';
const id=key(new URL(link)),t=Date.now();
const live={id,url:link,title:'Airport reopening in Kuwait following runway inspection',ts:t};
const base=[{source_url:'https://publisher.com/other'}];
test('Catalog totals, strict IDs, HTTPS upgrades, visibility and exclusions',()=>{
 assert.equal(registry.length,4922);assert.equal(new Set(registry.map(v=>v.id)).size,4922);
 for(const [kind,count]of Object.entries({rss:2024,tg:1300,web:1166,person:432}))assert.equal(registry.filter(v=>v.kind===kind).length,count);
 assert.equal(registry.filter(v=>v.primary).length,10);
 assert.equal(registry.filter(v=>v.blocked).length,26);
 for(const v of registry.slice(3540))assert.match(v.fetchUrl||v.url,/^https:\/\//);
});
test('Timing requires baseline, subsequent absence and later appearance, same canonical URL',()=>{
 const watch=stopwatch();watch.sample(base,t-200);watch.signal(live,t);
 watch.sample(base,t+6000);watch.sample([{source_url:link+'?utm_source=ref'}],t+70000);
 assert.equal(watch.report().total,1);assert.equal(watch.report().results[0].observedMs,70000);
 watch.sample([{source_url:link}],t+80000);assert.equal(watch.report().total,1);
});
test('No lead for startup, old signal, no intervening negative, prior publication, outage or mirrored stories',()=>{
 for(const variant of ['old','none','first','published','long','esnad','archive','candidate']){
  const watch=stopwatch();if(variant!=='none')watch.sample(variant==='published'?[{source_url:link}]:base,t-200);
  watch.signal({...live,ts:variant==='old'?t-1e6:t,via:variant,candidate:variant==='candidate'},t);
  if(variant!=='first')watch.sample(base,t+15000);
  watch.sample([{source_url:link}],t+(variant==='long'?1e6:70000));
  assert.equal(watch.report().total,0,variant);
 }
});
test('Kuwait CAP messages sharing one current XML link have separate identities',()=>{
 const src=registry.find(v=>v.primary&&v.cc==='KW');assert.ok(src);
 const xml='<rss><channel>'+[1,2].map(n=>'<item><title>Fog</title><link>https://www.met.gov.kw/XML/cap.xml</link><guid>urn:oid:'+n+'</guid><description>Warning '+n+'</description><pubDate>'+new Date(t).toUTCString()+'</pubDate></item>').join('')+'</channel></rss>';
 const entries=parse(xml,src);assert.equal(entries.length,2);assert.match(entries[0].title,/Warning/);
});
test('Original social mirrors are labelled, external unrecognized links discarded',()=>{
 const a={source_primary:'Test publisher',original_title:'News published for test only',timestamp_utc:new Date(t).toISOString()};
 const out=archivedSocial(['https://www.youtube.com/watch?v=123','https://fake.example.org/post/13'].map(source_url=>({...a,source_url})));
 assert.equal(out.length,1);assert.ok(out[0].candidate);assert.equal(out[0].via,'archive')
});
test('Candidates cannot serve as independent confirmation',()=>{
 const a={...live,source:'First paper',title:'Heavy rain closes roads in Kuwait on Thursday'};
 const b={...a,id:'a2',url:'https://another.net/post',source:'Second paper',title:'Heavy rain closes roads in Kuwait on Friday'};
 assert.equal(cluster([a,b])[0].level,'corroborated');
 assert.equal(cluster([a,{...b,candidate:true}])[0].level,'single');
 assert.equal(cluster([a,{...b,url:'https://bsky.app/profile/publisher.com/post/abc'}])[0].level,'single');
});
