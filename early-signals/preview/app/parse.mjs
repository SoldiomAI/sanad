// No I/O, DOM, eval or entity expansion. Only a dated, linked headline is usable.
const named={amp:'&',quot:'"',apos:"'",lt:'<',gt:'>',nbsp:' ',hellip:'…',laquo:'«',raquo:'»',mdash:'—',ndash:'–',rsquo:'’',lsquo:'‘',ldquo:'“',rdquo:'”',bull:'•'};
function decode(s) {
  return s.replace(/&(#x[0-9a-f]{1,6}|#\d{1,7}|[a-z]{2,12});/gi,(all,k)=>{
    if(k[0]!=='#') return Object.hasOwn(named,k.toLowerCase())?named[k.toLowerCase()]:all;
    const n=k[1].toLowerCase()==='x'?parseInt(k.slice(2),16):Number(k.slice(1));
    return n>0&&n<=0x10ffff&&(n<0xd800||n>0xdfff)?String.fromCodePoint(n):' ';
  });
}
function clean(s) {
  if(typeof s!=='string')return '';
  const t=decode(s.slice(0,8192)).replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1\s*>/gi,' ')
    .replace(/<\/?[a-z!][^<>]{0,1536}>/gi,' ').replace(/[\u0000-\u001f\u007f\u200b\u200e\u200f\u202a-\u202e\u2066-\u2069]/g,' ')
    .replace(/\s+/g,' ').trim();
  const chars=Array.from(t);
  return chars.length>320?chars.slice(0,319).join('')+'…':t;
}
function attr(tag,key){
  const m=tag.match(new RegExp('\\s'+key+'\\s*=\\s*(?:"([^"]*)"|\\x27([^\\x27]*)\\x27|([^\\s>]+))','i'));
  return m?(m[1]??m[2]??m[3]):'';
}
function link(raw,base){
  if(typeof raw!=='string'||!raw.trim()||raw.length>2048)return;
  const v=decode(raw.trim());
  if(/^[?#]|[\x00-\x1f\\<>"\u202a-\u202e\u2066-\u2069]/.test(v))return;
  try {
    const u=new URL(v,base), h=u.hostname.replace(/\.$/,'');
    if(!/^https?:$/.test(u.protocol)||u.username||u.password||u.port||
       !/^[a-z\d.-]+\.[a-z]{2,}$/.test(h)||/(^|\.)(il|local|localhost|internal|onion|test|invalid|example|ynetnews\.com|haaretz\.com|jpost\.com|timesofisrael\.com|i24news\.tv)$|israel/i.test(h))return;
    if(!u.hash.startsWith('#/'))u.hash='';
    if(u.href.length>2048)return;
    return u;
  }catch{return}
}
// Two short non-security checksums identify the canonical link across refreshes.
export function key(u){
  let a=2166136261,b=5381;
  const q=u.search.slice(1).split('&').filter(x=>!/^(utm_[^=]+|fbclid|gclid|mc_cid|mc_eid)=/i.test(x)).join('&');
  const s=u.hostname.replace(/^www\./,'')+u.pathname.replace(/\/$/,'')+'?'+q+u.hash;
  for(let i=0;i<s.length;i++){a=Math.imul(a^s.charCodeAt(i),16777619);b=Math.imul(b,33)^s.charCodeAt(i)}
  return (a>>>0).toString(36).padStart(7,'0')+(b>>>0).toString(36).padStart(7,'0');
}
function stamp(s){
  if(typeof s!=='string'||s.length>100||!/(?:19|20)\d{2}/.test(s)||!/(?:\d{1,2}:\d\d|^\d{4}-\d\d-\d\d$)/.test(s))return NaN;
  const iso=s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if(iso){
    const civil=new Date(Date.UTC(+iso[1],+iso[2]-1,+iso[3]));
    if(civil.toISOString().slice(0,10)!==iso[0])return NaN;
  }
  return Date.parse(s);
}
function rss(body,add){
  // Walk XML tokens once. Read only direct item fields, never embedded HTML links.
  const tags=/<!\[CDATA\[|<!--|<\/?[\w:.-]+(?:\s[^<>]{0,8192})?\/?>/g;
  const stack=[];
  let hit,r,field,level=0,cursor=0,count=0;
  function take(s){if(field&&r[field].length<8192)r[field]+=s.slice(0,8192)}
  while((hit=tags.exec(body))){
    if(field)take(body.slice(cursor,hit.index));
    const tag=hit[0];
    cursor=tags.lastIndex;
    if(tag[1]==='!'){
      const cd=tag==='<![CDATA[',end=body.indexOf(cd?']]>':'-->',cursor);
      if(end<0)break;
      if(cd&&field)take(body.slice(cursor,end));
      cursor=tags.lastIndex=end+3;continue;
    }
    const name=tag.match(/^<\/?([\w:.-]+)/)[1].toLowerCase().replace(/^(?:rss|atom|rdf):/,'');
    if(tag[1]==='/'){
      if(stack.at(-1)!==name)break;
      if(r&&stack.length===level){
        const fallback=[r.guid,r.about,r.id].find(v=>/^https?:\/\//i.test(v?.trim()||''));
        add(r.title,r.href||r.link?.trim()||fallback,r.pubdate||r.published||r['dc:date']||r.updated,r.guid,r.description);
        r=null;field='';if(++count>=64)break;
      }else if(r&&stack.length===level+1)field='';
      stack.pop();continue;
    }
    const closed=tag.endsWith('/>');
    if(!stack.length&&!['feed','rdf','rss'].includes(name))break;
    if(!r&&!closed&&(name==='entry'||name==='item')&&['channel','rdf','feed'].includes(stack.at(-1))){
      r={about:attr(tag,'rdf:about')};level=stack.length+1;
    }else if(r&&stack.length===level){
      if(name==='link'&&/^(?:alternate)?$/i.test(attr(tag,'rel'))&&/^(?:text\/html|application\/xhtml\+xml)?$/i.test(attr(tag,'type'))){
        r.href ||= attr(tag,'href');
        if(!closed&&!r.link){field='link';r.link=''}
      }else if(!closed&&['title','pubdate','published','dc:date','updated','guid','id','description'].includes(name)&&!r[name]&&
          !(name==='guid'&&attr(tag,'isPermaLink').toLowerCase()==='false')){
        field=name;r[name]='';
      }
    }
    if(!closed){stack.push(name);if(stack.length>80)break}
    if(field==='title')take(' ');
  }
}
function telegram(body,base,add){
  if(!['t.me','telegram.me'].includes(base.hostname))return;
  const channel=base.pathname.match(/^\/(?:s\/)?([a-z0-9_]+)\/?$/i)?.[1];
  if(!channel)return;
  const blocks=[...body.matchAll(/<div\b[^<>]{0,1536}\sdata-post\s*=\s*["']([a-z0-9_]+)\/(\d+)["'][^<>]*>/gi)].slice(-60);
  for(const [i,p] of blocks.entries()){
    if(channel.toLowerCase()!==p[1].toLowerCase())continue;
    const segment=body.slice(p.index,blocks[i+1]?.index??body.length);
    if(/tgme_widget_message_forwarded_from/.test(segment))continue;
    const open=segment.match(/<div\b[^<>]*\btgme_widget_message_text\b[^<>]*>/i);
    if(!open)continue;
    const start=open.index+open[0].length,end=segment.indexOf('</div>',start);
    if(end<0)continue;
    const time=segment.match(/<time\b[^<>]*>/i);
    if(time)add(segment.slice(start,end),'https://t.me/'+channel.toLowerCase()+'/'+p[2],attr(time[0],'datetime'));
  }
}
function* sections(html,tag) {
  const open=new RegExp('<'+tag+'\\b[^<>]{0,2048}>','gi'), end=new RegExp('</'+tag+'\\s*>','gi');
  let m;
  while((m=open.exec(html))){
    end.lastIndex=open.lastIndex;
    const close=end.exec(html);
    if(!close)return;
    yield [m[0],html.slice(open.lastIndex,close.index)];
    open.lastIndex=end.lastIndex;
  }
}
function web(body,src,add){
  const by=clean(src.kind==='person'?src.name:src.author).toLowerCase();
  if(src.kind==='person'&&!by)return;
  const names=new Map(),items=[];
  const isAuthor=a=>[a].flat().some(x=>clean(x?.name??names.get(x?.['@id'])??x).toLowerCase()===by);
  let scanned=0;
  function walk(x,depth){
    if(++scanned>2000||depth>12||!x||typeof x!=='object')return;
    if(Array.isArray(x)){for(const y of x){walk(y,depth+1);if(scanned>2000)break}return}
    if(x['@type']==='Person'&&typeof x['@id']==='string'&&typeof x.name==='string')names.set(x['@id'],x.name);
    if([x['@type']].flat().some(t=>typeof t==='string'&&/^(?:https?:\/\/schema.org\/)?(?:[a-z]*NewsArticle|Article|LiveBlogPosting)$/i.test(t)))items.push(x);
    for(const k of ['@graph','mainEntity','itemListElement','item','hasPart'])walk(x[k],depth+1);
  }
  for(const m of sections(body,'script')){
    if(!/^application\/ld\+json/i.test(attr(m[0],'type'))||m[1].length>600000)continue;
    try{walk(JSON.parse(m[1]),0)}catch{}
  }
  for(const x of items){
    if(!by||isAuthor(x.author)){
      const m=x.mainEntityOfPage;
      add(x.headline||x.name,x.url||m?.['@id']||m?.url||(typeof m==='string'?m:x['@id']),x.datePublished);
    }
  }
  if(by)return;
  for(const m of sections(body,'article')){
    if(m[1].length>160000)continue;
    const time=m[1].match(/<time\b[^<>]*>/i), h=m[1].match(/<h([1-5])\b[^<>]*>([\s\S]{1,4096}?)<\/h\1>/i);
    const a=h?.[2].match(/<a\b[^<>]*>/i);
    if(time&&a)add(h[2],attr(a[0],'href'),attr(time[0],'datetime'));
  }
}
export function parse(text,src,now=Date.now()){
  const base=link(src?.url);
  if(typeof text!=='string'||!base||src.cc==='IL'||!Number.isFinite(now))return [];
  const found=new Map(),body=text.slice(0,2400000);
  function add(raw,url,when,guid,desc){
    if(typeof when!=='string')return;
    const ts=stamp(when.trim()),u=link(url,base),cap=base.hostname==='www.met.gov.kw',title=clean(cap&&desc?raw+' · '+desc:raw);
    if(!u||!title||!Number.isFinite(ts)||ts>now+300000||ts<0)return;
    if((src.kind==='web'||src.kind==='person')&&u.hostname.replace(/^www\./,'')!==base.hostname.replace(/^www\./,''))return;
    const id=cap?key(new URL(u.href.split('#')[0]+'#/'+encodeURIComponent(String(guid||ts)))):key(u);
    if(!found.has(id))found.set(id,{id,title,url:u.href,source:src.name,cc:src.cc,ts,kind:src.kind,sid:src.id});
  }
  if(src.kind==='rss')rss(body,add);
  if(src.kind==='tg')telegram(body,base,add);
  if(src.kind==='web'||src.kind==='person')web(body,src,add);
  return [...found.values()].sort((a,b)=>b.ts-a.ts).slice(0,12);
}
