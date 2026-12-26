import {readFileSync,writeFileSync,renameSync} from 'node:fs';
import {join} from 'node:path';
import {brotliDecompressSync} from 'node:zlib';
import {parse,key} from './parse.mjs';
import {makeSocial} from './social.mjs';
import {stopwatch,archivedSocial} from './timing.mjs';
import {cluster} from './engine.mjs';
import {download} from './download.mjs';
const age=36*3600000, start=Date.now();
export function readDirectory(){
 const packed=Object.keys(process.env).filter(k=>/^PUBLIC_NEWS_DIRECTORY_BR_\d\d$/.test(k)).sort().map(k=>process.env[k]).join('');
 const x=packed?JSON.parse(brotliDecompressSync(Buffer.from(packed,'base64'))):{book:JSON.parse(readFileSync('book.json')),seed:JSON.parse(readFileSync('seed.json'))};
 if(!Array.isArray(x.book)||x.book.length<4910||new Set(x.book.map(i=>i.id)).size!==x.book.length)throw Error('Invalid registry');
 return x;
}
const host=u=>new URL(u).hostname.toLowerCase().replace(/^www\./,'');
export function makeMonitor(path,notify,emit){
 const {book,seed}=readDirectory(), country=JSON.parse(readFileSync('countries.json'));
 const map=new Map(book.map(s=>[s.id,s])),channels=new Map(book.filter(s=>s.kind==='tg').map(s=>[s.url.split('/').pop().toLowerCase(),s]));
 const publishers=new Map();
 for(const s of book)if(s.kind==='web'&&!publishers.has(host(s.url)))publishers.set(host(s.url),s);
 const file=join(path,'monitor.json');let old;
 try{old=JSON.parse(readFileSync(file))}catch(e){if(e.code!=='ENOENT')console.warn('Snapshot unreadable')}
 let statuses=old?.statuses||{}, entries=new Map(),seen=new Set(),dirty=false,lastFetch=0,seq=0,events=[],revision=0;
 const notified=new Map((old?.notified||[]).filter(([,v])=>v.until>Date.now()));
 function retain(e){
  for(const [k,v]of notified)if(v.until<Date.now())notified.delete(k);
  notified.set(e.id,{until:Date.now()+48*3600000,article:{...e,sources:e.sources.slice(0,8)}});
  while(notified.size>2000)notified.delete(notified.keys().next().value);
 }
 const timing=stopwatch(),archive={id:'archive',kind:'social',name:'مواد اجتماعية من إسناد',cc:'',url:'https://raw.githubusercontent.com/SoldiomAI/sanad-data/main/daily/live_state.json'};
 let latency=[],lastCheck=0,verified=0;
 const social=makeSocial({onItem:item=>{lastFetch=Date.now();revision++;store(item)}});
 const pending=new Set(),direct={id:'esnad',name:'إسناد',kind:'esnad',cc:'',url:'https://www.isnad.news/api/live_feed?scope=open'};
 // Internet readers never provide network destinations. Only the reviewed registry and the published Esnad feed are polled.
 function store(item,fromSeed=false){
  if(!item.id||!item.title||item.ts<Date.now()-age||item.ts>Date.now()+90000||!Number.isFinite(item.ts))return;
  const meta=map.get(item.sid);
  if(meta?.blocked)return;
  if(meta?.candidate)item.candidate=true;
  if(meta?.primary)item.primary=true;
  if(meta?.url?.startsWith('https://news.google.com/'))item.aggregator=true;
  if(!fromSeed)timing.signal(item,Date.now());
  if(entries.has(item.id)){
   const old=entries.get(item.id);
   if((old.candidate&&!item.candidate)||(old.via==='archive'&&item.via!=='archive'))entries.delete(item.id);
   else return;
  }
  item.found=fromSeed?(item.found||start):Date.now();
  entries.set(item.id,item);dirty=true;
  if(!fromSeed&&!item.candidate&&!item.aggregator&&item.ts>=start-30000&&item.ts>Date.now()-3600000)pending.add(item.id);
 }
 for(const it of old?.items||[])store(it,true);
 for(const it of seed)store(it,true);
 function refresh(){
  if(!dirty&&events.length)return;
  const cutoff=Date.now()-age;
  for(const s of Object.values(statuses))if(s.state==='live'&&s.latest<cutoff)s.state='old';
  const active=Array.from(entries.values()).filter(i=>i.ts>=cutoff).sort((a,b)=>b.ts-a.ts).slice(0,6500);
  entries=new Map(active.map(i=>[i.id,i]));
  events=cluster(active);
  lastCheck=Date.now();verified=active.length;
  for(const i of active)if(!i.evaluated){
    i.evaluated=lastCheck;
    if(i.found>start&&i.ts>=start-30000&&!i.candidate&&i.via!=='archive')latency.push(lastCheck-i.found)
  }
  latency=latency.slice(-500);
  seq++;dirty=false;
  if(pending.size){
   const current=new Set(pending);pending.clear();
   for(const e of events){
    const fresh=e.sources.find(i=>current.has(i.id)&&!i.candidate&&!i.aggregator);
    if(!fresh||seen.has(fresh.id)||e.candidate||e.aggregator)continue;
    seen.add(fresh.id);if(seen.size>9000)seen.delete(seen.values().next().value);
    const news={...e,...fresh,sources:e.sources};
    notify.send(news,retain).catch(()=>console.warn('Delivery failed'));
   }
  }
  emit(seq);
 }
 refresh();
 function importEsnad(text){
  const list=JSON.parse(text).alerts;if(!Array.isArray(list))return [];
  const result=[];
  for(const a of list.slice(0,120)){
   try{
    const url=new URL(a.source_url);if(url.protocol!=='https:'||url.password||url.username||url.port)continue;
    const h=host(url),t=h==='t.me';
    const source=t?channels.get(url.pathname.split('/')[1]?.toLowerCase()):publishers.get(h);
    if(!source||source.blocked)continue;
    const title=String(a.original_title||a.title_ar||a.title||'').trim();
    const ts=Date.parse(a.timestamp_utc||a.timestamp);
    if(!title||!Number.isFinite(ts))continue;
    // Reuse the same canonicalisation as RSS so an identical story cannot vote twice.
    if(t){url.pathname=url.pathname.replace(/^\/([^/]+)/,m=>m.toLowerCase())}
    url.hash='';
    const clean=title.replace(/<[^>]{0,512}>/gu,' ').replace(/[\p{Cc}\u202a-\u202e\u2066-\u2069]/gu,' ').trim().slice(0,320);
    if(clean)result.push({id:key(url),url:url.href,ts,title:clean,source:source.name,cc:source.cc,sid:source.id,via:'esnad',kind:source.kind});
   }catch{}
  }
  return result;
 }
 const byUrl=new Map(),jobs=[],nextHost=new Map();
 const arab='KW SA AE OM QA BH EG IQ LB PS SY TN MA DJ DZ SD LY YE JO MR KM SO'.split(' '),gcc=arab.slice(0,6);
 const bins=Array.from({length:6},()=>[]);
 for(const [idx,s]of book.entries()){
  if(s.blocked){statuses[s.id]={state:'restricted'};continue}
  if(s.kind==='person'&&(!s.detail?.includes('صفحة أو دليل')||/factcheck\.afp\.com|youtube\.com/.test(s.url))){
   statuses[s.id]={state:'reference'};continue;
  }
  const base=(s.fetchUrl||s.url).split('#')[0];
  if(byUrl.has(base)){byUrl.get(base).list.push(s);continue}
  const job={url:base,list:[s],domain:host(base),next:0};byUrl.set(base,job);
  let lane=s.kind==='rss'?(gcc.includes(s.cc)&&!s.name.includes('Guardian')?0:idx<194||arab.includes(s.cc)?1:2):s.kind==='tg'?3:4;
  if(s.kind==='tg'&&s.cc==='KW'&&!s.candidate)lane=0;
  if(s.primary||s.kind==='rss'&&s.cc==='KW'&&!s.candidate&&!s.name.includes('Guardian'))lane=5;
  bins[lane].push(job);
 }
 // Fast lane for Gulf feeds. Pace the rest, including lower-frequency profiles.
 const gap=[75,300,900,7200,14400,45];
 for(const [lane,arr]of bins.entries())for(const [i,j]of arr.entries()){
  j.cycle=gap[lane]*1000;
  j.next=start+Math.min(1,i/Math.max(1,arr.length))*[21000,85000,620000,1500000,2300000,5000][lane];
  if(j.list[0].kind==='person'&&gcc.includes(j.list[0].cc))j.next=start+i%90*1300;
  const prev=statuses[j.list[0].id];
  if(prev?.retry>start)j.next=prev.fail?prev.retry:Math.min(prev.retry, j.next+Math.min(30000,j.cycle/3));
  jobs.push(j);
 }
 jobs.push({url:direct.url,list:[direct],domain:host(direct.url),cycle:75000,next:start});
 jobs.push({url:archive.url,list:[archive],domain:host(archive.url),cycle:120000,next:start+1000});
 let active=0;
 async function inspect(job){
  const s=job.list[0],prev=statuses[s.id]||{},now=Date.now();
  const maxWait=job.domain==='t.me'?3800:job.domain==='theguardian.com'?4800:2600;
  nextHost.set(job.domain,now+maxWait);job.busy=true;active++;
  let response;
  try{
   response=await download(job.url,prev);
   const {text,code,etag,modified}=response;
   if([429,403,503].includes(code))nextHost.set(job.domain,now+(code===429?180000:35000));
   for(const src of job.list){
    const before=statuses[src.id]||{};
    let st={at:now,code,etag,modified};
    if(code===304&&before.at){st={...before,at:now,code};if(st.latest&&now-st.latest>age)st.state='old';}
    else if(code===200){
     if(src.kind==='esnad')timing.sample(JSON.parse(text).alerts);
     let items=src.kind==='esnad'?importEsnad(text):src.id==='archive'?archivedSocial(JSON.parse(text).alerts):parse(text,src);
     const recent=items.filter(x=>now-x.ts<age&&now+90000>=x.ts);
     st.state=recent.length?'live':items.length?'old':'empty';
     st.latest=items[0]?.ts;st.count=recent.length;
     for(const row of recent){
      store(row);
      if(row.via==='esnad'){const record=statuses[row.sid]||{};record.via=Math.max(row.ts,record.via||0);statuses[row.sid]=record}
     }
     lastFetch=Math.max(lastFetch,now);
    }else st.state=[401,403,429,451].includes(code)?'restricted':'error';
    if(before.via)st.via=before.via;
    statuses[src.id]=st;
   }
  }catch{
   for(const src of job.list)statuses[src.id]={state:'error',at:now,code:0,via:statuses[src.id]?.via}
  }finally{
   const latest=statuses[s.id],bad=['error','restricted'].includes(latest.state);
   const wait=bad?Math.min(6*3600000,Math.max(job.cycle*2,300000)*(2**Math.min(3,prev.fail||0))):job.cycle;
   job.next=Date.now()+Math.round(wait*(1+Math.random()*.08));
   latest.fail=bad?(prev.fail||0)+1:0;latest.retry=job.next;job.busy=false;active--;revision++;
  }
 }
 function tick(){
  let due,score=-1;const now=Date.now();if(active>=14)return;
  for(const j of jobs){
   if(j.busy||j.next>now||nextHost.get(j.domain)>now)continue;
   const w=(now-j.next)/j.cycle+(j.cycle<=75000?1:0);
   if(w>score){due=j;score=w}
  }
  if(due)inspect(due).catch(()=>{});
 }
 function save(){
  try{
   const snap={statuses,notified:[...notified],items:[...entries.values()].slice(0,6500)};
   writeFileSync(file+'.tmp',JSON.stringify(snap),{mode:0o600});renameSync(file+'.tmp',file);
  }catch{console.warn('Snapshot not persisted')}
 }
 const cycles=new Map(jobs.flatMap(j=>j.list.map(s=>[s.id,j.cycle/1000])));
 function extra(){
  const s=statuses.archive||{};
  return [...social.stats().map(v=>({...v,kind:'social',cc:v.cc||'',url:v.url||'https://www.isnad.news/',detail:v.reason||v.network||''})),{...archive,state:s.state||'waiting',at:s.at,latest:s.latest,detail:'من موجز إسناد المنشور. لا تُحتسب هذه المواد إشارة مستقلة.'}];
 }
 function stats(){
  const byKind={},totals={disabled:0,live:0,old:0,empty:0,reference:0,restricted:0,error:0,waiting:0};
  for(const src of book){
   const st=statuses[src.id]||{},state=st.via>Date.now()-age?'live':st.state||'waiting';
   totals[state]++;const kind=byKind[src.kind]??={size:0,live:0};kind.size++;if(state==='live')kind.live++;
  }
  const channels=extra();
  for(const v of channels){
   const k=byKind.social??={size:0,live:0};
   k.size++;if(v.state==='live')k.live++;
   totals[v.state]=(totals[v.state]||0)+1;
  }
  const observed=timing.report(),lat=latency.slice().sort((a,b)=>a-b);
  return {version:'3.0',totals,byKind,lastFetch,start,revision,seq,direct:statuses.esnad?.state,count:entries.size,groups:events.length,similar:events.filter(e=>e.level==='corroborated').length,
   timing:{probes:observed.probes,compared:observed.compared,total:observed.total,last:observed.last},
   evaluation:{lastCheck,verified,samples:lat.length,p95ms:lat.length?lat[Math.ceil(lat.length*.95)-1]:null},
   liveSocial:channels.filter(v=>v.state==='live'&&v.id!=='archive').length,primary:book.filter(s=>s.primary&&!s.blocked).length,
   scheduler:{prioritySeconds:45,regionalSeconds:75,standardRssSeconds:900,telegramSeconds:7200,workers:14}};

 }
 function event(id){
  const e=events.find(e=>e.id===id||e.sources.some(i=>i.id===id));
  if(!e){const n=notified.get(id);return n?.until>Date.now()?n.article:null}
  return {...e,...e.sources.find(i=>i.id===id),sources:e.sources.slice(0,25)};
 }
 function list(cc,q,level,offset=0,mode=''){
  let v=events;
  if(mode==='social'||mode==='primary'||mode==='direct'||mode==='candidate'||mode==='tg'){
    v=v.flatMap(e=>{
     const i=e.sources.find(i=>(!cc||cc===i.cc)&&(mode==='direct'?i.kind==='social'&&i.via!=='archive':mode==='social'?i.kind==='social':mode==='primary'?i.primary:mode==='tg'?i.kind==='tg':i.candidate));
     return i?[{...e,...i,sources:e.sources}]:[]
    });
  }
  if(cc)v=v.filter(e=>e.sources.some(i=>i.cc===cc));
  if(level)v=v.filter(e=>e.level===level);
  if(q){const query=q.toLowerCase().slice(0,100);v=v.filter(e=>e.sources.some(i=>(i.title+' '+i.source).toLowerCase().includes(query)))}
  return {total:v.length,items:v.slice(offset,offset+35).map(({sources,...r})=>({...r,n:sources.length})),stats:stats()};
 }
 function registry(cc,q,kind,state,offset=0){
  const v=[];
  for(const s of book){
   if((cc&&s.cc!==cc)||(kind&&s.kind!==kind)||q&&!(s.name+' '+s.url+' '+(s.detail||'')).toLowerCase().includes(q.toLowerCase()))continue;
   const info=statuses[s.id]||{},via=info.via>Date.now()-age;
   const status=via?'live':info.state||'waiting';if(state&&status!==state)continue;
   v.push({...s,interval:cycles.get(s.id),state:status,code:info.code,at:info.at,latest:via?Math.max(info.latest||0,info.via):info.latest,via});
  }
  for(const i of extra()){
   if((!kind||kind==='social')&&(!cc||i.cc===cc)&&(!state||state===i.state)&&(!q||(i.name+' '+i.url).toLowerCase().includes(q.toLowerCase())))v.push(i)
  }
  return {total:v.length,items:v.slice(offset,offset+35),stats:stats()};
 }
 const timers=[];
 function run(){
  social.start();tick();timers.push(setInterval(()=>notify.flush().catch(()=>{}),500),setInterval(tick,180),setInterval(refresh,2000),setInterval(save,60000),setInterval(()=>{dirty=true},300000))
 }
 return {urls:new Set(book.map(r=>r.url.replace(/\/+$/,''))),run,save,retain,stats,timing:timing.report,event,list,registry,country,importEsnad,refresh,stop(){social.stop();timers.forEach(clearInterval);save()}};
}
