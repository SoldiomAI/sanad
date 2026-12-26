// Compare observations of the same URL, never a source publication stamp with our clock.
import {key} from './parse.mjs';
export function stopwatch(){
 let last=0,total=0,probes=0;
 const signals=new Map(),published=new Map(),matches=[];
 function sweep(now){
  for(const m of [signals,published]){
   for(const [k,s]of m)if(now-s.at>6*3600000)m.delete(k);
   while(m.size>15000)m.delete(m.keys().next().value)
  }
 }
 function signal(item,at){
  if(item.via==='esnad'||item.via==='archive'||item.candidate||item.ts>at+5000||item.ts<at-900000)return;
  if(!last||at-last>150000||published.has(item.id)||signals.has(item.id))return;
  signals.set(item.id,{id:item.id,at,url:item.url,source:item.source,title:item.title,previous:last});
 }
 function sample(rows,now=Date.now()){
  if(!Array.isArray(rows)||!rows.length||now<=last)return;
  sweep(now);
  if(now-last>150000)signals.clear();
  for(const row of rows){
   try{
    const url=new URL(row.source_url||row.url_primary);
    if(url.protocol!=='https:'||url.username||url.password||url.port)continue;
    if(url.hostname==='t.me')url.pathname=url.pathname.replace(/^\/([^/]+)/,s=>s.toLowerCase());
    url.hash='';const id=key(url),start=signals.get(id);
    if(published.has(id))continue;
    published.set(id,{at:now});signals.delete(id);
    // At least one fully negative check AFTER the independently observed signal.
    if(!start||last<=start.at||last===start.previous)continue;
    total++;matches.unshift({...start,absentAt:last,seenAt:now,observedMs:now-start.at});
    if(matches.length>30)matches.pop();
   }catch{}
  }
  probes++;last=now;
 }
 return {signal,sample,report:()=>({probes,last,compared:signals.size,total,results:matches.slice(0,12)})};
}
const names={'youtube.com':'YouTube','youtu.be':'YouTube','bsky.app':'Bluesky','x.com':'X','twitter.com':'X','facebook.com':'Facebook','mastodon.social':'Mastodon','ard.social':'Mastodon'};
export function archivedSocial(list,now=Date.now()){
 const v=[];
 for(const a of list.slice(0,220)){
  try {
   const url=new URL(a.source_url||a.url_primary);
   const platform=names[url.hostname.replace(/^www\./,'')];
   if(!platform||url.protocol!=='https:'||url.port||url.username||url.password)continue;
   const clean=t=>String(t||'').replace(/<[^>]{1,512}>|[\p{Cc}\u202a-\u202e\u2066-\u2069]/gu,' ').trim().slice(0,320);
   const ts=Date.parse(a.timestamp_utc||a.timestamp),title=clean(a.original_title||a.title_ar),source=clean(a.source_primary);
   if(!title||!source||!Number.isFinite(ts)||ts>now+90000||ts<now-36*3600000||/israel|\bIDF\b|إسرائيل/i.test(source))continue;
   url.hash='';v.push({id:key(url),title,url:url.href,ts,source,cc:'',sid:'archive',network:platform,kind:'social',via:'archive',candidate:true})
  }catch{}
 }
 return v;
}
