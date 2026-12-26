import {createClock,couriers} from './clock.mjs';
import {createHash} from 'node:crypto';
import {declaredFeed} from './review.mjs';
import {readFileSync,writeFileSync,renameSync} from 'node:fs';
import {join} from 'node:path';
import {brotliDecompressSync} from 'node:zlib';
import {eventDistance} from './geo.mjs';
import {parse,key,kwCapChange} from './parse.mjs';
import {makeSocial} from './social.mjs';
import {stopwatch,archivedSocial} from './timing.mjs';
import {cluster} from './engine.mjs';
import {download} from './download.mjs';
const maxAgeHours=36, capacity=6500, age=maxAgeHours*3600000, start=Date.now();
export function readDirectory(){
 const packed=Object.keys(process.env).filter(k=>/^PUBLIC_NEWS_DIRECTORY_BR_\d\d$/.test(k)).sort().map(k=>process.env[k]).join('');
 const x=packed?JSON.parse(brotliDecompressSync(Buffer.from(packed,'base64'))):{book:JSON.parse(readFileSync('book.json')),seed:JSON.parse(readFileSync('seed.json'))};
 if(!Array.isArray(x.book)||x.book.length<4910||new Set(x.book.map(i=>i.id)).size!==x.book.length)throw Error('Invalid registry');
 const ext=brotliDecompressSync(readFileSync('directory.br'),{maxOutputLength:32000000});
 const meta=JSON.parse(readFileSync('directory.json'));
 if(createHash('sha256').update(ext).digest('hex')!==meta.sha256)throw Error('Bad directory');
 const added=JSON.parse(ext);
 if(added.length!==meta.rows)throw Error('Directory row count');
 x.book.push(...added,
  {id:'v5ajnews',kind:'rss',name:'الجزيرة نت · فهرس الأخبار',cc:'QA',sitemap:true,url:'https://www.aljazeera.net/news-sitemap.xml',proof:'https://www.aljazeera.net/robots.txt'},
  {id:'v5arnews',kind:'rss',name:'العربية · فهرس الأخبار',cc:'SA',sitemap:true,url:'https://www.alarabiya.net/ar-news-sitemap.xml',proof:'https://www.alarabiya.net/robots.txt'});
 
 if(new Set(x.book.map(v=>v.id)).size!==x.book.length)throw Error('Conflicting IDs');
 for(const v of x.book)if(couriers.has(v.id))v.benchmark=true;
 return x;
}
const host=u=>new URL(u).hostname.toLowerCase().replace(/^www\./,'');
export function makeMonitor(path,notify,emit,{connectSocial=makeSocial}={}){
 const {book,seed}=readDirectory(), country=JSON.parse(readFileSync('countries.json'));
 const ledger=createClock(path),names=new Intl.DisplayNames(['ar'],{type:'region'});
 for(const r of book)if(/^[A-Z]{2}$/.test(r.cc)&&!country[r.cc])country[r.cc]=names.of(r.cc);
 const map=new Map(book.map(s=>[s.id,s])),channels=new Map(book.filter(s=>s.kind==='tg').map(s=>[s.url.split('/').pop().toLowerCase(),s]));
 const publishers=new Map();
 for(const s of book)if(s.kind==='web'&&!s.candidate&&!publishers.has(host(s.url)))publishers.set(host(s.url),s);
 const file=join(path,'monitor.json');let old;
 try{old=JSON.parse(readFileSync(file))}catch(e){if(e.code!=='ENOENT')console.warn('Snapshot unreadable')}
 let statuses=old?.statuses||{}, entries=new Map(),seen=new Set(),dirty=false,lastFetch=0,seq=0,events=[],revision=0;
 const canceled=new Map((old?.canceled||[]).filter(([,ts])=>ts>Date.now()-age));
 const notified=new Map((old?.notified||[]).filter(([,v])=>v.until>Date.now()));
 const opened=new Map();
 function remember(e){
  // Expiring reader deep links do not compete with the Web Push cache.
  opened.set(e.id,{until:Date.now()+48*3600000,article:{...e,sources:e.sources.slice(0,8)}});
  while(opened.size>512)opened.delete(opened.keys().next().value);
 }
 function retain(e){
  for(const [k,v]of notified)if(v.until<Date.now())notified.delete(k);
  notified.set(e.id,{until:Date.now()+48*3600000,article:{...e,sources:e.sources.slice(0,8)}});
  while(notified.size>2000)notified.delete(notified.keys().next().value);
 }
 const timing=stopwatch(),archive={id:'archive',kind:'social',name:'مواد اجتماعية من إسناد',cc:'',url:'https://raw.githubusercontent.com/SoldiomAI/sanad-data/main/daily/live_state.json'};
 let latency=[],lastCheck=0;
 // entries is a mutable input buffer. Public readings refer to one completed refresh.
 let windowStats={count:0,groups:0,similar:0};
 const social=connectSocial({onItem:item=>{lastFetch=Date.now();revision++;store(item,false,item.ts<start)}});
 const pending=new Set(),direct={id:'esnad',name:'إسناد',kind:'esnad',cc:'',url:'https://www.isnad.news/api/live_feed?scope=open'};
 // Internet readers never provide network destinations. Only the reviewed registry and the published Esnad feed are polled.
 function store(item,fromSeed=false,baseline=false){
  if(!item.id||!item.title||item.ts<Date.now()-age||item.ts>Date.now()+90000||!Number.isFinite(item.ts))return;
  const meta=map.get(item.sid);
  if(meta?.blocked||canceled.has(item.id))return;
  if(fromSeed&&item.sid==='r011c27e241'&&!old?.geoVersion)return;
  if(meta?.zoneOnly)item.zoneOnly=true;
  if(meta?.candidate)item.candidate=true;
  if(meta?.primary)item.primary=true;
  if(meta?.url?.startsWith('https://news.google.com/'))item.aggregator=true;
  if(!fromSeed){
   const at=Date.now();
   ledger.log(item,at,baseline);
   item.received=at;timing.signal(item,at);
  }
  if(entries.has(item.id)){
   const old=entries.get(item.id);
   if((old.sid==='r98c1877301'&&item.sid==='v5ajnews')||(old.candidate&&!item.candidate)||(old.via==='archive'&&item.via!=='archive'))entries.delete(item.id);
   else {
    // Never promote or borrow another publisher's location across a cluster.
    if(!fromSeed && item.sid==='kwcap'&&old.sid!=='kwcap'){
     if(seen.has(item.id)){item.zoneOnly=true;seen.delete(item.id)}
     entries.set(item.id,{...item,found:old.found});dirty=true;
     if(item.ts>=start-30000&&item.ts>Date.now()-3600000&&!seen.has(item.id))pending.add(item.id);
    }else if(!fromSeed&&old.sid===item.sid&&old.title===item.title){
     for(const k of ['titleAr','summary','geo'])if(!old[k]&&item[k]){old[k]=item[k];dirty=true}
    }
    return;
   }
  }
  item.found=fromSeed?(item.found||start):item.received;
  if(!fromSeed){const recorded=ledger.rows(item.id,0).find(x=>x.sid===item.sid&&x.route===(item.via==='archive'?'archive':item.via==='esnad'?'mirror':'direct'));if(recorded)item.found=item.received=recorded.received}
  entries.set(item.id,item);dirty=true;
  if(!fromSeed&&!(baseline&&meta?.sitemap)&&!item.candidate&&!item.aggregator&&item.ts>=start-30000&&item.ts>Date.now()-3600000)pending.add(item.id);
 }
 for(const it of old?.items||[])store(it,true);
 for(const it of seed)store(it,true);
 function selectWindow(cutoff){
  const all=Array.from(entries.values()).filter(i=>i.ts>=cutoff&&!canceled.has(i.id)).sort((a,b)=>b.ts-a.ts);
  // Reserve space for less frequent official bulletins under high headline volume.
  const reserve=new Set(all.filter(i=>i.geo&&(!i.geo.expires||i.geo.expires>Date.now())).slice(0,300));
  return all.filter(i=>!reserve.has(i)).slice(0,capacity-reserve.size).concat([...reserve]).sort((a,b)=>b.ts-a.ts);
 }
 function refresh(){
  if(!dirty&&events.length)return;
  const cutoff=Date.now()-age;
  for(const s of Object.values(statuses))if(s.state==='live'&&s.latest<cutoff)s.state='old';
  for(const [id,ts] of canceled)if(ts<cutoff)canceled.delete(id);
  const active=selectWindow(cutoff);
  entries=new Map(active.map(i=>[i.id,i]));
  events=cluster(active);
  lastCheck=Date.now();
  windowStats={count:active.length,groups:events.length,similar:events.filter(e=>e.level==='corroborated').length,
    materialWindow:{capacity,maxAgeHours,asOf:lastCheck,seq:seq+1}};
  for(const i of active)if(!i.evaluated){
    i.evaluated=lastCheck;
    if(i.found>start&&i.ts>=start-30000&&!i.candidate&&i.via!=='archive')latency.push(lastCheck-i.found)
  }
  latency=latency.slice(-500);
  seq++;dirty=false;
  if(pending.size){
   const current=new Set(pending);pending.clear();
   for(const e of events){
    let sentGeneral=false;
    for(const fresh of e.sources){
     if(!current.has(fresh.id)||fresh.candidate||fresh.aggregator||fresh.via==='archive'||seen.has(fresh.id))continue;
     if(sentGeneral&&!fresh.geo)continue;
     seen.add(fresh.id);if(seen.size>9000)seen.delete(seen.values().next().value);
     const news=asArticle(e,fresh);
     // Preserve one general alert per cluster. Evaluate each new location separately.
     if(sentGeneral)news.sources=e.sources.map(i=>i===fresh?{...i,zoneOnly:true}:i);
     if(!fresh.zoneOnly)sentGeneral=true;
     notify.send(news,retain).catch(()=>console.warn('Delivery failed'));
    }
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
    const titleAr=String(a.title_ar||'').replace(/<[^>]*>/g,' ').trim().slice(0,460);
    if(clean)result.push({id:key(url),url:url.href,ts,title:clean,...(titleAr&&titleAr!==clean?{titleAr}:{}),source:source.name,cc:source.cc,sid:source.id,via:'esnad',kind:source.kind});
   }catch{}
  }
  return result;
 }
 const byUrl=new Map(),jobs=[],nextHost=new Map();
 const arab='KW SA AE OM QA BH EG IQ LB PS SY TN MA DJ DZ SD LY YE JO MR KM SO'.split(' '),gcc=arab.slice(0,6);
 const bins=Array.from({length:9},()=>[]);
 for(const [idx,s]of book.entries()){
  if(s.kind==='x'){statuses[s.id]={state:'disabled'};continue}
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
  if(s.role&&s.candidate)lane=s.kind==='rss'?6:s.kind==='tg'?8:7;
  if(s.desk)lane=s.kind==='tg'?1:s.kind==='rss'?0:1;
  if(s.benchmark)lane=5;
  bins[lane].push(job);
 }
 // Fast lane for Gulf feeds. Pace the rest, including lower-frequency profiles.
 const gap=[75,300,900,12600,14400,45,1200,21600,14400];
 for(const [lane,arr]of bins.entries())for(const [i,j]of arr.entries()){
  j.cycle=(j.domain==='theguardian.com'?Math.max(gap[lane],1800):gap[lane])*1000;
  j.next=start+Math.min(1,i/Math.max(1,arr.length))*[21000,85000,620000,4500000,2300000,5000,450000,13300000,6200000][lane];
  if(j.list[0].kind==='person'&&gcc.includes(j.list[0].cc))j.next=start+i%90*1300;
  const prev=statuses[j.list[0].id];
  if(prev?.retry>start&&(!j.list[0].benchmark||prev.fail))j.next=prev.fail?prev.retry:Math.min(prev.retry, j.next+Math.min(30000,j.cycle/3));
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
   response=await download(job.url,prev.geoVersion?prev:{});
   let {text,code,etag,modified}=response;
   let discovered;
   // A homepage can point to a more useful feed on the same HTTPS host.
   if(code===200&&s.kind==='web'&&s.role&&s.candidate){
    const alt=declaredFeed(text,job.url);
    if(alt&&alt!==job.url){
     try{const feed=await download(alt,{});if(feed.code===200&&parse(feed.text,{...s,url:alt,kind:'rss'}).length){
      discovered=alt;text=feed.text;etag=modified=undefined;
     }}catch{}
    }
   }
   if([429,403,503].includes(code))nextHost.set(job.domain,now+(code===429?180000:35000));
   for(const src of job.list){
    const before=statuses[src.id]||{};
    let st={at:now,code,etag,modified,geoVersion:1,discovered};
    if(code===304&&before.at){st={...before,at:now,code};if(st.latest&&now-st.latest>age)st.state='old';}
    else if(code===200){
     if(src.id==='kwcap'){
      const change=kwCapChange(text,now);
      if(change){
       const revoked=new Set(change.replaces);
       if(change.type==='Cancel')revoked.add(change.id);
       for(const id of revoked){
        canceled.set(id,now);entries.delete(id);notified.delete(id);pending.delete(id);dirty=true;
        notify.cancel?.(id);
       }
      }
     }
     if(src.kind==='esnad')timing.sample(JSON.parse(text).alerts);
     let items=src.kind==='esnad'?importEsnad(text):src.id==='archive'?archivedSocial(JSON.parse(text).alerts):parse(text,discovered?{...src,kind:'rss',url:discovered}:src);
     const recent=items.filter(x=>now-x.ts<age&&now+90000>=x.ts);
     st.state=recent.length?'live':items.length?'old':'empty';
     st.latest=items[0]?.ts;st.count=recent.length;
     for(const row of recent){
      store(row,false,!before.at||now-before.at>Math.min(job.cycle*2+30000,3600000)||!['live','old','empty'].includes(before.state));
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
   const snap={statuses,geoVersion:1,canceled:[...canceled],notified:[...notified],items:selectWindow(Date.now()-age)};
   writeFileSync(file+'.tmp',JSON.stringify(snap),{mode:0o600});renameSync(file+'.tmp',file);
  }catch{console.warn('Snapshot not persisted')}
 }
 const cycles=new Map(jobs.flatMap(j=>j.list.map(s=>[s.id,j.cycle/1000])));
 function extra(){
  const s=statuses.archive||{};
  return [...social.stats().map(v=>({...v,kind:'social',cc:v.cc||'',url:v.url||'https://www.isnad.news/',detail:v.reason||v.network||''})),{...archive,state:s.state||'waiting',at:s.at,latest:s.latest,detail:'من موجز إسناد المنشور. لا تُحتسب هذه المواد إشارة مستقلة.'}];
 }
 let cachedStats,statsAt=0;
 function stats(){
  if(cachedStats&&Date.now()-statsAt<3000&&cachedStats.seq===seq)return cachedStats;
  statsAt=Date.now();
  const expansion={listed:0,checked:0,withRecentDirect:0,waiting:0,xListed:0},direct={recent:0,nonCandidate:0};
  const byKind={},totals={disabled:0,live:0,old:0,empty:0,reference:0,restricted:0,error:0,waiting:0};
  for(const src of book){
   const st=statuses[src.id]||{},state=st.via>Date.now()-age?'live':st.state||'waiting';
   const active=st.state==='live'&&st.latest>=Date.now()-age;
   if(active){direct.recent++;if(!src.candidate&&!src.url.startsWith('https://news.google.com'))direct.nonCandidate++}
   if(src.role||src.sitemap){
    expansion.listed++;
    if(src.kind==='x')expansion.xListed++;
    else if(st.at)expansion.checked++;else expansion.waiting++;
    if(active)expansion.withRecentDirect++;
   }
   totals[state]++;const kind=byKind[src.kind]??={size:0,live:0};kind.size++;if(state==='live')kind.live++;
  }
  const channels=extra();
  for(const v of channels){
   const k=byKind.social??={size:0,live:0};
   k.size++;if(v.state==='live')k.live++;
   totals[v.state]=(totals[v.state]||0)+1;
  }
  const observed=timing.report(),lat=latency.slice().sort((a,b)=>a-b);
  return cachedStats={version:'5.0',expansion,directReads:direct,totals,byKind,lastFetch,start,revision,seq,direct:statuses.esnad?.state,...windowStats,
   timing:{probes:observed.probes,compared:observed.compared,total:observed.total,last:observed.last},
   evaluation:{lastCheck,verified:windowStats.count,samples:lat.length,p95ms:lat.length?lat[Math.ceil(lat.length*.95)-1]:null},
   liveSocial:channels.filter(v=>v.state==='live'&&v.id!=='archive').length,primary:book.filter(s=>s.primary&&!s.blocked).length,
   scheduler:{prioritySeconds:45,regionalSeconds:75,standardRssSeconds:900,benchmarkSeconds:45,telegramSeconds:12600,workers:14}};

 }
 function asArticle(e,i=e){
  return {...i,level:e.level,reason:e.reason,sources:e.sources};
 }
 function geo(){
  const items=[];
  for(const e of events)for(const i of e.sources){
   if(i.candidate||i.aggregator||i.via==='archive'||!i.geo||canceled.has(i.id)||!Number.isFinite(eventDistance(i.geo,{lat:0,lon:0,miles:100})))continue;
   const {sources,summary,...r}=asArticle(e,i);
   items.push({...r,n:sources.length});
  }
  return {items,stats:stats()};
 }
 function allowPage(e){
  const source=map.get(e.sid);
  if(!source||source.blocked||source.candidate||source.primary||e.aggregator||e.via==='archive'||source.kind!=='rss')return false;
  try{
   const url=new URL(e.url);
   return url.protocol==='https:'&&!url.username&&!url.password&&!url.port&&host(url)===host(source.url);
  }catch{return false}
 }
 function event(id){
  if(canceled.has(id))return null;
  const e=events.find(e=>e.id===id||e.sources.some(i=>i.id===id));
  if(!e){const n=notified.get(id),o=opened.get(id);return n?.until>Date.now()?n.article:o?.until>Date.now()?o.article:null}
  const selected=e.sources.find(i=>i.id===id);
  const sources=selected?[selected,...e.sources.filter(i=>i.id!==id)]:e.sources;
  return {...asArticle(e,selected),coverageCount:sources.length,sources:sources.slice(0,25)};
 }
 function list(cc,q,level,offset=0,mode=''){
  const query=(q||'').trim().toLowerCase().slice(0,100);
  // A publisher, search phrase and mode must match one report together.
  // The group's review level and coverage count still concern the entire story.
  function match(i){
   if(cc&&cc!==i.cc)return false;
   if(query&&!(i.title+' '+i.source).toLowerCase().includes(query))return false;
   switch(mode){
    case 'direct':return i.kind==='social'&&i.via!=='archive';
    case 'social':return i.kind==='social';
    case 'primary':return !!i.primary;
    case 'tg':return i.kind==='tg';
    case 'candidate':return !!i.candidate;
    default:return true;
   }
  }
  let v=level?events.filter(e=>e.level===level):events;
  if(cc||query||mode){
   const matched=[];
   for(const e of v){
    const i=e.sources.find(match);
    if(i)matched.push(i.id===e.id?e:asArticle(e,i));
   }
   v=matched.sort((a,b)=>b.ts-a.ts);
  }
  return {total:v.length,items:v.slice(offset,offset+35).map(({sources,summary,...r})=>({...r,n:sources.length})),stats:stats()};
 }
 function registry(cc,q,kind,state,offset=0,role=''){
  const v=[];
  for(const s of book){
   if(role==='press'?!['reporter','journalist'].includes(s.role)&&s.kind!=='person':role==='agency'?!['news-agency','agency','agency-feed'].includes(s.role):role==='public'?!['government-organization','government-ministry','government-agency','embassy','ministry','central-bank','legislature','issuer','meteorology','official-cap','un-country-team'].includes(s.role):role&&s.role!==role)continue;
   if((cc&&s.cc!==cc)||(kind&&s.kind!==kind)||q&&!(s.name+' '+s.url+' '+(s.detail||'')).toLowerCase().includes(q.toLowerCase()))continue;
   const info=statuses[s.id]||{},via=info.via>Date.now()-age;
   const status=via?'live':info.state||'waiting';if(state&&status!==state)continue;
   v.push({...s,feed:info.discovered,interval:cycles.get(s.id),state:status,code:info.code,at:info.at,latest:via?Math.max(info.latest||0,info.via):info.latest,via});
  }
  for(const i of extra()){
   if(!role&&(!kind||kind==='social')&&(!cc||i.cc===cc)&&(!state||state===i.state)&&(!q||(i.name+' '+i.url).toLowerCase().includes(q.toLowerCase())))v.push(i)
  }
  return {total:v.length,items:v.slice(offset,offset+35),stats:stats()};
 }
 const timers=[];
 function run(){
  social.start();tick();timers.push(setInterval(()=>notify.flush().catch(()=>{}),500),setInterval(tick,180),setInterval(refresh,2000),setInterval(save,60000),setInterval(()=>{dirty=true},300000))
 }
 return {ledger,bench:()=>({...ledger.report(),polls:book.filter(s=>s.benchmark).map(s=>({id:s.id,url:s.url,channel:couriers.get(s.id),at:statuses[s.id]?.at,state:statuses[s.id]?.state||'waiting',latest:statuses[s.id]?.latest,quarantine:s.id==='r98c1877301'}))}),geo,allowPage,remember,urls:new Set(book.map(r=>r.url.replace(/\/+$/,''))),run,save,retain,stats,timing:timing.report,event,list,registry,country,importEsnad,refresh,stop(){social.stop();timers.forEach(clearInterval);save();ledger.close()}};
}
