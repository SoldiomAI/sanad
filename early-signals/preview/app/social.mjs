// Read-only social connectors. Every Bluesky publisher is pinned to a DID and a newsroom domain.
import {key} from './parse.mjs';
const profiles = [
 ['aljazeera.com','2lofqead276vtc5647ye7sl2','Al Jazeera','QA'],
 ['thenationalnews.com','4d3enxq3fk4ukwwupihczbjg','The National','AE'],
 ['france24.com','wkreszch2k4mumsrlkeaflgn','France 24','FR'],
 ['apnews.com','a67zdrt4nl2tv2qojpngogbq','Associated Press','US'],
 ['reuters.com','jbvnehrrdqoulco4rf5gxg5r','Reuters','GB'],
 ['afp.com','ffccycfh6c6pmxwkhvq5clkv','AFP','FR'],
 ['euronews.com','6uybbvnd3pfjh5oztjngzdss','Euronews','FR'],
 ['cnn.com','dzezcmpb3fhcpns4n4xm4ur5','CNN','US'],
 ['theguardian.com','vovinwhtulbsx4mwfw26r5ni','The Guardian','GB'],
 ['nytimes.com','eclio37ymobqex2ncko63h4r','The New York Times','US'],
 ['who.int','univ47kzorwxjih3lqzrnwmv','WHO'],
 ['icrc.org','u6pdhna63su3sqjlqnxf566e','ICRC'],
 ['unhcr.org','t3wq4mb3cifph6ywthtpgaoc','UNHCR'],
 ['unicef.org','jmvoshmyd5mhoalldcmieoca','UNICEF'],
 ['fao.org','ouux4ye4wb2ea6wixrpgubur','FAO'],
 ['unep.org','woph5pj32fzbuicun4r53g43','UNEP']
];
const clean=t=>typeof t==='string'?Array.from(t.replace(/https?:\/\/\S+|[<>\p{Cc}\u200b\u200e\u200f\u202a-\u202e\u2066-\u2069]/gu,' ').replace(/\s+/gu,' ').trim()).slice(0,300).join(''):'';
const csv=(s,re)=>[...new Set((s||'').split(',').map(x=>x.trim().replace(/^@/,'').toLowerCase()).filter(x=>re.test(x)))].slice(0,64);
const age=36*3600000, collection='app.bsky.feed.post';
export function makeSocial({onItem, env=process.env, request=fetch, Socket=globalThis.WebSocket}){
 const controllers=new Set(),timers=new Set(),seen=new Set(),rows=[],byDID=new Map(),valid=new Map();
 let running=false,socket,live=false,retries=0,region=0;
 const row=(id,name,url,network,cc='INT',reason='')=>{
  const r={id,name,url,cc,network,kind:'social',state:reason?'disabled':'waiting',reason,at:null,latest:null,count:0};
  rows.push(r);return r;
 };
 const later=(f,ms)=>{
  if(!running)return;
  const t=setTimeout(()=>{timers.delete(t);if(running)f()},ms);timers.add(t);return t;
 };
 const cancel=t=>{clearTimeout(t);timers.delete(t)};
 function receive(r,text,when,url,via,source=r.name){
  const ts=Date.parse(when),now=Date.now(),title=clean(text);
  if(!running||!Number.isFinite(ts)||ts>now+90000||title.length<8)return;
  const id=key(new URL(url));r.latest=Math.max(r.latest||0,ts);
  if(ts<now-age||seen.has(id))return;
  seen.add(id);if(seen.size>5000)seen.delete(seen.values().next().value);
  r.count++;r.state='live';r.reason='';
  onItem({id,title,ts,url,kind:'social',via,cc:r.cc,sid:r.id,source});
 }
 function blue(r,keypart,record,via){
  if(!/^[a-z0-9]{13}$/.test(keypart)||record?.$type!==collection||record.reply)return;
  receive(r,record.text,record.createdAt,r.url+'/post/'+keypart,via);
 }
 // Fixed API hosts only, tokens in headers. Never forward redirects, retain provider errors or log raw responses.
 function poll(r,url,token,parse,delay,ms){
  let failures=0;
  async function run(){
   const c=new AbortController();controllers.add(c);
   let code=0;
   try{
    const res=await request(url,{signal:AbortSignal.any([c.signal,AbortSignal.timeout(12000)]),redirect:'error',
     headers:token?{Authorization:'Bearer '+token}:{}});
    code=res.status;
    if(!res.ok){await res.body?.cancel();throw Error()}
    let s=''; const decode=new TextDecoder();
    for await(const buf of res.body){s+=decode.decode(buf,{stream:true});if(s.length>2e6)throw Error()}
    if(!running)return;
    parse(JSON.parse(s+decode.decode()));
    r.state=r.latest>Date.now()-age?'live':r.latest?'old':'empty';r.reason='';failures=0;
   }catch{
    if(!running)return;
    failures=Math.min(5,failures+1);r.state='error';
    r.reason=code&&code!==200?'HTTP '+code:'تعذّر التحقق من الاستجابة';
   }finally{
    controllers.delete(c);r.at=Date.now();
    later(run,[401,403].includes(code)?900000:code===429?300000:Math.min(900000,ms*2**failures));
   }
  }
  later(run,delay);
 }
 function jet(){
  if(!Socket||!running)return;
  const zone=region++%2?'west':'east';
  const u=new URL('wss://jetstream.us-'+zone+'.bsky.network/xrpc/network.bsky.jetstream.subscribeEvents?collections='+collection+'&kinds=commit');
  for(const did of byDID.keys())u.searchParams.append('dids',did);
  let ws,connect,rotate;
  function lost(){
   if(ws!==socket||!running)return;
   socket=null;live=false;cancel(connect);cancel(rotate);
   later(jet,Math.min(300000,3000*2**Math.min(7,retries++)));
  }
  try{socket=ws=new Socket(u.href,'xrpc.v1.json')}catch{later(jet,60000);return}
  connect=later(()=>{lost();ws.close()},15000);
  ws.onopen=()=>{
   if(ws!==socket||!running)return;
   cancel(connect);live=true;
   rotate=later(()=>{lost();ws.close()},1800000);
  };
  ws.onclose=ws.onerror=lost;
  ws.onmessage=e=>{
   if(ws!==socket||!running||typeof e.data!=='string'||e.data.length>200000)return;
   let p;try{p=JSON.parse(e.data).payload}catch{return}
   const r=byDID.get(p?.did);
   if(!r||p.operation!=='create'||p.collection!==collection||!(valid.get(r)>Date.now()-180000))return;
   retries=0;r.at=Date.now();blue(r,p.rkey,p.record,'Jetstream');
  };
 }
 const blueJobs=profiles.map(([domain,id,name,cc],i)=>{
  const r=row('bs'+id,name,'https://bsky.app/profile/'+domain,'Bluesky',cc);
  const did='did:plc:'+id;byDID.set(did,r);
  return ()=>poll(r,'https://public.api.bsky.app/xrpc/app.bsky.feed.getAuthorFeed?actor='+domain+'&limit=8&filter=posts_no_replies',null,d=>{
   if(!Array.isArray(d.feed))throw Error();
   const own=d.feed.filter(a=>!a.reason&&a.post&&!a.reply).map(a=>a.post);
   if(own.some(p=>p.author?.did!==did||p.author?.handle!==domain)){
    valid.delete(r);throw Error();
   }
   if(own.length)valid.set(r,Date.now());
   for(const p of own){
    if(typeof p.uri==='string'&&p.uri.startsWith('at://'+did+'/'+collection+'/'))
     blue(r,p.uri.split('/').at(-1),p.record,'Bluesky');
   }
  },i*260,live?90000:45000);
 });
 const pages=csv(env.FB_PAGE_IDS,/^[0-9]{5,24}$/);
 if(!pages.length)row('fb','Facebook Pages','https://developers.facebook.com/docs/graph-api/reference/page/feed/','Facebook','INT','يحتاج صلاحية قراءة الصفحات ومعرّفاتها');
 const pagesJobs=pages.map((id,i)=>{
  const token=env['FB_PAGE_TOKEN_'+id]||env.FB_PAGE_TOKEN;
  const r=row('fb'+id,'Facebook · '+id,'https://www.facebook.com/'+id,'Facebook','INT',token?'':'تحتاج الصفحة تصريح قراءة');
  return ()=>token&&poll(r,'https://graph.facebook.com/v27.0/'+id+'/feed?fields=id,from,message,created_time,permalink_url&limit=10',token,d=>{
   if(!Array.isArray(d.data))throw Error();
   for(const p of d.data){
    if(p.from?.id!==id||!/^\d+_\d+$/.test(p.id)||!p.id.startsWith(id+'_'))continue;
    const name=clean(p.from.name).slice(0,80);
    if(name)r.name=name;
    const fallback=r.url+'/posts/'+p.id.split('_')[1];
    let url=fallback;
    try{
     const u=new URL(p.permalink_url);
     if(u.origin==='https://www.facebook.com'&&!u.username&&!u.password&&/^\/[A-Za-z0-9.]+\/posts\/[a-z0-9_]+\/?$/i.test(u.pathname))url=u.origin+u.pathname;
    }catch{}
    receive(r,p.message,p.created_time,url,'Facebook');
   }
  },i*1000,60000);
 });
 const names=csv(env.X_ALLOWED_USERS,/^[a-z0-9_]{1,15}$/);
 const x=row('xstream','X · Filtered Stream','https://docs.x.com/x-api/posts/filtered-stream/introduction','X','INT',env.X_BEARER_TOKEN&&names.length?'':'يحتاج تصريح البث وحسابات الأخبار المحددة');
 let failures=0;
 async function stream(){
  const c=new AbortController();controllers.add(c);
  let code=0,alarm;
  function ping(){cancel(alarm);alarm=later(()=>c.abort(),26000)}
  try{
   ping();
   const res=await request('https://api.x.com/2/tweets/search/stream?tweet.fields=created_at,author_id,referenced_tweets&expansions=author_id&user.fields=username,protected',{headers:{Authorization:'Bearer '+env.X_BEARER_TOKEN},redirect:'error',signal:c.signal});
   code=res.status;
   if(!res.ok){await res.body?.cancel();throw Error()}
   let buf='';const decode=new TextDecoder();x.at=Date.now();x.state='empty';x.reason='';
   for await(const chunk of res.body){
    if(!running)return;
    ping();x.at=Date.now();failures=0;
    buf+=decode.decode(chunk,{stream:true});if(buf.length>1e6)throw Error();
    let idx;
    while((idx=buf.indexOf('\n'))!==-1){
     const line=buf.slice(0,idx).trim();buf=buf.slice(idx+1);if(!line)continue;
     const msg=JSON.parse(line),p=msg.data;
     if(msg.errors&&!p)throw Error();
     const a=msg.includes?.users?.find(a=>a.id===p?.author_id),name=a?.username?.toLowerCase();
     if(!names.includes(name)||a.protected||!/^\d+$/.test(p.id)||p.referenced_tweets?.length)continue;
     receive(x,p.text,p.created_at,'https://x.com/'+name+'/status/'+p.id,'X','@'+name);
    }
   }
  }catch{}finally{
   controllers.delete(c);cancel(alarm);
   if(running){
    x.state='error';x.reason=code&&code!==200?'HTTP '+code:'انقطع البث';
    later(stream,[401,402,403,429].includes(code)?900000:Math.min(320000,5000*2**Math.min(6,failures++)));
   }
  }
 }
 return {
  start(){if(running)return;running=true;for(const j of [...blueJobs,...pagesJobs])j();jet();if(x.state!=='disabled')stream()},
  stop(){running=false;for(const t of timers)clearTimeout(t);timers.clear();for(const c of controllers)c.abort();socket?.close();socket=null;live=false},
  stats(){return rows.map(r=>({...r,...(byDID.has('did:plc:'+r.id.slice(2))?{stream:live&&valid.get(r)>Date.now()-180000}:{}),state:r.state==='live'&&r.latest<Date.now()-age?'old':r.state}))}
 };
}
