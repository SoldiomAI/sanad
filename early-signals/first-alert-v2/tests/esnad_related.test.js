'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const { related } = require('../esnad-ui/related');
const baseTime = Date.parse('2026-12-24T15:00:00Z');
const title = 'تعليق حركة الملاحة في ميناء الشويخ بسبب عاصفة رملية';
const en = 'Shipping traffic suspended at Shuwaikh port due to a sandstorm';
function report(id, overrides={}) {
  return { id, title, en, at:baseTime, countries:['kw'], evidence:[{url:'https://example.org/news/'+id}], ...overrides };
}

test('matches Arabic headline variants without mutating or merging evidence', () => {
  const record=report('a'), similar=report('b',{title:'عاجل.. تعليـق حركة الملاحة بميناء الشويخ بسبب العاصفة الرملية'});
  const items=[similar,record], saved=JSON.stringify(items);
  const matches=related(record,items);
  assert.equal(matches.length,1);
  assert.equal(matches[0].item,similar);
  assert.ok(matches[0].similarity>=0.63 && matches[0].similarity<=1);
  assert.equal(JSON.stringify(items),saved);
  assert.deepEqual(Object.keys(matches[0]).sort(), ['item','similarity']);
});

test('links via English alternate headline and ranks closer matches first', () => {
  const origin=report('a');
  const exact=report('b',{title:en,en:''});
  const near=report('c',{title:'Shipping traffic suspended at Shuwaikh port due to dangerous sandstorm',en:''});
  assert.deepEqual(related(origin,[near,exact]).map(m=>m.item), [exact,near]);
});

test('filters invalid evidence, duplicates, uncertain times, other countries and quakes', () => {
  const r=report('a'), good=report('good');
  const bad=[
    r,report('a'),report('b',{at:null}),report('c',{at:baseTime+12*3600000+1}),
    report('d',{at:baseTime-12*3600000-1}),report('e',{countries:['om']}),
    report('f',{conflict:true}),report('g',{tags:['quake']}),report('h',{evidence:[]}),
    report('i',{evidence:[{url:'javascript:alert(1)'}]}),
    report('j',{evidence:[{url:r.evidence[0].url+'?utm_source=feed'}]}),
    report('z',{evidence:good.evidence}),null
  ];
  assert.deepEqual(related(r,[...bad,good,good]).map(m=>m.item),[good]);
  assert.deepEqual(related(null,bad),[]);
  assert.deepEqual(related(r,null),[]);
});

test('excludes opposed headlines, changing figures, and translation-only coincidences', () => {
  const r=report('a',{title:'إغلاق ميناء الشويخ بسبب حريق في ٣ ناقلات نفط'});
  const variants=[
    'إغلاق ميناء الشويخ بسبب حريق في ٧ ناقلات نفط',
    'تنفي إدارة الميناء إغلاق ميناء الشويخ بسبب حريق في ٣ ناقلات نفط',
    'إعادة فتح ميناء الشويخ بسبب حريق في ٣ ناقلات نفط',
    'اعتماد خطط تطوير منظومة النقل والخدمات في ميناء الشويخ',
  ];
  const good=report('b',{title:'عاجل: اغلاق ميناء الشويخ بسبب حريق في 3 ناقلات نفط'});
  assert.deepEqual(related(r,[good,...variants.map((title,i)=>report('v'+i,{title}))]).map(m=>m.item),[good]);
});

test('rejects templated notices that differ only by facility or order of counts',()=>{
  const templates=[
    [title, title.replace('الشويخ','الشعيبة')],
    [en, en.replace('Shuwaikh','Shuaiba')],
    ['Kuwait International Airport cancels flights due to fog','Dubai International Airport cancels flights due to fog'],
    ['حريق في مصنع تسبب في وفاة ٣ وإصابة ٩ عمال','حريق في مصنع تسبب في وفاة ٩ وإصابة ٣ عمال'],
  ];
  for (const [a,b] of templates) assert.deepEqual(related(report('a',{title:a}),[report('b',{title:b})]),[]);
});

test('sparse generic reports do not match; malformed input is ignored',()=>{
  const a=report('a',{title:'عاجل الكويت ميناء الشويخ',en:''});
  assert.deepEqual(related(a,[report('b',{title:a.title,en:''})]),[]);
  assert.deepEqual(related(report('a'),[report('b',{title:'نفي الخبر'}),report('c',{title:null})]),[]);
  assert.deepEqual(related(report('a'),[{},null,report('c',{title:null,en:null})]),[]);
});

test('browser UMD binding is available without a DOM',()=>{
  const ctx={Esnad:require('../esnad-ui/model')};
  vm.runInNewContext(fs.readFileSync(require.resolve('../esnad-ui/related'),'utf8'),ctx);
  assert.equal(ctx.EsnadRelated.related(report('a'),[report('b')]).length,1);
});
