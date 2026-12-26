'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const {iraq} = require('../api/_esnad-iraq');
const {ina,inalist,pmo,imn,imnpol} = Object.fromEntries(iraq.map(s=>[s.id,s.parse]));
const inaLink = 'https://ina.iq/ar/political/42-.html';
const imnLink = 'https://news.imn.iq/77-خبر.html';
const stamp = 'Sat, 26 Dec 2026 14:37:29 +0300';
const item = (link,date=stamp) => '<item><title>خبر &amp; تحديث</title><link>'+link+'</link><pubDate>'+date+'</pubDate></item>';
const feed = body => '<rss version="2.0"><channel>'+body+'</channel></rss>';
const article = date => '<article><a href="'+inaLink+'" title="خبر اليوم"><time class="date-element">'+date+'</time></a></article>';
const card = (date,link='https://pmo.iq/?article=45') =>
  '<div class="individual"><a href="'+link+'"><div class="title">اجتماع&nbsp; المجلس</div></a><div class="properties"><img src="calendar.svg">'+date+' <img src="count.svg">705</div></div>';

test('IMN shares canonical publisher links and timestamps across sections',()=>{
  const xml = feed(item(imnLink)+item(imnLink));
  assert.deepEqual(imn(xml),[{head:'خبر & تحديث',link:new URL(imnLink).href,at:'2026-12-26T11:37:29.000Z'}]);
  assert.deepEqual(imnpol(xml),imn(xml));
  assert.deepEqual(ina(xml),[]);
});
test('INA ignores bodies, malformed dates, missing zone and cross-host links',()=>{
  const valid = item(inaLink);
  const body = '<content:encoded><![CDATA['+item('https://ina.iq/ar/98-.html')+']]></content:encoded>';
  assert.deepEqual(ina(feed(valid.replace('</item>',body+'</item>'))),[{head:'خبر & تحديث',link:inaLink,at:'2026-12-26T11:37:29.000Z'}]);
  for (const invalid of [item(inaLink,'31 Feb 2026 12:00:00'),item(inaLink,stamp.replace('Dec','Feb').replace('26 Feb','31 Feb')),
      item(inaLink,stamp.slice(0,-6)),item(inaLink.replace('ina.iq','ina.iq@bad.invalid')),item(inaLink.replace('https:','http:')),
      item(inaLink+'?x=123'),item(inaLink.replace('/42-','/../42-')),item(imnLink)]) assert.deepEqual(ina(feed(invalid)),[]);
  assert.deepEqual(ina('<!DOCTYPE rss>'+feed(valid)),[]);
  assert.deepEqual(ina(feed(valid).slice(0,-2)),[]);
});
test('INA supports raw publisher datetimes, with a dated masthead required for relative days',()=>{
  const mast = '<span id="currentDate">الجمعة، 1 يناير 2027 - ١٢</span>';
  assert.deepEqual(inalist(article('اليوم, 01:05')),[]);
  assert.deepEqual(inalist(article('منذ 5 دقائق')),[]);
  assert.equal(inalist(mast+article('أمس, 23:00'))[0].at,'2026-12-31T20:00:00.000Z');
  for (const data of [mast+article('اليوم, 01:05'),article('01-01-2027, 01:05'),article('2027-01-01 01:05:00')]) {
    assert.deepEqual(inalist(data),[{head:'خبر اليوم',link:inaLink,at:'2026-12-31T22:05:00.000Z'}]);
  }
  assert.deepEqual(inalist(article('2027-02-29 23:00:00')),[]);
  assert.deepEqual(inalist(article('2027-01-01 01:05:00').replace('ina.iq','ina.iq.evil.test')),[]);
});
test('PMO dates remain day-only, each title requires its own permanent link and calendar date',()=>{
  const x = card('2026-12-26');
  assert.deepEqual(pmo(x+x),[{head:'اجتماع المجلس',link:'https://pmo.iq/?article=45',day:'2026-12-26'}]);
  assert.deepEqual(pmo(card('2026-11-31')+card('')+card('2026-12-26','https://pmo.iq.invalid/?article=5')),[]);
  assert.deepEqual(pmo(card('2026-12-26','https://pmo.iq/?article=5&u=3')),[]);
});
test('Unrecognized or absent Iraqi publisher payloads are empty, never stamped now',()=>{
  for (const source of iraq) for (const value of [null,'<html>maintenance</html>','']) assert.deepEqual(source.parse(value,Date.now()),[]);
});
