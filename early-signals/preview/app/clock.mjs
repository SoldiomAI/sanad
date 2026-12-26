import {DatabaseSync} from 'node:sqlite';
import {join} from 'node:path';
import {channels} from './channels.mjs';
import {readFileSync} from 'node:fs';
const day=86400000, hour=3600000;
export const couriers=new Map([['rc78ca92502','sky'],['r98c1877301','aj'],['t6888360361','ar'],['t27981ac19f','aj'],['v5ajnews','aj'],['v5arnews','ar']]);
const families=[[/^(?:.*\.)?aljazeera\.(?:net|com)$|^t\.me\/(?:ajanews|aljazeera|ajabreaking|ajmubasher)$/i,'aj'],[/^(?:.*\.)?(?:alarabiya\.net|alhadath\.net|ara\.tv|hdth\.tv)$|^t\.me\/(?:alarabiya|alhadath|alarabiya_brk)$/i,'ar'],[/^(?:.*\.)?skynewsarabia\.com$|^t\.me\/skynewsarabia(?:_breaking)?$/i,'sky']];
function channel(row){
 let u;try{u=new URL(row.url)}catch{return 'skip'}
 if(u.protocol!=='https:'||u.username||u.password||u.port)return 'skip';
 const h=u.hostname==='t.me'?'t.me/'+u.pathname.split('/')[1]:u.hostname;
 return families.find(([re])=>re.test(h))?.[1]||'';
}
const attributed=/الجزيره|الجزيرة|العربي[ةه]\.نت|الحدث نت|aljazeeramubasher|للجزير[ةه]|الجزير[ةه] (?:نت|مباشر|الفضائية)|سكاي نيوز|(?:للعربية|العربية نت|العربية الحدث|قناة العربية)|\bal[ -]?(?:jazeera|arabiya|hadath)\b|\bsky news\b/i;
function normalize(s){return s.normalize('NFKC').toLowerCase().replace(/https?:\/\/\S+/g,' ').replace(/[\u0640\u064b-\u065f\u0670]/g,'').replace(/[أإآٱ]/g,'ا').replace(/ى/g,'ي').replace(/ة/g,'ه').replace(/[٠-٩۰-۹]/g,m=>m.charCodeAt(0)&15).replace(/[^\p{L}\p{N}]+/gu,' ').trim()}
const stop=new Set(normalize('عاجل الان اليوم من في عن على ان مع بين هذا هذه او عبر قال يقول بعد خلال قبل الي تفاصيل للمزيد بالفيديو شاهد صور فيديو وفق كما لليوم حول عند اخبار قناه للانباء نحو عربيه العربيه الجزيره سكاي نيوز the from for new and with news breaking').split(' '));
const variants= [
 'لا لم لن غير ليس ليست ينفي تنفي نفي نفت مزاعم اشاعه denies not false',
 'سيزور مرتقبه سيصل يتجه يعتزم متوقع قريبا متوقعه planned expected will',
 'وصل وصول وصوله يصل وصلت arrives arrived',
 'فتح اعاده استئناف تفتح فتحه يفتح reopens open',
 'اغلاق اغلق قطع يقطع يغلق closed closes',
 'ارتفاع يرتفع صعود زياده rises',
 'هبوط انخفاض ينخفض تراجع falls'
].map(x=>new Set(x.split(' ')));
function feature(row){
 const s=normalize(row.title),all=s.split(' ');
 const words=new Set(all.filter(w=>w.length>=3&&!stop.has(w)&&!(/^\d+$/.test(w))));
 return {row,words,flags:variants.map(v=>all.some(w=>v.has(w))).join(),nums:s.match(/\d+/g)?.sort().join()||''};
}
export function similar(a,b){
 if(a.nums!==b.nums||a.flags!==b.flags)return false;
 let same=0;for(const w of a.words)if(b.words.has(w))same++;
 return same>=5 && 2*same/(a.words.size+b.words.size)>=.68;
}
function publicRow(r){
 return {id:r.id,sid:r.sid,source:r.source,url:r.url,title:r.title,received:r.received,published:r.published,channel:r.channel,route:r.route,kind:r.kind,eligible:!!r.eligible,reason:r.reason};
}
// Match pooled records in both directions. Unreviewed suggestions are never added to the reviewed examples.
export function match(records){
 const refs=records.filter(r=>r.channel&&r.eligible).map(feature).sort((a,b)=>a.row.published-b.row.published);
 const index=new Map(),groups=[];
 for(const r of records.filter(r=>!r.channel&&r.eligible).sort((a,b)=>a.received-b.received)){
  const f=feature(r);if(f.words.size<5)continue;
  for(const w of f.words){if(!index.has(w))index.set(w,[]);index.get(w).push(f)}
 }
 for(const ref of refs){
  if(groups.some(g=>g.ref.row.channel===ref.row.channel&&Math.abs(g.ref.row.published-ref.row.published)<3*hour&&similar(g.ref,ref)))continue;
  const counts=new Map();
  for(const w of ref.words)for(const f of index.get(w)||[])if(Math.abs(f.row.published-ref.row.published)<=3*hour&&Math.abs(f.row.received-ref.row.published)<=3*hour&&f.row.id!==ref.row.id)counts.set(f,(counts.get(f)||0)+1);
  const a=[...counts].filter(([f,count])=>count>=5&&similar(ref,f)).map(([f])=>f).sort((a,b)=>a.row.received-b.row.received)[0];
  if(a&&!groups.some(g=>g.ref.row.channel===ref.row.channel&&g.a.row.id===a.row.id))groups.push({ref,a});
 }
 return groups.map(({ref,a})=>({channel:ref.row.channel,source:publicRow(a.row),target:publicRow(ref.row),deltaMs:ref.row.published-a.row.received})).reverse();
}
export function measure(rows){
 return Object.entries(channels).map(([channel,name])=>{
  const subset=rows.filter(r=>r.channel===channel),values=subset.map(r=>r.deltaMs).sort((a,b)=>a-b),n=values.length;
  const wins=values.filter(t=>t>=1000).length,late=values.filter(t=>t<=-1000).length;
  return {channel,name,n,wins,late,ties:n-wins-late,medianMs:n?(values[(n-1)>>1]+values[n>>1])/2:null};
 });
}
export function createClock(dir,now=Date.now){
 const db=new DatabaseSync(join(dir,'receipts.sqlite'));
 db.exec("PRAGMA journal_mode=WAL; PRAGMA synchronous=NORMAL; PRAGMA busy_timeout=1000; PRAGMA wal_autocheckpoint=500; CREATE TABLE IF NOT EXISTS receipt (id TEXT,sid TEXT,route TEXT,source TEXT,url TEXT,title TEXT,kind TEXT,published INTEGER,received INTEGER,channel TEXT,eligible INTEGER,reason TEXT,PRIMARY KEY(id,route,sid)) WITHOUT ROWID; CREATE INDEX IF NOT EXISTS by_time ON receipt(received DESC); CREATE INDEX IF NOT EXISTS by_channel ON receipt(channel,received DESC)");
 const insert=db.prepare('INSERT OR IGNORE INTO receipt VALUES (?,?,?,?,?,?,?,?,?,?,?,?)');
 const lookup=db.prepare('SELECT * FROM receipt WHERE id=? ORDER BY received');
 const stats=db.prepare("SELECT count(*) AS n,min(received) AS since,max(received) AS last, sum(eligible) AS eligible,sum(CASE WHEN route='direct' THEN 1 ELSE 0 END) AS direct FROM receipt");
 const history=db.prepare("SELECT * FROM receipt WHERE received >=? AND eligible=1 AND published>=? AND title GLOB '*[ء-ي]*' ORDER BY received DESC");
 const list=db.prepare('SELECT * FROM receipt WHERE received<=? ORDER BY received DESC,id,route,sid LIMIT 60 OFFSET ?');
 const inspected=JSON.parse(readFileSync(new URL('./reviewed.json',import.meta.url)));
 for(const v of inspected){v.deltaMs=v.target.published-v.source.received;if(!Number.isSafeInteger(v.deltaMs)||!channels[v.channel])throw Error('Bad review')}
 const audited=measure(inspected);
 let failures=0,lastTrim=0,lastReport=0,snapshot;
 function trim(){
  const time=now();
  if(time-lastTrim<120000)return;
  db.prepare('DELETE FROM receipt WHERE received<?').run(time-7*day);
  // Keep a working margin for alert state on the shared preview volume.
  const cap=db.prepare('SELECT received FROM receipt ORDER BY received DESC LIMIT 1 OFFSET 115000').get();
  if(cap)db.prepare('DELETE FROM receipt WHERE received<=?').run(cap.received);
  lastTrim=time;
 }
 function log(r,received,baseline=false){
  try{
   if(!Number.isSafeInteger(received)||!Number.isSafeInteger(r.ts)||!r.sid||!r.id||!r.title||!r.source)return;
   const route=r.via==='archive'?'archive':r.via==='esnad'?'mirror':'direct';
   const c=channel(r),expected=couriers.get(r.sid);
   const reason=route!=='direct'?route:baseline?'baseline':received<r.ts?'future':received-r.ts>3*hour?'stale':r.candidate||r.aggregator?'candidate':r.unclear?'timestamp':r.sid==='r98c1877301'?'conflicting-rss-clock':c==='skip'||(expected||'')!==c?'other-channel':!c&&attributed.test(r.title+' '+r.source)?'attribution':'';
   insert.run(r.id,r.sid,route,r.source,r.url,r.title,r.kind,r.ts,received,c==='skip'?'':c,reason?0:1,reason);
   trim();
  }catch{failures++}
 }
 function report(){
  if(snapshot&&now()-lastReport<30000)return snapshot;
  const cutoff=now()-day;
  const recent=history.all(cutoff,cutoff-3*hour);
  const suggestions=match(recent);
  lastReport=now();
  return snapshot={asOf:lastReport,windowHours:24,retentionDaysMax:7,capacity:115000,...stats.get(),failures,channels:measure(suggestions),refs:Object.keys(channels).map(channel=>({channel,count:recent.filter(r=>r.channel===channel).length})),suggestions:suggestions.slice(0,75),reviewed:inspected,audited};
 }
 return {log,report,rows(id,offset,until){return (id?lookup.all(id):list.all(Math.min(now(),Number(until)||now()),offset)).map(publicRow)},close(){db.close()}};
}
