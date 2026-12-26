import test from 'node:test';
import assert from 'node:assert/strict';
import {parse,kwCapChange} from '../app/parse.mjs';

const sent='2026-12-26T12:50:31+03:00',expires='2026-12-27T08:00:00+03:00',now=Date.parse(sent)+360000;
const primary={id:'official',cc:'KW',name:'Official test',kind:'rss',url:'https://example.org/rss',primary:true};
const item=(extra='',id=1)=>'<item><title>Regional bulletin</title><link>/item/'+id+'</link><pubDate>'+sent+'</pubDate>'+extra+'</item>';
const feed=content=>'<rss><channel>'+content+'</channel></rss>';
const read=(extra,src=primary)=>parse(feed(item(extra)),src,now)[0];
const simple=pair=>'<georss:point>'+pair+'</georss:point>';
const wgs=(a,b)=>'<geo:lat>'+a+'</geo:lat><geo:long>'+b+'</geo:long>';
const wrapped='<geo:Point>'+wgs('29.22','-115.011')+'</geo:Point>';
const point={lat:29.22,lon:-115.011,precision:'point',method:'georss:point'};

test('GeoRSS Atom reads ordered coordinates and a sanitized summary from separate fields',()=>{
  const [it]=parse('<feed xmlns:georss="http://www.georss.org/georss"><entry><title>M 4.8</title><link rel="alternate" href="/123"/><updated>'+sent+'</updated><summary type="html"><![CDATA[<dl><dt>Depth</dt><dd>5 km</dd><dt>Location</dt><dd>29&deg;N</dd></dl>]]></summary>'+simple(' 29.22\n -115.011 ')+'<georss:elev>-4811</georss:elev></entry></feed>',primary,now);
  assert.deepEqual(it.geo,point);
  assert.equal(it.summary,'Depth 5 km Location 29°N');
  assert.equal(it.title,'M 4.8');
});

test('Both WGS84 encodings work and GDACS-style matching fields yield one location',()=>{
  const expected={...point,method:'geo:lat/long'};
  assert.deepEqual(read(wgs(29.22,-115.011)).geo,expected);
  assert.deepEqual(read(wrapped).geo,expected);
  assert.deepEqual(read(wrapped+simple('29.2200 -115.0110')).geo,point);
  assert.equal(read(wrapped+simple('29.2200 -115.0111')).geo,undefined);
  assert.equal(read(wgs(0,45)).geo.lat,0);
});

test('Malformed, ambiguous, nested, unlocated and area reports have no inferred point',()=>{
  for(const x of ['','91 10','-90.1 23','1 -181','0 0','NaN 23','Infinity 1','1 2 3','1,2','+4.2','0x10 12','1e1 50','15<x/> 10'])
    assert.equal(read(simple(x)).geo,undefined,x);
  const valid=simple('29 48');
  for(const tag of ['<geo:lat>29</geo:lat>',valid+valid,valid+'<georss:polygon>29 48 30 49 31 50</georss:polygon>',
    '<geo:Point><geo:lat>29</geo:lat></geo:Point><geo:long>48</geo:long>',
    '<geo:Point><geo:lat>29</geo:lat></geo:Point><geo:Point><geo:long>48</geo:long></geo:Point>',
    '<description>Kuwait 29 48 '+valid+'</description>', '<description><![CDATA['+valid+']]></description>',
    '<author>'+valid+'</author>','<georss:circle>29 48 150</georss:circle>',''])
    assert.equal(read(tag).geo,undefined,tag);
  assert.equal(parse(feed(valid+item()),primary,now)[0].geo,undefined);
  for(const props of [{primary:false},{candidate:true},{blocked:true}])assert.equal(read(valid,{...primary,...props}).geo,undefined);
});

test('GeoRSS preserves a bounded batch for primary sources only',()=>{
  const body=feed(Array.from({length:100},(_,id)=>item(simple('29 48'),id)).join(''));
  assert.equal(parse(body,primary,now).length,64);
  assert.equal(parse(body,{...primary,primary:false},now).length,12);
});

test('RSS and JSON-LD summaries are bounded plain text, preserving wording and numbers',()=>{
  const headline='Китай ще увеличи разходите през 2027 г.';
  const sample='<description><p>'+headline+'</p><script>ignore</script><style>hide</style><div>&amp; 2028</div>\u202e</description>';
  assert.equal(read(sample).summary,headline+' & 2028');
  assert.equal(read('<description><![CDATA[<img alt="bad"/>Тест <!-- omit --> <noscript>ignore</noscript><b>2</b>]]></description>').summary,'Тест 2');
  assert.equal(read('<description>Regional bulletin</description>').summary,undefined);
  const long=read('<description>'+'🗞'.repeat(1500)+'</description>').summary;
  assert.equal(Array.from(long).length,1250);
  assert.ok(long.endsWith('🗞…'));
  const article={'@type':'NewsArticle',datePublished:sent,url:'/id',headline:'Title',description:'<b>First</b> report'};
  const [news]=parse('<script type="application/ld+json">'+JSON.stringify(article)+'</script>',{...primary,kind:'web'},now);
  assert.equal(news.summary,'First report');
});

