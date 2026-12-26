/* Standalone review queue for First Alert. No DOM, storage, network or push side effects. */
(function(root){
  'use strict';
  const server=typeof module!=='undefined'&&module.exports;
  const {link,fold,earthquakes,time}=server?require('./model.js'):root.Esnad;
  const HOUR=3600000;
  const rules=[
    ['maritime',/استهداف (?:سفين|ناقل|زورق|ميناء)|(?:تعرض|اصاب)[^،]{0,20}(?:سفينة|ناقلة)[^،]{0,30}(?:هجوم|قصف|اصابة)|تسرب نفطي|نداء استغاثة|جنحت سفينة|جنوح (?:ال)?سفين|قرصنة بحرية|\b(?:oil spill|distress call|maritime piracy|(?:ship|vessel|tanker) (?:was )?(?:hit|attacked|aground|hijacked)|attack on (?:a |the )?(?:vessel|tanker|ship))\b/],
    ['safety',/انفجار|انفجارات|حريق|حرائق|اخلاء|انهيار|تصادم|تحطم|غرق|صاروخ|صواريخ|قصف|غارات|غارة|اعتراض|ارهاب|مسيّ?رات|هجوم|هجمات|\b(blast|explosion|fire|evacuat\w*|crash|collaps\w*|missile\w*|attack\w*|drone\w*|intercept\w*)\b/],
    ['disruption',/انقطاع|تعليق الرحلات|اغلاق|اغلقت|تعطل|توقف الملاحة|تعليق الملاحة|تعليق حركة|وقف حركة|اغلاق المجال الجوي|\b(outage|shutdown|closed|closure|disruption|grounded|suspended|blockade)\b/],
    ['weather',/عاصفة|عواصف|اعصار|فيضان|فيضانات|سيول|امطار غزيرة|تسونامي|زلزال|زلازل|\b(flood\w*|storm\w*|hurricane\w*|tsunami|earthquake\w*)\b/],
    ['cyber',/اختراق|تسريب بيانات|برمجيات فدية|هجوم سيبراني|\b(ransomware|breach|cyberattack\w*|data leak)\b/]
  ];
  // Keep explanatory and retrospective coverage searchable outside the queue.
  const contextOnly=/^(?:لماذا |كيف |راي |تحليل |هل يمكن |why |how to |analysis |opinion )|التنبو بالزلازل|التنبؤ بالزلازل|العام الماضي|تمرين وهمي|تمرين محاكاة|الذكري السنوية|\b(?:earthquake prediction|predict earthquakes|last year|anniversary of|simulation exercise)\b/;
  function signals(items,now=Date.now()){
    const queue=[];
    for(const r of items||[]){
      if(!r?.id||!Array.isArray(r.evidence)||!Array.isArray(r.tags))continue;
      const evidence=r.evidence.filter(e=>e&&link(e.url)&&Number.isFinite(e.at)&&e.at<=now&&e.at>=now-6*HOUR);
      if(!evidence.length)continue;
      const envelope=fold([r.title,r.en].filter(Boolean).join(' '));
      const reasons=rules.filter(([,re])=>re.test(envelope)).map(([id])=>id);
      const directPoint=r.tags.includes('quake')&&evidence.some(e=>e.mode==='event'&&
        link(e.url).startsWith('https://earthquake.usgs.gov/earthquakes/eventpage/'))&&
        Number.isFinite(r.lat)&&Math.abs(r.lat)<=90&&Number.isFinite(r.lon)&&Math.abs(r.lon)<=180;
      if(!directPoint&&contextOnly.test(envelope))continue;
      if(directPoint)reasons.unshift('seismic');
      if(!reasons.length)continue;
      const at=Math.max(...evidence.map(e=>e.at));
      queue.push({itemId:r.id,at,expiresAt:at+6*HOUR,reasons,
        status:r.conflict?'conflict':directPoint?'sensor':evidence.every(e=>e.social)?'social':'review',
        point:directPoint?{lat:r.lat,lon:r.lon}:null});
    }
    return queue.sort((a,b)=>b.at-a.at||a.itemId.localeCompare(b.itemId));
  }
  // Evaluate at display time too. A service worker may return a cached HTTP 200.
  function forPwa(feed,quakes,now=Date.now()){
    const newsFresh=Number.isFinite(feed?.checked)&&feed.checked<=now+60000&&now-feed.checked<=5*60000;
    const t=time(quakes?.updated);
    const seismicFresh=!!t&&t<=now+60000&&now-t<=5*60000;
    const items=[...(newsFresh&&Array.isArray(feed?.items)?feed.items:[]),...(seismicFresh?earthquakes(quakes,now):[])];
    const index=new Map(items.map(r=>[r.id,r]));
    const alerts=signals(items,now).map(s=>{
      const r=index.get(s.itemId);
      const sources=r.evidence.filter(e=>link(e?.url)&&Number.isFinite(e.at)&&e.at<=now&&e.at>=now-6*HOUR)
        .map(e=>({...e,url:link(e.url)})).sort((a,b)=>b.at-a.at);
      return {
        id:'early-'+s.itemId,title_ar:r.title,title_en:r.en||'',timestamp:new Date(s.at).toISOString(),
        source_primary:sources[0].source,url_primary:sources[0].url,evidence:sources,
        link_count:new Set(sources.map(e=>e.url)).size,review_status:s.status,reasons:s.reasons,
        expires_at:new Date(s.expiresAt).toISOString(),countries:r.countries||[],tags:r.tags,
        lat:s.point?.lat??null,lon:s.point?.lon??null,geo_precision:s.point?'point':'unknown',
        is_pushed_notification:false
      };
    });
    return {alerts,newsFresh,seismicFresh};
  }
  const api={signals,forPwa};
  if(server)module.exports=api;else root.EsnadSignals=api;
})(globalThis);
