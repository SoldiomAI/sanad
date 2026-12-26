import {test} from 'node:test';
import assert from 'node:assert/strict';
import {EventEmitter} from 'node:events';
import {Readable} from 'node:stream';
import dns from 'node:dns';
import https from 'node:https';
import net from 'node:net';
import {gzipSync,deflateSync,brotliCompressSync} from 'node:zlib';
import {download} from '../app/download.mjs';

const article='https://news.example.org/feed';
const tags={etag:'W/"sample"',modified:'Sat, 26 Dec 2026 06:00:00 GMT'};
const v4='93.184.216.34',v6='2606:4700:4700::1111';
function mock(t,replies){
  const calls=[];
  t.mock.method(dns,'lookup',(host,options,cb)=>{
    const rec=calls.at(-1);
    assert.equal(options.all,true);
    cb(null,(rec.dns||[v4]).map(address=>({address,family:net.isIP(address)})));
  });
  t.mock.method(https,'request',(url,opts,reply)=>{
    const req=new EventEmitter(), data=replies.shift();
    if(!data)throw Error('Unexpected request');
    const call={...data,url:url.href,opts};calls.push(call);
    req.destroy=e=>{req.destroyed=true;req.emit('error',e)};
    req.end=()=>{
      const socket=Object.assign(new EventEmitter(),{connecting:true});
      req.emit('socket',socket);
      opts.lookup(url.hostname,{all:true},(error,list)=>{
        if(error)return req.destroy(error);
        socket.remoteAddress=data.peer||list[0].address;
        socket.emit('connect');
        if(req.destroyed)return;
        if(data.timeout)return req.emit('timeout');
        if(data.error)return req.destroy(data.error);
        const r=Readable.from([data.body||Buffer.from('المصدر')]);
        r.statusCode=data.status||200;r.headers=data.headers||{};
        reply(r);
      });
    };
    return req;
  });
  return calls;
}
test('HTTPS-only, no credentials, literal hosts, disallowed provenance, or unsafe ports',async t=>{
  const calls=mock(t,[]);
  for(const url of ['http://news.example.org','https://127.0.0.1','https://[::1]/','https://localhost/','https://name:password@news.example.org/','https://news.example.org:8080/','https://example.co.il/','https://example.co.il./'])
    await assert.rejects(download(url),/Blocked/);
  assert.equal(calls.length,0);
});
test('reject mixed, mapped private and non-unicast addresses, and changed TCP peer',async t=>{
  const bad=['10.0.0.2','127.0.0.1','100.64.0.1','169.254.169.254','::ffff:192.168.0.1','fd00::1','fe80::1','::1','2001:db8::1','64:ff9b::10.0.0.1'];
  mock(t,[...bad.map(ip=>({dns:[v4,ip]})),{peer:'8.8.8.8'},{peer:'::1'}]);
  for(const ip of bad)await assert.rejects(download(article),/Non-public/,ip);
  await assert.rejects(download(article),/peer mismatch/);
  await assert.rejects(download(article),/peer mismatch/);
});
test('redirects validate each target, refresh DNS even for same host, cap at two hops',async t=>{
  const redirect=location=>({status:302,headers:{location}});
  mock(t,[redirect('https://192.168.1.1/'),redirect('/two'),{dns:['127.0.0.1']},redirect('/two'),redirect('/three'),redirect('/four')]);
  await assert.rejects(download(article),/Blocked/);
  await assert.rejects(download(article),/Non-public/);
  await assert.rejects(download(article),/redirect limit/);
});
test('only the initial publisher receives validators, IPv6 accepted, no auth forwarding',async t=>{
  const calls=mock(t,[{status:301,headers:{location:'/next'}},{status:308,headers:{location:'https://cdn.example.org/news'}},{dns:[v6],headers:{etag:'"remote"'}}]);
  assert.deepEqual(await download(article,tags),{code:200,text:'المصدر'});
  for(const {opts}of calls.slice(0,2)){
    assert.equal(opts.headers['If-None-Match'],tags.etag);
    assert.equal(opts.headers['If-Modified-Since'],tags.modified);
    assert.equal(opts.signal,calls[0].opts.signal);
    assert.equal(opts.agent,false);
    assert.equal(opts.rejectUnauthorized,true);
  }
  assert.equal(calls[2].opts.headers['If-None-Match'],undefined);
  assert.equal(calls[2].opts.headers['If-Modified-Since'],undefined);
});
test('preserves HTTP status, conditional metadata and transport errors',async t=>{
  const codes=[304,403,429,503];
  const calls=mock(t,[...codes.map(status=>({status,headers:{etag:tags.etag,'last-modified':tags.modified}})),{timeout:true},{error:Error('transport')}]);
  for(const code of codes)assert.deepEqual(await download(article,{etag:'a\nb'}),{code,text:'',...tags});
  assert.equal(calls[0].opts.headers['If-None-Match'],undefined);
  await assert.rejects(download(article),/timeout/);
  await assert.rejects(download(article),/transport/);
});
test('gzip, brotli, deflate and strict wire / expanded payload limits',async t=>{
  const s='موجز الأخبار';
  const code=(codec,body)=>({body,headers:{'content-encoding':codec}});
  const codecs=[['gzip',gzipSync],['br',brotliCompressSync],['deflate',deflateSync]];
  const over=Buffer.alloc(2097153);
  mock(t,[...codecs.map(([k,f])=>code(k,f(s))),code('gzip',gzipSync(over)),{body:over},{headers:{'content-length':'2097153'}},code('zstd',Buffer.alloc(1))]);
  for(const [k]of codecs)assert.equal((await download(article)).text,s,k);
  await assert.rejects(download(article),/Decoded body too large/);
  await assert.rejects(download(article),/Compressed body too large/);
  await assert.rejects(download(article),/oversized/);
  await assert.rejects(download(article),/Unsupported encoding/);
});
