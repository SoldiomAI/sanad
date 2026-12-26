'use strict';
// Public desk. No caller-defined target, credential forwarding, recursive link
// fetching, article-body storage or model invocation.
const M=require('../esnad-ui/model');
const {fields,decode}=require('./_esnad-wire');
const reviews=require('./_esnad-reviewed.json');
const {citations}=require('./_esnad-attribution');
const {gulf}=require('./_esnad-gulf');
const {iraq}=require('./_esnad-iraq');
const DAY=86400000;
const civil=t=>new Date(t+3*3600000).toISOString().slice(0,10);
const text=s=>M.clean(decode(s||'').replace(/<[^<>]*>/g,' '),2200);
function rss(id,name,url,role='issuer',extra=[]){
 return {id,name,url,role,extra,parse(body){
   const rows=[];
   for(const row of fields(body)){
     const date=(row.pubdate||row['dc:date']||'').trim();
     if(!/(?:GMT|UTC|Z|[+-]\d\d:?\d\d)$/i.test(date)||!Number.isFinite(Date.parse(date)))continue;
     const head=text(row.title),link=(row.link||'').trim().replace(/^http:\/\//,'https://');
     rows.push({head,link,at:new Date(Date.parse(date)).toISOString(),mentions:citations(head,text(row.description),id)});
   }
   return rows;
 }};
}
function channel(id,name,account,role,proof){
 return {id,name,url:'https://t.me/s/'+account,role,proof,parse(body){
   const rows=[];
   for(const segment of body.split(/\sdata-post="/i).slice(1,61)){
     const hit=segment.match(/^(\w{3,40})\/(\d{1,18})"/), stamp=segment.match(/<time\b[^<>]*\bdatetime="([^"]+)"/i);
     if(!hit||hit[1].toLowerCase()!==account.toLowerCase()||!stamp||!M.time(stamp[1]))continue;
     const raw=segment.match(/<div\b[^<>]*\btgme_widget_message_text\b[^<>]*>([\s\S]{1,32000}?)<\/div>/i)?.[1];
     const link='https://t.me/'+account.toLowerCase()+'/'+hit[2];
     const photo=/\btgme_widget_message_photo_wrap\b/.test(segment);
     const verified=photo&&Object.hasOwn(reviews,link)&&reviews[link].at===new Date(stamp[1]).toISOString()?reviews[link]:null;
     const plain=text((raw||'').replace(/<br\s*\/?>/gi,' '))
       .replace(/https?:\/\/\S+/gi,' ').replace(/(?:telegram|facebook|youtube|instagram|twitter|tiktok|➖)(?=\s|$)/gi,' ')
       .replace(/\s+/g,' ').trim();
     const useful=/\p{L}{2}/u.test(plain)&&plain.length>3;
     if(!useful&&!verified&&!(photo&&role==='issuer'))continue;
     const head=verified?.head||(useful?Array.from(plain).slice(0,170).join('')+(Array.from(plain).length>170?'…':''):'منشور مصوّر بلا نص · يُراجع من رابط الجهة');
     rows.push({head,link,at:stamp[1],image:verified?'reviewed':!useful?'pending':undefined,
        forwarded:/\btgme_widget_message_forwarded_from\b/.test(segment)});
   }
   return rows;
 }};
}
const pool=[
 ...iraq.map(s=>s.id==='inalist'?{...s,name:s.name+' · آخر الأخبار'}:s.id==='imnpol'?{...s,name:s.name+' · سياسة'}:s),...gulf,
 ...[['local','محليات'],['economy','اقتصاد'],['sports','رياضة']].map(([k,name])=>({
   ...iraq.find(v=>v.id==='imn'),id:'imn'+k,name:'شبكة الإعلام العراقي · '+name,url:'https://news.imn.iq/'+k+'/rss.xml'
 })),
 rss('embassy','سفارة العراق في طهران','https://mofa.gov.iq/tehran/?feed=rss2'),
 rss('mofaiq','وزارة الخارجية العراقية','https://mofa.gov.iq/ar/feed/'),
 rss('mofaom','وزارة الخارجية العُمانية','https://www.fm.gov.om/ar/feed/'),
 rss('irna','وكالة الأنباء الإيرانية · إرنا','https://ar.irna.ir/rss','agency'),
 rss('un','الأمم المتحدة · بيانات صحفية','https://press.un.org/en/rss.xml'),
 rss('unnews','أخبار الأمم المتحدة','https://news.un.org/feed/subscribe/ar/news/all/rss.xml','media'),
 rss('iaea','الوكالة الدولية للطاقة الذرية','https://www.iaea.org/feeds/topnews'),
 rss('nasa','ناسا · العلوم والفضاء','https://www.nasa.gov/news-release/feed/','issuer',['science.nasa.gov']),
 rss('ecb','البنك المركزي الأوروبي','https://www.ecb.europa.eu/rss/press.html'),
 rss('fed','الاحتياطي الفيدرالي الأميركي','https://www.federalreserve.gov/feeds/press_all.xml'),
 channel('amri','المكتب الإعلامي لهادي العامري · تليغرام','HadiALamriMediaOffice','issuer','https://t.me/HadiALamriMediaOffice'),
 channel('iraqipmo','المكتب الإعلامي لرئيس الوزراء العراقي · تليغرام','IraqiPmo','issuer','https://pmo.iq/'),
 channel('iqmofa','الخارجية العراقية · تليغرام','iqmofa','issuer','https://mofa.gov.iq/'),
 channel('inainaiq','واع · تليغرام','inainaiq','agency','https://ina.iq/'),
 channel('breaking','الميادين · عاجل','almayadeen','media','https://www.almayadeen.net/'),
 channel('mayadeen','الميادين · تليغرام','mayadeenchannel','media','https://www.almayadeen.net/'),
 channel('qnatg','قنا · تليغرام','QatarNewsAgency','agency','https://qna.org.qa/'),
 channel('imntg','شبكة الإعلام العراقي · تليغرام','IraqiMediaNetwork','media','https://imn.iq/ar'),
 channel('nina','وكالة نينا · تليغرام','newsnina','agency','https://www.ninanews.com/'),
];
function hosts(s){
 const host=new URL(s.url).hostname.replace(/^www\./,'');
 return [host,'www.'+host,...(s.extra||[])];
}
async function download(s,impl){
 const signal=AbortSignal.timeout(5200);
 let url=s.url;
 for(let i=0;i<3;i++){
   const res=await impl(url,{signal,redirect:'manual',headers:{Accept:'application/rss+xml, application/xml, text/html, */*;q=0.5'}});
   if([301,302,303,307,308].includes(res.status)){
     await res.body?.cancel();
     const next=new URL(res.headers.get('location')||'',url);
     if(next.protocol!=='https:'||next.username||next.password||next.port||!hosts(s).includes(next.hostname)||next.hostname==='t.me')break;
     url=next.href;continue;
   }
   const cap=3*1024*1024;
   if(res.status!==200||!res.body||Number(res.headers.get('content-length'))>cap){
     await res.body?.cancel();throw Error(res.status===403?'restricted':'unavailable');
   }
   const a=[];let size=0;
   for await(const chunk of res.body){if((size+=chunk.byteLength)>cap)throw Error('oversize');a.push(chunk);}
   return Buffer.concat(a,size).toString('utf8');
 }
 throw Error('redirect');
}
function read(s,body,now){
 const rows=new Map();
 let latest=null,day='';
 for(const r of s.parse(body,now).slice(0,300)){
   const head=M.cleanHeadline(r.head),url=M.link(r.link);
   if(!head||!url.startsWith('https://')||!hosts(s).includes(new URL(url).hostname))continue;
   const at=M.time(r.at);
   if(at){
     if(at>now)continue;
     latest=Math.max(latest||0,at);
     if(now-at>3*DAY)continue;
   }else{
     if(r.at||!/^20\d\d-\d\d-\d\d$/.test(r.day)||!Number.isFinite(Date.parse(r.day))||
        new Date(r.day).toISOString().slice(0,10)!==r.day||r.day>civil(now))continue;
     if(r.day>day)day=r.day;
     if(r.day<civil(now-2*DAY))continue;
   }
   if(!rows.has(url))rows.set(url,{head,link:url,at:at?new Date(at).toISOString():undefined,
     day:at?undefined:r.day,src:s.name,image:r.image,forwarded:r.forwarded===true,
     mentions:r.mentions||citations(head,'',s.id==='qamfa'?'mofaqa':s.id)});
 }
 return {rows:[...rows.values()],updated:latest,day};
}
async function collect(sources,impl=fetch,initial=null){
 const collected=await Promise.all(sources.map(async s=>{
   try{
     const raw=await download(s,impl);
     const now=initial??Date.now();
     return {s,...read(s,raw,now)};
   }catch(err){return {s,rows:[],updated:null,day:'',failed:err.name==='TimeoutError'?'timeout':err.message==='restricted'?'restricted':'unavailable'};}
 }));
 const checked=initial??Date.now(),inputs=[],health=[],meta=new Map();
 for(const {s,rows,updated,day,failed} of collected){
   const status=failed||(rows.length?'active':updated||day?'quiet':'empty');
   health.push({name:s.name,deskId:s.id,role:s.role,kind:'desk',url:s.url,proof:s.proof,
      updated,day,accepted:rows.length,ok:!!(rows.length||updated||day),status});
   inputs.push({kind:'news',name:s.name,payload:{updated:new Date(checked).toISOString(),cats:{releases:rows}}});
   for(const row of rows){
     if(!meta.has(row.link))meta.set(row.link,{row,s,names:[]});
     meta.get(row.link).names.push(s.name);
   }
 }
 const {items}=M.build(inputs,checked);
 for(const r of items){
   for(const e of r.evidence){
     const {row,s,names}=meta.get(e.url);
     e.role=row.forwarded?'media':s.role;e.deskId=s.id;e.deskSources=names;
     e.source=s.name;e.mode=e.at?'published':'day';
     if(row.day)e.day=row.day;
     if(row.mentions.length)e.mentions=row.mentions;
     if(row.forwarded)e.forwarded=true;
     if(row.image)e.image=row.image;
   }
   if(!r.at)r.day=r.evidence.map(e=>e.day).filter(Boolean).sort().at(-1);
 }
 return {version:1,checked,items,health};
}
function route(issuers){
 const sources=pool.filter(s=>(s.role==='issuer')===issuers);
 let pending,cached;
 return async(req,res)=>{
   res.setHeader('Content-Type','application/json; charset=utf-8');
   res.setHeader('X-Content-Type-Options','nosniff');res.setHeader('Cache-Control','no-store');
   if(req.method!=='GET'||req.url.includes('?')){
     res.statusCode=req.method!=='GET'?405:400;res.setHeader('Allow','GET');return res.end('{"error":"invalid_request"}');
   }
   try{
     if(!cached||Date.now()-cached.checked>=45000){
       if(!pending)pending=collect(sources).finally(()=>{pending=null;});
       cached=await pending;
     }
     res.statusCode=200;
     res.setHeader('Vercel-CDN-Cache-Control','public, max-age=45, stale-while-revalidate=10');
     res.end(JSON.stringify(cached));
   }catch{res.statusCode=503;res.end('{"error":"unavailable"}');}
 };
}
module.exports={route,read,collect,pool,channel,rss};
