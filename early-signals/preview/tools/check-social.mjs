// Public preview only. No secrets, no requests to X or Meta, never sends a notification.
import {pathToFileURL} from 'node:url';
const root='https://esnad-signals-preview.up.railway.app/sanad-v2/api/';
export async function inspectSocial(request=fetch){
 async function read(path){
   const res=await request(root+path,{signal:AbortSignal.timeout(22000),redirect:'error',cache:'no-store'});
   if(!res.ok)throw Error('preview HTTP '+res.status);
   return res.json();
 }
 async function pages(endpoint,steps){
   const items=[];
   for(let i=0;i<steps;i++){
     const page=await read(endpoint+'&offset='+(35*i));
     if(!Array.isArray(page.items))throw Error('invalid preview response');
     items.push(...page.items);
     if(items.length>=page.total||!page.items.length)break;
   }
   return items;
 }
 const sources=(await pages('sources?kind=social',4)).filter(r=>['Facebook','X'].includes(r.network));
 const stories=sources.some(r=>r.state==='live')?await pages('feed?mode=direct',8):[];
 const rows=[];
 for(const r of sources){
   const sample=stories.find(s=>{
     if(r.state!=='live'||s.kind!=='social'||s.via!==r.network||s.sid!==r.id||s.candidate||s.aggregator||!s.id||!Number.isFinite(s.ts)||s.ts<Date.now()-36*3600000)return false;
     try{
       const u=new URL(s.url);
       return u.protocol==='https:'&&!u.username&&!u.password&&!u.port&&(
        r.network==='X'?u.hostname==='x.com'&&/^\/[a-z0-9_]{1,15}\/status\/\d+$/i.test(u.pathname)
         :u.hostname==='www.facebook.com'&&/^\/[a-z0-9.]+\/posts\/[a-z0-9_]+\/?$/i.test(u.pathname));
     }catch{return false}
   });
   let example=null;
   if(sample){
     const detail=await read('event?id='+encodeURIComponent(sample.id));
     if(detail.id===sample.id&&detail.url===sample.url&&detail.sid===r.id&&detail.via===r.network){
       example={permalink:sample.url,detail:root.slice(0,-4)+'?event='+sample.id,publishedMs:sample.ts,foundMs:sample.found,evaluatedMs:sample.evaluated};
     }
   }
   rows.push({network:r.network,id:r.id,state:r.state,lastPollMs:r.at,example});
 }
 const have=group=>rows.some(x=>x.network===group);
 return {checkedUtc:new Date().toISOString(),verified:have('X')&&have('Facebook')&&rows.every(x=>x.example!==null),rows};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 try{
   const report=await inspectSocial();
   console.log(JSON.stringify(report,null,2));
   if(!report.verified)process.exitCode=2;
 }catch(err){console.error('Unable to confirm preview:',err.message);process.exitCode=1}
}
