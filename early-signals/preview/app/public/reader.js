// Do not use translations as evidence, and never render publisher text as markup.
export function reader({api,el,btn,a}){
 const memo=new Map(),pending=new Map(),watch=new WeakMap();
 const arabic=t=>/[\u0621-\u064a]/.test(t)&&!/[پچگژٹڈڑںےکھی]/u.test(t)&&
  (t.match(/\p{Script=Arabic}/gu)?.length||0)>=(t.match(/\p{L}/gu)?.length||1)*.55;
 function name(code){
  if(!code)return '';
  try{return new Intl.DisplayNames(['ar'],{type:'language'}).of(code)}catch{return ''}
 }
 function available(e){return arabic(e.title)?e.title:memo.get(e.id)||e.titleAr||''}
 function fetchTitle(e){
  if(!pending.has(e.id))pending.set(e.id,api('arabic?id='+encodeURIComponent(e.id)).then(r=>{
   if(r.title){memo.set(e.id,r.title);if(memo.size>500)memo.delete(memo.keys().next().value)}
   return r.title;
  }).catch(()=>'').finally(()=>pending.delete(e.id)));
  return pending.get(e.id)
 }
 const observer='IntersectionObserver'in window?new IntersectionObserver(entries=>{
  for(const x of entries)if(x.isIntersecting){
   observer.unobserve(x.target);const e=watch.get(x.target);
   if(e)fetchTitle(e).then(t=>{
    x.target.textContent=t||e.title;x.target.dir=t?'rtl':'auto';x.target.classList.remove('loadingTitle')
   });
  }
 },{rootMargin:'180px'}):null;
 function cardTitle(e){
  const h=el('h3',available(e)||e.title);h.dir=available(e)?'rtl':'auto';
  if(!available(e)&&observer){
   h.textContent='جارٍ التعريب…';h.classList.add('loadingTitle');watch.set(h,e);observer.observe(h)
  }
  return h
 }
 function forget(node){node.querySelectorAll('.loadingTitle').forEach(h=>observer?.unobserve(h))}
 function render(e,h,box,sourceLinks){
  const orig=el('details',null,'original'),origName=el('summary','العنوان الأصلي');
  const t=el('p',e.title);t.dir='auto';orig.append(origName,t);
  const foreign=!arabic(e.title);
  const copy=el('div',null,'briefCopy');box.append(copy);if(foreign)box.append(orig);
  async function run(){
   h.textContent=available(e)||(foreign?'جارٍ ترجمة العنوان…':e.title);h.dir=available(e)?'rtl':'auto';
   copy.replaceChildren(el('p','جارٍ مراجعة المادة لإعداد الموجز…','loadBrief'));
   let r;
   try{r=await api('brief?id='+encodeURIComponent(e.id))}catch{}
   if(!box.isConnected)return;
   h.textContent=r?.title||available(e)||e.title;h.dir=r?.title||available(e)?'rtl':'auto';
   if(r?.title){
    memo.set(e.id,r.title);
    for(const x of sourceLinks)if(x.id===e.id){x.link.textContent=r.title+' ↗';x.link.dir='rtl'}
    document.querySelectorAll('[data-id="'+e.id+'"] h3').forEach(x=>{observer?.unobserve(x);x.textContent=r.title;x.dir='rtl';x.classList.remove('loadingTitle')});
   }
   if(foreign&&r?.language)origName.textContent='العنوان الأصلي · '+name(r.language);
   copy.replaceChildren();
   const title=el('div',null,'rubric');
   title.append(el('b','موجز الخبر'),el('span',({article:'من نص المقال',feed:'من موجز المصدر',description:'من وصف الناشر',title:'العنوان فقط'})[r?.basis]||''));
   copy.append(title);
   if(r?.lines?.length){
    const lines=el('ul');for(const v of r.lines)lines.append(el('li',v));copy.append(lines)
   }else if(r&&!r.translationFailed)copy.append(el('p','المتاح من هذا المصدر هو العنوان فقط. افتح الأصل للتفاصيل.'));
   for(const z of r?.more||[]){
    copy.append(el('b',e.level==='disputed'?'رواية تحتاج إلى مقارنة':'من تغطية أخرى'),a(z.url,z.source+' · '+z.title+' ↗'));
    for(const x of sourceLinks)if(x.id===z.id)x.link.textContent=z.title+' ↗'
   }
   if(r?.automatic)copy.append(el('small','ترجمة آلية إلى العربية · راجع الأصل للأسماء والأرقام'));
   if(!r||r.translationFailed){
    copy.append(el('p','تعذّر إكمال التعريب حالياً. يبقى النص الأصلي متاحاً.'),btn('إعادة المحاولة',run,'secondary'))
   }
  }
  run()
 }
 return {cardTitle,forget,render,available,fetchTitle}
}
