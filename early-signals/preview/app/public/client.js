import {inZone,normalizeZone,eventDistance} from './geo.mjs';
import {reader} from './reader.js';
import {mountMap} from './map.js';
import {matches} from './engine.mjs';
const $=id=>document.getElementById(id),fmt=n=>(n||0).toLocaleString('en-US');
const countries=$('cc'),q=$('query'),list=$('list'),dialog=$('detail');
const labels={map:'خريطة التنبيهات',feed:'الرصد المبكر',verify:'مراجعة الأخبار',sources:'دليل المصادر',alerts:'التنبيهات'};
const levels={corroborated:'تقارب روايات',single:'رصد أولي',disputed:'تعارض محتمل'};
const kinds={x:'حسابات X',rss:'خلاصات RSS',tg:'تيليغرام',web:'المواقع',person:'الصحفيون',social:'اجتماعي'};
const states={disabled:'يحتاج صلاحية',candidate:'مرشح حديث للفحص',live:'مواد حديثة',waiting:'بانتظار الفحص',reference:'مرجع مهني',empty:'بلا مواد قابلة للقراءة',error:'تعذّر الاتصال',old:'مواد قديمة',restricted:'وصول مقيّد'};
const key='esnad.preview.v1';
let role='',mode='',config,cc='',view='feed',level='',kind='',state='',records=[],sid=0,lastSeq=0,waiting=false,activeReq=0,delay,es,toastTime,registration,subscription,latestUpdate=0;
let prefs={words:[],cc:'',onlyCorroborated:false};
try{prefs={...prefs,...JSON.parse(localStorage.getItem(key))}}catch{}
function el(tag,text,cls){const n=document.createElement(tag);if(text!=null)n.textContent=text;if(cls)n.className=cls;return n}
function svg(n){let s=document.createElementNS('http://www.w3.org/2000/svg','svg'),u=document.createElementNS(s.namespaceURI,'use');u.setAttribute('href','#'+n);s.append(u);return s}
function a(url,t){const n=el('a',t);try{const u=new URL(url);if(['https:','http:'].includes(u.protocol))n.href=u.href}catch{}n.rel='noopener noreferrer';n.target='_blank';return n}
function btn(t,fn,cls){const n=el('button',t,cls);n.onclick=fn;return n}
const dt=(ms,long=false)=>new Date(ms).toLocaleString('ar-KW-u-nu-latn',{timeZone:'Asia/Kuwait',...(long?{day:'numeric',month:'short'}:{}),hour:'2-digit',minute:'2-digit',hour12:false});
const toArabic=reader({api,el,a,btn});
let selected=normalizeZone(prefs.zone)||{lat:29.38,lon:47.98,miles:100};
let canvas=null,geoItems=[],geoReq=0,lastGeo=0,geoShown=false;
const distanceLabel=d=>d<.05?'أقل من ميل':(d<10?d.toFixed(1):Math.round(d))+' ميل';
const sameZone=(a,b)=>a&&b&&a.lat===b.lat&&a.lon===b.lon&&a.miles===b.miles;
function zoneChanged(z){
 selected=z;
 $('rangeTest').hidden=true;$('rangeStatus').replaceChildren();
 drawNear();
}
function rangeText(zone){
 return zone.miles+' ميل · '+Math.round(zone.miles*1.609344)+' كم'
}
function applied(){
 const zone=normalizeZone(prefs.zone);
 $('useGeo').checked=!!zone;
 $('appliedZone').textContent=zone?rangeText(zone)+' حول النقطة المحفوظة. ينطبق النطاق مع باقي الشروط.':'لا يوجد نطاق محفوظ. اختر موقعاً من الخريطة أولاً.';
 $('editRange').textContent=zone?'تعديل الخريطة':'تحديد النطاق';
}
function drawNear(){
 const z=selected,active=sameZone(z,prefs.zone);
 $('zoneLabel').textContent=(active?'محفوظ · ':'معاينة · ')+rangeText(z);
 $('useRange').textContent=active?'فتح إعدادات التنبيه':subscription?'تطبيق النطاق على إشعارات الجهاز':'حفظ النطاق للتنبيهات';
 $('zonePrivacy').textContent='النقطة ثابتة ومقرّبة إلى منزلتين عشريتين. '+(subscription?'عند التطبيق يستبدل الخادم نطاق إشعاراتك السابق ويحتفظ ببقية الشروط.':'تبقى النقطة على جهازك حتى تفعّل الإشعارات. عندها يُحفظ النطاق مع اشتراكك على الخادم.');
 const root=$('nearList');toArabic.forget(root);root.replaceChildren();
 if(!geoShown){$('geoHint').textContent='جارٍ جلب مواقع الأحداث…';return}
 const points=geoItems.filter(i=>inZone(i.geo,z)).map(i=>({...i,d:eventDistance(i.geo,z)})).sort((a,b)=>a.d-b.d||b.ts-a.ts);
 $('nearCount').textContent=fmt(points.length)+' من '+fmt(geoItems.length)+' حول العالم';
 $('geoHint').textContent=points.length?'مرتبة حسب المسافة من مركز الدائرة. التحذيرات المظلّلة تخص مناطق كاملة.':'لم نجد أحداثاً بإحداثيات منشورة في هذه الدائرة حالياً.';
 const next=geoItems.filter(i=>i.geo.precision==='point'&&!inZone(i.geo,z)).sort((a,b)=>eventDistance(a.geo,z)-eventDistance(b.geo,z))[0];
 $('nearest').hidden=!next||points.length>0;
 if(next)$('nearest').onclick=()=>{
  const p={lat:+next.geo.lat.toFixed(2),lon:+next.geo.lon.toFixed(2),miles:z.miles};
  zoneChanged(p);canvas?.setZone(p);$('geoMap').scrollIntoView({block:'start'});
 };
 for(const i of points){
  const item=card(i);
  const d=i.geo.precision==='area'?(i.d===0?'المركز داخل منطقة التحذير':'حدود التحذير على بُعد '+distanceLabel(i.d)):'على بُعد '+distanceLabel(i.d);
  item.prepend(el('b',d,'dist'));root.append(item)
 }
}
function fits(r,p){
 return !r.candidate&&!r.aggregator&&r.via!=='archive'&&(!r.zoneOnly||!!p.zone)&&(!p.cc||r.cc===p.cc)&&(!p.zone||inZone(r.geo,p.zone))&&(!p.onlyCorroborated||r.level==='corroborated')&&(matches(r,p.words)||!!(toArabic.available(r)&&matches({title:toArabic.available(r)},p.words)))
}
async function popMatch(r){
 if(!toArabic.available(r))await toArabic.fetchTitle(r);
 if(!subscription&&fits(r,prefs)&&!dialog.open)message('خبر مطابق · اضغط لفتحه',r)
}
let alertGeoIds=null;
async function loadGeo(force=false){
 if(!force&&Date.now()-lastGeo<1900)return;
 const req=++geoReq;lastGeo=Date.now();
 try{
  const d=await api('geo');if(geoReq!==req)return;
  geoItems=d.items;geoShown=true;
  if(!subscription&&prefs.zone&&alertGeoIds){
   const fresh=geoItems.filter(i=>!alertGeoIds.has(i.id)&&i.ts>Date.now()-3600000&&fits(i,{...prefs,words:[]}));
   const m=fresh.find(i=>fits(i,prefs));
   if(m)popMatch(m);
   else if(prefs.words.some(w=>/\p{Script=Arabic}/u.test(w)))for(const i of fresh.slice(0,3))popMatch(i)
  }
  alertGeoIds=new Set(geoItems.map(i=>i.id));
  if(view==='map'){stats(d.stats);canvas?.update(geoItems);drawNear()}
 }catch{
  if(view==='map'){status(false);$('geoHint').textContent='تعذّر تحديث الخريطة. اضغط زر التحديث للمحاولة مجدداً.'}
 }
}
function enterMap(){
 canvas=mountMap($('geoMap'),{zone:selected,events:geoItems,onChange:zoneChanged,onOpen:id=>openStory(id)});
 drawNear();loadGeo(true)
}
$('heroMap').onclick=()=>tab('map');
$('editRange').onclick=()=>tab('map');
$('useGeo').onchange=()=>{
 if($('useGeo').checked&&!normalizeZone(prefs.zone)){$('useGeo').checked=false;tab('map')}
};
$('tryRange').onclick=()=>{
 const z=selected,lat=z.lat+(z.lat>0?-1:1)*150/3958.7613*180/Math.PI;
 const test={lat,lon:z.lon,precision:'point',method:'georss:point'};
 const pass=inZone(test,z);
 $('rangeTest').textContent='محاكاة فقط · نقطة على بُعد ١٥٠ ميلاً '+(pass?'داخل نطاقك. يمرّ التنبيه المكاني.':'خارج نطاقك. لن يمرّ التنبيه المكاني.')+' لم يُرسل إشعار.';
 $('rangeTest').hidden=false
};
$('useRange').onclick=async()=>{
 if(sameZone(selected,prefs.zone)){tab('alerts');return}
 const p={...prefs,zone:{...selected}};
 $('useRange').disabled=true;
 try{
  await persist(p);applied();drawNear();
  $('rangeStatus').replaceChildren(el('p',subscription?'تحدّث نطاق الجهاز. راجع شروط الكلمات والناشر.':'حُفظ على هذا الجهاز. إشعارات شاشة القفل تحتاج إلى تفعيل.'),btn(subscription?'مراجعة شروط التنبيه':'متابعة لتفعيل إشعارات الجهاز',()=>tab('alerts'),'secondary wide'));
 }catch{$('rangeStatus').textContent='تعذّر الحفظ. أعد المحاولة.'}
 finally{$('useRange').disabled=false}
};

