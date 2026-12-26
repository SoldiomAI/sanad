import test from 'node:test';
import assert from 'node:assert/strict';
import {parse} from '../app/parse.mjs';
const rss={id:'r1',name:'الناشر',cc:'KW',url:'https://publisher.example.org/feed/',kind:'rss'};
const tg={...rss,kind:'tg',url:'https://t.me/s/AkhbarTest'};
const web={...rss,kind:'web'};
const date='2026-12-26T10:00:00+03:00',now=Date.parse('2026-12-26T07:11:00Z');
const run=(t,src=rss)=>parse(t,src,now);
const item=(url='/news/1',ts=date,title='خبر')=>'<item><title>'+title+'</title><link>'+url+'</link><pubDate>'+ts+'</pubDate></item>';
const wrap=s=>'<rss version="2.0"><channel>'+s+'</channel></rss>';
test('RSS 2.0 preserves a linked headline, not markup or embedded items',()=>{
 const title='<![CDATA[<b>الكويت</b> &amp; &#x632;&#1610;&#1575;&#1585;&#1577;]]>';
 const xml=wrap('<description><![CDATA['+item('/fake')+']]></description><!--'+item('/comment')+'-->'+item('/news/?a=1&amp;b=3','Sat, 26 Dec 2026 07:00:00 GMT',title));
 const [r]=run(xml);
 assert.equal(run(xml).length,1);
 assert.match(r.id,/^[a-z0-9]{14}$/);
 assert.deepEqual(r,{id:r.id,title:'الكويت & زيارة',ts:Date.parse(date),cc:'KW',sid:rss.id,source:rss.name,kind:'rss',url:'https://publisher.example.org/news/?a=1&b=3'});
});
test('Atom prefers alternate HTML and publication time, including namespaced feeds',()=>{
 const xml='<atom:feed><atom:entry><title type="html">A &amp; B</title><atom:link rel="self" href="/wrong"/><link type="application/pdf" href="/pdf"/><link rel="alternate" href="/right" /><updated>2026-12-26T07:04Z</updated><published>'+date+'</published></atom:entry></atom:feed>';
 const [r]=run(xml);assert.equal(r.url,'https://publisher.example.org/right');assert.equal(r.ts,Date.parse(date));
});
test('RDF uses dc:date and rdf:about',()=>{
 const [r]=run('<rdf:RDF><item rdf:about="https://publisher.example.org/rdf"><title>DW</title><dc:date>'+date+'</dc:date></item></rdf:RDF>');
 assert.equal(r.url,'https://publisher.example.org/rdf');assert.equal(r.ts,Date.parse(date));
});
test('unusable dates, opaque ids, missing link, wrong protocol, URL credentials and excluded origins are dropped',()=>{
 const invalid=['','javascript:alert(1)','data:text/plain,test','http://127.0.0.1/','http://internal.local/','http://example.co.il/','https://u:p@news.example.org/x', 'file:///abc','//localhost/a'];
 const rows=invalid.map(u=>item(u)).join('')+['','yesterday','2026-02-30','2027-01-01','10:30'].map(d=>item('/date',d)).join('');
 assert.deepEqual(run(wrap(rows+'<item><title>Opaque</title><guid>001</guid><pubDate>'+date+'</pubDate></item>')),[]);
 assert.deepEqual(run(wrap(item()),{...rss,cc:'IL'}),[]);
 assert.deepEqual(run('<html>Access denied</html>'),[]);
});
test('caps at twelve newest, stable ids collapse tracking noise only',()=>{
 const rows=Array.from({length:18},(_,n)=>item('/s/'+n,'2026-12-26T06:'+('0'+n).slice(-2)+':00Z'));
 const events=run(wrap(rows.join('')));assert.equal(events.length,12);assert.match(events[0].url,/s\/17$/);
 const links=['/s?id=1','/s?id=1&amp;utm_source=aa#frag','/s?id=2'];
 const result=run(wrap(links.map(u=>item(u)).join('')));
 assert.equal(result.length,2);assert.equal(result[0].id,run(wrap(item(links[1],date,'Changed title')))[0].id);
});
test('Telegram uses requested public channel and direct post URL, ignores forwards and other channels',()=>{
 const post=(k,f='')=>'<div class="tgme_widget_message" data-post="'+k+'">'+f+'<div class="tgme_widget_message_text js-message_text"><b>المطار</b><br>مفتوح</div><time datetime="'+date+'"></time></div>';
 const [r,...other]=run(post('AkhbarTest/34')+post('Other/1')+post('akhbartest/35','<div class="tgme_widget_message_forwarded_from"></div>'),tg);
 assert.equal(r.url,'https://t.me/akhbartest/34');assert.equal(r.title,'المطار مفتوح');assert.equal(other.length,0);
 assert.deepEqual(run('<h1>Site Unavailable</h1>',tg),[]);
});
const script=o=>'<script type="application/ld+json">'+JSON.stringify(o)+'</script>';
test('JSON-LD requires article, publisher domain and date; byline references resolve across scripts',()=>{
 const x={'@type':'NewsArticle',author:{'@id':'#author'},headline:'Headline',datePublished:date,url:'/story'};
 const page=script({'@graph':[x,{...x,url:'https://other.example.org/news'},{...x,url:'/a',datePublished:null},{...x,url:'/b','@type':'WebPage'}]})+script({'@type':'ProfilePage',mainEntity:{'@id':'#author','@type':'Person',name:'المراسل الأول'}});
 const author={...web,kind:'person',name:'المراسل الأول'};
 assert.equal(run(page,web).length,1);
 assert.equal(run(page,author)[0].url,'https://publisher.example.org/story');
 assert.deepEqual(run(page,{...author,name:'صحفي آخر'}),[]);
 assert.deepEqual(run(script({...x,author:null}),author),[]);
});
test('Semantic article cards expose dated publisher stories only, no inferred authors or timestamps',()=>{
 const html='<article><h2><a href="/card">Story</a></h2><time datetime="'+date+'"></time></article>';
 assert.equal(run(html,web)[0].title,'Story');
 assert.deepEqual(run(html.replace(date,''),web),[]);
 assert.deepEqual(run(html,{...web,kind:'person'}),[]);
});
