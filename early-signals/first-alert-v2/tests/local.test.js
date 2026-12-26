'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const { createServer } = require('../local.cjs');

async function open(t) {
  const server = createServer();
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise(resolve => server.close(resolve)));
  return (path, method = 'GET', headers = {}) => new Promise((resolve, reject) => {
    const req = http.request({ hostname: '127.0.0.1', port: server.address().port,
      agent: false, path, method, headers }, res => {
      const chunks = [];
      res.on('data', chunk => chunks.push(chunk));
      res.on('end', () => resolve({
        status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks).toString('utf8'),
      }));
    });
    req.on('error', reject);
    req.end();
  });
}

test('the desk, scripts and map are served only by exact name', async t => {
  const get = await open(t);
  assert.equal((await get('/')).headers.location, '/sanad-v2/');
  const page = await get('/sanad-v2/');
  assert.equal(page.status, 200);
  assert.match(page.body, /First Alert/);
  assert.match(page.headers['content-security-policy'], /frame-ancestors 'none'/);
  const assets = [...page.body.matchAll(/(?:src|href)="([^"]+)"/g)].map(m => m[1]);
  assert.equal(assets.length, 8);
  for (const url of [...assets, '/assets/world.svg', '/fonts/ibm-plex-sans-arabic-400.woff2']) {
    assert.equal((await get(url)).status, 200, url);
  }
});

test('no ambient credentials, file fallback, user parameters or foreign origins', async t => {
  const get = await open(t);
  const f = t.mock.method(globalThis, 'fetch', async () => { throw Error(); });
  for (const url of ['/api/esnad-feed.js', '/api/live_feed', '/.env', '/api/_esnad-wire.js', '/esnad-ui/../local.cjs', '/%2e%2e/local.cjs', '/.git/config']) {
    assert.equal((await get(url)).status, 404);
  }
  assert.equal((await get('/api/esnad-feed?x=1')).status, 400);
  assert.equal((await get('/api/esnad-feed', 'POST')).status, 405);
  assert.equal((await get('/api/esnad-quakes', 'GET', { Host: 'example.org' })).status, 403);
  assert.equal((await get('/api/esnad-quakes', 'GET', { Origin: 'https://example.org' })).status, 403);
  assert.equal(f.mock.calls.length, 0);
});

test('concurrent requests share a single fixed read and exclude local headers', async t => {
  const get = await open(t);
  const f = t.mock.method(globalThis, 'fetch', async () => {
    await new Promise(resolve => setTimeout(resolve, 25));
    return Response.json({ type: 'FeatureCollection', metadata: { generated: Date.now(), status: 200, count: 0 }, features: [] });
  });
  const rows = await Promise.all(Array.from({ length: 5 }, () =>
    get('/api/esnad-quakes', 'GET', { Cookie: 'fixture', Authorization: 'fixture' })));
  for (const row of rows) {
    assert.equal(row.status, 200);
    assert.deepEqual(JSON.parse(row.body).events, []);
  }
  assert.equal(f.mock.calls.length, 1);
  const [url,options] = f.mock.calls[0].arguments;
  assert.equal(new URL(url).hostname, 'earthquake.usgs.gov');
  assert.equal(JSON.stringify(options.headers).includes('fixture'), false);
});

test('outage returns bounded error, never stack traces or upstream error detail', async t => {
  const get = await open(t);
  t.mock.method(globalThis, 'fetch', async () => { throw Error('private fixture'); });
  const r = await get('/api/esnad-feed');
  assert.equal(r.status, 503);
  assert.equal(JSON.parse(r.body).error, 'sources_unavailable');
  assert.doesNotMatch(r.body, /private fixture|local\.cjs/);
});
