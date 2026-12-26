const $=s=>document.getElementById(s),fmt=n=>Number(n).toLocaleString('en-US');
const names={aj:'الجزيرة',ar:'العربية',sky:'سكاي نيوز عربية'};
const make=(tag,t,c)=>{const v=document.createElement(tag);if(t!=null)v.textContent=t;if(c)v.className=c;return v};
const date=t=>new Date(t+10800000).toISOString().slice(0,19).replace('T',' ').slice(5);
const stamp=t=>make('span',date(t),'time');
const read=async url=>{const r=await fetch('api/'+url,{cache:'no-store'});if(!r.ok)throw Error();return r.json()};
let mode='reviewed',which='',report,until=0,skip=0,request=0;
function link(r,t){
 const a=make('a',t);
 try{const u=new URL(r.url);if(u.protocol==='https:'&&!u.username&&!u.password)a.href=u.href}catch{}
 a.rel='noopener noreferrer';a.target='_blank';return a;
}
function delta(ms){
 if(Math.abs(ms)<1000)return make('b','تعادل');
 let s=Math.round(Math.abs(ms)/1000);
 return make('b',(ms>0?'سبقنا بـ ':'تأخرنا بـ ')+(s>=60?Math.floor(s/60)+' د ':'')+(s%60?s%60+' ث':''),ms>0?'win':'loss');
}
function item(r){
 const d=make('details',null,'entry'),s=make('summary'),bar=make('div',null,'byline');
 bar.append(make('span',names[r.channel]),make('small',r.target.kind==='tg'||r.target.kind==='telegram'?'· تليغرام':'· الموقع'),delta(r.deltaMs));
 const h=make('h3',r.title||r.source.title);
 s.append(bar,h);d.append(s);
 const series=make('div',null,'series'),a=link(r.source),b=link(r.target);
 a.append(make('small','وصول إسناد'),stamp(r.source.received),make('span',r.source.source+' ↗'));
 b.append(make('small','نشر القناة'),stamp(r.target.published),make('span',names[r.channel]+' ↗'));
 series.append(a,b);d.append(series);
 d.append(make('p',r.note||('عنوان القناة · '+r.target.title)));
 if(r.alternate){const b=link(r.alternate,'تاريخ بديل من خريطة الأخبار ↗');const row=make('p',null,'byline');row.append(b,stamp(r.alternate.published),delta(r.alternate.published-r.source.received));d.append(row)}
 return d
}
function routeCard(r){
 const b=make('button',null,'outlet');b.type='button';b.setAttribute('aria-pressed',which===r.channel);b.dataset.channel=r.channel;
 const label=make('div',null,'pair');label.append(make('strong',r.name),make('span',fmt(r.n)+' مقارنة','label'));
 const rail=make('div',null,'rail');for(const n of [r.wins,r.late,r.ties]){const i=make('i');i.style.flex=String(n);rail.append(i)}
 const values=make('div',null,'byline');values.append(make('span','سبق '+fmt(r.wins),'win'),make('span','تأخر '+fmt(r.late),'loss'));if(r.ties)values.append(make('span','تعادل '+r.ties));
 b.append(label,rail,values);b.onclick=()=>{which=which===r.channel?'':r.channel;render()};return b;
}
async function ledger(){
 const id=++request,button=$('more');
 button.disabled=true;
 try{
  const rows=(await read('receipts?until='+until+'&offset='+skip)).items;
  if(id!==request||mode!=='ledger')return;
  for(const r of rows){
   const d=make('div',null,'entry'),h=make('h3'),l=make('div',null,'byline'),a=link(r,r.title+' ↗');a.dir='auto';h.append(a);
   l.append(make('span',r.source),make('small',({direct:'مباشر',mirror:'منقول',archive:'أرشيف'})[r.route]),make('small',r.eligible?'قابل للمقارنة':'خارج المقارنة'));
   const t=make('p',null,'byline');t.append(make('small','استلام'),stamp(r.received),make('small','وقت المصدر'),stamp(r.published));
   d.append(l,h,t);$('entries').append(d)
  }
  skip+=rows.length;button.hidden=rows.length<60;
  if(!skip)$('entries').append(make('p','بانتظار أول مادة جديدة تُسجّل بعد التحديث.'));
 }catch{$('status').textContent='تعذر تحميل السجل'}finally{button.disabled=false}
}
function render(){
 if(!report)return;
 const a=mode==='reviewed',b=mode==='ledger';
 document.querySelectorAll('[data-v]').forEach(el=>el.setAttribute('aria-pressed',el.dataset.v===mode));
 $('entries').replaceChildren();$('cards').replaceChildren();$('more').hidden=true;$('reset').hidden=!which;
 $('heading').textContent=b?'أحدث المواد':which?names[which]:a?'المقارنات المراجَعة':'للمراجعة';
 $('raw').href=b?'api/receipts':'api/benchmark';
 if(b){
  $('summary').textContent='استلام الخادم لكل رابط ومسار ومصدر. وقت المصدر قد يختلف عن ساعة الوصول. آخر لقطة عند فتح السجل.';
  skip=0;until=Date.now()+1000;ledger();return;
 }
 $('summary').textContent=a?'عينة مختارة من ٧ أخبار يوم ٢٦ ديسمبر ٢٠٢٦. اضغط اسم القناة لتصفية النتائج. حجم العينة ما يكفي لتقدير متوسط السبق.':'آخر ٢٤ ساعة أو مدة السجل المتاحة. تشابه العناوين ترشيح للمراجعة. لا يدخل في العينة المراجَعة.';
 for(const r of (a?report.audited:report.channels))$('cards').append(routeCard(r));
 const pairs=report[mode].filter(v=>!which||v.channel===which);
 if(!pairs.length)$('entries').append(make('p','لم نجد مطابقة تستوفي الشروط حتى الآن. غياب المطابقة لا يعني التعادل.'));
 for(const pair of pairs)$('entries').append(item(pair));
 if(!a&&pairs.length===75)$('entries').append(make('p','نعرض آخر ٧٥ ترشيحاً.'));
}
async function update(){
 try{
  const r=await read('benchmark');report=r;
  $('n').textContent=fmt(r.n);$('since').textContent=r.since?'منذ '+date(r.since):'بداية القياس';
  $('status').textContent=(r.failures?'تعذّر تسجيل '+r.failures+' مادة · ':'')+'تحديث '+date(r.asOf).slice(-8);
  $('polls').replaceChildren();
  for(const p of r.polls){
   const row=make('div',null,'poll');
   row.append(link(p,names[p.channel]+' · '+(p.url.includes('t.me/')?'تليغرام':p.url.includes('sitemap')?'خريطة الأخبار':'RSS')+' ↗'),make('span',(p.quarantine?'توقيت مستبعد · ':'')+(({live:'مواد حديثة',error:'خطأ',restricted:'مقيّد',old:'قديم',empty:'دون مواد'})[p.state]||'انتظار')),p.at?stamp(p.at):make('small','انتظار'));$('polls').append(row);
  }
  if(!document.querySelector('#entries>*')||mode==='suggestions'&&!document.querySelector('.entry[open]'))render();
 }catch{$('status').textContent='تعذّر التحديث · أعد المحاولة'}
}
$('more').onclick=ledger;$('reset').onclick=()=>{which='';render()};
for(const b of document.querySelectorAll('[data-v]'))b.onclick=()=>{mode=b.dataset.v;which='';render()};
update();setInterval(()=>{if(!document.hidden)update()},45000);