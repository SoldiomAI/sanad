import {test} from 'node:test';
import assert from 'node:assert/strict';
import {inspectSocial} from '../tools/check-social.mjs';
function mock(disabled=false,mirror=false,broken=false){
 const a=[{network:'X',id:'xstream'},{network:'Facebook',id:'fb123456'}].map(v=>({...v,state:disabled?'disabled':'live'}));
 const items=a.map((r,i)=>({kind:'social',ts:Date.now(),sid:r.id,via:mirror?'archive':r.network,id:'post'+i,url:i?'https://www.facebook.com/123456/posts/555':'https://x.com/news/status/1'}));
 return async(url,opts)=>{
   const u=new URL(url);assert.equal(u.origin,'https://esnad-signals-preview.up.railway.app');assert.equal(opts.redirect,'error');
   if(u.pathname.endsWith('/sources'))return Response.json({items:a,total:2});
   assert.equal(disabled,false);
   if(u.pathname.endsWith('/feed'))return Response.json({items,total:2});
   return Response.json(broken?{}:items.find(i=>i.id===u.searchParams.get('id')));
 };
}
test('No proof for inactive connectors or social posts mirrored by another system',async()=>{
 assert.equal((await inspectSocial(mock(true))).verified,false);
 assert.equal((await inspectSocial(mock(false,true))).verified,false);
});
test('Both provider permalinks and exact preview story IDs are required',async()=>{
 assert.equal((await inspectSocial(mock(false,false,true))).verified,false);
 const result=await inspectSocial(mock());assert.ok(result.verified);assert.equal(result.rows[1].example.detail,'https://esnad-signals-preview.up.railway.app/sanad-v2/?event=post1');
});
