import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, statSync, readdirSync } from 'node:fs';
import { createECDH, randomBytes } from 'node:crypto';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import webpush from '../app/node_modules/web-push/src/index.js';
import { makeNotifier } from '../app/notify.mjs';

const endpoint='https://web.push.apple.com/dummyFakeSub1234567890';
const article={id:'a1',title:'عاجل | إغلاق ميناء الشويخ مؤقتاً',cc:'KW',source:'اختبار',level:'corroborated',url:'https://example.org/news'};
function fake(ep=endpoint) {
  return {subscription:{endpoint:ep,keys:{p256dh:createECDH('prime256v1').generateKeys('base64url'), auth:randomBytes(16).toString('base64url')}},
    words:['اغلاق ميناء'],cc:'KW',onlyCorroborated:true};
}
function setup(t,response) {
  const path=mkdtempSync(join(tmpdir(),'esnad-test-'));
  t.after(()=>rmSync(path,{recursive:true,force:true}));
  const calls=[];
  const push=makeNotifier(path);
  const b=fake();
  t.mock.method(webpush,'sendNotification',async (sub,data,options)=>{
    calls.push({sub,data:JSON.parse(data),options});
    // The real library validates the ad-hoc keys and encrypts locally. Never open sockets.
    const req=webpush.generateRequestDetails(sub,data,options);
    assert.equal(req.headers['Content-Encoding'],'aes128gcm');
    assert.ok(req.headers.Authorization.startsWith('vapid '));
    assert.ok(!req.body.includes(Buffer.from(data)));
    if(response) return response();
    return {statusCode:201};
  });
  return {path,calls,push,b};
}
test('Private atomic state, ownership and cross-restart idempotence', async t=>{
  const {path,calls,push,b}=setup(t);
  await push.subscribe(b);
  assert.deepEqual(readdirSync(path),['webpush.json']);
  assert.equal(statSync(join(path,'webpush.json')).mode & 0o777,0o600);
  const live=makeNotifier(path);
  assert.equal(live.publicKey,push.publicKey);
  await assert.rejects(live.subscribe(fake()));
  await assert.rejects(live.remove(fake()));
  await assert.rejects(live.test(fake(),article));
  assert.equal(calls.length,0);
  await live.subscribe({...b,words:['الشويخ']});
  assert.equal(await live.test(b,article),true);
  assert.deepEqual(calls[0].data,{id:'a1',title:article.title,source:article.source,level:'corroborated',test:true});
  await assert.rejects(live.test(b,article));
  assert.equal(await live.send(article),1);
  assert.equal(calls[1].data.test,false);
  await live.remove(b);
  await assert.rejects(live.test(b,article));
  assert.equal(await makeNotifier(path).send(article),0);
});
test('Only known HTTPS push gateways and valid browser keys',async t=>{
  const {push,b,calls}=setup(t);
  for(const ep of ['https://fcm.googleapis.com/fcm/send/fake-123456abc:abc','https://updates.push.services.mozilla.com/wpush/v2/1234567890ab-abc','https://wns2-pn1p.notify.windows.com/w/?token=abc%2Fabc1234567']) {
    const ok=fake(ep); await push.subscribe(ok); await push.remove(ok);
  }
  for(const ep of ['http://web.push.apple.com/123456789012','https://127.0.0.1/123456789012','https://web.push.apple.com.evil.example/123456789012',endpoint+'#foo',endpoint+'?a=b','https://fcm.googleapis.com/other/path/123456789012','https://web.push.apple.com:8443/123456789012','https://x@web.push.apple.com/123456789012',endpoint+'/../other123456789012']) {
    await assert.rejects(push.subscribe(fake(ep)));
  }
  for(const bad of [{cc:'kw'},{words:['  ']},{words:'word'},{onlyCorroborated:1},{subscription:{endpoint,keys:{...b.subscription.keys,p256dh:Buffer.alloc(65,4).toString('base64url')}}}]) {
    await assert.rejects(push.subscribe({...b,...bad}));
  }
  assert.equal(calls.length,0);
});
test('Title, country and corroboration filters. In-flight, persisted duplicate and rate limits.',async t=>{
  const {path,calls,push,b}=setup(t);
  let now=Date.now();
  t.mock.method(Date,'now',()=>now);
  await push.subscribe(b);
  for(const patch of [{cc:'US'},{level:'single'},{level:'disputed'},{title:'خبر غير مرتبط',location:article.title}]) {
    assert.equal(await push.send({...article,...patch}),0);
  }
  assert.deepEqual(await Promise.all([push.send(article),push.send(article)]),[1,0]);
  const next={...article,id:'a2',title:'إغلاق ميناء آخر'};
  await push.subscribe(b);
  assert.equal(await push.send(next),0);
  now+=61_000;
  const live=makeNotifier(path);
  assert.equal(await live.send(article),0);
  assert.equal(await live.send({...article,id:'other'}),0);
  assert.equal(await live.send(next),1);
  assert.equal(calls.length,2);
});
test('Expired endpoints are pruned. No redirects or retries.', async t=>{
  for(const statusCode of [302,410]) await t.test(String(statusCode),async sub=>{
    const {push,calls,b}=setup(sub,()=>{throw Object.assign(new Error('not exposed'),{statusCode})});
    await push.subscribe(b);
    await assert.rejects(push.test(b,article),/did not accept/);
    assert.equal(await push.send(article),0);
    assert.equal(calls.length,statusCode===410 ? 1:2);
  });
});
test('A remove during in-flight delivery is never undone',async t=>{
  let finish;
  const {push,b}=setup(t,()=>new Promise(resolve=>{finish=resolve}));
  await push.subscribe(b);
  const pending=push.send(article);
  await push.remove(b);
  finish({statusCode:202});
  assert.equal(await pending,1);
  await assert.rejects(push.test(b,article),/Subscribe/);
});
test('Live queue delivers the specific matching secondary article, never a candidate or mirrored source',async t=>{
 const {push,calls,b}=setup(t);
 let now=Date.now();t.mock.method(Date,'now',()=>now);
 await push.subscribe(b);const kept=[];
 const base={...article,id:'lead1',cc:'US',title:'Update'};
 await push.send({...base,sources:[{...article,candidate:true}]},e=>kept.push(e));
 assert.equal(calls.length,0);
 await push.send({...base,sources:[article]},e=>kept.push(e));
 assert.equal(calls[0].data.id,article.id);assert.equal(kept[0].id,article.id);
 const b2={...article,id:'fresh2',title:'إغلاق ميناء آخر'};
 await push.send(b2,e=>kept.push(e));assert.equal(calls.length,1);
 now+=2600;await push.flush();
 assert.equal(calls.length,2);assert.equal(calls[1].data.id,'fresh2');assert.equal(kept.length,2)
});
test('Revocation clears queued alerts before delivery',async t=>{
 const {push,calls,b}=setup(t);let t0=Date.now();t.mock.method(Date,'now',()=>t0);
 await push.subscribe(b);await push.send(article,()=>{});
 await push.send({...article,id:'a20',title:'إغلاق ميناء آخر'},()=>{});
 await push.remove(b);t0+=5000;await push.flush();assert.equal(calls.length,1)
});
