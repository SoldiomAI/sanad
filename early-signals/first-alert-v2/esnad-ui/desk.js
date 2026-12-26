(() => {
'use strict';
const M=window.Esnad, S=window.EsnadSignals;
const $=id=>document.getElementById(id);
const E=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const storage='esnad:v2:';
function read(k,fallback){try{return JSON.parse(localStorage.getItem(storage+k))??fallback;}catch{return fallback;}}
function write(k,v){try{localStorage.setItem(storage+k,JSON.stringify(v));return true;}catch{toast(T('تعذّر الحفظ على هذا الجهاز','Could not save on this device'));return false;}}
let ar=read('language','ar')!=='en';
const T=(a,b)=>ar?a:b;
const tiny=matchMedia('(max-width: 800px)');
const shapes={
 pulse:'M2 12h4l3-9 5 18 3-9h5',map:'M3 5l6-3 6 3 6-3v17l-6 3-6-3-6 3zM9 2v17m6-14v17',
 eye:'M2 12Q12 -4 22 12Q12 28 2 12ZM15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z',
 save:'M5 21V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v16l-7-4z',
 brief:'M6 2h9l5 5v13q0 2-2 2H6q-2 0-2-2V4q0-2 2-2zM14 2v6h6M8 12h8M8 16h5',
 globe:'M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0ZM2 12h20M12 2c-6 6-6 14 0 20 6-6 6-14 0-20Z',
 search:'M18 10.5a7.5 7.5 0 1 1-15 0 7.5 7.5 0 0 1 15 0ZM16 16l5 5',
 filters:'M2 6h5m4 0h11M2 18h11m4 0h5M11 6a2 2 0 1 1-4 0 2 2 0 0 1 4 0ZM17 18a2 2 0 1 1-4 0 2 2 0 0 1 4 0Z',
 close:'M5 5l14 14M19 5 5 19',refresh:'M21 10A9 9 0 1 0 19 18M21 4v6h-6',down:'M6 9l6 6 6-6',
 pin:'M19.5 10c0 5-7.5 12-7.5 12S4.5 15 4.5 10a7.5 7.5 0 1 1 15 0ZM14.5 10a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0Z',
 open:'M14 3h7v7M21 3 10 14M10 5H5q-2 0-2 2v12q0 2 2 2h12q2 0 2-2v-5',
 share:'M8 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0ZM22 5a3 3 0 1 1-6 0 3 3 0 1 1 6 0ZM22 19a3 3 0 1 1-6 0 3 3 0 1 1 6 0ZM8 11l8-5m-8 7 8 5',
 clock:'M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0ZM12 6v6l4 2',
 layers:'M2 7l10-5 10 5-10 5zM2 12l10 5 10-5M2 17l10 5 10-5',switch:'M4 8h16l-4-4M20 16H4l4 4',
 plus:'M4 12h16M12 4v16',minus:'M4 12h16',expand:'M3 9V3h6M15 3h6v6M21 15v6h-6M9 21H3v-6',shrink:'M9 3v6H3M15 3v6h6M15 21v-6h6M9 21v-6H3',
 target:'M20 12a8 8 0 1 1-16 0 8 8 0 0 1 16 0ZM12 1v5m0 12v5M1 12h5m12 0h5M13 12a1 1 0 1 1-2 0 1 1 0 1 1 2 0Z',
 bell:'M5 10a7 7 0 1 1 14 0v4l2 4H3l2-4zM10 21q2 2 4 0',
 plane:'M2 10l20-8-5 20-6-7 5-7-8 6z',news:'M6 5h15v14q0 2-2 2H5q-2 0-2-2V8h3m0-3v13M10 9h7m-7 4h7m-7 4h4',
 link:'M9 15l6-6M10 6l2-2a5.65 5.65 0 0 1 8 8l-3 3M14 18l-2 2a5.65 5.65 0 1 1-8-8l3-3',
 signal:'M11 2 4 14h7v8l9-13h-7l1-7Z',check:'M4 12l5 5L20 6',print:'M6 8V3h12v5M6 17H2V8h20v9h-4M6 14h12v7H6zM18 11h1',
 next:'M9 5l7 7-7 7',prev:'M15 5l-7 7 7 7',ship:'M2 13l10-4 10 4-4 6-6-2-6 2zM6 11V5h12v6M12 5V2M3 22h18',
};
function icon(k,size=18,fill=false){return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="${fill?'currentColor':'none'}" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${shapes[k]}"/></svg>`;}
const button=(act,k,title,key='',active=false)=>`<button class="ic ${active?'on':''}" data-act="${act}" data-key="${E(key)}" aria-label="${E(title)}" title="${E(title)}">${icon(k,18,active&&k==='save')}</button>`;
const mark=`<svg viewBox="0 0 44 44" width="40" height="40" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" aria-hidden="true"><path d="M40 19A18.3 18.3 0 1 1 30 5.5M32 20a10.5 10.5 0 1 1-7-8"/><path d="m22 22 16-15"/><circle cx="22" cy="22" r="3.5" fill="currentColor"/></svg>`;
const label=k=>({
 feed:T('الرصد المباشر','Live feed'),map:T('الخريطة','Map'),watch:T('المتابعة','Watchlists'),saved:T('المحفوظات','Saved'),brief:T('الإحاطات','Briefs'),sources:T('حالة المصادر','Source health'),filters:T('تصفية الأخبار','Filter reports'),
 region:T('الإقليمي','Regional'),kw:T('الكويت','Kuwait'),gcc:T('الخليج','GCC'),maritime:T('الملاحة','Maritime'),all:T('العالم','Global'),social:T('التواصل','Social'),
 signals:T('إشارات مبكرة','Early signals'),business:T('الاقتصاد','Economy'),tech:T('التقنية','Technology'),cyber:T('أمن سيبراني','Cyber'),quake:T('الزلازل','Quakes'),
 safety:T('سلامة وأمن','Safety'),disruption:T('تعطّل خدمات','Disruption'),weather:T('ظواهر طبيعية','Hazards'),seismic:T('رصد زلزالي','Seismic'),
 alarm:T('مطابقات المتابعة','Watch matches'),conflict:T('تضارب في الروايات','Disputed'),report:T('خبر','Report'),published:T('نُشر','Published'),observed:T('رُصد','Observed'),event:T('وقت الهزة','Event time'),
})[k]||k;
const fmt=(at,day=false)=>!at?'—':new Date(at).toLocaleString(ar?'ar-KW-u-nu-latn':'en-GB',{timeZone:'Asia/Kuwait',...(day?{day:'numeric',month:'short'}:{}),hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
const names={};
function country(code){
  const k=code+ar;
  try{return names[k]??=new Intl.DisplayNames([ar?'ar':'en'],{type:'region'}).of(code.toUpperCase());}
  catch{return code.toUpperCase();}
}
function age(at){
  if(!at)return '—';
  const m=Math.floor((Date.now()-at)/60000);
  if(m<=0)return T('الآن','Now');
  if(m<60)return T('منذ '+m+' د',m+'m ago');
  if(m<1440)return T('منذ '+Math.floor(m/60)+' س',Math.floor(m/60)+'h ago');
  return fmt(at,true);
}
const head=r=>ar?r.title:(r.en||r.title);
function title(r){
  const h=head(r);
  // Trim decorative feed prefixes and tracking links in the list. Preserve the underlying text.
  return h.replace(/^[\s🔴🟡🔺⭕️🔶🛑📌▪️🔹🟠⚡🚨]+/u,'')
    .replace(/^#?(?:عاجل|urgent|breaking)\s*[:|—\-🔴⭕️ ]+/iu,'')
    .replace(/https?:\/\/\S+/gi,'').replace(/\s+(?:🆔\s*)?@[A-Za-z0-9_.]+(?:\s*🆔)?\s*$/gu,'')
    .replace(/\s+#[\p{L}\p{N}_]+\s*$/u,'').replace(/[🔺🔴🔶🔹]/gu,' · ').replace(/\s+/gu,' ').trim()||h;
}
let mode='feed',topic='region',term='',region='',range=24,source='',priority=false,focus='',limit=40,watchIndex=-1;
let items=[],saved=read('saved',[]),watches=read('watches',[]),alerts=new Map(),feed,quakes,checks=[],results=[],unread=[],busy=false,loaded=false,partial=false,modal='',messageTimer,briefRows=[],briefTitle='',notes='',lastUpdate=0;
const map=window.EsnadCoverage({root:$('chart'),controls:$('controls'),T,country,icon,escape:E,button});
const isSaved=id=>saved.some(r=>r.id===id);
const lookup=id=>items.find(r=>r.id===id)||saved.find(r=>r.id===id);
const findWatch=(r,q)=>M.fold([r.title,r.en].join(' ')).includes(M.fold(q));
function matches(r){
  if(region&&!r.countries.includes(region))return false;
  if(range&&(!r.at||Date.now()-r.at>range*3600000))return false;
  if(source&&!r.evidence.some(e=>e.origin===source))return false;
  if(priority&&!alerts.has(r.id))return false;
  if(term&&!M.fold([r.title,r.en,...r.countries.map(country),...r.evidence.map(e=>e.source)].join(' ')).includes(M.fold(term)))return false;
  if(mode==='watch'&&!(watchIndex>=0?findWatch(r,watches[watchIndex]):watches.some(w=>findWatch(r,w))))return false;
  if(topic==='region')return r.tags.includes('gcc')||r.tags.includes('maritime')||r.countries.some(c=>['iq','ir','ye'].includes(c));
  return topic==='all'||r.tags.includes(topic);
}
function list(){
  return (mode==='saved'?saved.map(r=>lookup(r.id)):items).filter(matches);
}
function tag(r){
  const a=alerts.get(r.id);
  const k=r.conflict?'conflict':a?.reasons[0]||['maritime','quake','cyber','business','tech'].find(t=>r.tags.includes(t))||'report';
  const c=({safety:'red',conflict:'red',weather:'amber',cyber:'violet',seismic:'violet',disruption:'amber',maritime:'cyan',business:'green',tech:'violet',quake:'violet'})[k]||'blue';
  return `<span class="tag ${c}">${a?icon('signal',12,true):k==='maritime'?icon('ship',13):''}${label(k)}</span>`;
}
const sourceName=e=>e.source.replace(/^(?:t\.me|x\.com|bsky\.app)\//,'');
const sourceLine=e=>`<span class="publisher">${icon(e.social?'plane':e.mode==='event'?'pulse':'news',14)}<bdi>${E(sourceName(e))}</bdi></span>`;
const saveBtn=id=>button('save','save',isSaved(id)?T('إزالة من المحفوظات','Unsave'):T('حفظ الخبر','Save report'),id,isSaved(id));
function locationsFor(r){
  return r.countries.length?`<span class="loc">${icon('pin',13)}${E(r.countries.slice(0,2).map(country).join(' · '))}${r.countries.length>2?' +'+(r.countries.length-2):''}</span>`:'';
}
const navItems=[['feed','pulse'],['map','map'],['watch','eye'],['saved','save'],['brief','brief']];
function nav(mobile=false){
  return navItems.filter(([k])=>mobile||k!=='map').map(([k,i])=>`<button data-act="${k}" class="${(mobile&&document.body.classList.contains('full')?k==='map':mode===k)?'active':''}">${icon(i,mobile?21:17)}<span>${k==='feed'&&mobile?T('الرصد','Feed'):label(k)}</span></button>`).join('');
}
function header(){
  const active=feed?.checked&&Date.now()-feed.checked<300000&&!partial;
  const status=!loaded?T('اتصال…','Loading'):active?T('متصل','Connected'):T('تغطية جزئية','Partial');
  document.documentElement.dir=ar?'rtl':'ltr';document.documentElement.lang=ar?'ar':'en';
  $('header').innerHTML=`<button data-act="feed" class="brand">${mark}<span>${T('إسناد','ESNAD')}<small>FIRST ALERT</small></span></button>
    <nav>${nav()}</nav><div class="utilities">
    <button data-act="sources" class="state ${active?'ok':''}" title="${label('sources')}"><i></i>${status}<span>${fmt(Date.now())} KWT</span></button>
    ${button('refresh','refresh',T('تحديث الآن','Refresh now'),'',busy)}
    <button class="ic bell" data-act="alarm" title="${label('alarm')}" aria-label="${label('alarm')}">${icon('bell',20)}${unread.length?'<em>'+unread.length+'</em>':''}</button>
    <button class="lang" data-act="lang">${icon('globe',16)}${T('EN','عربي')}</button></div>`;
  $('mobile').innerHTML=nav(true);
}
function toolbar(){
  const hasFilter=region||source||range!==24;
  const categories=['region','kw','gcc','maritime','all'];
  if(!categories.includes(topic))categories.push(topic);
  $('toolbar').innerHTML=`<div class="row searchrow"><div class="search">${icon('search',18)}<input id="q" autocomplete="off" type="search" dir="auto" placeholder="${T('ابحث عن خبر أو دولة أو مصدر','Search headlines, countries or sources')}" aria-label="${T('بحث','Search')}" value="${E(term)}"><kbd>/</kbd></div>${button('filters','filters',label('filters'),'',!!hasFilter)}</div>
   ${mode==='feed'?`<div class="tabs">${categories.map(k=>`<button data-act="topic" data-key="${k}" class="${topic===k?'chosen':''}">${label(k)}</button>`).join('')}</div>`:`<div class="row mode"><strong>${mode==='watch'&&watchIndex>=0?E(watches[watchIndex]):label(mode)}</strong>${mode==='watch'?`<button class="text" data-act="watch">${icon('plus',15)}${T('إدارة المتابعة','Manage lists')}</button>`:''}</div>`}
   <div class="row summary"><span id="count"></span>
   <button class="switch ${priority?'on':''}" data-act="priority" aria-pressed="${priority}">${icon('signal',14,true)}${label('signals')}<b id="signalcount"></b></button>
   <button class="time" data-act="filters">${icon('clock',14)}${range?range+T(' ساعة','h'):T('الكل','All')}${icon('down',12)}</button></div>
   ${(region||source||partial||mode==='watch'||mode==='saved'||!['region','kw','gcc','maritime','all'].includes(topic))?`<div class="notice">${partial?T('تعذّر تحديث بعض البيانات','Some updates unavailable')+' · ':''}${E([region&&country(region),source,mode==='watch'||mode==='saved'?label(mode):label(topic)].filter(Boolean).join(' · '))} <button data-act="feed">${T('إعادة الضبط','Reset')} ${icon('close',13)}</button></div>`:''}`;
}

function row(r){
 const e=r.evidence[0];
 return `<div class="story ${r.id===focus?'selected':''}"><button class="read" data-act="open" data-key="${E(r.id)}">
   <div class="line">${tag(r)}${locationsFor(r)}<time title="${E(fmt(r.at,true))}">${age(r.at)}</time></div>
   <h3 dir="auto">${E(title(r))}</h3>
   <div class="line">${sourceLine(e)}${e.social?`<small>${T('منشور متداول','Social post')}</small>`:''}${r.evidence.length>1?`<small>+${r.evidence.length-1} ${T('روابط','links')}</small>`:''}</div></button>${saveBtn(r.id)}</div>`;
}
function renderList(){
  results=list();
  if(!results.some(r=>r.id===focus)&&!document.body.classList.contains('reading'))focus=results[0]?.id||'';
  $('count').innerHTML=`<b>${results.length}</b> ${T('مادة','reports')}`;
  $('signalcount').textContent=results.filter(r=>alerts.has(r.id)).length;
  $('list').innerHTML=results.length?results.slice(0,limit).map(row).join('')+
    (results.length>limit?`<button class="more" data-act="more">${T('عرض المزيد','Show more')} ${icon('down',15)}</button>`:''):
    !loaded?'<div class="loading">'+('<div><i></i><i></i><i></i></div>').repeat(5)+'</div>':
    `<div class="empty">${icon(mode==='saved'?'save':'search',28)}<p>${mode==='saved'&&!saved.length?T('احفظ أي خبر بالضغط على علامة الحفظ','Bookmark a report to see it here'):mode==='watch'&&!watches.length?T('أضف كلمة لمتابعة الأخبار','Add a keyword to start watching'):T('لا توجد مواد مطابقة','No matching reports')}</p><button class="text" data-act="${mode==='watch'?'watch':!items.length?'refresh':'feed'}">${mode==='watch'?label('watch'):!items.length?T('إعادة المحاولة','Retry'):T('العودة إلى الرصد','Back to feed')}</button></div>`;
  detail();
}
function detail(){
 const r=lookup(focus), idx=results.findIndex(v=>v.id===focus);
 const el=$('detail');
 map.render({items:results,signals:alerts,focus:r,filter:region});
 if(!r){el.innerHTML=`<div class="empty">${icon('pulse',32)}<p>${loaded?T('اختر خبراً لعرض التفاصيل','Select a report to see details'):T('جارٍ الاتصال بالمصادر…','Connecting to sources…')}</p></div>`;return;}
 const e=r.evidence[0],a=alerts.get(r.id),related=window.EsnadRelated.related(r,items);
 const evidence=r.evidence.slice().sort((a,b)=>(a.at||0)-(b.at||0));
 const explanation=a?.status==='sensor'?T('قراءة من هيئة المسح الجيولوجي الأميركية، وقد تتغيّر بعد المراجعة.','A USGS measurement, subject to revision.'):
   a?T('طابق العنوان خلال آخر ٦ ساعات كلمات مرتبطة بـ','In the last six hours this headline matched ')+a.reasons.map(label).join(' · ')+T('. يحتاج الخبر إلى تحقق.','. Review the source before relying on the report.'):
   e.social?T('منشور على منصة تواصل. راجع الحساب الأصلي قبل الاعتماد عليه.','Social post. Check the original account before relying on it.'):
   T('نُقل العنوان عن المصدر المرفق. راجع النص الأصلي لمزيد من التفاصيل.','The headline comes from the linked source. Read the original for context.');
 const point=Number.isFinite(r.lat)&&Number.isFinite(r.lon);
 el.innerHTML=`<div class="row detailtop">
   <div class="line">${button('back','close',T('إغلاق الخبر','Close report'))}${tag(r)}${sourceLine(e)}<time>${label(e.mode)} · ${fmt(e.at,true)}</time></div>
   <div class="line">${saveBtn(r.id)}${button('share','share',T('مشاركة الخبر','Share article'),r.id)}</div>
 </div>
 <h1 dir="auto">${E(title(r))}</h1>
 <div class="row actions"><div class="line">
 <a class="primary" href="${E(M.link(e.url))}" target="_blank" rel="noopener noreferrer">${T('فتح المصدر','Open source')}${icon('open',15)}</a>
 <button class="box" data-act="addBrief" data-key="${r.id}">${icon('brief',16)}${T('إحاطة','Brief')}</button>
 </div>
 ${idx>=0?`<div class="line pager">${button('prev',ar?'next':'prev',T('الخبر السابق','Previous'))}<bdi>${idx+1} / ${results.length}</bdi>${button('next',ar?'prev':'next',T('الخبر التالي','Next'))}</div>`:''}</div>
 <div class="explain">${icon(a?'signal':'eye',17)}<span><strong>${a?T('سبب التنبيه','Trigger'):T('عن المصدر','Source note')}</strong> ${E(explanation)}</span></div>
 ${r.countries.length?`<div class="locations">${icon('pin',16)}${T('دول مرتبطة بالخبر','Countries referenced')} ${r.countries.map(c=>`<button class="text" data-act="country" data-key="${c}">${E(country(c))}</button>`).join('')}</div>`:''}
 ${point?`<p><a class="text" target="_blank" rel="noopener noreferrer" href="https://www.openstreetmap.org/?mlat=${r.lat}&amp;mlon=${r.lon}">${icon('pin',16)} <bdi>${r.lat}, ${r.lon}</bdi> ${icon('open',15)}</a></p>`:''}
 <h4>${T('تسلسل المصادر','Source timeline')} <b>${evidence.length}</b></h4>
 ${evidence.map(s=>`<a class="evidence" href="${E(M.link(s.url))}" rel="noopener noreferrer" target="_blank">${sourceLine(s)}<small>${label(s.mode)} · ${fmt(s.at,true)} KWT</small>${icon('open',15)}</a>`).join('')}
 ${head(r)!==title(r)||r.en&&r.en!==r.title?`<details><summary>${T('النص الوارد من التغذية','Original feed text')}</summary><p dir="auto">${E(r.title)}</p>${r.en&&r.en!==r.title?`<p dir="auto">${E(r.en)}</p>`:''}</details>`:''}
 ${related.length?`<h4>${T('تغطية ذات صلة','Related coverage')}</h4><small>${T('تشابه في النص، وقد تكون الرواية منقولة عن المصدر نفسه.','Similar wording may come from one source.')}</small>${related.slice(0,5).map(x=>`<button class="related" data-act="related" data-key="${x.item.id}">${sourceLine(x.item.evidence[0])}<p dir="auto">${E(title(x.item))}</p></button>`).join('')}`:''}`;
}
function refreshUI(reset=false){
  if(reset){limit=40;focus='';$('list').scrollTop=0;$('detail').scrollTop=0;}
  header();toolbar();renderList();
}
function toast(s,id=''){
  clearTimeout(messageTimer);
  $('message').innerHTML=id?`<button data-act="open" data-key="${E(id)}">${E(s)} ${icon('open',15)}</button>`:E(s);
  $('message').classList.add('show');
  messageTimer=setTimeout(()=>$('message').classList.remove('show'),id?8000:3200);
}
function setHash(id){
  try{history.replaceState(null,'',location.pathname+location.search+(id?'#alert/'+id:''));}catch{}
}
function select(id,scroll=true){
  const r=lookup(id);if(!r)return;
  focus=id;
  unread=unread.filter(k=>k!==id);
  document.body.classList.remove('full');
  document.body.classList.add('reading');
  const idx=results.findIndex(v=>v.id===id);
  if(idx>=limit)limit=idx+10;
  setHash(id);header();renderList();$('detail').scrollTop=0;
  if(scroll&&!tiny.matches)$('list').querySelector('.selected')?.scrollIntoView({block:'nearest'});
}
function exitReader(){
  document.body.classList.remove('reading','full');setHash('');
}
function reset(newMode='feed'){
  mode=newMode;term=source=region='';topic=mode==='feed'?'region':'all';range=mode==='feed'?24:0;priority=false;watchIndex=-1;exitReader();
}
function close(){
  if($('panel').open)$('panel').close();modal='';
}
function panel(k,body){
  const dialog=$('panel');
  modal=k;
  dialog.innerHTML=`<div class="row panelhead"><h2>${label(k)}</h2>${button('close','close',T('إغلاق','Close'))}</div><div class="panelbody">${body}</div>`;
  if(!dialog.open)dialog.showModal();
}
const option=(k,v,sel)=>`<option value="${E(k)}" ${k===sel?'selected':''}>${E(v)}</option>`;
function filters(){
  const countries=[...new Set(items.flatMap(r=>r.countries))].sort((a,b)=>country(a).localeCompare(country(b),ar?'ar':'en'));
  panel('filters',`<form id="filterForm"><div class="fields">
   <label>${T('المجال','Channel')}<select id="topic">${['region','all','kw','gcc','maritime','business','tech','cyber','social','quake'].map(k=>option(k,label(k),topic)).join('')}</select></label>
   <label>${T('الفترة','Time window')}<select id="range">${[1,3,6,12,24,48,0].map(h=>option(h,h?h+T(' ساعة','h'):T('كل المتاح','All available'),range)).join('')}</select></label>
   <label>${T('الدولة','Country')}<select id="region">${option('',T('كل الدول','Any country'),region)+countries.map(c=>option(c,country(c),region)).join('')}</select></label>
   <label>${T('التغذية','Feed')}<select id="source">${option('',T('كل المصادر','Any source'),source)+checks.map(c=>option(c.name,c.name,source)).join('')}</select></label>
   </div><p class="sub">${T('يشمل الرصد الإقليمي دول الخليج والعراق وإيران واليمن وأخبار الملاحة. التصنيف حسب العنوان وبيانات المصدر.','Regional includes GCC, Iraq, Iran, Yemen and maritime reports. Matches use headlines and feed metadata.')}</p>
   <div class="row"><button class="primary" type="submit">${T('تطبيق الفلاتر','Apply filters')}</button><button type="button" class="text" data-act="feed">${T('إعادة الضبط','Reset')}</button></div></form>`);
}
function watch(){
  panel('watch',`<form id="watchForm" class="row"><input id="watchWord" dir="auto" placeholder="${T('كلمة أو عبارة، مثل مضيق هرمز','A keyword, e.g. Strait of Hormuz')}" required maxlength="60"><button class="primary">${icon('plus',16)}${T('إضافة','Add')}</button></form>
  <p class="sub">${T('نبحث في العناوين العربية والإنجليزية. يظهر التنبيه هنا عند وصول مادة جديدة والصفحة مفتوحة. الكلمات محفوظة على هذا الجهاز.','Matches Arabic and English headlines. You’ll see new matches while this tab is open. Keywords stay on this device.')}</p>
  <div class="suggest">${[T('الكويت','Kuwait'),T('ميناء','port'),T('هرمز','Hormuz'),T('الداخلية','Interior Ministry')].filter(v=>!watches.includes(v)).map(v=>`<button class="box" data-act="suggest" data-key="${v}">+ ${v}</button>`).join('')}</div>
  ${watches.length?`<button class="text wide" data-act="watchAll">${T('عرض كل المطابقات','Show all matches')}</button>`:''}
  ${watches.map((v,i)=>`<div class="row watchrow"><button data-act="watchOne" data-key="${i}"><bdi>${E(v)}</bdi><b>${items.filter(r=>findWatch(r,v)).length}</b></button>${button('removeWatch','close',T('إزالة','Remove'),i)}</div>`).join('')}`);
}
function addWatch(q){
 const v=M.clean(q,60);
 if(!M.fold(v)||watches.some(w=>M.fold(w)===M.fold(v)))return;
 watches.unshift(v);write('watches',watches);watchIndex=-1;watch();renderList();
}
function showAlarm(){
  const matches=items.filter(r=>watches.some(w=>findWatch(r,w)));
  panel('alarm',`<div class="row"><small>${unread.length} ${T('جديد','new')}</small><button class="text" data-act="watch">${T('إدارة المتابعة','Manage lists')}</button></div>${matches.length?matches.slice(0,40).map(r=>`<button class="related" data-act="open" data-key="${r.id}">${unread.includes(r.id)?'● ':''}${sourceLine(r.evidence[0])} · ${age(r.at)}<p dir="auto">${E(title(r))}</p></button>`).join(''):`<p>${T('لا توجد مطابقات. أضف كلمة لتلقي تنبيهات داخل الموقع.','No matches. Add keywords for in-app alerts.')}</p>`}`);
}
function sources(){
  const effective=checks.filter(c=>c.ok&&c.accepted).length;
  panel('sources',`<div class="row"><strong>${effective} / ${checks.length} ${T('تغذيات فيها مواد','feeds with items')}</strong><button class="text" data-act="refresh">${icon('refresh',16)}${T('تحديث','Refresh')}</button></div>
  <p class="sub">${T('آخر فحص','Last news check')} ${fmt(lastUpdate,true)} KWT · ${T('الفحص كل دقيقة. أوقات التغذيات أدناه تعكس آخر بياناتها.','Checks every minute. Feed timestamps reflect their latest data.')}</p>
  ${checks.map(c=>{
   const cold=!c.ok||!c.accepted,delay=Date.now()-c.updated>(c.kind==='quake'?5:90)*60000;
   return `<button class="health" data-act="bySource" data-key="${E(c.name)}" ${cold?'disabled':''}>
     <span><i class="light ${cold?'off':delay?'late':''}"></i><bdi>${E(c.name)}</bdi></span><small>${cold?T('لا مواد متاحة','No items'):fmt(c.updated,true)}</small><b>${c.accepted||0}</b></button>`;
  }).join('')}<p class="sub">${T('الأصفر يعني أن آخر تحديث أقدم من ٩٠ دقيقة أو ٥ دقائق للزلازل. الأعداد قبل دمج التكرار.','Amber indicates over 90 minutes since update, or 5 minutes for earthquakes. Counts precede merging.')}</p>`);
}

function brief(rows){
  if(rows){
    briefRows=rows.slice(0,12);
    briefTitle=T('إحاطة إسناد','Esnad brief')+' · '+(region?country(region):mode==='feed'?label(topic):label(mode));
    notes='';
  }
  panel('brief',`<div class="brief">
    <small>ESNAD · FIRST ALERT &nbsp; / &nbsp; ${fmt(Date.now(),true)} KWT</small>
    <input id="briefTitle" maxlength="100" aria-label="${T('عنوان الإحاطة','Brief title')}" value="${E(briefTitle)}">
    <div class="printtitle"></div>
    <div class="row btns"><button class="text" data-act="briefResults">${T('أحدث النتائج','Latest results')}</button><button class="text" data-act="briefSaved">${T('من المحفوظات','From saved')}</button><button class="text" data-act="briefSignals">${label('signals')}</button></div>
    <p class="sub">${T('حتى ١٢ مادة من اختيارك. قد تشمل منشورات تحتاج إلى تحقق.','Up to 12 entries. Some may be unverified social posts.')}</p>
    <textarea rows="2" id="notes" maxlength="2400" placeholder="${T('أضف ملاحظاتك…','Add notes…')}">${E(notes)}</textarea><p class="printnote"></p>
    ${briefRows.length?briefRows.map((r,i)=>`<div class="briefitem">${button('drop','close',T('حذف من الإحاطة','Remove from brief'),i)}<span>${fmt(r.at,true)} · ${E(sourceName(r.evidence[0]))}</span><p dir="auto">${E(title(r))}</p><a href="${E(M.link(r.evidence[0].url))}" target="_blank" rel="noopener noreferrer">${T('المصدر','Source')} ${icon('open',13)}</a></div>`).join(''):`<p>${T('لا توجد مواد في هذه الإحاطة','This brief is empty')}</p>`}
    ${briefRows.length?`<div class="row export"><button class="primary" data-act="print">${icon('print',16)}${T('طباعة أو PDF','Print or PDF')}</button><button class="box" data-act="copy">${icon('link',16)}${T('نسخ النص والروابط','Copy with links')}</button></div>`:''}
  </div>`);
}
function briefText(){
  return [briefTitle,fmt(Date.now(),true)+' KWT',T('للمراجعة · قد تشمل مواد غير مؤكدة','For review · may contain unverified reports'),notes,...briefRows.map((r,i)=>
    [i+1+'. '+title(r),sourceName(r.evidence[0])+' · '+fmt(r.at,true),M.link(r.evidence[0].url)].join('\n'))].filter(Boolean).join('\n\n');
}
async function copy(text,b){
  try{
    await navigator.clipboard.writeText(text);
  if(modal&&b)b.textContent=T('تم النسخ','Copied');else toast(T('تم نسخ الرابط','Link copied'));
  }catch{window.prompt(T('انسخ النص','Copy text'),text);}
}
async function share(id){
  const r=lookup(id),url=M.link(r.evidence[0].url);
  if(navigator.share)try{await navigator.share({title:title(r),url});return;}catch(e){if(e.name==='AbortError')return;}
  await copy(url);
}
document.addEventListener('click',e=>{
 const b=e.target.closest('[data-act]');if(!b)return;
 const k=b.dataset.key,a=b.dataset.act;
 switch(a){
   case 'lang':ar=!ar;write('language',ar?'ar':'en');refreshUI();return;
   case 'close':close();return;
   case 'refresh':sync(true);return;
   case 'sources':sources();return;
   case 'alarm':showAlarm();return;
   case 'watch':watch();return;
   case 'suggest':addWatch(k);return;
   case 'removeWatch':watches.splice(Number(k),1);write('watches',watches);watchIndex=-1;watch();refreshUI(true);return;
   case 'filters':filters();return;
   case 'open':case 'related':close();select(k);$('message').classList.remove('show');return;
   case 'back':exitReader();refreshUI();return;
   case 'prev':case 'next':{
     if(!results.length)return;
     const i=results.findIndex(v=>v.id===focus);select(results[(i+(a==='next'?1:-1)+results.length)%results.length].id);return;
   }
   case 'save':{
     const r=lookup(k);if(!r)return;
     const remove=isSaved(k);saved=remove?saved.filter(x=>x.id!==k):[r,...saved].slice(0,250);
     if(write('saved',saved))toast(remove?T('أُزيل من المحفوظات','Removed'):T('حُفظ الخبر على هذا الجهاز','Saved on this device'));
     if(remove&&mode==='saved'&&k===focus)exitReader();
     renderList();return;
   }
   case 'share':share(k);return;
   case 'more':limit+=40;renderList();return;
   case 'brief':brief(briefRows.length?null:results);return;
   case 'briefResults':brief(results);return;
   case 'briefSaved':brief(saved);return;
   case 'briefSignals':brief(results.filter(r=>alerts.has(r.id)));return;
   case 'addBrief':{
     const r=lookup(k);
     if(!briefRows.length){brief([r]);return;}
     if(briefRows.length>=12&&!briefRows.some(v=>v.id===k)){toast(T('احذف مادة من الإحاطة لإضافة المزيد','Remove a brief item first'));return;}
     if(!briefRows.some(v=>v.id===k))briefRows.unshift(r);
     brief();return;
   }
   case 'drop':briefRows.splice(+k,1);brief();return;
   case 'print':document.querySelector('.printtitle').textContent=briefTitle;document.querySelector('.printnote').textContent=notes;window.print();return;
   case 'copy':copy(briefText(),b);return;
   case 'map':case 'expand':document.body.classList.remove('reading');document.body.classList.toggle('full');setHash('');header();map.render();return;
   case 'plus':case 'minus':case 'world':case 'layer':case 'resetMap':map.act(a);return;
   case 'topic':topic=k;region=source='';mode='feed';break;
   case 'country':{
     if(mode!=='feed'||!results.some(r=>r.countries.includes(k))){reset();topic='all';range=0;}
     region=region===k?'':k;break;
   }
   case 'priority':priority=!priority;break;
   case 'bySource':reset();source=k;topic='all';range=0;break;
   case 'watchAll':case 'watchOne':reset('watch');watchIndex=a==='watchOne'?+k:-1;break;
   case 'saved':reset('saved');break;
   case 'feed':reset();map.act('resetMap');break;
   default:return;
 }
 close();exitReader();refreshUI(true);
});
document.addEventListener('submit',e=>{
 e.preventDefault();
 if(e.target.id==='watchForm'){addWatch($('watchWord').value);return;}
 if(e.target.id==='filterForm'){
  topic=$('topic').value;range=+$('range').value;region=$('region').value;source=$('source').value;
  close();exitReader();refreshUI(true);
 }
});
document.addEventListener('input',e=>{
 const k=e.target.id,v=e.target.value;
 if(k==='q'){term=v;limit=40;exitReader();focus='';$('list').scrollTop=0;$('detail').scrollTop=0;renderList();}
 if(k==='notes')notes=v;if(k==='briefTitle')briefTitle=v;
});
document.addEventListener('keydown',e=>{
 if(modal||e.ctrlKey||e.metaKey||e.altKey)return;
 if(e.key==='Escape'){exitReader();refreshUI();return;}
 if(e.target.matches('input,textarea,select'))return;
 if(e.key==='/'){e.preventDefault();exitReader();$('q').focus();}
 if(e.key==='ArrowDown'||e.key==='ArrowUp'){
   const i=results.findIndex(r=>r.id===focus)+(e.key==='ArrowDown'?1:-1);
   if(results[i]){e.preventDefault();select(results[i].id);}
 }
});
$('panel').addEventListener('cancel',()=>{modal='';});
function fromLink(){
 const id=location.hash.match(/^#alert\/([a-z0-9]+-[a-z0-9]+)$/i)?.[1];
 if(!id)return;
 if(lookup(id)){select(id);return;}
 if(loaded)toast(T('انتهت فترة عرض الخبر في التغذية','Report no longer in this feed'));
}
window.addEventListener('hashchange',fromLink);
function score(){
 const result=S.forPwa(feed,quakes);
 alerts=new Map(result.alerts.map(a=>[a.id.slice(6),a]));
}
async function request(url){
 try{
  const r=await fetch(url,{signal:AbortSignal.timeout(15000),cache:'no-store'});
  if(!r.ok)return null;
  return await r.json();
 }catch{return null;}
}
async function sync(manual=false){
 if(busy)return;
 busy=true;header();
 const [f,q]=await Promise.all([request('/api/esnad-feed'),request('/api/esnad-quakes')]);
 const good=f?.version===1&&Array.isArray(f.items)&&Number.isFinite(f.checked),seismic=!!M.time(q?.updated)&&Array.isArray(q?.events);
 if(good){feed=f;lastUpdate=f.checked;}
 if(seismic)quakes=q;
 const old=new Set(items.map(v=>v.id));
 items=[...(feed?.items||[]),...M.earthquakes(quakes)].sort((a,b)=>(b.at||0)-(a.at||0));
 checks=[...(good?feed.health:feed?.health?.map(c=>({...c,ok:false,accepted:0}))||[]),{name:'USGS',kind:'quake',updated:M.time(quakes?.updated),ok:seismic,accepted:seismic?q.events.length:0}];
 partial=!good||!seismic;
 score();
 if(loaded&&old.size&&watches.length){
  const fresh=items.filter(r=>!old.has(r.id)&&r.at>Date.now()-3600000&&watches.some(w=>findWatch(r,w)));
  unread=[...new Set([...fresh.map(r=>r.id),...unread])].filter(id=>lookup(id)).slice(0,60);
  if(fresh.length)toast(T('مطابقة جديدة · ','New match · ')+title(fresh[0]).slice(0,86),fresh[0].id);
 }
 const initial=!loaded;
 loaded=true;busy=false;
 if(document.activeElement?.id==='q'){header();renderList();}else refreshUI();
 if(initial)fromLink();
 if(modal==='sources')sources();
 if(manual&&!modal)toast(partial?T('تحديث جزئي','Partial refresh'):T('اكتمل الفحص','Check complete'));
}
refreshUI();sync();
setInterval(()=>{if(!document.hidden)sync();},60000);
document.addEventListener('visibilitychange',()=>{if(!document.hidden){score();renderList();if(Date.now()-lastUpdate>=60000)sync();}});
tiny.addEventListener('change',()=>{if(!tiny.matches)document.body.classList.remove('full');header();map.render();});
})();
