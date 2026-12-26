// A source-backed digest. Translation never changes the evidence used by the matcher.
import {download} from './download.mjs';
const tidy=s=>String(s||'').replace(/<[^>]{1,1000}>/g,' ').replace(/&(?:amp|apos|quot|nbsp|#39|#x27);/gi,x=>({'&amp;':'&','&quot;':'"','&nbsp;':' '}[x]||"'")).replace(/[\p{Cc}\u202a-\u202e\u2066-\u2069]/gu,' ').replace(/\s+/g,' ').trim();
const compact=s=>tidy(s).toLowerCase().replace(/[^\p{L}\p{N}]+/gu,'');
export function isArabic(s){
 const t=tidy(s).replace(/https?:\/\/\S+/g,'');
 const ar=t.match(/\p{Script=Arabic}/gu)?.length||0;
 return ar>0 && ar>=(t.match(/\p{L}/gu)?.length||1)*.55 && !/[پچگژٹڈڑںےکھی]/u.test(t);
}
const imprint=s=>new Set(tidy(s).toLowerCase().match(/[\p{L}\p{N}]{2,}/gu));
function overlap(a,b){
 const x=imprint(a),y=imprint(b);
 return [...x].filter(v=>y.has(v)).length/Math.max(1,Math.min(x.size,y.size));
}
export function extractArticle(html,url){
 const page=String(html).slice(0,1_500_000),blocks=page.matchAll(/<script\b[^>]{0,800}type\s*=\s*["']application\/ld\+json["'][^>]{0,800}>([\s\S]*?)<\/script\s*>/gi);
 let desc='';
 for(const b of blocks){
  try{
   const obj=JSON.parse(b[1]);
   for(const it of (Array.isArray(obj)?obj:obj?.['@graph']||[obj]).slice(0,80)){
    if(!/^(?:[A-Za-z]*Article|BlogPosting|ReportageNewsArticle|LiveBlogPosting)$/i.test(it?.['@type']))continue;
    const target=it.url||it.mainEntityOfPage?.['@id'];
    if(typeof target==='string'){
     const clean=v=>{const u=new URL(v,url);u.hash='';u.pathname=u.pathname.replace(/\/+$/,'');for(const k of [...u.searchParams.keys()])if(/^(utm_|fbclid|gclid)/i.test(k))u.searchParams.delete(k);u.searchParams.sort();return u.href};
     if(clean(target)!==clean(url))continue;
    }
    if(typeof it.articleBody==='string'&&it.articleBody.length>80)return {text:tidy(it.articleBody.slice(0,18000)),basis:'article'};
    if(typeof it.description==='string')desc=tidy(it.description);
   }
  }catch{}
 }
 for(const [,tag] of page.slice(0,160000).matchAll(/<meta\b([^<>]{1,4096})>/gi)){
  if(!/\b(?:name|property)\s*=\s*["'](?:og:)?description["']/i.test(tag))continue;
  const m=tag.match(/\bcontent\s*=\s*(?:"([^"]+)"|'([^']+)')/i);
  const v=tidy(m?.[1]||m?.[2]);if(v.length>desc.length)desc=v;
 }
 return {text:desc.slice(0,1300),basis:'description'};
}
// Select short, non-duplicated source sentences in narrative order. Limit reproduction.
export function selectFacts(input,title){
 const text=tidy(input).replace(/https?:\/\/\S+/g,' ').slice(0,16000);
 const arr=[...new Intl.Segmenter('en',{granularity:'sentence'}).segment(text)].slice(0,90);
 const options=[];
 for(const [idx,{segment}] of arr.entries()){
  const t=segment.trim();
  if(t.length<20||t.length>380||/^(?:copyright|subscribe|read more|all rights|click here|sign up|اقرأ أيضًا|شاهد أيضا|تابعنا)/i.test(t)||/\.{3}$|…$/.test(t))continue;
  if(compact(t)===compact(title)||(overlap(t,title)>.87&&t.length<title.length*1.45))continue;
  options.push({idx,t,score:(idx<3?1.4:0)+overlap(title,t)+(/\p{N}/u.test(t)?.45:0)+1/(1+idx)});
 }
 const result=[];let total=0;
 // Include concrete details from later in a long story instead of just
 // translating its lead. Leave nearby clauses in the publisher's order.
 const pool=options.sort((a,b)=>b.score-a.score);
 if(arr.length>=6&&pool.length>=4){
  const later=pool.find(o=>o.idx>=Math.floor(arr.length/2)&&o.t.length<=210&&/\p{N}/u.test(o.t)&&overlap(o.t,title)>.1&&overlap(o.t,title)<.72);
  const detail=pool.filter(o=>o.idx>0&&o.idx<Math.ceil(arr.length/2)&&o.t.length>=90&&o.t.length<=220&&overlap(o.t,title)<.7).sort((a,b)=>b.t.length-a.t.length)[0];
  if(later&&later!==detail)pool.unshift(pool.splice(pool.indexOf(later),1)[0]);
  if(detail)pool.unshift(pool.splice(pool.indexOf(detail),1)[0]);
 }
 for(const o of pool){
  if(result.some(z=>overlap(z.t,o.t)>.70)||o.t.length+total>520)continue;
  result.push(o);total+=o.t.length;if(result.length===3)break;
 }
 return result.sort((a,b)=>a.idx-b.idx).map(x=>x.t);
}
async function translatePublic(text){
 // Same provider as the parent project. Only plain public copy is sent.
 const url=new URL('https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&tl=ar&dt=t');
 url.searchParams.set('q',text);
 const r=await fetch(url,{signal:AbortSignal.timeout(4800),redirect:'error'});
 if(!r.ok)throw Error('Translation unavailable');
 const j=await r.json();
 const out=j[0].map(s=>s?.[0]||'').join('');
 return {text:out,language:/^[a-z]{2,3}(?:-[a-zA-Z]+)?$/.test(j[2])?j[2]:''};
}
function memo(max){
 const items=new Map();
 return async(key,work)=>{
  const prev=items.get(key);if(prev&&prev.until>Date.now())return prev.task;
  const entry={until:Date.now()+6*3600000};
  entry.task=Promise.resolve().then(work).catch(()=>{entry.until=Date.now()+15000;return null});
  items.set(key,entry);
  if(items.size>max)items.delete(items.keys().next().value);
  return entry.task;
 };
}
export function makeBrief({translate=translatePublic,read=download,allowPage=()=>false,offline=false}={}){
 const cache=memo(4000),docs=memo(450);
 let busy=0,reading=0;
 async function localize(text){
  if(!text)return null;
  if(isArabic(text))return {text,language:'ar'};
  if(offline||busy>=12)return null;
  return cache(text,async()=>{
   busy++;try{
    const r=await translate(text);
    if(!r?.text||!isArabic(r.text)||compact(r.text)===compact(text))throw Error('No translation');
    return {text:r.text.split(/\n+/).map(tidy).filter(Boolean).join('\n').slice(0,1400),language:r.language};
   }finally{busy--}
  });
 }
 async function headline(e){
  if(!isArabic(e.title)&&isArabic(e.titleAr))return {text:e.titleAr,language:'',via:'esnad'};
  return localize(tidy(e.title));
 }
 async function article(e){
  if(offline||!allowPage(e)||reading>=5)return null;
  return docs(e.id+' '+e.url,async()=>{
   reading++;try{
    const r=await read(e.url,{sameOrigin:true});
    if(r.code!==200)throw Error('Unavailable');
    return extractArticle(r.text,e.url);
   }finally{reading--}
  });
 }
 async function digest(e){
  const titleJob=headline(e),feed=selectFacts(e.summary,e.title);
  let basis='feed',facts=feed;
  const page=await Promise.race([article(e),new Promise(r=>{const timer=setTimeout(()=>r(null),4400);timer.unref()})]);
  if(page?.text){
   const better=selectFacts(page.text,e.title);
   if(better.length&&(page.basis==='article'||better.join(' ').length>feed.join(' ').length)){
    facts=better;basis=page.basis;
   }
  }
  const [h,details]=await Promise.all([titleJob,localize(facts.join('\n'))]);
  const ar=h?.text||'';
  const lines=[],seen=new Set([compact(ar)]);
  for(const line of (details?.text||'').split('\n')){
   if(!isArabic(line)||seen.has(compact(line)))continue;
   seen.add(compact(line));lines.push(line);if(lines.length===3)break;
  }
  const more=[];
  for(const i of (e.sources||[])){
   if(i.id===e.id||i.candidate||i.aggregator||i.via==='archive'||i.source===e.source||overlap(e.title,i.title)>.93)continue;
   const next=await headline(i);if(next?.text&&compact(next.text)!==compact(ar))more.push({id:i.id,title:next.text,source:i.source,url:i.url});
   break;
  }
  return {id:e.id,title:ar,language:h?.language||'',automatic:!!ar&&!isArabic(e.title)||!!details&&details.language!=='ar',
   basis:lines.length?basis:'title',lines,more,translationFailed:!h||!!facts.length&&!details};
 }
 return {headline,digest,translateTitle:async e=>(await headline(e))?.text||e.title};
}
