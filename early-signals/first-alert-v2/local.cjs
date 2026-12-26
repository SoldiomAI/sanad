'use strict';

// This entry point belongs to the local V2 review desk only. It has no
// credentials, writable API, generic file service or configurable upstream.
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const feed = require('./api/esnad-feed');
const quakes = require('./api/esnad-quakes');
const json = 'application/json; charset=utf-8';
const fast = require('./api/esnad-fast');
const timing = require('./api/esnad-timing');
const bulletins=require('./api/esnad-bulletins');
const agencies=require('./api/esnad-agencies');
const pages=require('./api/esnad-pages');
const maxBody = 6 * 1024 * 1024;

function assets() {
  const files = new Map();
  const add = (url, name, mime) => files.set(url, {
    mime, body: fs.readFileSync(path.resolve(__dirname, name)),
  });
  add('/sanad-v2/', 'sanad-v2/index.html', 'text/html; charset=utf-8');
  files.set('/sanad-v2/index.html', files.get('/sanad-v2/'));
  for (const name of ['coverage', 'model', 'related', 'signals', 'stream', 'desk']) {
    add('/esnad-ui/' + name + '.js', 'esnad-ui/' + name + '.js', 'text/javascript; charset=utf-8');
  }
  add('/esnad-ui/observations.json', 'esnad-ui/observations.json', json);
  add('/esnad-ui/desk.css', 'esnad-ui/desk.css', 'text/css; charset=utf-8');
  add('/assets/world.svg', '../../assets/world.svg', 'image/svg+xml');
  add('/icons/icon-192.png', '../../icons/icon-192.png', 'image/png');
  for (const weight of [400, 600]) {
    const name = '/fonts/ibm-plex-sans-arabic-' + weight + '.woff2';
    add(name, '../..' + name, 'font/woff2');
  }
  return files;
}

// A single refresh per endpoint at a time. Expire errors more quickly than
// successful snapshots. The upstream handlers enforce size and timeout limits.
function shared(handler, url, ttl=30000) {
  let until = 0;
  let pending;
  return function read() {
    if (pending && Date.now() < until) return pending;
    until = Infinity;
    pending = (async () => {
      let reply;
      const res = {
        setHeader() {},
        end(body) {
          if (typeof body !== 'string' || Buffer.byteLength(body) > maxBody) throw Error();
          JSON.parse(body);
          reply = { status: this.statusCode, body };
        },
      };
      try {
        await handler({ method: 'GET', url }, res);
        if (![200, 502, 503, 504].includes(reply?.status)) throw Error();
      } catch {
        reply = { status: 502, body: '{"error":"upstream_unavailable"}' };
      }
      until = Date.now() + (reply.status === 200 ? ttl : 5000);
      return reply;
    })();
    return pending;
  };
}

function createServer() {
  const files = assets();
  const apis = new Map([
    ['/api/esnad-bulletins', shared(bulletins,'/api/esnad-bulletins')],
    ['/api/esnad-agencies', shared(agencies,'/api/esnad-agencies')],
    ...Array.from({length:95},(_,i)=>{const url='/api/esnad-pages?page='+(i+1);return [url,shared(pages,url)];}),
    ['/api/esnad-feed', shared(feed, '/api/esnad-feed')],
    ['/api/esnad-fast', shared(fast, '/api/esnad-fast', 3500)],
    ['/api/esnad-kuwait', shared(fast.kuwait, '/api/esnad-kuwait', 14000)],
    ['/api/esnad-timing', shared(timing, '/api/esnad-timing')],
    ['/api/esnad-quakes', shared(quakes, '/api/esnad-quakes')],
  ]);
  const server = http.createServer({
    maxHeaderSize: 8192, requestTimeout: 12000, headersTimeout: 5000, keepAliveTimeout: 3000,
  }, async (req, res) => {
    const send = (code, body, type = json) => {
      res.writeHead(code, {
        'Content-Type': type, 'Content-Length': Buffer.byteLength(body),
        'Content-Security-Policy': "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; connect-src 'self'; font-src 'self'; img-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
        'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer',
        'X-Content-Type-Options': 'nosniff', 'Cross-Origin-Resource-Policy': 'same-origin',
      });
      res.end(body);
    };
    const port = req.socket.localPort;
    const host = req.headers.host;
    const origin = req.headers.origin;
    if (![ '127.0.0.1:' + port, 'localhost:' + port ].includes(host) ||
        (origin && origin !== 'http://' + host) ||
        ['cross-site', 'same-site'].includes(req.headers['sec-fetch-site'])) {
      return send(403, '{"error":"local_only"}');
    }
    if (req.method !== 'GET') {
      res.setHeader('Allow', 'GET');
      return send(405, '{"error":"get_only"}');
    }
    if (req.url.length > 140 || (req.url.includes('?') && !pages.index(req.url)) || req.headers['transfer-encoding'] ||
        Number(req.headers['content-length'] || 0) !== 0) {
      return send(400, '{"error":"invalid_request"}');
    }
    if (req.url === '/' || req.url === '/sanad-v2') {
      res.setHeader('Location', '/sanad-v2/');
      return send(302, '');
    }
    const asset = files.get(req.url);
    if (asset) return send(200, asset.body, asset.mime);
    const read = apis.get(req.url);
    if (!read) return send(404, '{"error":"not_found"}');
    const reply = await read();
    if (!res.destroyed) send(reply.status, reply.body);
  });
  server.maxConnections = 40;
  server.maxRequestsPerSocket = 120;
  server.setTimeout(16000, socket => socket.destroy());
  return server;
}

if (require.main === module) {
  const port = Number(process.env.PORT || '4312');
  if (!Number.isInteger(port) || port < 1024 || port > 65535) throw Error('Invalid local port');
  createServer().listen(port, '127.0.0.1', () => {
    console.log('http://127.0.0.1:' + port + '/sanad-v2/');
  });
}

module.exports = {createServer};
