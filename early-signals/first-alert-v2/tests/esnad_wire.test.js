'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const { loadWire } = require('../api/_esnad-wire');

const NOW = Date.parse('2026-01-02T12:00:00Z');
const DATE = 'Fri, 02 Jan 2026 14:30:00 +0300';
const SKY = 'https://www.skynewsarabia.com/web/rss';
const AJ = 'https://www.aljazeera.net/aljazeerarss';
const AA = 'https://aawsat.com/feed';
const KW = ['https://www.q8news.com/feed/', 'https://sarmad.com/feed/',
  'https://timeskuwait.com/feed/', 'https://berwaz.com.kw/feed/'];
const wrap = data => '<?xml version="1.0"?><rss version="2.0"><channel>' + data + '</channel></rss>';
function item(link, date = DATE, title = 'عنوان الخبر') {
  return '<item><title>' + title + '</title><link>' + link + '</link><pubDate>' + date +
    '</pubDate><description><![CDATA[<item><title>ignore article body</title></item>]]></description></item>';
}

test('seven fixed feeds, normalized Arabic titles, original publication dates and publisher links', async () => {
  const calls = [];
  const feeds = await loadWire(async (url, options) => {
    calls.push(url);
    assert.equal(options.redirect, 'manual');
    assert.ok(options.signal instanceof AbortSignal);
    const link = new URL('/news/123?utm_source=feed#tracking', url).href;
    const xml = item(link, DATE, '<![CDATA[<b>خبر</b>  &amp;  &#x627;]]>');
    return new Response(wrap('<!-- no metadata -->' + xml));
  }, NOW);
  assert.deepEqual(calls, [SKY, AJ, AA, ...KW]);
  assert.deepEqual(feeds.map(f => f.name), ['سكاي نيوز عربية', 'الجزيرة نت', 'الشرق الأوسط',
    'كويت نيوز', 'صحيفة سرمد', 'The Times Kuwait', 'جريدة برواز']);
  for (const [i, f] of feeds.entries()) {
    assert.equal(f.ok, true);
    assert.equal(f.updated, '2026-01-02T11:30:00.000Z');
    assert.deepEqual(f.items, [{
      head: 'خبر & ا', src: f.name, link: new URL('/news/123', calls[i]).href, at: f.updated,
    }]);
  }
});

test('most recent item per permalink, capped at 20 per source in publication order', async () => {
  const [sky] = await loadWire(async url => {
    const link = new URL('/news/', url).href;
    const rows = Array.from({ length: 24 }, (_, i) =>
      item(link + i, new Date(NOW - (24 - i) * 60000).toISOString())).join('');
    const edit = item(link + '11?campaign=rss', new Date(NOW).toISOString(), 'خبر محدث')
      .replaceAll('pubDate', 'dc:date');
    return new Response(wrap(rows + edit));
  }, NOW);
  assert.equal(sky.items.length, 20);
  assert.equal(sky.items[0].head, 'خبر محدث');
  assert.equal(sky.updated, new Date(NOW).toISOString());
  assert.equal(sky.items.at(-1).link, 'https://www.skynewsarabia.com/news/4');
  assert.equal(new Set(sky.items.map(item => item.link)).size, 20);
});

test('untrusted links and unusable timestamps are dropped, stale feeds retain their true time', async () => {
  const feeds = await loadWire(async url => {
    const link = new URL('/article/123', url).href;
    const bad = ['javascript:void(0)', 'https://aawsat.com.evil.test/node/12',
      'https://evil.test@aawsat.com/node/123', 'http://aawsat.com/node/123',
      'https://www.skynewsarabia.com:8080/story', 'https://www.aljazeera.net/'];
    return new Response(wrap(
      bad.map(l => item(l)).join('') + item(link, 'bad') + item(link, '') +
      item(link, '2026-01-02T10:14:00') + item(link, '2026-01-02T12:00:01Z') +
      item(link, '2026-01-01T11:59:59Z')
    ));
  }, NOW);
  for (const feed of feeds) {
    assert.equal(feed.ok, false);
    assert.equal(feed.updated, '2026-01-01T11:59:59.000Z');
    assert.deepEqual(feed.items, []);
  }
});

