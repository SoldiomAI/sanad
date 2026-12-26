'use strict';

// Regional feeds from pipeline/daily_anchor.py and four Kuwait publishers from
// ISNAD_News_Import.zip (05_GCC_6.opml). Publisher country is not event location.
const {citations}=require('./_esnad-attribution');
const FEEDS = [
  ['سكاي نيوز عربية', 'https://www.skynewsarabia.com/web/rss'],
  ['الجزيرة نت', 'https://www.aljazeera.net/aljazeerarss'],
  ['الشرق الأوسط', 'https://aawsat.com/feed'],
  ['كويت نيوز', 'https://www.q8news.com/feed/'],
  ['صحيفة سرمد', 'https://sarmad.com/feed/'],
  ['The Times Kuwait', 'https://timeskuwait.com/feed/'],
  ['جريدة برواز', 'https://berwaz.com.kw/feed/'],
];
const MAX_BYTES = 1024 * 1024;
const ENTITIES = { amp: '&', quot: '"', apos: "'", lt: '<', gt: '>', nbsp: ' ' };

function decode(text) {
  return text.replace(/&(amp|quot|apos|lt|gt|nbsp|#\d{1,7}|#x[\da-fA-F]{1,6});/g, (_, code) => {
    if (code[0] !== '#') return ENTITIES[code];
    const n = code[1] === 'x' ? parseInt(code.slice(2), 16) : Number(code.slice(1));
    return n > 0 && n <= 0x10ffff && !(n >= 0xd800 && n <= 0xdfff) ? String.fromCodePoint(n) : '';
  });
}

// Read direct RSS item fields only. Never interpret declarations or resolve entities.
function* fields(xml) {
  const token = /<!\[CDATA\[([\s\S]*?)\]\]>|<!--[\s\S]*?-->|<([^<>]+)>|([^<]+)/gy;
  const stack = [];
  let index = 0, row;
  while (index < xml.length) {
    const match = token.exec(xml);
    if (!match) throw new Error('Malformed XML');
    index = token.lastIndex;
    const [, cdata, tag, text] = match;
    if (tag === undefined) {
      const key = stack[3];
      if (row && stack.length === 4 && ['title', 'link', 'pubdate', 'dc:date', 'description'].includes(key)) {
        row[key] = (row[key] || '') + (cdata ?? decode(text || ''));
        if(key==='description')row[key]=row[key].slice(0,3500);
        if (row[key].length > 4096) throw new Error('RSS field too long');
      }
      continue;
    }
    if (tag.startsWith('?')) continue;
    if (tag.startsWith('!') || stack.length > 64) throw new Error('Unsupported XML');
    if (tag.startsWith('/')) {
      const key = tag.slice(1).trim().toLowerCase();
      if (stack.pop() !== key) throw new Error('Mismatched XML');
      if (key === 'item' && row && stack.length === 2) {
        yield row;
        row = null;
      }
    } else if (!tag.endsWith('/')) {
      stack.push(tag.split(/\s/, 1)[0].toLowerCase());
      if (stack.length === 3 && stack.join('/') === 'rss/channel/item') row = {};
    }
  }
  if (stack.length) throw new Error('Truncated RSS');
}

function publisherUrl(value, domain, article = false) {
  let url;
  try { url = new URL(value); } catch { return null; }
  if (url.protocol !== 'https:' || url.username || url.password || url.port ||
      ![domain, 'www.' + domain].includes(url.hostname)) return null;
  // WordPress can use a bare path with a numeric post ID as the permalink.
  // Drop tracking parameters while preserving that identity.
  if (url.pathname === '/') {
    const post = url.searchParams.get('p');
    if (!article || !/^[1-9]\d{0,18}$/.test(post || '')) return null;
    url.search = '?p=' + post;
  } else if (article) url.search = '';
  url.hash = '';
  return url;
}

async function readRss(fetchImpl, feed, domain) {
  // The Times can take over five seconds to deliver even a small RSS response.
  // Use one bounded deadline across the request, redirects and body read.
  const signal = AbortSignal.timeout(domain === 'timeskuwait.com' ? 5500 : 3500);
  let url = feed;
  for (let i = 0; i <= 2; i++) {
    const response = await fetchImpl(url, {
      signal, redirect: 'manual', headers: { Accept: 'application/rss+xml, application/xml, text/xml' },
    });
    if ([301, 302, 303, 307, 308].includes(response.status)) {
      await response.body?.cancel();
      const location = response.headers.get('location');
      const next = location && publisherUrl(new URL(location, url), domain);
      if (!next) throw new Error('Invalid RSS redirect');
      url = next.href;
      continue;
    }
    if (response.status !== 200 || !response.body || Number(response.headers.get('content-length')) > MAX_BYTES) {
      await response.body?.cancel();
      throw new Error('RSS unavailable');
    }
    const chunks = [];
    let bytes = 0;
    for await (const chunk of response.body) {
      bytes += chunk.byteLength;
      if (bytes > MAX_BYTES) throw new Error('RSS too large');
      chunks.push(chunk);
    }
    return new TextDecoder('utf-8', { fatal: true }).decode(Buffer.concat(chunks, bytes));
  }
  throw new Error('Too many redirects');
}

async function loadWire(fetchImpl = fetch, now = Date.now(), limit=20) {
  return Promise.all(FEEDS.map(async ([name, feed]) => {
    const domain = new URL(feed).hostname.replace(/^www\./, '');
    try {
      const xml = await readRss(fetchImpl, feed, domain);
      const unique = new Map();
      let updated = null;
      for (const row of fields(xml)) {
        const date = (row.pubdate || '').trim() || (row['dc:date'] || '').trim();
        if (!/(?:GMT|UTC|Z|[+-]\d{2}:?\d{2})$/i.test(date)) continue;
        const time = Date.parse(date);
        if (!Number.isFinite(time) || time > now) continue;
        const url = publisherUrl(row.link, domain, true);
        const head = decode(row.title || '').replace(/<[^<>]*>/g, ' ')
          .replace(/[\u0000-\u001f\u007f\u200b\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, ' ')
          .replace(/\s+/g, ' ').trim().normalize('NFC');
        if (!url || !head || head.length > 512 || /[<>]/.test(head)) continue;
        const at = new Date(time).toISOString();
        if (!updated || at > updated) updated = at;
        if (now - time > 86400000) continue;
        const link = url.href;
        const mentions=citations(head,decode(row.description||'').replace(/<[^<>]*>/g,' '));
        if (!unique.has(link) || unique.get(link).at < at) unique.set(link, { head, src: name, link, at,...(mentions.length?{mentions}:{}) });
      }
      const items = [...unique.values()].sort((a, b) => Date.parse(b.at) - Date.parse(a.at)).slice(0, Math.min(120,limit));
      return { name, ok: items.length > 0, updated, items };
    } catch {
      return { name, ok: false, updated: null, items: [] };
    }
  }));
}

module.exports = { loadWire, fields, decode };
