import test from 'node:test';
import assert from 'node:assert/strict';
import {cluster, matches} from '../app/engine.mjs';
const time = Date.UTC(2026, 11, 25, 9);
const A = {id:'1',ts:time,cc:'KW',kind:'rss',source:'كويت نيوز',url:'https://www.q8news.com/local/1',title:'إغلاق ميناء الشويخ مؤقتا بسبب الغبار الكثيف في الكويت'};
const B = {id:'2',ts:time-5000,cc:'GB',kind:'rss',source:'BBC عربي',url:'https://www.bbc.co.uk/arabic/2',title:'الكويت تعلن إغلاق ميناء الشويخ بسبب الغبار الكثيف'};
const check = (item,level) => { const result=cluster([A,item]); assert.equal(result.length,1);assert.equal(result[0].level,level); };
test('Arabic and English title phrases only', () => {
  const r = {title:'عاجل | إغـلاق مِينَاءِ الشُّويخ، الساعة ١٢.. Live News',source:'هرمز',location:'Hormuz'};
  for (const word of ['اغلاق ميناء','الشويخ', 'الساعة 12', 'live news']) assert.ok(matches(r,[word]));
  for (const word of ['هرمز','Hormuz','Live Newsroom','إغلاق الشويخ','12.2']) assert.ok(!matches(r,[word]));
  assert.equal(matches({title:'وهرمز هرمزگان'},['هرمز']),false);
  assert.ok(matches(r,[]));
  assert.ok(matches(r,['غير موجود','LIVE']));
});
test('Cross-publisher overlap with different language of publication country', () => {
  const raw=[B,A,B];
  const result=cluster(raw);
  assert.equal(raw[0].id,B.id);
  assert.equal(result.length,1);
  assert.equal(result[0].id,A.id);
  assert.deepEqual(result[0].sources,[A,B]);
  assert.equal(result[0].level,'corroborated');
});
test('Copies and publisher suffixes never corroborate', () => {
  check({...B,title:A.title},'single');
  check({...B,title:'عاجل : '+A.title+' | BBC'},'single');
  check({...B,title:A.title.split(' ').reverse().join(' ')},'single');
});
test('Publisher identity, wire, shared origin, identity fallbacks', () => {
  check({...B,url:'https://mobile.q8news.com/news'},'single');
  check({...B,source:A.source},'single');
  check({...B,source:'Q8News'},'single');
  check({...B,source:''},'single');
  check({...B,url:'javascript:alert(1)'},'single');
  assert.equal(cluster([{...A,wire:'رويترز'},{...B,wire:'Reuters'}])[0].level,'single');
  assert.equal(cluster([{...A,source:'الجزيرة نت'},{...B,source:'Al Jazeera English'}])[0].level,'single');
  assert.equal(cluster([{...A,network:'BBC'},{...B,network:'BBC'}])[0].level,'single');
});
test('Similarity too weak, stale or invalid', () => {
  assert.equal(cluster([A,{...B,title:'الكويت تعلن مشاريع إثرائية قرب ميناء الشويخ'}]).length,2);
  assert.equal(cluster([A,{...B,ts:time-21600001}]).length,2);
  assert.deepEqual(cluster([null,{ts:1,title:''},{ts:NaN,title:'news'}]),[]);
});
test('Disagreement and numeric conflicts require verification', () => {
  check({...B,title:'الكويت تنفي إغلاق ميناء الشويخ مؤقتا بسبب الغبار الكثيف'},'disputed');
  check({...B,title:'فتح ميناء الشويخ مؤقتا بسبب الغبار الكثيف في الكويت'},'disputed');
  const src = [{...A,title:'Kuwait airport closes 3 public passenger terminals amid dust storm'}, {...B,title:'Kuwait airport closes 4 public passenger terminals amid dust storm'}];
  assert.equal(cluster(src)[0].level,'disputed');
});
test('Separate English report and chronological ordering', () => {
  const x={...A,title:'Kuwait closes airport terminals amid heavy dust storm'},y={...B,title:'Kuwait closes airport terminals following severe dust storm'};
  assert.equal(cluster([x,y])[0].level,'corroborated');
  const newer={...A,id:'3',title:'Other news',ts:time+200};
  assert.deepEqual(cluster([A,B,newer]).map(r=>r.id),['3','1']);
});
test('Templated regional headlines with different locations stay separate', () => {
  const titles = ['الكويت','دبي'].map((city,i) => ({...[A,B][i],title:'إغلاق مطار '+city+' الدولي بسبب تدني الرؤية الأفقية'}));
  assert.equal(cluster(titles).length,2);
});
test('Earlier reports conflicting in number remain reviewable behind a newer general headline', () => {
  const rows=[A,B,{...B,id:'3'}].map((it,i)=>({...it,title:['Firefighters rescue passengers following fire at Kuwait airport','Firefighters rescue 12 passengers following fire at Kuwait airport','Firefighters rescue 15 passengers following fire at Kuwait airport'][i]}));
  assert.equal(cluster(rows)[0].level,'disputed');
});
