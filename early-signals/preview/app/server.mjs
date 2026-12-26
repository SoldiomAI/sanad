import {makeReview} from './review.mjs';
import http from 'node:http';
import {makeBrief} from './brief.mjs';
import {gzipSync,brotliDecompressSync} from 'node:zlib';
import fs from 'node:fs';
import {makeMonitor} from './monitor.mjs';
import {makeNotifier} from './notify.mjs';
process.umask(0o077);
const dir=process.env.DATA_DIR||'./.state',brief=makeBrief({allowPage:e=>monitor.allowPage(e),offline:process.env.OFFLINE==='1'}),notifier=makeNotifier(dir,{translateTitle:brief.translateTitle});
const packed=Object.keys(process.env).filter(k=>/^ESNAD_WORLD_BR_\d\d$/.test(k)).sort().map(k=>process.env[k]).join('');
const world=packed?brotliDecompressSync(Buffer.from(packed,'base64')):fs.readFileSync('public/world.json');

const streams=new Set(),limits=new Map(),base='/sanad-v2/';
const monitor=makeMonitor(dir,notifier,seq=>{
 for(const s of streams)if(!s.destroyed)s.write('data: '+seq+'\n\n')
});
const review=makeReview(dir,monitor.urls);
const mime={'desk.html':'text/html','desk.js':'text/javascript','desk.css':'text/css','map.css':'text/css','map.js':'text/javascript','reader.js':'text/javascript','geo.mjs':'text/javascript','index.html':'text/html','style.css':'text/css','client.js':'text/javascript','sw.js':'text/javascript','app.webmanifest':'application/manifest+json','logo.png':'image/png','hero.webp':'image/webp','logo.svg':'image/svg+xml','engine.mjs':'text/javascript'};
function allowed(r,group="",maximum=25){
 const who=group+String(r.headers['x-real-ip']||r.socket.remoteAddress).slice(0,64);
 const n=limits.get(who)||0;limits.set(who,n+1);return n<maximum;
}
const server=http.createServer(async(r,s)=>{
 let url;try{url=new URL(r.url,'http://localhost')}catch{s.writeHead(400);s.end();return}const p=url.pathname;
 s.setHeader('X-Frame-Options','DENY');s.setHeader('Cache-Control','no-store');s.setHeader('X-Content-Type-Options','nosniff');s.setHeader('X-Robots-Tag','noindex, nofollow, noarchive');
 s.setHeader('Content-Security-Policy',"default-src 'self'; style-src 'self'; script-src 'self'; object-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'; worker-src 'self'");
 s.setHeader('Referrer-Policy','no-referrer');
 function reply(code,type,b){
  let data=Buffer.isBuffer(b)?b:Buffer.from(b);
  s.setHeader('Content-Type',type+(type.startsWith('image/')?'':'; charset=utf-8'));
  if(data.length>1200&&/gzip/.test(r.headers['accept-encoding']||'')&&!type.startsWith('image/')){s.setHeader('Content-Encoding','gzip');data=gzipSync(data,{level:3})}
  s.statusCode=code;s.end(r.method==='HEAD'?undefined:data);
 }
 const json=(obj,code=200)=>reply(code,'application/json',JSON.stringify(obj));
 try{
  if(p==='/health')return json({ok:true});
  if(p==='/'||p==='/sanad-v2'){s.writeHead(302,{location:base+url.search});return s.end()}
  if(!p.startsWith(base))return json({error:'not found'},404);
  const name=p.slice(base.length)||'index.html',q=url.searchParams,g=k=>(q.get(k)||'').slice(0,100),off=Math.max(0,Math.min(125000,parseInt(g('offset'),10)||0));
  if(r.method==='POST'){
   if(!['api/subscribe','api/remove','api/test'].includes(name)||!allowed(r))return json({ok:false},429);
   if(!r.headers['content-type']?.startsWith('application/json')||!r.headers.origin||new URL(r.headers.origin).host!==r.headers.host||r.headers['sec-fetch-site']&&r.headers['sec-fetch-site']!=='same-origin')return json({ok:false},403);
   const raw=[];let size=0;for await (const b of r){size+=b.length;if(size>12000)return json({ok:false},413);raw.push(b)}
   const body=JSON.parse(Buffer.concat(raw));
   if(name==='api/test'){const a=monitor.event(body.id);if(!a)return json({ok:false},404);await notifier.test(body,a);monitor.retain(a)}
   else if(name==='api/subscribe')await notifier.subscribe(body);
   else await notifier.remove(body);
   return json({ok:true})
  }
  if(!['HEAD','GET'].includes(r.method))return json({ok:false},405);
  if(Object.hasOwn(mime,name)){
   const path=['engine.mjs','geo.mjs'].includes(name)?name:'public/'+name;
   if(!fs.existsSync(path))return json({ok:false},404);
   return reply(200,mime[name],fs.readFileSync(path));
  }
  if(name==='world.json')return reply(200,'application/json',world);
  if(name==='api/geo')return json(monitor.geo());
  if(name==='api/brief'||name==='api/arabic'){
   if(r.method!=='GET'||r.headers['sec-fetch-site']==='cross-site'||!allowed(r,name,name==='api/brief'?36:160))return json({ok:false},429);
   const e=monitor.event(g('id'));if(!e)return json({ok:false},404);
   if(name==='api/brief'){
    const digest=await brief.digest(e);
    monitor.remember(e);
    return json(digest);
   }
   const ar=await brief.headline(e);
   return json({id:e.id,title:ar?.text||'',language:ar?.language||''});
  }
  if(name==='api/config')return json({country:monitor.country,publicKey:notifier.publicKey});
  if(name==='api/feed')return json(monitor.list(g('cc'),g('q'),g('level'),off,g('mode')));
  if(name==='api/timing')return json(monitor.timing());
  if(name==='api/review')return json({...review.page(g('cc'),g('q'),g('state'),off),stats:monitor.stats()});
  if(name==='api/sources')return json(monitor.registry(g('cc'),g('q'),g('kind'),g('state'),off,g('role')));
  if(name==='api/benchmark')return json(monitor.bench());
  if(name==='api/receipts'){
   if(!allowed(r,name,80))return json({error:'rate'},429);
   return json({items:monitor.ledger.rows(g('id'),off,g('until'))});
  }
  if(name==='api/status')return json(monitor.stats());
  if(name==='api/event'){const e=monitor.event(g('id'));return json(e||{ok:false},e?200:404)}
  if(name==='api/stream'){
   if(streams.size>=100)return json({ok:false},503);
   s.writeHead(200,{'Content-Type':'text/event-stream','X-Accel-Buffering':'no','Cache-Control':'no-cache, no-transform'});
   streams.add(s);s.write(': ready\n\n');s.on('close',()=>streams.delete(s));return;
  }
  json({error:'not found'},404)
 }catch{if(!s.headersSent)json({ok:false},r.method==='POST'?400:500);else s.end()}
});
server.requestTimeout=20000;server.headersTimeout=12000;
server.listen(Number(process.env.PORT||8080),'0.0.0.0',()=>{
 console.log('ESNAD ready. Directory loaded.');
 if(process.env.OFFLINE!=='1'){monitor.run();review.run()}
});
setInterval(()=>limits.clear(),60000).unref();
setInterval(()=>{for(const s of streams)s.write(': open\n\n')},18000).unref();
process.once('SIGTERM',()=>{monitor.stop();process.exit(0)});
