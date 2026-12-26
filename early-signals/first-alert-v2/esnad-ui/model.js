/* Shared normalizer for the edge response and the browser's static fallback. */
(function (root) {
  'use strict';
  const clean = (value, n=520) => typeof value === 'string' ?
    value.replace(/[\u0000-\u001f\u007f\u200b-\u200f\u202a-\u202e\u2066-\u2069]/g,' ').replace(/\s+/g,' ').trim().slice(0,n) : '';
  const fold = value => clean(value,4096).normalize('NFKC').toLowerCase()
    .replace(/[\u064b-\u065f\u0670\u0640]/g,'').replace(/[أآإٱ]/g,'ا').replace(/ى/g,'ي')
    .replace(/[^\p{L}\p{N}]+/gu,' ').trim();
  function cleanHeadline(raw){
    const title=clean(raw).replace(/%(?:0[ad]|20)/ig,' ').replace(/%23/ig,'#').trim();
    const norm=fold(title);
    if(!norm || /^(?:https?:|www\.)/i.test(title) ||
       /^(?:unknown|untitled|(?:test|demo|placeholder)(?: alert)?|n a|kuna news agency|بدون عنوان|تنبيه تجريبي)$/.test(norm))return '';
    return title;
  }
  const time = x => typeof x==='string' && /^\d{4}-\d\d-\d\dT\d\d:\d\d(?::\d\d(?:\.\d+)?)?(?:Z|[+-]\d\d:\d\d)$/i.test(x)
    && Number.isFinite(Date.parse(x)) ? Date.parse(x) : null;
  const gcc = ['kw','sa','bh','ae','qa','om'];
  const names = {
    kw:/الكويت|كويتي|الشويخ|الاحمدي|\bkuwait\w*|shuwaikh|al ahmadi/,
    sa:/السعودي|الرياض(?: |$)|\bsaudi\w*|\briyadh\b/,
    ae:/الامارات|ابوظبي|ابو ظبي|دبي|\b(uae|emirates|abu dhabi|dubai)\b/,
    bh:/البحرين|المنامة|\bbahrain\w*|\bmanama\b/,
    qa:/(?:^| )قطر(?:ية|ي| |$)|الدوحة|\bqatar\w*|\bdoha\b/,
    om:/سلطنة عمان|مسقط(?! راس)|\b(oman|omani|muscat)\b/,
    iq:/العراق|بغداد|البصرة|\biraq\w*|\bbaghdad\b/,
    ir:/ايران|طهران|\biran\w*|\btehran\b/,
    eg:/مصر|القاهرة|\b(egypt\w*|cairo)\b/,
    lb:/لبنان|بيروت|\b(lebanon|lebanese|beirut)\b/,
    sy:/سوريا|سورية|دمشق|\b(syria\w*|damascus)\b/,
    jo:/الاردن|\b(jordan|jordanian)\b/,
    sd:/السودان|الخرطوم|\b(sudan|sudanese|khartoum)\b/,
    ye:/اليمن|صنعاء|\byemen\w*/,
  };
  const topics = {
    maritime:/ملاح[ية]|بحري|تسرب نفطي|نداء استغاثة|باب المندب|البحر الاحمر|خليج عدن|ميناء|مواني|سفين|سفن|ناقل[ةا]|هرمز|المضيق|خفر السواحل|\b(maritime|naval|warships?|gulf of aden|oil spill|distress call|red sea|bab el mandeb|ships?|navy|ports?|vessels?|tankers?|hormuz|shipping|coast guard)\b/,
    cyber:/سيبران|اختراق|برمجي[اة] خبيث|ثغر[ةا]|تسريب بيانات|\b(cyber\w*|cve|hacker\w*|ransomware|malware|breach|vulnerabilit\w*)\b/,
    business:/اقتصاد|بورص|الاسهم|النفط|الاستثمار|اسعار|\b(stocks?|prices?|energy|oil|econom\w*|market\w*|investment\w*)\b/,
    tech:/ذكاء اصطناعي|الذكاء الاصطناعي|تقني[اة]|تكنولوجيا|\b(ai|technology|artificial intelligence|openai|robot\w*)\b/,
  };
  function link(raw) {
    if(typeof raw!=='string'||raw.length>4096||!/^(https?):\/\//i.test(raw))return '';
    try {
      const u=new URL(raw);
      u.hostname=u.hostname.replace(/\.+$/,'');
      if(u.username||u.password||u.port||!u.hostname.includes('.')||/^(?:[\d.]+)$/.test(u.hostname)||
         /(^|\.)(isnad\.news|local|localhost|onion|internal)\.?$/.test(u.hostname)||
         (u.pathname==='/'&&!u.search))return '';
      u.hash='';
      for(const k of [...u.searchParams.keys()]) if(/^(utm_|fbclid$|gclid$)/i.test(k))u.searchParams.delete(k);
      if(u.pathname==='/'&&!u.search)return '';
      // This rolling index is shared by unrelated alerts and is not evidence
      // for an individual incident. Keep direct advisories and documents.
      if(/(^|\.)ukmto\.org$/.test(u.hostname)){
        const path=decodeURIComponent(u.pathname).replace(/\/+/g,'/').replace(/\/$/,'').toLowerCase();
        if(!path||path==='/indian-ocean'||path==='/indian-ocean/recent-incidents')return '';
      }
      if(/(^|\.)(t\.me|telegram\.me)$/.test(u.hostname)){
        const m=u.pathname.match(/^\/(?:s\/)?([a-z0-9_]{3,40})\/(\d+)\/?$/i);
        if(!m)return '';
        return 'https://t.me/'+m[1].toLowerCase()+'/'+m[2];
      }
      if(/(^|\.)(twitter\.com|x\.com)$/.test(u.hostname)){
        const m=u.pathname.match(/^\/([a-z0-9_]+)\/status\/(\d+)(?:\/|$)/i);
        if(!m)return '';
        return 'https://x.com/'+m[1].toLowerCase()+'/status/'+m[2];
      }
      if(/(^|\.)bsky\.app$/.test(u.hostname)){
        if(!/^(?:www\.)?bsky\.app$/.test(u.hostname))return '';
        const m=u.pathname.match(/^\/profile\/([^/]+)\/post\/([a-zA-Z0-9_-]+)\/?$/);
        if(!m)return '';
        const account=decodeURIComponent(m[1]);
        const did=/^did:(?:plc|web):[a-zA-Z0-9._:-]+$/.test(account);
        if(!did&&!/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z][a-z0-9-]*[a-z0-9]$/i.test(account))return '';
        return 'https://bsky.app/profile/'+(did?account:account.toLowerCase())+'/post/'+m[2];
      }
      return u.href;
    } catch {return '';}
  }
  // Short local identifiers for UI state only. Every evidence link stays intact.
  function key(s){
    let a=17,b=31;
    for(const c of s){a=(Math.imul(a,31)+c.codePointAt(0))>>>0;b=(Math.imul(b,16777619)^c.codePointAt(0))>>>0;}
    return a.toString(36)+'-'+b.toString(36);
  }
  const array = x=>Array.isArray(x)?x:[];
  function build(inputs,now=Date.now()){
    const result=[],health=[],byURL=new Map(),byHeadline=new Map();
    for(const input of inputs){
      const {name,kind,payload:p}=input;
      const updated=time(p?.updated??p?.updated_utc??p?.generated_at??p?.updated_at);
      const status={name,kind,updated,ok:false,received:0,accepted:0};
      health.push(status);
      if(!p||!updated||updated>now+60000||updated<now-72*3600000){status.updated=null;continue;}
      function add(item){
        status.received++;
        const url=link(item.url),title=cleanHeadline(item.title),en=cleanHeadline(item.en),at=time(item.at);
        if(!url||!title||/^(?:kcg-(?:near|cna)|demo|test|placeholder)(?:[-_:]|$)/i.test(clean(item.id))||
           (item.original&&!cleanHeadline(item.original))||
           (at && (at>now+60000||at>updated+60000||at<now-72*3600000)))return;
        const u=new URL(url),host=u.hostname.replace(/^www\./,'');
        const account=['t.me','x.com','bsky.app'].includes(host);
        const social=account||item.social===true;
        if((social||kind==='pulse'||kind==='wire')&&!at)return;
        // Channel handles and source labels can disagree. Prefer the linked account.
        const source=account?host+'/@'+u.pathname.split('/')[host==='bsky.app'?2:1]:kind==='pulse'?host:clean(item.source,100)||host;
        const evidence={url,source,at,origin:name,mode:item.mode||'observed',social,grade:clean(item.grade,40)};
        const normal=fold(title),headline=normal.length>=32&&!social?normal:'';
        let record=byURL.get(url)||headline&&byHeadline.get(headline);
        if(!record){
          record={id:key(url),title,en,at,countries:[],tags:[],evidence:[],conflict:false};
          result.push(record);
        }
        status.accepted++;
        byURL.set(url,record);
        if(headline)byHeadline.set(headline,record);
        if(!record.en&&en)record.en=en;
        const previous=record.evidence.find(e=>e.url===url);
        if(!previous)record.evidence.push(evidence);
        else if(item.mode==='published'&&at&&previous.mode!=='published'){
          Object.assign(previous,{mode:'published',at,origin:name});
        }
        record.conflict ||= !!item.conflict;
        if(item.official)record.official=true;
        const text=fold([title,en].join(' '));
        const codes=array(item.codes).filter(x=>typeof x==='string'&&/^[a-z]{2}$/.test(x));
        for(const [code,re] of Object.entries(names))if(re.test(text))codes.push(code);
        record.countries=[...new Set([...record.countries,...codes])];
        const category=fold(item.category);
        for(const [tag,re] of Object.entries(topics))
          if(re.test(text+' '+category)&&!record.tags.includes(tag))record.tags.push(tag);
      }
      if(kind==='events'&&Array.isArray(p.events)){
        status.ok=true;
        for(const ev of p.events)for(const e of array(ev?.evidence)){
          if(!e)continue;
          add({title:e.title||ev.title,en:e.title_en||ev.title_en,source:e.source_name,grade:e.source_grade,
            url:e.url,at:e.observed_at,codes:ev.countries,official:e.dataset==='official',
            conflict:array(ev.contradictions).length>0});
        }
      } else if(kind==='news'&&p.cats&&typeof p.cats==='object'&&!Array.isArray(p.cats)){
        status.ok=true;
        for(const [category,rows] of Object.entries(p.cats))for(const a of array(rows)){
          if(a)add({id:a.id,original:a.original_title,title:a.head||a.title,social:a.social,en:a.he||a.title_en,source:a.src||a.source,
            url:a.link||a.url,at:a.at||a.published,grade:a.grade,category});
        }
      } else if(kind==='pulse'&&Array.isArray(p.alerts)){
        status.ok=true;
        for(const a of p.alerts)if(a)add({id:a.id,original:a.original_title,title:a.title_ar||a.title_en||a.original_title,
          en:a.title_en,url:a.source_url||a.url_primary,at:a.timestamp||a.timestamp_utc});
      } else if(kind==='wire'&&p.ok&&Array.isArray(p.items)){
        status.ok=true;
        for(const a of p.items)if(a)add({title:a.head,url:a.link,source:a.src,at:a.at,mode:'published'});
      }
    }
    for(const record of result){
      record.evidence.sort((a,b)=>(b.at||0)-(a.at||0));
      record.at=record.evidence[0].at;
      if(record.countries.some(c=>gcc.includes(c)))record.tags.push('gcc');
      if(record.countries.includes('kw'))record.tags.push('kw');
      if(record.evidence.every(e=>e.social))record.tags.push('social');
      if(!record.tags.length)record.tags.push('world');
    }
    result.sort((a,b)=>(b.at||0)-(a.at||0)||a.id.localeCompare(b.id));
    return {items:result,health};
  }
  function earthquakes(p,now=Date.now()){
    const updated=time(p?.updated);
    if(!updated||updated>now+60000||!Array.isArray(p.events))return [];
    return p.events.flatMap(q=>{
      const at=time(q?.at),url=link(q?.url);
      if(!url.startsWith('https://earthquake.usgs.gov/earthquakes/eventpage/')||
        !Number.isFinite(q.lat)||!Number.isFinite(q.lon)||Math.abs(q.lat)>90||Math.abs(q.lon)>180||
        !at||at>updated||at<now-86400000||!clean(q.title))return [];
      return [{id:key(url),title:clean(q.title),en:clean(q.title),at,lat:q.lat,lon:q.lon,countries:[],tags:['quake'],
        evidence:[{url,source:'USGS',origin:'USGS',mode:'event',at,social:false}]}];
    });
  }
  const api={build,link,fold,clean,cleanHeadline,key,time,earthquakes};
  if(typeof module!=='undefined'&&module.exports)module.exports=api;
  else root.Esnad=api;
})(globalThis);
