'use strict';
// Profiles for the existing V4 filtered stream. No API requests or rule
// registration. A post linked by aggregator is not a live X stream.
const profiles=[
 ['yaserhojjaj','السفير العراقي لدى إيران','issuer','https://x.com/Yaserhojjaj/status/2136723631010893828'],
 ['mew_kwt','وزارة الكهرباء والماء والطاقة المتجددة الكويتية','issuer','https://www.mew.gov.kw/ar/media-center/newsonly'],
 ['moi_kuw','وزارة الداخلية الكويتية','issuer','https://www.moi.gov.kw/main/'],
 ['centralbank_kw','بنك الكويت المركزي','issuer','https://www.cbk.gov.kw/ar/cbk-news/announcements-and-press-releases/press-releases'],
 ['mofaqatar_ar','وزارة الخارجية القطرية','issuer','https://mofa.gov.qa/latest-articles/البيانات-الرسمية'],
 ['mofauae','وزارة الخارجية الإماراتية','issuer','https://www.mofa.gov.ae/ar-AE/MediaHub/News'],
 ['qatarnewsagency','وكالة الأنباء القطرية','agency','https://qna.org.qa/'],
 ['iraqmedianet','شبكة الإعلام العراقي','media','https://news.imn.iq/'],
];
const X_ALLOWED_USERS=profiles.map(p=>p[0]).join(',');
const filter={value:'('+profiles.map(p=>'from:'+p[0]).join(' OR ')+') -is:retweet -is:reply -is:quote',tag:'esnad-sources-42'};
function annotate(e,title){
 const m=/^https:\/\/x\.com\/([a-z0-9_]{1,15})\/status\/\d+$/.exec(e.url);
 if(!m)return;
 const p=profiles.find(a=>a[0]===m[1]);
 if(!p)return;
 e.source=p[1]+' · @'+p[0];
 e.accountLink=true;
 if(/^(?:RT\b|إعادة نشر|نقلا عن)/i.test(title)){e.forwarded=true;return;}
 if(e.origin==='ESNAD · Direct'&&e.mode==='source')e.role=p[2];
}
module.exports={profiles,X_ALLOWED_USERS,filter,annotate};
