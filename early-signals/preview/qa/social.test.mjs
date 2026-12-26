import test from 'node:test';
import assert from 'node:assert/strict';
import {setTimeout as pause} from 'node:timers/promises';
import {makeSocial} from '../app/social.mjs';

const did='did:plc:2lofqead276vtc5647ye7sl2',collection='app.bsky.feed.post';
const now=()=>new Date().toISOString();
const blue=(rkey='3n5kr2yisy52q')=>({
 post:{uri:'at://'+did+'/'+collection+'/'+rkey,author:{handle:'aljazeera.com',did},record:{$type:collection,text:'Headline from news organization https://short.invalid',createdAt:now()}}
});
const waitFor=async f=>{for(let i=0;i<100&&!f();i++)await pause(5);assert.ok(f())};
test('default poll pins a public newsroom and ignores reposts, replies and duplicate posts',async t=>{
 const calls=[],items=[],p=blue(),reply=blue('3n5kr2yisy52w');
 reply.post.record.reply={};
 const s=makeSocial({env:{},Socket:null,onItem:i=>items.push(i),request:async(u,o)=>{
  calls.push([u,o]);return Response.json({feed:[p,p,reply,{...blue('3n5kr2yisy52n'),reason:{}}]})
 }});
 t.after(()=>s.stop());s.start();s.start();await waitFor(()=>items.length);
 assert.equal(items.length,1);assert.equal(items[0].title,'Headline from news organization');
 assert.equal(items[0].url,'https://bsky.app/profile/aljazeera.com/post/3n5kr2yisy52q');
 assert.equal(items[0].kind,'social');assert.equal(items[0].cc,'QA');
 assert.deepEqual(s.stats().filter(r=>r.state==='disabled').map(r=>r.network),['Facebook','X']);
 assert.ok(calls.every(([u,o])=>new URL(u).hostname==='public.api.bsky.app'&&o.redirect==='error'&&!o.headers.Authorization));
});
test('a changed domain identity fails closed',async t=>{
 const p=blue();p.post.author.did='did:plc:different';
 const items=[],s=makeSocial({env:{},Socket:null,onItem:i=>items.push(i),request:async()=>Response.json({feed:[p]})});
 t.after(()=>s.stop());s.start();await waitFor(()=>s.stats()[0].state==='error');assert.equal(items.length,0);
});
test('Jetstream is filtered by pinned DID plus collection and deduplicates API backfill',async t=>{
 let ws;
 class Socket {constructor(u,proto){ws=this;this.url=new URL(u);this.proto=proto}close(){}}
 const items=[],p=blue(),s=makeSocial({env:{},Socket,onItem:i=>items.push(i),request:async()=>Response.json({feed:[p]})});
 t.after(()=>s.stop());s.start();ws.onopen();await waitFor(()=>items.length);
 assert.equal(ws.proto,'xrpc.v1.json');assert.ok(ws.url.searchParams.getAll('dids').includes(did));
 assert.equal(ws.url.searchParams.get('collections'),collection);
 const emit=(change)=>ws.onmessage({data:JSON.stringify({payload:{did,collection,operation:'create',record:p.post.record,rkey:'3n5kr2yisy52n',...change}})});
 emit({rkey:'3n5kr2yisy52q'});emit({operation:'delete'});emit({did:'unlisted'});emit({collection:'wrong'});
 assert.equal(items.length,1);emit({});assert.equal(items.length,2);assert.equal(items[1].via,'Jetstream');
 assert.equal(s.stats()[0].stream,true);ws.onerror();assert.equal(s.stats()[0].stream,false);
});
test('Facebook only accepts posts by configured pages; visitor posts, external redirects and tokens stay out',async t=>{
 const items=[],id='654321',secret='private-test-bearer-FB',p={id:id+'_345',from:{name:'News',id},message:'Important official announcement',created_time:now(),permalink_url:'https://else.invalid/345'};
 let call;
 const s=makeSocial({env:{FB_PAGE_IDS:id,FB_PAGE_TOKEN:secret},Socket:null,onItem:i=>items.push(i),request:async(u,o)=>{
  if(!u.includes('graph.facebook.com'))return Response.json({feed:[]});
  call=[u,o];return Response.json({data:[p,{...p,id:id+'_222',from:{id:'1'}},{...p,id:'245_333'}]})
 }});
 t.after(()=>s.stop());s.start();await waitFor(()=>items.length);
 assert.equal(items.length,1);assert.equal(items[0].url,'https://www.facebook.com/654321/posts/345');
 assert.equal(call[1].headers.Authorization,'Bearer '+secret);assert.equal(call[1].redirect,'error');
 assert.ok(!JSON.stringify([call[0],items,s.stats()]).includes(secret));
});
test('X stream handles split NDJSON, filters authors, private profiles and reposts without exporting tokens',async t=>{
 const items=[],secret='private-test-bearer-X',tweet=(id,name,protectedUser=false,ref=[])=>JSON.stringify({
  data:{id,author_id:'12',text:'New public notice is available',created_at:now(),referenced_tweets:ref},
  includes:{users:[{id:'12',username:name,protected:protectedUser}]}
 });
 const lines=['',tweet('30','Other'),tweet('31','NEWS',true),tweet('32','NEWS',false,[{}]),tweet('33','NEWS'),''].join('\r\n');
 let call;
 const s=makeSocial({env:{X_BEARER_TOKEN:secret,X_ALLOWED_USERS:'@news'},Socket:null,onItem:i=>items.push(i),request:async(u,o)=>{
  if(!u.includes('api.x.com'))return Response.json({feed:[]});
  call=[u,o];return new Response(new ReadableStream({start(c){for(const x of [lines.slice(0,120),lines.slice(120)])c.enqueue(Buffer.from(x));c.close()}}))
 }});
 t.after(()=>s.stop());s.start();await waitFor(()=>items.length);
 assert.equal(items.length,1);assert.equal(items[0].url,'https://x.com/news/status/33');
 assert.equal(call[1].headers.Authorization,'Bearer '+secret);assert.equal(call[1].redirect,'error');
 assert.ok(!JSON.stringify([call[0],items,s.stats()]).includes(secret));
});
