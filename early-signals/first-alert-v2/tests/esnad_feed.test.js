'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const { build, link, earthquakes } = require('../esnad-ui/model');
const handler = require('../api/esnad-feed');

const NOW = Date.parse('2026-01-02T12:00:00Z');
const iso = minutes => new Date(NOW - minutes * 60000).toISOString();
const headline = 'اختبار خطة تطوير خدمات ميناء الشويخ في الكويت';
const story = 'https://aawsat.com/node/123456';
const news = (rows, updated = iso(1)) => ({
  kind: 'news', name: 'SANAD · News', payload: { updated, cats: { الخليج: rows } },
});

test('news.json uses head, he, src, link and at, preserves timestamps and does not invent coordinates', () => {
  const rows = Array.from({ length: 12 }, (_, i) => ({
    head: 'تقرير رقم ' + i, he: 'Report ' + i, src: 'الشرق الأوسط', link: story + i,
    at: iso(15 - i), grade: 'حسن', score: 3, fa: false,
  }));
  const { items, health } = build([news(rows)], NOW);
  assert.equal(items.length, 12);
  assert.equal(health[0].received, 12);
  assert.equal(health[0].accepted, 12);
  assert.equal(items[0].title, rows[11].head);
  assert.equal(items[0].en, rows[11].he);
  assert.equal(items[0].at, Date.parse(rows[11].at));
  assert.equal(items[0].evidence[0].source, rows[11].src);
  assert.equal(items[0].evidence[0].url, rows[11].link);
  assert.equal(items[0].evidence[0].grade, rows[11].grade);
  assert.ok(items.every(item => !('lat' in item) && !('lon' in item)));
  assert.deepEqual(build([news(rows)], NOW).items, items);
});

test('deduplicates by URL or long normalized Arabic title and retains distinct evidence and conflicts', () => {
  const inputs = [
    { kind: 'events', name: 'Events', payload: { updated: iso(1), events: [{
      title: headline, countries: ['kw', 'KW', 'unknown'], contradictions: ['source disagreement'],
      evidence: [{ source_name: 'الشرق الأوسط', url: story, observed_at: iso(5) }],
    }] } },
    news([{ head: headline, link: story + '?utm_source=feed#section', at: iso(5), he: 'Kuwait port exercise' },
      { head: 'اِخْتِبار خطة تطوير خدمات مـيناء الشويخ في الكويت!', link: 'https://example.org/news/1', at: iso(8) }]),
    { kind: 'wire', name: 'الشرق الأوسط', payload: { ok: true, updated: iso(10), items: [
      { head: headline, src: 'الشرق الأوسط', link: story, at: iso(10) },
    ] } },
  ];
  const { items } = build(inputs, NOW);
  assert.equal(items.length, 1);
  const [record] = items;
  assert.deepEqual(record.countries, ['kw']);
  for (const tag of ['kw', 'gcc', 'maritime']) assert.ok(record.tags.includes(tag));
  assert.equal(record.en, 'Kuwait port exercise');
  assert.equal(record.conflict, true);
  assert.equal(record.evidence.length, 2);
  const original = record.evidence.find(e => e.url === story);
  assert.equal(original.mode, 'published');
  assert.equal(original.at, Date.parse(iso(10)));
  assert.equal(original.origin, 'الشرق الأوسط');
});

test('only dated social post links survive, with attribution taken from the linked account', () => {
  const rows = [
    'https://t.me/s/Example', 'https://x.com/example', 'https://t.me/s/Example/12',
    'https://t.me/EXAMPLE/12', 'https://twitter.com/Example/status/123?s=20', 'https://t.me/example/13',
  ].map((url, i) => ({ head: headline, link: url, src: 'unverified label', at: i === 5 ? '' : iso(10) }));
  const { items } = build([news(rows)], NOW);
  assert.equal(items.length, 2);
  const evidence = items.flatMap(item => item.evidence);
  assert.deepEqual(evidence.map(e => e.url).sort(), ['https://t.me/example/12', 'https://x.com/example/status/123']);
  assert.ok(evidence.every(e => e.social && e.source.endsWith('/@example')));
  assert.ok(items.every(item => item.tags.includes('social')));
});

test('rejects unsafe, self-referential and non-article URLs, preserves article query IDs', () => {
  for (const url of [null, '', 'javascript:alert(1)', '/relative/path', 'https://user@example.org/story',
    'https://example.org:8080/story', 'https://isnad.news/esnad', 'https://www.isnad.news/pulse',
    'https://example.org/', 'https://127.0.0.1/path', 'https://news.local/1']) {
    assert.equal(link(url), '');
  }
  assert.equal(link('https://example.org/news?id=12&utm_campaign=x&gclid=y#section'), 'https://example.org/news?id=12');
});

test('stale, post-snapshot, undated pulse and invalid feed entries cannot appear as fresh reports', () => {
  const pulse = {
    kind: 'pulse', name: 'Pulse',
    payload: { generated_at: iso(20), alerts: [
      { title_ar: 'مادة تجريبية', url_primary: story, timestamp: iso(21), source_primary: 'untrusted label' },
      { title_en: 'No time', url_primary: story + '2' },
      { title_en: 'Future', url_primary: story + '3', timestamp: iso(2) },
      { title_en: 'Stale', url_primary: story + '4', timestamp: iso(72 * 60 + 1) },
      null,
    ] },
  };
  const { items, health } = build([
    pulse, news([{ head: 'Future feed', link: story + '5', at: iso(2) }], iso(-5)),
    news([], 'not a date'), { name: 'No connection', kind: 'news', payload: null },
    { name: 'Stale wire', kind: 'wire', payload: { ok: false, updated: iso(1500), items: [] } },
  ], NOW);
  assert.deepEqual(health.map(h => h.ok), [true, false, false, false, false]);
  assert.equal(items.length, 1);
  assert.equal(items[0].title, 'مادة تجريبية');
  assert.equal(items[0].evidence[0].source, 'aawsat.com');
  assert.equal(items[0].at, Date.parse(iso(21)));
});

