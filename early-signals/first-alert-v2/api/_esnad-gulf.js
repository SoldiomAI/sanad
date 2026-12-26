'use strict';

// Public publisher indexes. A date on a card or its permanent article path
// stays a calendar day. Only SPA supplies an explicit publication instant.
const months = 'يناير فبراير مارس أبريل مايو يونيو يوليو أغسطس سبتمبر أكتوبر نوفمبر ديسمبر'.split(' ');
const names = {amp:'&',quot:'"',apos:"'",lt:'<',gt:'>',nbsp:' ',rlm:'',lrm:''};
function entities(s) {
  return s.replace(/&(amp|quot|apos|lt|gt|nbsp|rlm|lrm|#(?:\d{1,7}|[xX][a-fA-F0-9]{1,6}));/g, (_, key) => {
    if (key[0] !== '#') return names[key];
    const n = key[1] === 'x' || key[1] === 'X' ? parseInt(key.slice(2), 16) : Number(key.slice(1));
    return n > 0 && n <= 0x10ffff && !(n >= 0xd800 && n <= 0xdfff) ? String.fromCodePoint(n) : '';
  });
}

function day(y,m,d) {
  if (!/^20\d\d$/.test(y) || !(m >= 1 && m <= 12 && d >= 1 && d <= 31)) return '';
  const iso = new Date(Date.UTC(+y, +m-1, +d)).toISOString().slice(0,10);
  return Number(iso.slice(-2)) === +d ? iso : '';
}

function index(id, name, role, url, path, parseCard) {
  const origin = new URL(url).origin;
  return {id, name, role, url, parse(text) {
    const rows = new Map();
    if (typeof text !== 'string') return [];
    // Use short local context to keep a title and its date on the same card.
    for (const a of text.matchAll(/<a\s([^<>]{1,4096})>/gi)) {
      const href = /(?:^|\s)href="([^"]{1,3000})"/i.exec(a[1])?.[1];
      if (!href) continue;
      const raw = entities(href);
      if (!raw.startsWith(origin + '/') && !/^\/(?!\/)/.test(raw)) continue;
      if (/[?#\\\s\x00-\x1f]/.test(raw) || /%(?:25|2f|5c|2e|3f|23)/i.test(raw) || raw.includes('/../')) continue;
      let link, parts;
      try {
        const u = new URL(raw, origin);
        if (u.origin !== origin || u.username || u.password) continue;
        parts = path.exec(decodeURIComponent(u.pathname));
        if (!parts) continue;
        link = u.href;
      } catch { continue; }
      if (rows.has(link)) continue;
      const offset = a.index + a[0].length;
      const snippet = text.slice(offset, offset + 4096).split(/<a\s/i, 1)[0];
      const card = parseCard(parts, snippet, a[1]);
      if (!card?.day) continue;
      const head = entities(card.head || '').replace(/[\x00-\x1f\u200b-\u200f\u202a-\u202e\u2066-\u2069]/g,' ').replace(/\s+/g,' ').trim();
      if (head.length >= 3 && head.length <= 512 && !/[<>]/.test(head)) rows.set(link,{head,link,day:card.day});
      if (rows.size >= 100) break;
    }
    return [...rows.values()];
  }};
}

const spa = {
  id:'spa',name:'وكالة الأنباء السعودية (واس)',role:'agency',url:'https://www.spa.gov.sa/',
  parse(text, now=Date.now()) {
    if (typeof text !== 'string') return [];
    const script = /<script\s+id="__NEXT_DATA__"\s+type="application\/json">([^<]+)<\/script>/i.exec(text);
    if (!script) return [];
    let items;
    try { items = JSON.parse(script[1])?.props?.pageProps?.mainNews; } catch { return []; }
    if (!Array.isArray(items)) return [];
    const rows = new Map();
    for (const item of items.slice(0,100)) {
      if (item?.locale !== 'ar' || typeof item.uuid !== 'string' || !/^N\d{5,12}$/.test(item.uuid)) continue;
      if (!Number.isSafeInteger(item.published_at) || item.published_at < 946684800 || item.published_at * 1000 > now) continue;
      const head = typeof item.title === 'string' ? item.title.replace(/\s+/g, ' ').trim() : '';
      if (head.length < 3 || head.length > 512 || /[<>]/.test(head)) continue;
      const link = spa.url + item.uuid;
      rows.set(link,{head,link,at:new Date(item.published_at*1000).toISOString()});
    }
    return [...rows.values()];
  }
};

