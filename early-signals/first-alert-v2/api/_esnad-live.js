'use strict';
// One-way adapter for the existing First Alert endpoint. It never writes back.
const {clean,link,time}=require('../esnad-ui/model');
const URL_LIVE='https://www.isnad.news/api/live_feed';
const LIMIT=4*1024*1024;
const DAY=86400000;

function headline(raw){
  const value=clean(raw).replace(/%(?:0[ad]|20)/ig,' ').replace(/%23/ig,'#').trim();
  if(!value || /^(?:https?:\/\/|www\.|unknown$|untitled$|test(?: alert)?$|placeholder$|n\/a$|kuna news agency$|بدون عنوان$|تنبيه تجريبي$)/i.test(value))return '';
  return /[\p{L}]{2}/u.test(value) ? value : '';
}

function article(row){
  const raw=clean(row.source_url||row.url_primary,4097).replace(/&amp;/gi,'&');
  const safe=link(raw);
  if(!safe)return '';
  const u=new URL(safe);
  const host=u.hostname.replace(/^www\./,'');
  // Skip generic landing pages and routing aliases. Quakes use the separate
  // USGS adapter, which supplies point coordinates and a feed generation time.
  if(host==='earthquake.usgs.gov' || host==='sanad.news' ||
    (host==='ukmto.org'&&/^\/indian-ocean\/recent-incidents\/?$/i.test(u.pathname)) ||
    (host==='news.google.com'&&!/^\/(?:rss\/)?articles\/[^/]+/.test(u.pathname)) ||
    (host==='bsky.app'&&!/^\/profile\/[^/]+\/post\/[a-zA-Z0-9_-]+\/?$/.test(u.pathname)))return '';
  if(host==='t.me'){
    const handle=clean(row.source_primary).match(/^Telegram\s+@([\w]+)$/i);
    if(handle && handle[1].toLowerCase()!==u.pathname.split('/')[1].toLowerCase())return '';
  }
  return safe;
}

function normalizeLive(body,now=Date.now()){
  if(body?.ok!==true || !Array.isArray(body.alerts))return null;
  // Ingestion time is not an article timestamp. Use it only as a sanity bound.
  const newest=time(body.newest_item_utc||body.updated_utc);
  const ingested=time(body.ingested_utc);
  if(!newest || newest>now+60000 || newest<now-DAY ||
    (ingested && (ingested>now+60000 || newest>ingested+60000)))return null;
  const rows=new Map();
  for(const a of body.alerts.slice(0,250)){
    if(!a || /^(?:kcg-(?:near|cna)-|demo-|test-|placeholder-)/i.test(a.id||''))continue;
    const at=time(a.timestamp||a.timestamp_utc);
    if(!at || at>now || at>newest || at<now-DAY)continue;
    const url=article(a);
    const original=headline(a.original_title||a.title||a.title_ar||a.title_en);
    if(!url||!original)continue;
    const entry={
      head:headline(a.title_ar)||original,he:headline(a.title_en)||original,
      link:url,at:new Date(at).toISOString(),src:clean(a.source_primary,100)||new URL(url).hostname
    };
    const previous=rows.get(url);
    if(!previous || previous.at<entry.at)rows.set(url,entry);
  }
  const list=[...rows.values()].sort((a,b)=>b.at.localeCompare(a.at));
  return list.length ? {updated:list[0].at,cats:{Live:list}} : null;
}

async function loadLive(fetchImpl=fetch){
  const input={kind:'news',name:'ESNAD · Live',payload:null};
  try{
    const res=await fetchImpl(URL_LIVE,{
      signal:AbortSignal.timeout(6600),redirect:'error',headers:{Accept:'application/json'}
    });
    if(res.status!==200||!res.body||Number(res.headers.get('content-length'))>LIMIT){
      await res.body?.cancel();
      return input;
    }
    const chunks=[];
    let length=0;
    for await(const bytes of res.body){
      length+=bytes.byteLength;
      if(length>LIMIT)throw Error('oversize');
      chunks.push(bytes);
    }
    input.payload=normalizeLive(JSON.parse(Buffer.concat(chunks,length).toString('utf8')));
  }catch{ /* The other feeds remain available on partial failure. */ }
  return input;
}
module.exports={loadLive,normalizeLive};
