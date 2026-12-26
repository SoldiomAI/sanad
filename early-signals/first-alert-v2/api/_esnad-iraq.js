'use strict';

// Publisher-specific public indexes. The two IMN sections and the two INA
// indexes overlap. Keep one publisher identity and canonical URL for each.
const inaPath = /^https:\/\/ina\.iq\/ar\/(?:[a-z][a-z0-9_-]*\/)?[1-9]\d{0,11}-[\p{L}\p{M}\d_-]*\.html$/u;
const imnPath = /^https:\/\/news\.imn\.iq\/[1-9]\d{0,11}-[\p{L}\p{M}\d_-]+\.html$/u;
const pmoPath = /^https:\/\/pmo\.iq\/\?article=[1-9]\d{0,11}$/;
const symbols = {amp:'&',nbsp:' ',quot:'"',apos:"'",lt:'<',gt:'>'};
function title(s) {
  return (s || '').replace(/&(amp|nbsp|quot|apos|lt|gt|#\d{1,7}|#x[\da-fA-F]{1,6});/g, (_, x) => {
    if (x[0] !== '#') return symbols[x];
    const n = x[1] === 'x' ? parseInt(x.slice(2),16) : Number(x.slice(1));
    return n && n <= 0x10ffff && (n < 0xd800 || n > 0xdfff) ? String.fromCodePoint(n) : '';
  }).replace(/[\x00-\x1f\u200b-\u200f\u202a-\u202e\u2066-\u2069]/g,' ').replace(/\s+/g,' ').trim();
}
function collect(text, path, parse) {
  if (typeof text !== 'string') return [];
  const rows = new Map();
  parse(text, (raw, url, date) => {
    if (!date || !url || url.length > 2048 || !path.test(url) || rows.size >= 100) return;
    const head = title(raw);
    if (head.length < 3 || head.length > 512 || /[<>]/.test(head)) return;
    const link = new URL(url).href;
    if (!rows.has(link)) rows.set(link, {head,link,...date});
  });
  return [...rows.values()];
}
function dayOf(y,m,d) {
  if (!/^20\d\d$/.test(y) || +m<1 || +m>12 || +d<1 || +d>31) return '';
  const day = new Date(Date.UTC(+y,+m-1,+d)).toISOString().slice(0,10);
  return Number(day.slice(8)) === +d ? day : '';
}
const months = 'Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec'.split(' ');
function published(value) {
  const m = /^(?:Mon|Tue|Wed|Thu|Fri|Sat|Sun), (\d\d?) ([A-Z][a-z]{2}) (20\d\d) ((?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d) (\+0300|GMT)$/.exec(value);
  if (!m) return;
  const day = dayOf(m[3],months.indexOf(m[2])+1,m[1]);
  if (day) return {at:new Date(day+'T'+m[4]+(m[5]==='GMT'?'Z':'+03:00')).toISOString()};
}
// Both publishers use DataLife Engine. Restrict the parse to the metadata
// prefix and omit article bodies, including any nested tags in CDATA.
function rss(path) {
  return text => collect(text, path, (xml, add) => {
    if (!/<rss\b/.test(xml) || !/<\/rss>\s*$/.test(xml) || /<!DOCTYPE|<!ENTITY/i.test(xml)) return;
    const meta = xml.replace(/<!\[CDATA\[[\s\S]*?\]\]>|<!--[\s\S]*?-->/g,'');
    for (const match of meta.matchAll(/<item>\s*<title>([^<>]{1,1200})<\/title>/g)) {
      const fields = meta.slice(match.index+match[0].length,match.index+match[0].length+8192).split(/<\/?item>|<description>|<content:encoded>/,1)[0];
      const link = /<link>([^<>]+)<\/link>/.exec(fields)?.[1];
      const date = /<pubDate>([^<>]+)<\/pubDate>/.exec(fields)?.[1];
      add(match[1],link,published(date));
    }
  });
}
function pmo(text) {
  return collect(text,pmoPath,(html,add)=>{
    for (const card of html.split(/<div\s+class=["']individual["']\s*>/i).slice(1,101)) {
      const segment = card.slice(0,8192);
      const a = /^\s*<a\s+href=["']([^"'<>]+)["'][^<>]*>\s*<div\s+class=["']title["'][^<>]*>([^<>]+)<\/div>/i.exec(segment);
      const date = /<div\s+class=["']properties["'][^<>]*>\s*(?:<img\b[^<>]*>)?\s*(20\d\d)-(\d\d)-(\d\d)\b/i.exec(segment);
      const day = date && dayOf(...date.slice(1));
      if (a && day) add(a[2],a[1],{day});
    }
  });
}
const arabicMonths = 'يناير فبراير مارس أبريل مايو يونيو يوليو أغسطس سبتمبر أكتوبر نوفمبر ديسمبر'.split(' ');
// Use Baghdad local time (+03:00) as corroborated by INA's XML. Resolve
// "today" only against the page's own dateline, never the ingestion clock.
function localDate(s, pageDay) {
  const abs = /^(?:(20\d\d)-(\d\d)-(\d\d)|(\d\d)-(\d\d)-(20\d\d)),?\s+((?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d)?)$/.exec(s);
  const rel = /^(اليوم|أمس|يوم أمس)[،,]\s*((?:[01]\d|2[0-3]):[0-5]\d)$/.exec(s);
  let day, time;
  if (abs) {
    day = abs[1] ? dayOf(abs[1],abs[2],abs[3]) : dayOf(abs[6],abs[5],abs[4]);
    time = abs[7];
  } else if (rel && pageDay) {
    day = rel[1]==='اليوم' ? pageDay : new Date(Date.parse(pageDay+'T00:00:00Z')-86400000).toISOString().slice(0,10);
    time = rel[2];
  }
  if (day) return {at:new Date(day+'T'+time+'+03:00').toISOString()};
}
function latest(text) {
  return collect(text,inaPath,(html,add)=>{
    const d = /<span\b[^<>]*\sid=["']currentDate["'][^<>]*>[^<>]{0,20}?(\d\d?) ([^<> ]{1,10}) (20\d\d)\b/.exec(html);
    const pageDay = d && dayOf(d[3],arabicMonths.indexOf(d[2])+1,d[1]);
    for (const article of html.split(/<article\b[^<>]*>/i).slice(1,101)) {
      const c = article.split('</article>',1)[0].slice(0,12000);
      const a = /^\s*<a\s+href=["']([^"'<>]+)["']\s+title="([^"<>]+)"/i.exec(c);
      const when = /<time\b[^<>]*>([^<>]+)<\/time>/.exec(c)?.[1].trim();
      if (a && when) add(a[2],a[1],localDate(when,pageDay));
    }
  });
}
const iraq = [
  {id:'ina',name:'وكالة الأنباء العراقية (واع)',role:'agency',url:'https://ina.iq/rssdzen.xml',parse:rss(inaPath)},
  {id:'inalist',name:'وكالة الأنباء العراقية (واع)',role:'agency',url:'https://ina.iq/ar/latest',parse:latest},
  {id:'pmo',name:'المكتب الإعلامي لرئيس الوزراء العراقي',role:'issuer',url:'https://pmo.iq/',parse:pmo},
  {id:'imn',name:'شبكة الإعلام العراقي',role:'media',url:'https://news.imn.iq/rss.xml',parse:rss(imnPath)},
  {id:'imnpol',name:'شبكة الإعلام العراقي',role:'media',url:'https://news.imn.iq/political-news/rss.xml',parse:rss(imnPath)}
];
module.exports = {iraq};
