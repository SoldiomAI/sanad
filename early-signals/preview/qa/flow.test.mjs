import {test} from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
import {declaredFeed} from '../app/review.mjs';
const base='https://example.org/sanad-v2/';
function mount(client){
 const calls=[],listeners={},self={registration:{scope:base,showNotification:(title,p)=>calls.push([title,p])},clients:{matchAll:async()=>client?[client]:[],openWindow:async l=>calls.push(l)},addEventListener:(kind,l)=>listeners[kind]=l};
 vm.runInNewContext(readFileSync(new URL('../app/public/sw.js',import.meta.url),'utf-8'),{self,URL});
 return {calls,run:async(kind,fields)=>{let done;listeners[kind]({...fields,waitUntil:p=>done=p});await done}};
}
test('Opening a push without an active app navigates to the exact story',async()=>{
 const m=mount();await m.run('push',{data:{json:()=>({id:'item_34',title:'مثال نص التنبيه',source:'مراسل',level:'single'})}});
 const options=m.calls[0][1];assert.equal(options.body,'مثال نص التنبيه');
 await m.run('notificationclick',{notification:{close(){},data:options.data}});
 assert.equal(m.calls[1],base+'?event=item_34')
});
test('Existing window navigates to the article before focusing',async()=>{
 const a=[],m=mount({url:base,navigate:async t=>{a.push(t);return {focus:async()=>a.push('focused')}}});
 await m.run('notificationclick',{notification:{close(){},data:{id:'kw-2'}}});assert.deepEqual(a,[base+'?event=kw-2','focused']);
});
test('Reject notification URLs instead of article IDs',async()=>{
 const m=mount();await m.run('notificationclick',{notification:{close(){},data:{id:'https://example.com'}}});assert.equal(m.calls.length,0)
});
test('Discovery respects publisher domain and https',()=>{
 const tag='<link rel="alternate" type="application/rss+xml" href="';
 assert.equal(declaredFeed(tag+'/feed/">',base),'https://example.org/feed/');
 for(const bad of ['https://other.org/rss.xml','http://example.org/feed','https://user@other.org/'])assert.equal(declaredFeed(tag+bad+'">',base),undefined)
});
