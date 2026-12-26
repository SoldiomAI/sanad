import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {measure,createClock,match} from '../app/clock.mjs';
import {parse} from '../app/parse.mjs';
import {readDirectory} from '../app/monitor.mjs';
const base=Date.UTC(2026,11,26,10),title='عودة طريق اللاذقية أريحا السريع للخدمة عقب افتتاح جسر القساطل';
const item={id:'a',sid:'source1',source:'صحيفة',title,ts:base,url:'https://publisher.example.org/100',kind:'rss'};
const aj={...item,id:'b',sid:'t27981ac19f',source:'الجزيرة',url:'https://t.me/AjaNews/100',kind:'tg',ts:base+120000};
function use(t){
 const path=mkdtempSync(join(tmpdir(),'clock-'));let current=base+130000,clock;
 function open(){clock=createClock(path,()=>current);return clock}
 t.after(()=>{clock.close();rmSync(path,{force:true,recursive:true})});
 return {log:open(),restart:()=>{clock.close();return open()},set:n=>current=n}
}
test('First receipt survives a restart and re-fetch with changed title and date',t=>{
 const c=use(t);c.log.log(item,base+5512);const next=c.restart();
 next.log({...item,title:'new',ts:base+6100},base+7100);const rows=next.rows('a');
 assert.equal(rows.length,1);assert.equal(rows[0].received,base+5512);assert.equal(rows[0].title,title);
});
test('Candidate, mirror and direct receipts cannot mask each other',t=>{
 const {log:c}=use(t);c.log({...item,via:'esnad'},base+100);
 c.log({...item,sid:'test',candidate:true},base+200);c.log(item,base+2000);c.log(aj,aj.ts+1000);
 assert.equal(c.rows('a').length,3);assert.equal(c.report().suggestions[0].deltaMs,118000)
});
test('No synthetic win from backfill, mirrored headlines, attributed copies or a timestamp discrepancy',t=>{
 const {log:c}=use(t);
 for(const [i,v] of [{candidate:true},{aggregator:true},{via:'archive'},{via:'esnad'},{unclear:true},{ts:base+3000},{title:'قناة الجزيرة '+title},{source:'Sky News Arabia'},{url:aj.url},{ts:base-4*3600000}].entries())c.log({...item,id:'x'+i,...v},base+1000);
 c.log(item,base+80,true);c.log(aj,aj.ts+10);
 assert.equal(c.report().suggestions.length,0);assert.equal(c.report().eligible,1);
});
test('Slow discovery stays negative when the channel arrived later in processing',t=>{
 const {log:c}=use(t);c.log(item,base+125000);c.log(aj,base+129000);
 assert.equal(c.report().suggestions[0].deltaMs,-5000);assert.equal(c.report().channels[0].late,1)
});
test('Two reports from the same network do not count twice',t=>{
 const {log:c}=use(t);c.log(item,base+15000);c.log(aj,base+123000);
 c.log({...aj,sid:'v5ajnews',id:'c',url:'https://www.aljazeera.net/news/1',ts:base+100000},base+125000);
 assert.equal(c.report().suggestions.length,1);assert.equal(c.report().suggestions[0].deltaMs,85000)
});
test('Tentative and confirmed, conflicting number or negation do not match',()=>{
 const a={id:'a',eligible:true,title,received:base,published:base},b={...a,id:'b',channel:'ar'};
 for(const token of ['15','لم','سيصل','ينفي','اغلاق'])assert.equal(match([a,{...b,title:token+' '+title}]).length,0)
});
test('Conflicting Al Jazeera RSS is kept for audit but excluded',t=>{
 const {log:c}=use(t);c.log({...aj,sid:'r98c1877301',url:'https://www.aljazeera.net/news/1'},base+125000);
 assert.equal(c.rows('b')[0].reason,'conflicting-rss-clock')
});
test('Sitemap trusts same-origin explicit publication time only, not lastmod',()=>{
 const data='<url><loc>https://www.alarabiya.net/a</loc><lastmod>2026-12-26T10:35:00Z</lastmod><news:title>حدث جديد</news:title><news:publication_date>2026-12-26T14:00:00+04:00</news:publication_date></url>';
 const src={name:'العربية',id:'v5arnews',cc:'SA',sitemap:true,url:'https://www.alarabiya.net/ar-news-sitemap.xml',kind:'rss'};
 assert.equal(parse(data,src,base)[0].ts,base);
 for(const a of [data.replace('+04:00',''),data.replace('www.alarabiya.net','test.example.org'),data.replace('news:publication_date','other')])assert.equal(parse(a,src,base).length,0)
});
test('Unavailable median is null. Both signs and ties included',()=>{
 assert.equal(measure([])[0].medianMs,null);
 const r=measure([3000,1200,-4000,100].map(deltaMs=>({channel:'ar',deltaMs})))[1];
 assert.deepEqual([r.n,r.wins,r.late,r.ties,r.medianMs],[4,2,1,1,650])
});
test('Retention expires records while preserving reviewed evidence',t=>{
 const c=use(t);c.log.log(item,base);c.set(base+8*86400000);
 c.log.log({...item,id:'d',ts:base+8*86400000},base+8*86400000);
 assert.equal(c.log.rows('a').length,0);const r=c.log.report();
 assert.equal(r.reviewed.length,9);assert.equal(r.reviewed.filter(x=>x.deltaMs>0).length,5);
 assert.equal(r.reviewed[0].deltaMs,57996);assert.equal(r.reviewed[1].alternate.published-r.reviewed[1].source.received,809996)
});
test('Archive has a proof link for each extension, no repeated IDs or reserved regions',()=>{
 const cwd=process.cwd();process.chdir(new URL('../app',import.meta.url).pathname);
 try{const b=readDirectory().book,ext=b.filter(x=>x.role);
 assert.ok(b.length>=28000);assert.equal(b.length,new Set(b.map(x=>x.id)).size);
 assert.equal(b.filter(x=>x.benchmark).length,6);
 assert.ok(ext.length>=23000);assert.ok(ext.every(x=>x.proof.startsWith('https://')&&x.cc!=='IL'));
 assert.ok(ext.filter(r=>r.kind==='x').every(x=>x.candidate));
 assert.ok(ext.filter(r=>r.kind==='tg').length>=250)}finally{process.chdir(cwd)}
});