test('publisher redirect only, with failures isolated and no cross-origin request', async () => {
  const calls = [];
  const feeds = await loadWire(async url => {
    calls.push(url);
    if (url === SKY) return Response.redirect('https://other.test/rss');
    if (url === AJ) throw new Error('private network details');
    if (url === AA) return new Response(null, { status: 301, headers: { location: '/rss/latest' } });
    return new Response(wrap(item('https://aawsat.com/node/1')));
  }, NOW);
  assert.deepEqual(calls, [SKY, AJ, AA, ...KW, 'https://aawsat.com/rss/latest']);
  assert.deepEqual(feeds.map(f => f.ok), [false, false, true, false, false, false, false]);
  assert.deepEqual(feeds[1], { name: 'الجزيرة نت', ok: false, updated: null, items: [] });
});

test('Kuwait WordPress post IDs survive, non-articles do not, and offset dates match UTC', async () => {
  const feeds = await loadWire(async url => {
    if (url !== KW[0]) return new Response(null, { status: 404 });
    return new Response(wrap(
      item('https://www.q8news.com/?p=71&amp;utm_medium=feed', 'Fri, 02 Jan 2026 11:30:00 +0000') +
      item('https://www.q8news.com/?p=72', '2026-01-02T14:31:00+03:00').replaceAll('pubDate', 'dc:date') +
      item('https://www.q8news.com/?p=71', 'Fri, 02 Jan 2026 14:29:00 +0300') +
      item('https://www.q8news.com/?p=bad') + item('https://www.q8news.com/?utm_source=rss')
    ));
  }, NOW);
  assert.deepEqual(feeds[3].items.map(i => [i.link, i.at]), [
    ['https://www.q8news.com/?p=72', '2026-01-02T11:31:00.000Z'],
    ['https://www.q8news.com/?p=71', '2026-01-02T11:30:00.000Z'],
  ]);
});

test('only Times Kuwait gets a longer deadline and redirects do not reset it', async t => {
  const limits = new Map(), timeout = AbortSignal.timeout.bind(AbortSignal);
  t.mock.method(AbortSignal, 'timeout', ms => {
    const signal = timeout(ms);
    limits.set(signal, ms);
    return signal;
  });
  const requests = [];
  const feeds = await loadWire(async (url, { signal }) => {
    requests.push({ url, signal });
    if (url === KW[2]) return Response.redirect('https://timeskuwait.com/rss/');
    return new Response(wrap(item(new URL('/kuwait-local-news/', url).href,
      'Fri, 02 Jan 2026 11:30:00 +0000', 'Kuwait local news')));
  }, NOW);
  for (const { url, signal } of requests)
    assert.equal(limits.get(signal), new URL(url).hostname === 'timeskuwait.com' ? 5500 : 3500);
  assert.equal(requests.at(-1).signal, requests[5].signal);
  assert.equal(feeds[5].items[0].link, 'https://timeskuwait.com/kuwait-local-news/');
});

test('Berwaz www feed redirect and Arabic permalink remain on publisher domain', async () => {
  const feeds = await loadWire(async url => {
    if (url === KW[3]) return Response.redirect('https://www.berwaz.com.kw/feed/');
    if (url !== 'https://www.berwaz.com.kw/feed/') return new Response(null, { status: 503 });
    return new Response(wrap(item('https://www.berwaz.com.kw/خبر-محلي/', DATE, 'خبر محلي') +
      item('https://www.berwaz.com.kw.evil.test/another/')));
  }, NOW);
  assert.equal(feeds[6].items.length, 1);
  assert.equal(decodeURI(feeds[6].items[0].link), 'https://www.berwaz.com.kw/خبر-محلي/');
});

test('oversize, truncated, and failed feeds return no events or false publication time', async () => {
  const feeds = await loadWire(async url => {
    if (url === AA) return new Response('service unavailable', { status: 503 });
    const rss = wrap(item(new URL('/article/123', url).href));
    return new Response(url === SKY ? rss.slice(0, -8) : rss + ' '.repeat(1024 * 1024));
  }, NOW);
  for (const { name, ...feed } of feeds) {
    assert.deepEqual(feed, { ok: false, updated: null, items: [] });
  }
});
