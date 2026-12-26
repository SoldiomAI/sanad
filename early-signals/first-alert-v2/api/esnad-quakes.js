'use strict';

// USGS GeoJSON summary, updated every minute.
// https://earthquake.usgs.gov/earthquakes/feed/v1.0/geojson.php
const FEED = 'https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/4.5_day.geojson';
const MAX_BYTES = 2 * 1024 * 1024;
const DAY = 24 * 60 * 60 * 1000;

async function readFeed(signal) {
  const res = await fetch(FEED, {
    signal, redirect: 'error', headers: { Accept: 'application/geo+json, application/json' },
  });
  if (res.status !== 200 || !res.body || Number(res.headers.get('content-length')) > MAX_BYTES) {
    await res.body?.cancel();
    throw new Error('USGS response unavailable');
  }
  // Check decoded bytes too, including chunked and compressed responses.
  const chunks = [];
  let bytes = 0;
  for await (const chunk of res.body) {
    bytes += chunk.byteLength;
    if (bytes > MAX_BYTES) throw new Error('USGS response too large');
    chunks.push(chunk);
  }
  return JSON.parse(Buffer.concat(chunks, bytes).toString('utf8'));
}

function summary(feed) {
  const generated = feed?.metadata?.generated;
  if (feed?.type !== 'FeatureCollection' || feed.metadata?.status !== 200 ||
      !Number.isSafeInteger(generated) || generated <= 0 || generated > Date.now() + 60000 ||
      !Array.isArray(feed.features) || feed.features.length !== feed.metadata.count) {
    throw new Error('Invalid USGS feed');
  }
  const events = [];
  const seen = new Set();
  for (const feature of feed.features) {
    const { id, properties: p, geometry } = feature || {};
    if (feature?.type !== 'Feature' || !p || typeof p.type !== 'string' ||
        !Number.isFinite(p.mag) || !Number.isSafeInteger(p.time)) {
      throw new Error('Invalid USGS feature');
    }
    if (p.type !== 'earthquake' || p.status === 'deleted' || p.mag < 4.5 ||
        p.time < generated - DAY || p.time > generated || seen.has(id)) continue;
    const [lon, lat] = Array.isArray(geometry?.coordinates) ? geometry.coordinates : [];
    if (typeof id !== 'string' || !/^[a-zA-Z0-9_-]{1,64}$/.test(id) ||
        p.url !== 'https://earthquake.usgs.gov/earthquakes/eventpage/' + id ||
        typeof p.title !== 'string' || !p.title.trim() || p.title.length > 512 ||
        geometry?.type !== 'Point' || !Number.isFinite(lon) || Math.abs(lon) > 180 ||
        !Number.isFinite(lat) || Math.abs(lat) > 90) {
      throw new Error('Invalid USGS event');
    }
    seen.add(id);
    events.push({
      id: 'usgs-' + id, title: p.title, title_en: p.title, lat, lon, magnitude: p.mag,
      at: new Date(p.time).toISOString(), url: p.url, source: 'USGS', type: 'earthquake',
    });
  }
  return { updated: new Date(generated).toISOString(), events };
}

module.exports = async function handler(req, res) {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    res.statusCode = 405;
    return res.end(JSON.stringify({ error: 'method_not_allowed' }));
  }
  if (req.url?.includes('?')) {
    res.statusCode = 400;
    return res.end(JSON.stringify({ error: 'query_not_supported' }));
  }
  const signal = AbortSignal.timeout(5000);
  let body;
  try {
    body = summary(await readFeed(signal));
  } catch {
    res.statusCode = signal.aborted ? 504 : 502;
    return res.end(JSON.stringify({ error: 'usgs_unavailable' }));
  }
  res.setHeader('Vercel-CDN-Cache-Control', 'public, max-age=60');
  res.statusCode = 200;
  return res.end(JSON.stringify(body));
};