const src={...primary,id:'kwcap',url:'https://www.met.gov.kw/XML/cap.xml'};
const digest={...primary,id:'kwrss',url:'https://www.met.gov.kw/rss_eng/kuwait_cap.xml'};
const origin='urn:oid:2.49.0.0.414.0.111';
const ring='29,47 29.4,47.5 29,48 29,47';
const sender='forecast@met.gov.kw';
function info(lang,headline,desc,shape=ring){
  return '<info><language>'+lang+'</language><event>Fog</event><headline>'+headline+'</headline><description>'+desc+'</description><expires>'+expires+'</expires><area><areaDesc>Test</areaDesc><polygon>'+shape+'</polygon></area></info>';
}
const ar=info('ar-KW','ضباب','انخفاض الرؤية إلى أقل من 1000 م');
const en=info('en-US','Fog','Poor visibility');
const references='<references>'+sender+','+origin+','+sent+'</references>';
function cap(body=en+ar,type='Alert',id=origin){
  return '<?xml version ="1.0" encoding="UTF-8"?><alert xmlns="urn:oasis:names:tc:emergency:cap:1.2"><identifier>'+id+'</identifier><sender>'+sender+'</sender><sent>'+sent+'</sent><status>Actual</status><msgType>'+type+'</msgType><scope>Public</scope>'+body+'</alert>';
}

test('Kuwait CAP selects the Arabic bulletin and its shape once and shares an identity with its English digest',()=>{
  const [row]=parse(cap(),src,now);
  const [rss]=parse(feed('<item><title>Fog</title><link>'+src.url+'</link><guid isPermaLink="false">'+origin+'</guid><pubDate>'+sent+'</pubDate></item>'),digest,now);
  assert.equal(rss.id,row.id);
  assert.equal(row.title,'ضباب');
  assert.equal(row.summary,'انخفاض الرؤية إلى أقل من 1000 م');
  assert.deepEqual(row.geo,{method:'cap:polygon',precision:'area',rings:[[[29,47],[29.4,47.5],[29,48],[29,47]]],expires:Date.parse(expires)});
  assert.equal(parse(cap(en),src,now)[0].title,'Fog');
  assert.equal(parse(cap(ar.replace('</area>','<polygon>'+ring+'</polygon></area>')),src,now)[0].geo.rings.length,2);
});

test('Only valid, current, public CAP messages from the designated primary can add live geometry',()=>{
  for(const input of [cap().replace('Actual','Test'),cap().replace('Public','Private'),cap().replace('Actual','Exercise'),
    cap().replace('Actual','Actual</status><status>Actual'),cap().replace(sent,'2026-12-26T19:00:00Z'),cap().replaceAll(expires,sent),
    cap().replace('cap:1.2','unknown'),cap().replace('</alert>',''),'<rss>'+cap()+'</rss>','<!DOCTYPE test>'+cap(),
    cap(ar.replace(ring,'29,47 29,48 30,48 30,47')),cap(ar.replace(ring,'29,47 29,49 50,48 29,47')),
    cap(ar.replace(ring,'29,47 29,49 NaN,48 29,47')),cap(ar.replace(ring,'29,47 29,49 29,48 29,47')),
    cap(ar.replace(ring,'29,47 30,49 30,47 29,49 29,47')),cap(ar.replaceAll('polygon','circle')),cap(ar,'Update')])
    assert.deepEqual(parse(input,src,now),[]);
  assert.deepEqual(parse(cap(),src,Date.parse(expires)),[]);
  assert.deepEqual(parse(cap(),{...src,primary:false},now),[]);
  assert.deepEqual(parse(cap(),{...src,url:'https://other.example.org/cap.xml'},now),[]);
});

test('CAP Update and Cancel expose the identities to retire. Cancellation is never a live alert.',()=>{
  const initial=parse(cap(),src,now)[0];
  const update=cap(references+ar,'Update',origin+'2');
  const cancel=cap(references,'Cancel',origin+'3');
  assert.deepEqual(kwCapChange(update,now).replaces,[initial.id]);
  assert.deepEqual(kwCapChange(cancel,now).replaces,[initial.id]);
  assert.equal(kwCapChange(cancel,now).type,'Cancel');
  assert.notEqual(parse(update,src,now)[0].id,initial.id);
  assert.deepEqual(parse(cancel,src,now),[]);
  assert.equal(kwCapChange(cancel.replace('Actual','Test'),now),null);
  assert.equal(kwCapChange(cancel.replace(sender,'fake@example.org'),now),null);
  assert.equal(kwCapChange(cancel.replace(references,''),now),null);
});
