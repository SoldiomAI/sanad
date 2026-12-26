/* Standalone review queue for First Alert. No DOM, storage, network or push side effects. */
(function(root){
  'use strict';
  const server=typeof module!=='undefined'&&module.exports;
  const {link,fold,earthquakes,time}=server?require('./model.js'):root.Esnad;
  const HOUR=3600000;
  const rules=[
    ['maritime',/استهداف (?:ال)?(?:سفين|ناقل|زورق|ميناء)|(?:تعرض|اصاب).{0,20}(?:سفينة|ناقلة).{0,30}(?:هجوم|قصف|اصابة)|تسرب نفطي|نداء استغاثة|جنحت (?:ال)?سفينة|جنوح (?:ال)?سفين|قرصنة بحرية|\b(?:oil spill|distress call|maritime piracy|(?:ship|vessel|tanker) (?:was )?(?:hit|attacked|aground|hijacked)|attack on (?:a |the )?(?:vessel|tanker|ship))\b/],
    ['safety',/انفجار|حريق|حرائق|اخلاء|انهيار|تصادم|تحطم|غرق|صاروخ|صواريخ|قصف|غارات|غارة|اعتراض|ارهاب|مسيرات|هجوم|هجمات|تقتحم|اقتحام|\b(blast|explosion|fire|evacuat\w*|crash|collaps\w*|missile\w*|attack\w*|raids?|drone\w*|intercept\w*)\b/],
    ['disruption',/انقطاع|تعليق الرحلات|اغلاق|اغلقت|تعطل|توقف الملاحة|تعليق الملاحة|تعليق حركة|وقف حركة|اغلاق المجال الجوي|\b(outage|shutdown|closed|closure|disruption|grounded|suspended|blockade)\b/],
    ['weather',/عاصفة|عواصف|اعصار|فيضان|فيضانات|سيول|امطار غزيرة|تسونامي|زلزال|زلازل|\b(flood\w*|storm\w*|hurricane\w*|tsunami|earthquake\w*)\b/],
    ['cyber',/اختراق|تسريب بيانات|برمجيات فدية|هجوم سيبراني|\b(ransomware|breach|cyberattack\w*|data leak)\b/]
  ];
  // Suppress background coverage in the review queue only. Keep the original
  // report searchable and preserve a separately asserted incident or warning.
  const background=[
    /^(?:لماذا|كيف|راي|تحليل|هل يمكن|حصاد|في مثل هذا اليوم|why|how to|analysis|opinion|on this day|(?:a |the )?year in review) /,
    /التنب[وؤ] بالزلازل|العام الماضي|الذكري السنوية|ذكري مرور|\b(?:earthquake prediction|predict earthquakes|last year|anniversary of|years? ago|retrospective)\b/,
    /(?:لبحث|لمناقشة|احتمالات|احتمال|سيناريو) (?:وقوع )?(?:ال)?(?:هجوم|استهداف|اغلاق)|تدين (?:ال)?(?:هجوم|هجمات|اعتداءات)|\b(?:condemns? (?:the )?attacks?|to discuss (?:targeting|attacks?)|prospects of military action)\b/,
    /^بعد (?:استهداف|جنوح|غرق) (?:ال)?(?:سفين|ناقل).{0,90}(?:اعادة|عودة) (?:البحارة|الطاقم)|\bafter (?:targeting|attack on|sinking of).{0,90}(?:returning|repatriation of) .{0,30}(?:sailors|crew)\b/
  ];
  const drill=/(?:تمرين|تدريب|مناورة|تجربة) (?:وهمي|محاكاة|افتراضي|اخلاء|للاخلاء|لمواجهة|لمكافحة)|(?:حريق|اخلاء|هجوم) (?:وهمي|افتراضي)|\b(?:simulation exercise|mock (?:attack|fire|evacuation)|(?:fire|evacuation|disaster|earthquake|oil spill) drills?|simulated (?:attack|spill|fire))\b/;
  const actual=/حريق حقيقي|اندلاع حريق|انفجار حقيقي|\b(?:real|actual) (?:fire|attack|explosion)|fire breaks out\b/;
  // Match denials of an event, not a denial of responsibility or injuries.
  const denial=/(?:^| )(?:لا صحة ل|[وف]?(?:ينفي|تنفي|نفت|نفي|ننفي|يكذب|تكذب|عدم|لم يحدث|لا يوجد|لا توجد|لا|ماكو) |(?:denies|deny|denied|no evidence of|no reports of|no|false reports? of) )/g;
  const incident=/^(?:(?:صحة|الانباء|الاخبار|ما|يتداول|المتداول|بشان|عن|حول|وقوع|وجود|حدوث|اي|الاشاعات|شائعة|reports?|claims?|rumou?rs?|of|that|there|was|an?|any|the|actual|major|power|port|oil|ship|tanker|missile|drone) ){0,7}(?:(?:ال)?(?:استهداف|هجوم|انفجار|تسرب|اغلاق|حريق|قصف|تعطل|اخلاء|انقطاع|جنوح|اختراق|تسريب|سقوط صاروخ)|(?:attack|explosion|spill|closure|fire|outage|breach|shutdown|earthquake)\b)/;
  function deniesIncident(s){
    for(const m of s.matchAll(denial)){
      if(incident.test(s.slice(m.index+m[0].length)))return true;
    }
    return false;
  }
  const sports=/كرة القدم|المنتخب|الدوري|المباراة|مباراة|هداف|المدرب|\b(?:football|soccer|striker|coach|match|league)\b/;
  function contextualText(s){
    // Remove only the ambiguous phrase so an actual incident in the same
    // sentence, e.g. "match suspended after stadium fire", can still surface.
    if(sports.test(s))s=s.replace(/خط (?:ال)?هجوم\S*|الهجوم علي (?:المدرب|اللاعب)|هجوم (?:الفريق|المنتخب|نادي)|\b(?:strengthen(?:s|ing)? (?:their |the |its )?attack|attacking|interceptions?|suspended|on fire|under fire)\b/g,' ');
    return s
      .replace(/(?:انهيار|انفجار) (?:اسعار|سعر|البورصة|الاسهم|المؤشر|سوق الاسهم)|اغلاق (?:البورصة|السوق المالي|المؤشر|جلسة التداول)|(?:لن|لا) تعطل (?:عملي|مسيرتي|خططي)(?: |$)|استغرق\S*/g,' ')
      .replace(/\b(?:stock market|markets?|stocks?|shares?|prices?|oil|gold|bitcoin|crypto) (?:crash(?:es|ed)?|collapse[ds]?|closed|closure|suspended)\b/g,' ')
      .replace(/\b(?:fire (?:station|department|brigade|extinguisher)|under fire for|avoid (?:our |their )?fire)\b/g,' ')
      .replace(/\b(?:troops|forces|protesters|police|soldiers) storm(?:s|ed|ing)?\b/g,'raid');
  }
  function reviewText(value,conflict){
    return cleanClauses(value).map(s=>{
      if(background.some(re=>re.test(s))||(drill.test(s)&&!actual.test(s))||(!conflict&&deniesIncident(s)))return '';
      return contextualText(s);
    }).filter(Boolean);
  }
  function cleanClauses(value){
    // Keep numbers, names and URLs in the source text but ignore links when
    // matching. Do not combine fragments across a language boundary.
    return String(value||'').slice(0,1500).replace(/https?:\/\/\S+/gi,' ')
      .split(/[;؛]|(?:^|[\s،,])(?:but|however|while|لكن|ولكن|بينما|و[اأ]كدت|وتؤكد|فيما [اأ]كدت)\s+/iu)
      .map(s=>fold(s).replace(/^(?:عاجل|urgent|breaking news|breaking) /,'')).filter(Boolean);
  }
  function signals(items,now=Date.now()){
    const queue=[];
    for(const r of items||[]){
      if(!r?.id||!Array.isArray(r.evidence)||!Array.isArray(r.tags))continue;
      const evidence=r.evidence.filter(e=>e&&link(e.url)&&Number.isFinite(e.at)&&e.at<=now&&e.at>=now-6*HOUR);
      if(!evidence.length)continue;
      const clauses=[...reviewText(r.title,r.conflict),...reviewText(r.en,r.conflict)];
      const reasons=rules.filter(([,re])=>clauses.some(s=>re.test(s))).map(([id])=>id);
      const directPoint=r.tags.includes('quake')&&evidence.some(e=>e.mode==='event'&&
        link(e.url).startsWith('https://earthquake.usgs.gov/earthquakes/eventpage/'))&&
        Number.isFinite(r.lat)&&Math.abs(r.lat)<=90&&Number.isFinite(r.lon)&&Math.abs(r.lon)<=180;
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
