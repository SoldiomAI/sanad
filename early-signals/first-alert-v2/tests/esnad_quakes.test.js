'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const handler = require('../api/esnad-quakes');

const URL = '/api/esnad-quakes';
const generated = Date.now() - 60000;
const quake = {
  type: 'Feature', id: 'us7000u85u',
  properties: {
    type: 'earthquake', title: 'M 5.1 - 124 km S of Kokopo, Papua New Guinea',
    time: generated - 120000, mag: 5.1,
    url: 'https://earthquake.usgs.gov/earthquakes/eventpage/us7000u85u',
  },
  geometry: { type: 'Point', coordinates: [152.2608, -5.4651, 10] },
};

function feed(features = [quake]) {
  return { type: 'FeatureCollection', metadata: { generated, status: 200, count: features.length }, features };
}

async function invoke(method = 'GET', url = URL) {
  const res = {
    headers: {},
    setHeader(name, value) { this.headers[name] = value; },
    end(body) { this.json = JSON.parse(body); },
  };
  await handler({ method, url }, res);
  return res;
}

test('GET uses only the USGS M4.5+ daily feed, preserves times, and caches on Vercel only', async t => {
  const request = t.mock.method(globalThis, 'fetch', async () => Response.json(feed()));
  const res = await invoke();
  assert.equal(request.mock.callCount(), 1);
  const [url, options] = request.mock.calls[0].arguments;
  assert.equal(url, 'https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/4.5_day.geojson');
  assert.equal(options.redirect, 'error');
  assert.ok(options.signal instanceof AbortSignal);
  assert.equal(res.statusCode, 200);
  assert.equal(res.headers['Cache-Control'], 'no-store');
  assert.equal(res.headers['Vercel-CDN-Cache-Control'], 'public, max-age=60');
  assert.deepEqual(res.json, {
    updated: new Date(generated).toISOString(),
    events: [{
      id: 'usgs-us7000u85u', title: quake.properties.title, title_en: quake.properties.title,
      lat: -5.4651, lon: 152.2608, magnitude: 5.1, at: new Date(quake.properties.time).toISOString(),
      url: quake.properties.url, source: 'USGS', type: 'earthquake',
    }],
  });
});

test('excludes non-quakes, small, deleted and out-of-window events and repeated IDs', async t => {
  const event = props => ({ ...quake, properties: { ...quake.properties, ...props } });
  const data = feed([
    event({ type: 'explosion' }), event({ mag: 4.49 }), event({ status: 'deleted' }),
    event({ time: generated - 86400001 }), event({ time: generated + 1 }), event({ mag: 4.5 }), quake,
  ]);
  t.mock.method(globalThis, 'fetch', async () => Response.json(data));
  const res = await invoke();
  assert.equal(res.json.events.length, 1);
  assert.equal(res.json.events[0].magnitude, 4.5);
});

test('an empty valid collection is a successful observation', async t => {
  t.mock.method(globalThis, 'fetch', async () => Response.json(feed([])));
  assert.deepEqual((await invoke()).json, { updated: new Date(generated).toISOString(), events: [] });
});

test('rejects method and query overrides without contacting USGS', async t => {
  const request = t.mock.method(globalThis, 'fetch', async () => { throw new Error('unexpected fetch'); });
  const res = await invoke('POST');
  assert.equal(res.statusCode, 405);
  assert.equal(res.headers.Allow, 'GET');
  assert.equal((await invoke('GET', URL + '?url=https://example.org')).statusCode, 400);
  assert.equal(request.mock.callCount(), 0);
});

test('invalid or oversized data and upstream failures never become a cached empty feed', async t => {
  const badLink = { ...quake, properties: { ...quake.properties, url: 'https://example.org' } };
  const badLocation = { ...quake, geometry: { type: 'Point', coordinates: [0, 91, 4] } };
  const cases = [
    () => Response.json(feed([badLink])),
    () => Response.json(feed([badLocation])),
    () => Response.json({ ...feed(), metadata: { generated: null, count: 1, status: 200 } }),
    () => Response.json({ ...feed(), features: [] }),
    () => new Response('not json'),
    () => new Response('error', { status: 503 }),
    () => Response.json(feed(), { headers: { 'content-length': '3000000' } }),
    () => new Response(JSON.stringify(feed()) + ' '.repeat(2 * 1024 * 1024)),
    () => { throw new Error('private network error'); },
  ];
  t.mock.method(globalThis, 'fetch', async () => cases.shift()());
  while (cases.length) {
    const res = await invoke();
    assert.equal(res.statusCode, 502);
    assert.equal(res.headers['Cache-Control'], 'no-store');
    assert.equal(res.headers['Vercel-CDN-Cache-Control'], undefined);
    assert.deepEqual(res.json, { error: 'usgs_unavailable' });
  }
});

test('times out without caching or exposing internal errors', async t => {
  const timeout = t.mock.method(AbortSignal, 'timeout', () => AbortSignal.abort());
  t.mock.method(globalThis, 'fetch', async (_, options) => options.signal.throwIfAborted());
  const res = await invoke();
  assert.equal(timeout.mock.calls[0].arguments[0], 5000);
  assert.equal(res.statusCode, 504);
  assert.equal(res.headers['Vercel-CDN-Cache-Control'], undefined);
  assert.deepEqual(res.json, { error: 'usgs_unavailable' });
});
