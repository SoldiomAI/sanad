'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {gulf} = require('../api/_esnad-gulf');
const source = id => gulf.find(s=>s.id === id);
const now = Date.parse('2026-12-26T12:00:00Z');

test('Gulf indexes are pinned to HTTPS and ignore changes to page structure',()=>{
  assert.equal(new Set(gulf.map(s=>s.id)).size, gulf.length);
  for (const s of gulf) {
    assert.equal(new URL(s.url).protocol,'https:');
    assert.ok(['issuer','agency'].includes(s.role));
    for (const value of [null, '', '<a href="/home">الرئيسية</a>', '<script id="__NEXT_DATA__" type="application/json">{bad}</script>']) {
      assert.deepEqual(s.parse(value,now),[]);
    }
  }
});

test('SPA preserves publisher seconds and uses only valid news ids on the publisher host',()=>{
  const row = {uuid:'N1234567',locale:'ar',published_at:now/1000-60,title:'خبر\nرياضي',sharable_link:'https://outside.example/'};
  const mainNews = [null,row,row,{...row,uuid:'https://other.example/'},{...row,uuid:'N1234568',published_at:now/1000+1},{...row,uuid:'N1234569',published_at:'1798279204'}];
  const html = '<script id="__NEXT_DATA__" type="application/json">'+ JSON.stringify({props:{pageProps:{mainNews}}}) +'</script>';
  assert.deepEqual(source('spa').parse(html,now),[{head:'خبر رياضي',link:'https://www.spa.gov.sa/N1234567',at:'2026-12-26T11:59:00.000Z'}]);
});

test('QNA accepts local day in official article URL and deduplicates multiple card styles',()=>{
  const url='https://qna.org.qa/ar-QA/News-Area/News/2026-12/26/';
  const article = '<a href="'+url+'&#x645;ثال"><h2 class="test">مؤتمر &quot;العلوم&quot;</h2></a>';
  assert.deepEqual(source('qna').parse(article+'<a href="'+url+'مثال">عنوان مكرر</a>',now),[
    {head:'مؤتمر "العلوم"',link:encodeURI(url+'مثال'),day:'2026-12-26'}
  ]);
  for (const bad of ['https://qna.org.qa.example','https://qna.org.qa@other.example','http://qna.org.qa','//qna.org.qa','https://qna.org.qa:8080']) {
    assert.deepEqual(source('qna').parse(article.replace('https://qna.org.qa', bad),now),[]);
  }
  for (const bad of ['2026-02/29','2026-13/01','2026-12/00','2026-12/26/..','2026-12/26/%2F']) {
    assert.deepEqual(source('qna').parse(article.replace('2026-12/26',bad),now),[]);
  }
});

test('Qatari statements require the Arabic date on the same card and preserve day precision',()=>{
  const path='/latest-articles/البيانات-الرسمية/حدث-تجريبي';
  const title='<a href="'+path+'"><h4 class="news-title">بيان توضيحي</h4></a></div>';
  const date='<p class="news-publication-date">السبت, ديسمبر 26, 2026</p>';
  const parse=source('qamfa').parse;
  assert.deepEqual(parse(title+date,now),[{head:'بيان توضيحي',link:'https://mofa.gov.qa'+encodeURI(path),day:'2026-12-26'}]);
  assert.deepEqual(parse(title+'<a href="/other"></a>'+date,now),[]);
  assert.deepEqual(parse(title+date.replace('ديسمبر','مجهول'),now),[]);
});

test('UAE foreign ministry requires agreeing calendar dates in link and card',()=>{
  const path='/ar-AE/MediaHub/News/2026/12/25/UAE-example';
  const card='<a class="flex" href="'+path+'" title="زيارة رسمية"><img></a><div class="date">الجمعة 25/12/2026</div>';
  const parse=source('aemfa').parse;
  assert.deepEqual(parse(card,now),[{head:'زيارة رسمية',link:'https://www.mofa.gov.ae'+path,day:'2026-12-25'}]);
  assert.deepEqual(parse(card.replace('25/12','24/12'),now),[]);
});

test('Kuwaiti central bank press release slugs never supply a guessed clock',()=>{
  const url=source('kwcb').url+'/2026/12/202612210735-policy';
  const card='<a class="title-link" href="'+url+'">تقرير نقدي</a>';
  assert.deepEqual(source('kwcb').parse(card,now),[{head:'تقرير نقدي',link:url,day:'2026-12-21'}]);
  assert.deepEqual(source('kwcb').parse(card.replace('20261221','20261121'),now),[]);
});

test('Kuwait MOI handles numeric Arabic entities and RTL marks without refreshing old articles',()=>{
  const html='<a class="title news-date" href="/main/News/Index/12345">14&#x200F;/&#x64A;ونيو&#x200F;/2026</a><br />&#x62E;بر محلي<br />';
  assert.deepEqual(source('kwmoi').parse(html,now),[{head:'خبر محلي',link:'https://www.moi.gov.kw/main/News/Index/12345',day:'2026-06-14'}]);
  assert.deepEqual(source('kwmoi').parse(html.replace('12345','all'),now),[]);
});

test('Kuwait MEW requires a dated bulletin and preserves only the official query identity',()=>{
  const parse=source('kwmew').parse;
  const card='<a href="/ar/NewsDetails?fromurl=newsonly&&newsname=N_EXAMPLE (2)" class="single_news_item"><img src="/image"><h2>إعلان الوزارة</h2><div class="cats_list"><span>24-12-2026</span></div></a>';
  const link='https://www.mew.gov.kw/ar/NewsDetails?fromurl=newsonly&newsname=N_EXAMPLE+%282%29';
  assert.deepEqual(parse(card+card.replace('&&','&amp;'),now),[{head:'إعلان الوزارة',day:'2026-12-24',link}]);
  assert.deepEqual(parse(card.replace('24-12','31-11'),now),[]);
  assert.deepEqual(parse(card.replace('N_EXAMPLE','example&redirect=external'),now),[]);
  assert.deepEqual(parse(card.replace('/ar/NewsDetails','https://outside.example/ar/NewsDetails'),now),[]);
  assert.deepEqual(parse(card.replace('<h2>','</a><h2>'),now),[]);
});