// MEW identifies each bulletin by query string. Construct the fixed public
// details URL instead of allowing arbitrary parameters from the archive.
const kwmew = {
  id:'kwmew', name:'وزارة الكهرباء والماء والطاقة المتجددة الكويتية', role:'issuer',
  url:'https://www.mew.gov.kw/ar/media-center/newsonly',
  parse(text) {
    if (typeof text !== 'string') return [];
    const rows = new Map();
    for (const a of text.matchAll(/<a\s+href="(\/ar\/NewsDetails\?[^"<>]{1,300})"\s+class="single_news_item"\s*>/gi)) {
      const name = /^\/ar\/NewsDetails\?fromurl=newsonly&&?newsname=([A-Za-z0-9_() -]{1,140})$/.exec(entities(a[1]))?.[1];
      if (!name?.trim()) continue;
      const offset = a.index + a[0].length;
      const card = text.slice(offset, offset + 3000).split(/<\/?a\b/i,1)[0];
      const hit = /<h2>([^<>]+)<\/h2>\s*<div class="cats_list">\s*<span>(\d{1,2})-(\d{1,2})-(20\d\d)<\/span>/i.exec(card);
      if (!hit) continue;
      const date = day(hit[4],hit[3],hit[2]);
      const head = entities(hit[1]).replace(/\s+/g,' ').trim();
      if (!date || head.length < 3 || head.length > 512 || /[<>]/.test(head)) continue;
      const url = new URL('/ar/NewsDetails',kwmew.url);
      url.searchParams.set('fromurl','newsonly');
      url.searchParams.set('newsname',name);
      if (!rows.has(url.href)) rows.set(url.href,{head,day:date,link:url.href});
      if (rows.size >= 100) break;
    }
    return [...rows.values()];
  }
};

const gulf = [
  kwmew,
  spa,
  index('qna','وكالة الأنباء القطرية (قنا)','agency','https://qna.org.qa/',
    /^\/ar-QA\/News-Area\/News\/(20\d\d)-(\d\d)\/(\d\d)\/[\p{L}\p{M}\p{N}_-]+$/u,
    ([,y,m,d], card) => {
      const head = /^\s*(?:<h[1-6]\b[^>]*>)?([^<]+)(?:<\/h[1-6]>\s*)?<\/a>/i.exec(card)?.[1];
      return {head,day:day(y,m,d)};
    }),
  index('qamfa','وزارة الخارجية القطرية','issuer','https://mofa.gov.qa/latest-articles/البيانات-الرسمية',
    /^\/latest-articles\/البيانات-الرسمية\/[\p{L}\p{M}\p{N}_-]+$/u,
    (_, card) => {
      const row = /^\s*<h4 class="news-title">([^<]+)<\/h4>\s*<\/a>\s*<\/div>\s*<p class="news-publication-date">[^<,،]+[,،]\s*([^\s]+)\s+(\d{1,2})[,،]\s*(20\d\d)<\/p>/i.exec(card);
      return row && {head:row[1],day:day(row[4],months.indexOf(row[2])+1,row[3])};
    }),
  index('aemfa','وزارة الخارجية الإماراتية','issuer','https://www.mofa.gov.ae/ar-AE/MediaHub/News',
    /^\/ar-AE\/MediaHub\/News\/(20\d\d)\/(\d{1,2})\/(\d{1,2})\/[\p{L}\p{M}\p{N}_-]+$/u,
    ([,y,m,d], card, attrs) => {
      const head = /(?:^|\s)title="([^"]+)"/i.exec(attrs)?.[1];
      const date = />(?:[^<>\d]*)?(\d{1,2})\/(\d{1,2})\/(20\d\d)<\/div>/i.exec(card);
      return date && day(y,m,d) === day(date[3],date[2],date[1]) && {head,day:day(y,m,d)};
    }),
  index('kwcb','بنك الكويت المركزي','issuer','https://www.cbk.gov.kw/ar/cbk-news/announcements-and-press-releases/press-releases',
    /^\/ar\/cbk-news\/announcements-and-press-releases\/press-releases\/(20\d\d)\/(\d\d)\/\1\2(\d\d)\d{4}-[a-z0-9-]+$/i,
    ([,y,m,d], card, attrs) => {
      if (!/\bclass="title-link"/.test(attrs)) return null;
      return {head:/^([^<]+)<\/a>/i.exec(card)?.[1],day:day(y,m,d)};
    }),
  index('kwmoi','وزارة الداخلية الكويتية','issuer','https://www.moi.gov.kw/main/',
    /^\/main\/News\/Index\/\d+$/,
    (_, card) => {
      const row = /^\s*(\d{1,2})\/([^/<]+)\/(20\d\d)\s*<\/a>\s*<br\s*\/?>\s*([^<]+)<br\s*\/?>/i.exec(entities(card).replace(/[\u200e\u200f]/g,''));
      return row && {head:row[4], day:day(row[3],months.indexOf(row[2])+1,row[1])};
    }),
];

module.exports={gulf};