function clock(){$('clock').textContent=dt(Date.now())}clock();setInterval(clock,15000);
function ago(ts){const m=Math.max(0,Math.floor((Date.now()-ts)/60000));return m<1?'الآن':m<60?'منذ '+m+' د':m<1440?'منذ '+Math.floor(m/60)+' س':dt(ts,true)}
function label(c){return config?.country[c]||c||'دولي'}
function place(c){return /^[A-Z]{2}$/.test(c)&&c!=='XK'?String.fromCodePoint(...Array.from(c,x=>127397+x.charCodeAt(0)))+' '+label(c):label(c)}
async function api(endpoint,body){
 const res=await fetch('./api/'+endpoint,{cache:'no-store',signal:AbortSignal.timeout(18000),...(body?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:{})});
 if(!res.ok)throw Error(String(res.status));return res.json()
}
function status(ok){
 $('connected').textContent=ok?'متصل':'إعادة الاتصال';$('connected').classList.toggle('ok',ok);
}
let lastRun=0,lastRevision=0;
function stats(d){
 // SSE refresh and filter requests can finish in reverse order.
 if(d.start<lastRun||d.start===lastRun&&(d.seq<lastSeq||d.seq===lastSeq&&d.revision<lastRevision))return;
 lastRun=d.start;lastRevision=d.revision;lastSeq=d.seq;latestUpdate=Date.now();status(true);
 $('when').textContent=d.lastFetch?'آخر فحص '+dt(d.lastFetch):'بدء الفحص';
 const w=d.materialWindow;
 const count=w?d.count:(d.evaluation?.verified??d.count);
 $('nLive').textContent=fmt(d.totals.live);$('nItems').textContent=fmt(count);$('nSimilar').textContent=fmt(d.similar);
 $('windowHint').textContent=w?'السعة '+fmt(w.capacity)+' مادة · حتى '+fmt(w.maxAgeHours)+' ساعة':'آخر فرز مكتمل';
 $('windowDetail').textContent='بعد آخر فرز، تضمّ نافذة الرصد '+fmt(count)+' مادة. بعد جمع التغطيات المتشابهة يظهر '+fmt(d.groups)+' مجموعة خبرية. عند امتلائها تحلّ المواد الجديدة محل الأقدم، مع حجز مساحة للتنبيهات الجغرافية. لا تدخل المواد الواردة في العدّاد حتى يكتمل الفرز.';
 const timing=d.timing||{},ev=d.evaluation||{};
 $('leadState').textContent=fmt(timing.total)+' رابط سابق للموجز · '+fmt(timing.probes)+' فحص';
 $('metrics').textContent='رصد مباشر من '+fmt(d.liveSocial)+' حسابات اجتماعية بمواد حديثة. '+(ev.samples?'زمن المقارنة بعد الاستلام في ٩٥٪ من آخر '+fmt(ev.samples)+' مادة هو '+(ev.p95ms/1000).toFixed(1)+' ث أو أقل.':'نجمع قياسات زمن المقارنة.');
 const dst=$('breakdown');dst.replaceChildren();
 for(const [k,v]of Object.entries(d.byKind)){
  const bar=el('div',null,'bar'),name=el('div',null,'barlabel'),track=el('progress');
  const val=el('b',fmt(v.live)+' / '+fmt(v.size));val.dir='ltr';name.append(el('span',kinds[k]),val);
  track.max=v.size;track.value=v.live;track.setAttribute('aria-label',kinds[k]);bar.append(name,track);dst.append(bar)
 }
 const t=d.totals;
 if(d.expansion)dst.append(el('p','إضافات النسخة ٥ · '+fmt(d.expansion.listed)+' رابط منها '+fmt(d.expansion.xListed)+' على X بانتظار الربط. فُحص '+fmt(d.expansion.checked)+' رابط وجاءت مواد حديثة مباشرة عبر '+fmt(d.expansion.withRecentDirect)+' منها.'));
 dst.append(el('p','بانتظار الفحص '+fmt(t.waiting)+' · وصول مقيّد '+fmt(t.restricted)+' · تعذّر الاتصال '+fmt(t.error)+' · مراجع فقط '+fmt(t.reference)));
}
$('speed').ontoggle=async()=>{
  if(!$('speed').open)return;
  const box=$('leadRows');box.replaceChildren(el('p','جارٍ جلب القياسات…'));
  try{const data=await api('timing');box.replaceChildren();
   if(!data.results.length)box.append(el('p','لم يكتمل تطابق زمني بعد. '+fmt(data.compared)+' إشارة مباشرة قيد المقارنة.'));
   for(const e of data.results){const n=el('div',null,'source');n.append(a(e.url,e.title),el('p',e.source+' · رصدنا الرابط قبل ظهوره في الموجز بـ '+fmt(Math.floor(e.observedMs/1000))+' ث'));box.append(n)}
  }catch{box.textContent='تعذّر جلب القياسات.'}
 };
 function meta(r){
 const m=el('div',null,'meta'),name=el('b',r.source);name.dir='auto';m.append(name,el('span','·'),el('span',place(r.cc)),el('time',ago(r.ts)));return m
}
function badge(r){if(!r.state&&r.via==='archive')return el('span','عبر إسناد','badge');if(!r.state&&r.candidate)return el('span','قيد المراجعة','badge old');if(!r.state&&r.primary&&r.level==='single')return el('span','مصدر أولي','badge live');return el('span',levels[r.level]||states[r.state]||'مرجع','badge '+(r.level||r.state))}
function card(r){
 const n=btn('',()=>openStory(r.id),'item');n.dataset.id=r.id;
 const title=toArabic.cardTitle(r);
 const row=el('div',null,'row');row.append(badge(r),el('span',r.n===1?'مصدر واحد':r.n+' روابط'),el('span',kinds[r.kind]),svg('left'));n.append(meta(r),title,row);return n
}
function sourceCard(r){
 const n=el('article',null,'source'),row=el('div',null,'row');row.append(badge(r),el('span',place(r.cc)+' · '+kinds[r.kind]));
 const h=el('h3',r.name);h.dir='auto';n.append(row,h);
 if(r.kind==='x')n.append(el('p','رابط مهني في الدليل. رصد منشورات X غير مفعّل لهذا السجل.'));
 if(r.feed)n.append(a(r.feed,'خلاصة اكتشفها إسناد ↗'));
 if(r.candidate)n.append(el('p','مصدر قيد المراجعة · مستبعد من تأكيد الأخبار والتنبيه الخارجي'));
 if(r.blocked)n.append(el('p','محجوب بحسب سياسة المصادر'));
 if(r.interval)n.append(el('p','الفاصل المستهدف '+(r.interval<60?r.interval+' ثانية':(r.interval/60).toFixed(r.interval%60?1:0)+' دقيقة')));
 if(r.stream)n.append(el('p','اتصال البث مفتوح'));
 if(r.detail&&!/mailchimptemplate/i.test(r.detail)){const d=el('p',r.detail);d.dir='auto';n.append(d)}
 if(r.via)n.append(el('p','وُجدت تغطية عبر موجز إسناد'+(r.code&&r.code>=400?' · القراءة المباشرة مقيّدة أو متعذرة':'')));
 if(r.at)n.append(el('p','آخر محاولة '+dt(r.at,true)+(r.code?' · HTTP '+r.code:'')));
 if(r.latest)n.append(el('p','آخر مادة '+dt(r.latest,true)));
 if(r.review){n.append(el('p',new URL(r.url).hostname+' · خارج التنبيهات'));return n}
 const l=el('div',null,'row');l.append(a(r.url.replace('https://t.me/s/','https://t.me/'),({rss:'فتح الخلاصة',person:'الملف أو المادة',tg:'فتح القناة',web:'فتح الموقع',x:'صفحة الحساب',social:r.state==='disabled'?'شروط الربط':'فتح المصدر'})[r.kind]+' ↗'));
 if(r.proof&&r.proof!==r.url)l.append(a(r.proof,'مرجع المصدر ↗'));n.append(l);return n
}
async function openStory(id,push=true){
 if(!/^[a-zA-Z0-9_-]{1,128}$/.test(id))return;
 const order=++sid;
 const out=$('story');out.replaceChildren(el('p','جارٍ فتح الخبر…'));if(!dialog.open)dialog.showModal();
 if(push){const u=new URL(location.href);u.searchParams.set('event',id);history.pushState({detail:true},'',u)}
 $('toast').hidden=true;
 try{
  const e=await api('event?id='+encodeURIComponent(id));if(order!==sid)return;
  out.replaceChildren(meta(e));const h=el('h2'),box=el('section',null,'digest'),sourceLinks=[];
  const assessment=el('div',null,'assessment');assessment.append(badge(e),el('span',e.reason));
  out.append(h,box,assessment);
  if(e.geo?.precision==='area')out.append(el('p','نطاق التحذير الرسمي · '+(e.geo.expires>Date.now()?'ينتهي ':'انتهى ')+dt(e.geo.expires,true)+' بتوقيت الكويت'));
  else if(e.geo?.precision==='point')out.append(el('p','إحداثيات الحدث من المصدر · '+e.geo.lat.toFixed(3)+' ، '+e.geo.lon.toFixed(3)));
  out.append(el('p','وقت النشر '+dt(e.ts,true)+' · توقيت الكويت'));
  if(e.found)out.append(el('p',(e.received?'سُجّل الاستلام ':'وُجد في النظام ')+new Date(e.found).toLocaleString('ar-KW-u-nu-latn',{timeZone:'Asia/Kuwait',day:'numeric',month:'short',hour:'2-digit',minute:'2-digit',second:'2-digit',hour12:false})+(e.primary?' · النشرة الأصلية':e.via==='archive'||e.via==='esnad'?' · من إسناد':e.candidate?' · لم تُعتمد هوية المصدر بعد':'')));
  const link=a(e.url,'اقرأ الخبر من المصدر ↗');link.className='primary wide';out.append(link,el('h3','روابط التغطية ('+fmt(e.sources.length)+(e.coverageCount>e.sources.length?' من '+fmt(e.coverageCount):'')+')'));
  for(const x of e.sources){const row=el('div',null,'source');const t=a(x.url,x.title+' ↗');t.dir='auto';sourceLinks.push({link:t,id:x.id});row.append(meta(x),t);out.append(row)}
  toArabic.render(e,h,box,sourceLinks);
  out.append(btn('نسخ رابط الخبر',async()=>{try{await navigator.clipboard.writeText(e.url);message('تم نسخ الرابط')}catch{prompt('انسخ الرابط',e.url)}},'secondary wide'));
  dialog.scrollTop=0;
 }catch(err){
  out.replaceChildren(el('p',err.message==='404'?'خرج الخبر من نافذة الرصد. ابحث بالعنوان في المصدر الأصلي.':'تعذر فتح الخبر الآن.'),btn('إعادة المحاولة',()=>openStory(id,false),'secondary'))
 }
}
function closeStory(){if(history.state?.detail){history.back()}else{const u=new URL(location.href);u.searchParams.delete('event');history.replaceState({},'',u);dialog.close()}}
$('close').onclick=closeStory;dialog.oncancel=e=>{e.preventDefault();closeStory()};dialog.onclick=e=>{if(e.target===dialog)closeStory()};
onpopstate=()=>{const id=new URL(location.href).searchParams.get('event');if(id)openStory(id,false);else if(dialog.open)dialog.close()};
function message(t,e){
 const dest=$('toast');dest.replaceChildren(el('b',t));if(e)dest.append(el('span',toArabic.available(e)||e.title));dest.hidden=false;
 dest.onclick=()=>{dest.hidden=true;if(e)openStory(e.id)};
 clearTimeout(toastTime);toastTime=setTimeout(()=>dest.hidden=true,e?16000:4000);
}
function chips(choices,key){
 const c=el('div',null,'chips');
 for(const [k,n]of Object.entries(choices)){
  const b=btn(n,()=>{
   if(key==='kind'){kind=k;state=''}else if(key==='mode')mode=k;else level=k;filters();load()
  },(key==='kind'?kind:key==='mode'?mode:level)===k?'active':'');c.append(b)
 }
 return c
}
function filters(){
 const f=$('filters');f.replaceChildren();$('speed').hidden=view!=='feed';
 if(view==='feed')f.append(chips({'':'كل الأخبار',direct:'اجتماعي مباشر',primary:'مصادر أولية',tg:'تيليغرام',social:'كل الاجتماعي',candidate:'قيد المراجعة'},'mode'));
 if(view==='sources'){
  const c=chips({'':'الكل',...kinds,review:'للفحص'},'kind'),s=el('select');s.setAttribute('aria-label','حالة القراءة');
  for(const [k,n]of Object.entries({'':'كل الحالات',...states}))if(kind==='review'?!['live','reference'].includes(k):k!=='candidate')s.add(new Option(n,k));
  s.value=state;s.onchange=()=>{state=s.value;load()};c.append(s);const scope=el('select');scope.setAttribute('aria-label','نوع الجهة');
  for(const [v,t] of Object.entries({'':'كل الجهات',press:'مراسلون وصحفيون',agency:'وكالات الأنباء',public:'جهات عامة ومؤسسات',embassy:'بعثات دبلوماسية','official-cap':'تنبيهات الأرصاد'}))scope.add(new Option(t,v));
  scope.value=role;scope.onchange=()=>{role=scope.value;load()};if(kind!=='review')c.append(scope);f.append(c)
 }else if(view==='verify')f.append(chips(levels,'level'));
 $('hint').textContent=kind==='review'?'روابط إضافية خارج الرصد المباشر بعد حذف التكرار. نفحص إمكانية القراءة والتاريخ تدريجياً قبل مراجعة هوية الناشر.':view==='sources'?'البلد بحسب الناشر أو التغطية. بعض روابط الصحفيين مرجع لتقرير سابق فقط.':view==='verify'?'قارن صياغة العناوين والتوقيت. تشابه الخبر وحده لا يثبت صحته.':mode==='direct'?'من حسابات النشر المباشرة. حالة X وصفحات فيسبوك موضحة في دليل المصادر.':mode==='primary'?'نشرات رسمية ومصادر قياس مباشرة، وقد لا توجد نشرة حديثة.':mode==='candidate'?'للمراجعة فقط. لا تؤكد هذه الإشارات أي خبر ولا ترسل تنبيهًا للجهاز.':'';
}
function tab(v){
 clearTimeout(delay);activeReq++;canvas?.destroy();canvas=null;
 if(!dialog.open){const link=new URL(location.href);if(v==='feed')link.searchParams.delete('tab');else link.searchParams.set('tab',v);if(v!==view){link.searchParams.delete('mode');link.searchParams.delete('kind')}history.replaceState(history.state,'',link)}
 document.body.classList.toggle('mapView',v==='map');$('near').hidden=v!=='map';$('heroMap').hidden=v==='map';
 view=v;role=mode=kind=state='';level=v==='verify'?'corroborated':'';cc=countries.value=q.value='';records=[];
 document.querySelectorAll('[data-tab]').forEach(b=>{b.classList.toggle('active',b.dataset.tab===view);b.setAttribute('aria-pressed',String(b.dataset.tab===view))});
 $('heading').textContent=labels[v];$('settings').hidden=v!=='alerts';$('browse').hidden=v==='alerts'||v==='map';$('quickPanel').hidden=v==='alerts';$('openSources').hidden=v==='sources';q.placeholder=v==='sources'?'ابحث بالاسم أو الموقع':'ابحث في عناوين الأخبار';
 $('label').textContent=v==='sources'?'روابط الدليل':v==='verify'?'مراجعة المصادر':'آخر الأخبار';
 if(v==='map'){enterMap()}else if(v!=='alerts'){filters();load()}else{info();api('status').then(stats).catch(()=>status(false))}
 window.scrollTo(0,0)
}
async function load(more=false,quiet=false){
 if(view==='alerts')return;if(view==='map')return loadGeo(true);
 const source=view==='sources',params=new URLSearchParams({cc,q:q.value.trim(),role,kind,state,level,mode,offset:more?records.length:0});
 const req=++activeReq;
 if(!more&&!quiet){toArabic.forget(list);list.replaceChildren(el('p','جارٍ التحميل…'));$('more').hidden=true}
 try{
  const data=await api((kind==='review'?'review':source?'sources':'feed')+'?'+params);if(req!==activeReq||view==='alerts')return;
  const before=records;records=more?[...records,...data.items.filter(x=>!records.some(y=>y.id===x.id))]:data.items;
  stats(data.stats);waiting=false;$('new').classList.remove('yes');$('count').textContent=fmt(data.total)+(source?' نتيجة':' مجموعة خبرية');if(kind==='review')$('label').textContent='فُحص '+fmt(data.checked)+' من '+fmt(data.registrySize);else if(source)$('label').textContent='روابط الدليل';
  if(!more){toArabic.forget(list);list.replaceChildren()}
  if(!records.length)list.append(el('p',source?'لا توجد روابط مطابقة لهذا الاختيار.':'لا توجد أخبار مطابقة حالياً. جرّب تغيير البلد أو حالة التحقق.','panel'));
  for(const r of records.slice(more?before.length:0))list.append(source?sourceCard(r):card(r));
  $('more').hidden=data.total<=records.length;
  if(quiet&&!prefs.zone&&!subscription&&!source&&before.length&&prefs.words.length){
   const match=records.find(r=>fits(r,prefs)&&r.found>before[0].found&&r.ts>Date.now()-3600000&&!before.some(y=>y.id===r.id)&&(!prefs.cc||r.cc===prefs.cc)&&(!prefs.onlyCorroborated||r.level==='corroborated')&&matches(r,prefs.words));
   if(match)popMatch(match)
  }
 }catch{
  if(req!==activeReq)return;status(false);if(!records.length||!quiet)list.replaceChildren(el('p','تعذر الاتصال بالموجز.'),btn('إعادة المحاولة',()=>load(),'secondary'))
 }
}
function update(){
 if(document.hidden)return;
 if(view==='map'||prefs.zone&&!subscription)loadGeo();if(view==='map')return;
 if(view==='alerts'||view==='sources'||window.scrollY>300||dialog.open||records.length>35||q.value){
  if(view!=='alerts'){$('new').classList.add('yes');waiting=true}
  api('status').then(stats).catch(()=>status(false));return
 }
 load(false,true)
}
function listen(){
 if('EventSource'in window){
  es=new EventSource('./api/stream');es.onmessage=e=>{if(Number(e.data)!==lastSeq)update()};es.onopen=()=>status(true);es.onerror=()=>status(false)
 }
 setInterval(()=>{if(Date.now()-latestUpdate>30000)update()},20000)
}
document.onvisibilitychange=()=>{if(!document.hidden)update()};
document.querySelectorAll('[data-tab]').forEach(b=>b.onclick=()=>tab(b.dataset.tab));
$('openAlerts').onclick=()=>tab('alerts');$('openSources').onclick=()=>tab('sources');
$('more').onclick=()=>load(true);$('refresh').onclick=()=>view==='alerts'?api('status').then(stats).catch(()=>status(false)):load();
$('update').onclick=()=>{window.scrollTo(0,0);load()};
q.oninput=()=>{clearTimeout(delay);delay=setTimeout(()=>load(),280)};
countries.onchange=()=>{cc=countries.value;load()};
function currentPrefs(){return {zone:$('useGeo').checked?normalizeZone(prefs.zone):null,words:[...new Set($('words').value.split(/[,،\n]/).map(x=>x.trim()).filter(Boolean))].slice(0,40),cc:$('scope').value,onlyCorroborated:$('confirmed').checked}}
function info(){
 $('on').hidden=!!subscription;$('off').hidden=!subscription;
 $('permission').textContent=subscription?'الإشعارات مفعّلة لهذا المتصفح.':window.Notification?.permission==='denied'?'المتصفح يمنع الإشعارات. اسمح بها من إعدادات التطبيق أو الموقع.':'الإشعارات الخارجية متوقفة. فعّلها بعد اختيار تفضيلاتك.';
 $('short').textContent=(subscription?'مفعّلة':'لم تُفعّل إشعارات الجهاز')+' · '+(prefs.zone?rangeText(prefs.zone)+' · ':'')+(prefs.cc?label(prefs.cc):'كل الدول')+(prefs.words.length?' · '+prefs.words.join('، '):'');
}
function feedback(t){$('feedback').textContent=t}
async function save(){await persist(currentPrefs());applied()}
async function persist(p){
 if(subscription)await api('subscribe',{...p,subscription:subscription.toJSON()});
 prefs=p;try{localStorage.setItem(key,JSON.stringify(prefs))}catch{}info()
}
$('save').onclick=async()=>{try{await save();feedback(subscription?'تم تحديث تفضيلات الجهاز.':'تم حفظ التفضيلات داخل الصفحة. فعّل الإشعارات لاستقبالها خارجها.')}catch{feedback('تعذّر حفظ التفضيلات. اختصر عبارات المتابعة وأعد المحاولة.')}};
$('on').onclick=async()=>{
 if(!('Notification'in window&&'PushManager'in window&&'serviceWorker'in navigator)){feedback('للتفعيل على الآيفون، أضف إسناد إلى الشاشة الرئيسية وافتحه من الأيقونة.');return}
 try{
  const permission=await Notification.requestPermission();if(permission!=='granted'){feedback('لم يُمنح إذن الإشعارات.');return}
  feedback('جارٍ تفعيل الإشعارات…');
  registration=await navigator.serviceWorker.ready;
  const publicKey=config.publicKey.replace(/-/g,'+').replace(/_/g,'/');
  subscription=await registration.pushManager.getSubscription()||await registration.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:Uint8Array.from(atob(publicKey),c=>c.charCodeAt(0))});
  await save();feedback('تم التفعيل. اضغط «جرّب التنبيه» لفحص وصوله إلى جهازك.')
 }catch{subscription=null;info();feedback('تعذّر ربط الجهاز بالخادم. تأكد من الإذن ثم أعد المحاولة.')}
};
$('off').onclick=async()=>{
 try{if(subscription){await api('remove',{subscription:subscription.toJSON()});await subscription.unsubscribe()}subscription=null;info();feedback('تم إيقاف الإشعارات وإزالة الاشتراك.')}catch{feedback('تعذّر إيقاف الاشتراك. أعد المحاولة.')}
};
$('test').onclick=async()=>{
 try{
  const candidates=(await api(prefs.zone?'geo':'feed?cc='+encodeURIComponent(prefs.cc))).items;
  let e=candidates.find(i=>fits(i,prefs));
  if(!e&&prefs.zone&&prefs.words.some(w=>/\p{Script=Arabic}/u.test(w))){
   await Promise.allSettled(candidates.filter(i=>fits(i,{...prefs,words:[]})).slice(0,6).map(toArabic.fetchTitle));
   e=candidates.find(i=>fits(i,prefs));
  }
  if(!e){feedback('لا يوجد خبر مطابق ضمن النتائج الحديثة. اختبر المسافة من الخريطة.');return}
  if(!subscription&&!toArabic.available(e))await toArabic.fetchTitle(e);
  if(subscription){await api('test',{id:e.id,subscription:subscription.toJSON()});feedback('قبلت خدمة الدفع طلب الإرسال. راجع مركز الإشعارات واضغط الخبر.')}
  else{feedback('تجربة داخل الصفحة فقط. اضغط على التنبيه أعلى الشاشة لفتح الخبر.');message('تجربة داخل الصفحة · '+e.source,e)}
 }catch{feedback('تعذّرت التجربة. انتظر عشر ثوانٍ وتحقق من تفعيل الجهاز.')}
};
async function init(){
 try{
  config=await api('config');
  for(const [k,v]of Object.entries(config.country))countries.add(new Option(v,k));
  $('scope').innerHTML=countries.innerHTML;$('scope').value=prefs.cc;$('words').value=prefs.words.join('، ');$('confirmed').checked=prefs.onlyCorroborated;
  info();applied();
  const p=new URLSearchParams(location.search);
  tab(['map','sources','alerts','verify'].includes(p.get('tab'))?p.get('tab'):'feed');
  if(view==='feed'&&['direct','primary','social','tg','candidate'].includes(p.get('mode'))){mode=p.get('mode');filters();load()}
  if(view==='sources'&&(p.get('kind')||p.get('role'))){
   kind=Object.hasOwn(kinds,p.get('kind'))?p.get('kind'):'';
   role=['press','agency','public','embassy','official-cap'].includes(p.get('role'))?p.get('role'):'';
   filters();load()
  }
  onpopstate();listen();
  if('serviceWorker'in navigator){
   try{registration=await navigator.serviceWorker.register('./sw.js',{scope:'./'});registration=await navigator.serviceWorker.ready;
    if(registration.pushManager){subscription=await registration.pushManager.getSubscription();
     if(subscription){try{await api('subscribe',{...prefs,subscription:subscription.toJSON()})}catch{subscription=null}}}
    info();if(view==='map')drawNear();
   }catch{feedback('تعذر تهيئة إشعارات هذا المتصفح.')}
  }
 }catch{status(false);list.replaceChildren(btn('إعادة الاتصال',()=>location.reload(),'primary wide'))}
}
init();
