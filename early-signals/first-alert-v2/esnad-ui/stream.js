/* Client fan-in. Preserve independent freshness checks for each stream. */
(function(root){
 'use strict';
 const node=typeof module!=='undefined'&&module.exports;
 const M=node?require('./model'):root.Esnad;
 const S=node?require('./signals'):root.EsnadSignals;
 const fresh=(snap,now)=>Number.isSafeInteger(snap?.checked)&&snap.checked<=now+60000&&snap.checked>=now-300000;
 const envelope=(data,now)=>data?.version===1&&Array.isArray(data.items)&&Array.isArray(data.health)&&fresh(data,now);
 const safeRow=r=>r&&typeof r.id==='string'&&typeof r.title==='string'&&Array.isArray(r.tags)&&
      Array.isArray(r.countries)&&Array.isArray(r.evidence)&&r.evidence.length&&r.evidence.every(e=>e&&M.link(e.url));
 const valid=(data,now)=>envelope(data,now)&&data.items.every(safeRow);
 const titleKey=r=>{
   if(!r?.evidence?.length||r.evidence.some(e=>e.social))return '';
   const title=M.fold(r.title);
   return title.length>=32?title:'';
 };
 function combine(base,fast,quakes,now=Date.now(),kuwait=null,desks=[],history=[]){
   const rows=[],byUrl=new Map(),byHeadline=new Map(),eligible=[];
   const add=(r,current)=>{
     if(!r?.evidence?.length)return;
     const key=titleKey(r);
     const existing=r.evidence.map(e=>byUrl.get(e.url)).find(Boolean)||(key&&byHeadline.get(key));
     if(!existing){
       const copy={...r,evidence:r.evidence.map(e=>({...e}))};
       rows.push(copy);
       for(const e of copy.evidence)byUrl.set(e.url,copy);
       if(key)byHeadline.set(key,copy);
       if(current)eligible.push(copy);
       return;
     }
     if(!current)return;
     // A second URL can be a relay of the same statement, never a second vote.
     if(!existing.at && r.at){existing.at=r.at;delete existing.day;}
     if(!existing.day && !existing.at && r.day)existing.day=r.day;
     existing.conflict=!!(existing.conflict||r.conflict);
     existing.tags=[...new Set([...existing.tags,...r.tags])];
     existing.countries=[...new Set([...existing.countries,...r.countries])];
     for(const e of r.evidence){
       const owner=byUrl.get(e.url)||existing;
       const same=owner.evidence.find(v=>v.url===e.url);
       if(!same){existing.evidence.push({...e});byUrl.set(e.url,existing);}
       else if(e.role){
         Object.assign(same,{role:e.role,deskId:e.deskId,deskSources:e.deskSources,source:e.source});
         if(e.mentions)same.mentions=e.mentions;
         if(e.image){same.image=e.image;owner.title=r.title;}
         if(e.forwarded)same.forwarded=true;
         if(e.day&&!same.at)same.day=e.day;
       }
       else if(e.origin==='ESNAD · Direct'||e.origin==='ESNAD · Kuwait'){
         // Preserve the publisher's single link and source time across both paths.
         if(e.origin==='ESNAD · Kuwait')same.kuwait=true;else same.direct=true;
         if(e.found){same.found=e.found;same.evaluated=e.evaluated;}
       }
     }
   };
   if(valid(base,now))for(const r of base.items)add(r,true);
   if(valid(fast,now))for(const r of fast.items)add(r,true);
   if(valid(kuwait,now))for(const r of kuwait.items)add(r,true);
   for(const desk of desks)if(valid(desk,now))for(const r of desk.items)add(r,true);
   for(const r of rows)if(r.evidence.some(e=>e.role==='issuer')){
     r.evidence.sort((a,b)=>Number(b.role==='issuer')-Number(a.role==='issuer'));
   }
   // Copy the decision now, before any retained context is merged.
   const active=S.signals(eligible,now);
   const q=M.earthquakes(quakes,now);
   const qAt=M.time(quakes?.updated);
   if(qAt&&qAt<=now+60000&&qAt>=now-300000)active.push(...S.signals(q,now));
   if(base?.checked<now-300000&&valid(base,base.checked))for(const r of base.items)add(r,false);
   // History may be browsed but never re-alerted on page load.
   for(const r of history)if(safeRow(r)&&r.at&&now-r.at<=72*3600000)add(r,false);
   const order=r=>r.at||(r.day?Date.parse(r.day+'T00:00:00+03:00'):0);
   return {items:[...rows,...q].sort((a,b)=>order(b)-order(a)),alerts:new Map(active.map(s=>[s.itemId,s]))};
 }
 function create(){
   const retained=new Map();
   let last;
   function ingest(payload,now=Date.now()){
     if(!envelope(payload,now)||!payload.monitor||payload.checked<(last?.checked||0))return false;
     for(const row of payload.items){
       if(!safeRow(row)||!row.id||!Number.isSafeInteger(row.at)||row.at>now)continue;
       retained.set(row.id,{row,seen:payload.checked});
     }
     last=payload;
     return true;
   }
   function current(now=Date.now()){
     if(!last)return null;
     for(const [id,r] of retained)if(r.seen<now-300000)retained.delete(id);
     while(retained.size>220)retained.delete(retained.keys().next().value);
     return {...last,items:[...retained.values()].map(x=>x.row)};
   }
   return {ingest,current};
 }
 function inRange(row,hours,now=Date.now()){
   if(!hours)return true;
   if(row.at)return now-row.at<=hours*3600000;
   if(!row.day||hours<24)return false;
   const date=t=>new Date(t+10800000).toISOString().slice(0,10);
   return row.day<=date(now)&&row.day>=date(now-(Math.floor(hours/24)-1)*86400000);
 }
 const api={combine,valid,create,fresh,inRange};
 if(node)module.exports=api;else root.EsnadStream=api;
})(globalThis);
