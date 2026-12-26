import https from 'node:https';
import dns from 'node:dns';
import net from 'node:net';
import {Transform, Writable} from 'node:stream';
import {pipeline} from 'node:stream/promises';
import {createGunzip, createInflate, createBrotliDecompress} from 'node:zlib';
import ipaddr from 'ipaddr.js';

const MAX = 2 * 1024 * 1024;
const CODECS = new Map([['gzip',createGunzip],['x-gzip',createGunzip],['br',createBrotliDecompress],['deflate',createInflate]]);
function checkURL(url) {
  const h=url.hostname;
  if(url.protocol!=='https:'||url.port||url.username||url.password||url.href.length>4096||
     !/^(?:[a-z0-9][a-z0-9-]{0,62}\.)+[a-z]{2,63}$/.test(h)||net.isIP(h)||
     /(^|\.)(il|local|internal|localhost|onion|test|invalid|example|home\.arpa|ynetnews\.com|haaretz\.com|jpost\.com|i24news\.tv|timesofisrael\.com)$|israel/i.test(h))
    throw Error('Blocked publisher URL');
}
function address(ip) {
  if(!net.isIP(ip)||ip.includes('%'))return null;
  const a=ipaddr.process(ip);
  if(a.range()!=='unicast'||a.toString()==='168.63.129.16')return null;
  if(a.kind()==='ipv6'&&!a.match(ipaddr.parse('2000::'),3))return null;
  return a.toString();
}
function one(url,headers,signal) {
  return new Promise((resolve,reject)=>{
    // The answers validated here are the only ones the TCP connection may use.
    const pins=new Set();
    function lookup(host,options,cb){
      dns.lookup(host,{all:true,verbatim:true},(err,answers)=>{
        if(err)return cb(err);
        if(signal.aborted)return cb(signal.reason);
        if(!answers?.length||answers.some(a=>!address(a.address)))return cb(Error('Non-public DNS answer'));
        for(const a of answers)pins.add(address(a.address));
        if(options.all)return cb(null,answers);
        const a=answers.find(x=>!options.family||x.family===options.family);
        return a?cb(null,a.address,a.family):cb(Error('No suitable address'));
      });
    }
    const req=https.request(url,{method:'GET',headers,lookup,agent:false,signal,autoSelectFamily:true,
      rejectUnauthorized:true,maxHeaderSize:32768,timeout:7500},resolve);
    req.once('error',reject);
    req.once('timeout',()=>req.destroy(Error('Publisher timeout')));
    req.once('socket',socket=>{
      const verify=()=>{
        if(!pins.has(address(socket.remoteAddress)))req.destroy(Error('Publisher peer mismatch'));
      };
      if(socket.connecting)socket.once('connect',verify);else verify();
    });
    req.end();
  });
}
async function read(res,signal,MAX){
  const codec=(res.headers['content-encoding']||'identity').trim().toLowerCase();
  if(Number(res.headers['content-length'])>MAX||(!CODECS.has(codec)&&codec!=='identity')){
    res.destroy();throw Error('Unsupported encoding or oversized body');
  }
  let encoded=0,decoded=0;
  const chunks=[],stages=[res,new Transform({transform(chunk,enc,next){
    if((encoded+=chunk.length)>MAX)return next(Error('Compressed body too large'));
    next(null,chunk);
  }})];
  if(CODECS.has(codec))stages.push(CODECS.get(codec)());
  stages.push(new Writable({write(chunk,enc,next){
    if((decoded+=chunk.length)>MAX)return next(Error('Decoded body too large'));
    chunks.push(chunk);next();
  }}));
  await pipeline(stages,{signal});
  const content=Buffer.concat(chunks,decoded);
  const charset=res.headers['content-type']?.match(/charset\s*=\s*["']?([a-z0-9._-]+)/i)?.[1];
  try{return new TextDecoder(charset||'utf-8').decode(content)}
  catch{return content.toString('utf8')}
}
const validHeader=s=>typeof s==='string'&&/^[\x20-\x7e]{1,512}$/.test(s);
export async function download(url,validators={}){
  const signal=AbortSignal.timeout(11500);
  const original=new URL(url);
  let target=original;
  for(let hops=0;hops<=2;hops++){
    checkURL(target);
    const headers={'User-Agent':'ESNAD-NewsReader/1.0','Accept':'application/rss+xml, application/atom+xml, application/xml, text/html, */*;q=0.5','Accept-Encoding':'gzip, br, deflate'};
    const same=target.origin===original.origin;
    if(same&&validHeader(validators?.etag))headers['If-None-Match']=validators.etag;
    if(same&&validHeader(validators?.modified))headers['If-Modified-Since']=validators.modified;
    const res=await one(target,headers,signal), code=res.statusCode;
    if([301,302,303,307,308].includes(code)&&res.headers.location){
      res.destroy();
      if(hops===2)throw Error('Publisher redirect limit');
      target=new URL(res.headers.location,target);if(validators.sameOrigin&&target.origin!==original.origin)throw Error("Different origin");continue;
    }
    const result={code,text:''};
    if(same&&validHeader(res.headers.etag))result.etag=res.headers.etag;
    if(same&&validHeader(res.headers['last-modified']))result.modified=res.headers['last-modified'];
    if(code===200)result.text=await read(res,signal,['raw.githubusercontent.com','www.prensalibre.com'].includes(original.hostname)?6*1024*1024:MAX);else res.destroy();
    return result;
  }
}
