'use strict';
// Identify explicit citation cues, never infer independent confirmation or fetch a referenced URL.
const {annotate}=require('./_esnad-x-sources');
const {fold}=require('../esnad-ui/model');
const directory=[
 ['ina','وكالة الأنباء العراقية','https://ina.iq/',/وكالة الانباء العراقية|وكاله الانباء العراقيه|وكالة الانباء العراقيه/],
 ['imn','شبكة الإعلام العراقي','https://news.imn.iq/',/شبكة الاعلام العراقي/],
 ['ambassador','السفير العراقي لدى إيران','https://x.com/Yaserhojjaj',/ياسر (?:عبد الزهراء |عبدالزهراء )?الحجاج|سفير العراق (?:لدي ايران|في طهران)|السفير العراقي (?:لدي ايران|في (?:ايران|طهران))/],
 ['iraqpm','المكتب الإعلامي لرئيس الوزراء العراقي','https://pmo.iq/',/المكتب الاعلامي لرئيس (?:مجلس )?الوزراء العراقي/],
 ['mayadeen','الميادين','https://www.almayadeen.net/',/(?:^| )الميادين(?: |$)/],
 ['nina','الوكالة الوطنية العراقية للأنباء','https://www.ninanews.com/',/الوكالة الوطنية العراقية للانباء/],
 ['irna','إرنا','https://ar.irna.ir/',/وكالة (?:الانباء الايرانية|الجمهورية الاسلامية للانباء|ارنا)/],
 ['kuna','وكالة الأنباء الكويتية','https://www.kuna.net.kw/',/وكالة الانباء الكويتية|(?:^| )كونا(?: |$)/],
 ['spa','وكالة الأنباء السعودية','https://www.spa.gov.sa/',/وكالة الانباء السعودية/],
 ['qna','وكالة الأنباء القطرية','https://qna.org.qa/',/وكالة الانباء القطرية/],
 ['wam','وكالة أنباء الإمارات','https://www.wam.ae/',/وكالة انباء الامارات/],
 ['oman','وكالة الأنباء العمانية','https://omannews.gov.om/',/وكالة الانباء العمانية/],
 ['anadolu','الأناضول','https://www.aa.com.tr/ar',/وكالة الاناضول|الاناضول للانباء/],
 ['afp','فرانس برس','https://www.afp.com/',/فرانس برس|وكالة الصحافة الفرنسية|\bafp\b/],
 ['reuters','رويترز','https://www.reuters.com/',/رويترز|\breuters\b/],
 ['ap','أسوشيتد برس','https://apnews.com/',/اسوشي[يت]+د برس|اسوشييتد برس|\bassociated press\b/],
 ['mofaqa','وزارة الخارجية القطرية','https://mofa.gov.qa/',/الخارجية القطرية/],
 ['mofaom','وزارة الخارجية العُمانية','https://www.fm.gov.om/ar/',/الخارجية العمانية/],
 ['mofaiq','وزارة الخارجية العراقية','https://mofa.gov.iq/',/الخارجية العراقية/],
 ['kwmoi','وزارة الداخلية الكويتية','https://www.moi.gov.kw/main/',/الداخلية الكويتية/],
 ['mofakw','وزارة الخارجية الكويتية','https://www.mofa.gov.kw/',/الخارجية الكويتية/],
 ['un','الأمم المتحدة','https://press.un.org/',/الامم المتحدة|\bunited nations\b/],
 ['who','منظمة الصحة العالمية','https://www.who.int/',/منظمة الصحة العالمية|\bworld health organization\b/],
];
function citations(title,description='',self=''){
 const a=fold(title),b=fold(description);
 const result=[];
 for(const [id,name,url,re] of directory){
   if(id===self)continue;
   const head=re.exec(a),body=!head&&re.exec(b),m=head||body;
   if(!m)continue;
   const before=(head?a:b).slice(Math.max(0,m.index-60),m.index);
   const explicit=/(?:نقلا عن|حسب|وفقا ل|وفق ما (?:ذكرته|اوردته|نقلته)|اعلن[ت]?|قال[ت]?|ذكر[ت]?|نقل[ت]?|افاد[ت]?|اورد[ت]?|اكد[ت]?|بحسب|لدي|اصدر[ت]?|according to|reported by) (?:\S+ ){0,3}$/.test(before);
   result.push({id,name,url,basis:head?'headline':'feed',explicit});
   if(result.length===5)break;
 }
 return result;
}
function enrich(items){
 for(const r of items)for(const e of r.evidence){
   annotate(e,r.title);
   if(!e.mentions){
     const found=citations(r.title,'',e.deskId);
     if(found.length)e.mentions=found;
   }
 }
 return items;
}
module.exports={citations,enrich};
