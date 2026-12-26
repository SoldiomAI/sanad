// One Node process owns this preview's private directory. Never serve it as static files.
import { mkdirSync, readFileSync, renameSync, writeFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { ECDH, createHash, randomUUID, timingSafeEqual } from 'node:crypto';
import webpush from 'web-push';
import { matches } from './engine.mjs';
import { inZone, normalizeZone, validArea } from './geo.mjs';

function check(ok, why = 'Invalid push subscription') {
  if (!ok) throw new Error(why);
}
function validate(sub) {
  const endpoint = sub?.endpoint;
  check(typeof endpoint === 'string' && endpoint.length <= 4096 && /^https:\/\/[a-z0-9.-]+\/[!-~]+$/.test(endpoint));
  const u = new URL(endpoint);
  check(u.href === endpoint && !endpoint.includes('#') && !endpoint.includes('\\'));
  const token = '[A-Za-z0-9_:~=-]{12,}';
  const paths = new Map([
    ['web.push.apple.com', '/'],
    ['fcm.googleapis.com', '/fcm/send/'],
    ['updates.push.services.mozilla.com', '/wpush/v[12]/'],
    ['updates-autopush.prod.mozaws.net', '/wpush/v[12]/'],
  ]);
  const prefix = paths.get(u.hostname);
  const windows = /^[a-z0-9-]+\.notify\.windows\.com$/.test(u.hostname)
    && /^\/w\/?$/.test(u.pathname) && /^\?token=[a-zA-Z0-9_=.~%+/-]{12,}$/.test(u.search);
  check(windows || (prefix && !u.search && new RegExp('^'+prefix+token+'$').test(u.pathname)));
  function key(s,n) {
    check(typeof s === 'string' && s.length <= 90 && /^[a-zA-Z0-9_-]+={0,2}$/.test(s));
    const b = Buffer.from(s,'base64url');
    check(b.length === n && b.toString('base64url') === s.replace(/=+$/,'') && b.some(x=>x));
    return b;
  }
  const dh = key(sub.keys?.p256dh,65), auth = key(sub.keys?.auth,16);
  check(dh[0] === 4);
  try { ECDH.convertKey(dh,'prime256v1'); } catch { throw new Error('Invalid browser public key'); }
  return {endpoint, keys:{p256dh:dh.toString('base64url'),auth:auth.toString('base64url')}};
}
function same(a,b) {
  return a.endpoint === b.endpoint && ['auth','p256dh'].every(k =>
    timingSafeEqual(Buffer.from(a.keys[k]),Buffer.from(b.keys[k])));
}
function preferences({words=[],cc='',onlyCorroborated=false,zone}) {
  check(typeof cc === 'string' && /^(?:[A-Z]{2}|INT)?$/.test(cc) && typeof onlyCorroborated === 'boolean','Invalid notification filters');
  check(Array.isArray(words) && words.length <= 40 && words.every(w =>
    typeof w === 'string' && w.length <= 100 && /[\p{L}\p{N}]/u.test(w)), 'Invalid alert phrases');
  // Older clients can resync other preferences without clearing a saved zone.
  // Clearing the radius is an explicit action. Reject malformed input rather
  // than widening the subscription to every location.
  const radius = zone === undefined ? {} : {zone:normalizeZone(zone)};
  check(zone == null || radius.zone, 'Invalid alert zone');
  return {words:[...new Set(words.map(w=>w.trim()))],cc,onlyCorroborated,...radius};
}
function payload(article,test) {
  const {id,title,source,level='single'} = article || {};
  check(typeof id === 'string' && /^[a-zA-Z0-9_-]{1,128}$/.test(id) && typeof title === 'string' &&
    title.trim() && typeof source === 'string' && ['single','corroborated','disputed'].includes(level),'Invalid news event');
  const text = (s,n) => Array.from(s.replace(/[\p{Cc}\u202a-\u202e\u2066-\u2069]/gu,' ').trim()).slice(0,n).join('');
  return JSON.stringify({id,title:text(title,350),source:text(source,90),level,test});
}
const hash = s => createHash('sha256').update(s).digest('base64url').slice(0,24);

export function makeNotifier(dataPath,{translateTitle}={}) {
  mkdirSync(dataPath,{recursive:true,mode:0o700});
  const file = join(dataPath,'webpush.json');
  let state;
  function commit(next) {
    const tmp = file + '.' + randomUUID();
    try {
      writeFileSync(tmp,JSON.stringify(next),{flag:'wx',mode:0o600,flush:true});
      renameSync(tmp,file);
      state = next;
    } finally { rmSync(tmp,{force:true}); }
  }
  try { state = JSON.parse(readFileSync(file,'utf8')); }
  catch (e) {
    if (e.code !== 'ENOENT') throw e;
    commit({keys:webpush.generateVAPIDKeys(),devices:[]});
  }
  const vapidDetails = {...state.keys,subject:process.env.VAPID_SUBJECT || 'https://www.isnad.news/'};
  webpush.getVapidHeaders('https://web.push.apple.com',vapidDetails.subject,state.keys.publicKey,state.keys.privateKey,'aes128gcm');
  for (const row of state.devices) { validate(row.sub); preferences(row); }
  const inFlight = new Set();
  // A CAP cancellation/update can arrive during a cooldown or translation.
  // Monitor owns the durable record. This bounded set protects queued sends.
  const retired = new Set();
  function cancel(id) {
    if (typeof id !== 'string' || !id) return;
    retired.add(id);
    if (retired.size>2048) retired.delete(retired.values().next().value);
  }
  const currentArticle = a => !retired.has(a.id) && (a.geo?.precision!=='area' || validArea(a.geo));
  const pendingTranslations = new Map();
  function arabicTitle(article) {
    // Coalesce the same public story across devices. A stalled translation
    // service must not block time-sensitive alerts or receive device data.
    const key = article.id + ':' + article.title;
    if (!pendingTranslations.has(key)) {
      let timer;
      const timeout = new Promise(resolve=>{timer=setTimeout(resolve,3500)});
      const work = Promise.resolve().then(()=>translateTitle({...article}));
      pendingTranslations.set(key,Promise.race([work,timeout])
        .then(t=>typeof t==='string' && /\p{Script=Arabic}/u.test(t) ? t : article.title)
        .catch(()=>article.title)
        .finally(()=>{clearTimeout(timer);pendingTranslations.delete(key)}));
    }
    return pendingTranslations.get(key);
  }
  const find = sub => state.devices.find(r=>r.sub.endpoint === sub.endpoint);
  function replace(old,next) {
    const devices = state.devices.filter(r=>r!==old);
    if (next) devices.push(next);
    commit({...state,devices});
  }
  function owned(body) {
    const sub = validate(body?.subscription), old = find(sub);
    check(!old || same(old.sub,sub),'Subscription keys do not match');
    return {sub,old};
  }
  async function subscribe(body) {
    const {sub,old} = owned(body);
    check(old || state.devices.length < 64,'Preview device limit reached');
    replace(old,{...old,sub,...preferences(body)});
    return true;
  }
  async function remove(body) {
    const {old} = owned(body);
    if (old) { queue.delete(old.sub.endpoint);replace(old,null); }
    return true;
  }
  async function deliver(row,article,isTest,delay=60000) {
    let data = payload(article,isTest);
    const {sub} = row, key = sub.endpoint, now = Date.now();
    const signature = article.geo ? hash('geo:'+article.id) : hash(article.title.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim());
    const recent = (row.recent || []).filter(a=>now-a.at < 12*3600_000);
    // Debounce at the browser, not globally. Preserve cooldowns when changing filters.
    if (inFlight.has(key) || (isTest ? now-(row.testAt ?? 0)<10_000 :
      now-(row.at ?? 0)<delay || recent.some(a=>a.id===article.id || a.sig===signature))) return false;
    inFlight.add(key);
    try {
      if (typeof translateTitle === 'function') {
        const title = article.titleAr||await arabicTitle(article);
        if (find(sub) !== row) return false; // removed or filters changed while awaiting translation
        data = payload({...article,title},isTest);
      }
      if (!isTest && !currentArticle(article)) return false;
      let ttl=isTest?60:300;
      if (article.geo?.precision==='area') {
        ttl=Math.min(ttl,Math.floor((article.geo.expires-Date.now())/1000));
        if (!(ttl>0)) return false;
      }
      const update = isTest ? {testAt:now} : {at:now};
      replace(row,{...row,...update});
      let result;
      try {
        // web-push 3.6.7 uses https.request directly and rejects all 3xx without following.
        result = await webpush.sendNotification(sub,data,{
          vapidDetails,TTL:ttl,urgency:'high',timeout:8000,
          topic:hash((isTest?'test:':'news:')+article.id)
        });
      } catch (e) {
        const current = find(sub);
        if ([404,410].includes(e.statusCode) && current && same(current.sub,sub)) replace(current,null);
        if (isTest) throw new Error('Push service did not accept the test');
        return false;
      }
      if (!(result?.statusCode >= 200 && result.statusCode < 300)) return false;
      const current = find(sub);
      if (!isTest && current && same(current.sub,sub)) {
        recent.push({id:article.id,sig:signature,at:now});
        replace(current,{...current,recent:recent.slice(-720)});
      }
      return true;
    } finally { inFlight.delete(key); }
  }
  async function test(body,article) {
    const {old} = owned(body);
    check(old,'Subscribe before testing');
    check(await deliver(old,article,true),'Test paused or rejected. Try again shortly');
    return true;
  }
  function pick(row,event) {
    if(row.onlyCorroborated && event.level!=='corroborated')return;
    const sources=event.sources||[];
    // A cluster's headline may have been overlaid on a different article.
    // Always require the same report to pass every filter, including location.
    const selected=sources.find(s=>s.id===event.id)||event;
    // A geofence is evaluated only for the newly arrived source. A different
    // nearby article in the cluster cannot resurrect an old local alert.
    if (!currentArticle(selected) || (!row.zone && selected.zoneOnly)) return;
    const reports=row.zone ? [selected] : [selected,...sources];
    return reports.find(s=>currentArticle(s)&&(row.zone||!s.zoneOnly)&&!s.candidate&&!s.aggregator&&s.via!=='archive'&&
      (!row.cc||s.cc===row.cc)&&(!row.zone||inZone(s.geo,row.zone))&&(matches(s,row.words)||s.titleAr&&matches({title:s.titleAr},row.words)));
  }
  function chosenArticle(event,found) {
    return {...event,...found,geo:found.geo,summary:found.summary,titleAr:found.titleAr,level:event.level};
  }
  const priority = row => row.words.length || row.cc || row.onlyCorroborated || row.zone;
  const queue=new Map();
  async function send(event,retain) {
    const pending=[];
    // Pre-translate only public located reports for which a device in range
    // actually needs Arabic keyword matching. Never transmit that keyword.
    const located=event.sources?.find(s=>s.id===event.id)||event;
    if(located.geo&&!located.titleAr&&typeof translateTitle==='function'&&
       state.devices.some(row=>row.zone&&row.words.some(w=>/\p{Script=Arabic}/u.test(w))&&
        !pick(row,event)&&pick({...row,words:[]},event))){
      const ar=await arabicTitle(located);
      if(ar!==located.title){
        event={...event,titleAr:ar,sources:event.sources?.map(s=>s.id===located.id?{...s,titleAr:ar}:s)};
      }
    }
    for(const row of state.devices){
      const found=pick(row,event);
      if(!found)continue;
      const chosen=chosenArticle(event,found);
      if(!retain){pending.push(deliver(row,chosen,false));continue}
      const name=row.sub.endpoint;
      let q=queue.get(name);
      if(!q){q=[];queue.set(name,q)}
      if(!priority(row)&&q.length)continue;
      if(q.length>=40||q.some(v=>v.event.id===event.id))continue;
      q.push({event,retain,at:Date.now()});
    }
    if(retain)await flush();
    return (await Promise.all(pending)).filter(Boolean).length;
  }
  async function flush(){
    const tasks=[];
    for(const [name,q] of queue){
      const row=state.devices.find(d=>d.sub.endpoint===name);
      if(!row||!q.length){queue.delete(name);continue}
      const gap=priority(row)?2500:60000;
      if(inFlight.has(name)||Date.now()-(row.at||0)<gap)continue;
      const {event,retain,at}=q.shift(),found=pick(row,event);
      if(!found||Date.now()-at>120000)continue;
      const chosen=chosenArticle(event,found);
      tasks.push(deliver(row,chosen,false,gap).then(ok=>{if(ok)retain(chosen)}));
    }
    await Promise.allSettled(tasks);
  }
  return {publicKey:state.keys.publicKey,subscribe,remove,test,send,flush,cancel};
}