test('earthquake map accepts a recent USGS event with a real point, never a headline-only substitute', () => {
  const event = {
    id: 'usgs-us1234', title: 'M 4.5 - test event', source: 'USGS', type: 'earthquake', magnitude: 4.5,
    at: iso(5), lat: 0, lon: -35, url: 'https://earthquake.usgs.gov/earthquakes/eventpage/us1234',
  };
  const events = [event, { ...event, lat: null }, { ...event, lon: 181 }, { ...event, at: iso(1441) },
    { ...event, url: 'https://example.org/earthquakes/eventpage/us1234' }];
  const items = earthquakes({ updated: iso(1), events }, NOW);
  assert.equal(items.length, 1);
  assert.deepEqual([items[0].lat, items[0].lon], [0, -35]);
  assert.equal(items[0].evidence[0].mode, 'event');
  assert.deepEqual(earthquakes({ updated: iso(-5), events }, NOW), []);
});

async function invoke(method = 'GET', url = '/api/esnad-feed') {
  const res = {
    headers: {},
    setHeader(name, value) { this.headers[name] = value; },
    end(raw) { this.data = JSON.parse(raw); },
  };
  await handler({ method, url }, res);
  return res;
}

test('endpoint serves one healthy snapshot during other feed failures and uses only shared CDN caching', async t => {
  const updated = new Date(Date.now() - 60000).toISOString();
  const base = 'https://raw.githubusercontent.com/SoldiomAI/sanad-data/main/daily/';
  const request = t.mock.method(globalThis, 'fetch', async url => {
    if (url === base + 'news.json') return Response.json(news([{ head: headline, link: story, at: updated }], updated).payload);
    if (url === base + 'events.json') return new Response('malformed');
    return new Response('unavailable', { status: 503 });
  });
  const res = await invoke();
  assert.equal(res.statusCode, 200);
  assert.equal(res.data.items.length, 1);
  assert.equal(res.data.items[0].title, headline);
  assert.equal(res.data.health.length, 11);
  assert.equal(res.data.health.filter(h => h.ok).length, 1);
  assert.ok(Number.isFinite(res.data.checked));
  assert.equal(res.headers['Cache-Control'], 'no-store');
  assert.match(res.headers['Vercel-CDN-Cache-Control'], /\bmax-age=60\b/);
  const snapshots = request.mock.calls.filter(c => c.arguments[0].startsWith(base));
  assert.equal(snapshots.length, 3);
  for (const { arguments: [, options] } of snapshots) {
    assert.equal(options.redirect, 'error');
    assert.ok(options.signal instanceof AbortSignal);
  }
});

test('all timeout failures yield uncached 503 and per-feed health, without internal error text', async t => {
  const timeout = t.mock.method(AbortSignal, 'timeout', () => AbortSignal.abort(new Error('internal failure')));
  t.mock.method(globalThis, 'fetch', async (_, { signal }) => signal.throwIfAborted());
  const res = await invoke();
  assert.equal(timeout.mock.calls.filter(c => c.arguments[0] === 4500).length, 3);
  assert.equal(res.statusCode, 503);
  assert.equal(res.data.error, 'sources_unavailable');
  assert.equal(res.data.health.length, 11);
  assert.ok(res.data.health.every(h => !h.ok && !h.accepted));
  assert.doesNotMatch(JSON.stringify(res.data), /internal failure/);
  assert.equal(res.headers['Cache-Control'], 'no-store');
  assert.equal(res.headers['Vercel-CDN-Cache-Control'], undefined);
});

test('a direct wire article still reaches the desk when every SANAD snapshot is unavailable', async t => {
  const date = new Date(Date.now() - 60000).toUTCString();
  const xml = '<rss><channel><item><title>' + headline + '</title><link>' + story +
    '</link><pubDate>' + date + '</pubDate></item></channel></rss>';
  t.mock.method(globalThis, 'fetch', async url =>
    url === 'https://aawsat.com/feed' ? new Response(xml) : new Response(null, { status: 503 }));
  const res = await invoke();
  assert.equal(res.statusCode, 200);
  assert.equal(res.data.items.length, 1);
  const [report] = res.data.items;
  assert.equal(report.at, Date.parse(date));
  assert.equal(report.evidence[0].url, story);
  assert.equal(report.evidence[0].mode, 'published');
  assert.equal(report.evidence[0].source, 'الشرق الأوسط');
});

test('a syntactically valid but oversized snapshot is excluded', async t => {
  const at = new Date(Date.now() - 60000).toISOString();
  const data = news([{ head: headline, link: story, at }], at).payload;
  const large = JSON.stringify(data) + ' '.repeat(4 * 1024 * 1024);
  t.mock.method(globalThis, 'fetch', async url =>
    url.endsWith('/news.json') ? new Response(large) : new Response(null, { status: 503 }));
  const res = await invoke();
  assert.equal(res.statusCode, 503);
  assert.equal(res.data.health.find(h => h.kind === 'news').ok, false);
  assert.equal(res.headers['Vercel-CDN-Cache-Control'], undefined);
});

test('method and URL overrides are refused before any network access', async t => {
  const request = t.mock.method(globalThis, 'fetch', async () => { throw new Error('unexpected request'); });
  assert.equal((await invoke('POST')).statusCode, 405);
  assert.equal((await invoke('GET', '/api/esnad-feed?url=https://example.org')).statusCode, 400);
  assert.equal(request.mock.callCount(), 0);
});
